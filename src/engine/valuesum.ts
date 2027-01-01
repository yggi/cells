/**
 * A mix of cells with no voice is the sum of their values (decision 079): `&drift [&section * .5 + &song * .3 + &set * .2]`,
 * each term a cell and its gain, its weight, and any number a constant added. It is a line like any other, read where a
 * moving parameter, a style's axis or a pick reads a cell (`series.ts`, `styles.ts`). A mix with a voice is a sound,
 * as it was (decision 006): the two are told apart by whether a sound is in it.
 */
import type { Atom, CellDecl, Comparison, Expr, Pick, Ref, Span, Token } from './ast';
import { VOICE_MAKERS } from './attributes';
import { MAX_SPLICE_DEPTH } from './program';

/** A cell read for its value: how far it is turned (`&x[>>n]`, 0 where it isn't: #1257), and which of it is taken (`&x[2]`). */
export interface ValueRead {
  readonly cell: string;
  readonly shift: number;
  readonly pick?: Pick;
}

/** One term of a sum: the cells it multiplies (levels, where there are several: decision 151), and its weight. */
export interface SumTerm {
  readonly factors: readonly ValueRead[];
  readonly weight: number;
  /** Comparisons it is multiplied by, each 1 where it holds and 0 where it doesn't (`&x * (&x >= .25)`, #1258). */
  readonly gates?: readonly SumGate[];
}

/** A comparison in a sum (#1258): a cell, turned as its reference turns it, against a number. */
export interface SumGate {
  readonly cell: string;
  readonly shift: number;
  readonly op: Comparison;
  readonly edge: number;
}

/** Whether a value meets a gate's comparison. */
export const holdsGate = (value: number, op: Comparison, edge: number): boolean =>
  op === '>=' ? value >= edge : op === '>' ? value > edge : op === '<=' ? value <= edge : value < edge;

/** The opposite comparison, for a number written on the left (`(.25 <= &x)` is `(&x >= .25)`). */
const FLIPPED: Readonly<Record<Comparison, Comparison>> = { '>=': '<=', '>': '<', '<=': '>=', '<': '>' };

/** A sum of values: its terms, and a constant added to them. */
export interface ValueSum {
  readonly terms: readonly SumTerm[];
  readonly constant: number;
}

/** A declaration's one mix chord, or null. */
const chordOf = (d: CellDecl | undefined): readonly Expr[] | null =>
  d && !d.gate && d.map?.kind !== 'sample' && d.map?.kind !== 'midi' && d.braid.kind === 'list' && d.braid.tokens.length === 1 && d.braid.tokens[0]!.atom.kind === 'mix'
    ? d.braid.tokens[0]!.atom.exprs
    : null;

/** A number, or a cell that is one (`constant`), as it stands: null for anything else. */
const edgeOf = (x: Expr, constant: (name: string) => number | null): number | null =>
  x.k === 'num' ? x.value : x.k === 'ref' && !x.ref.pick && !x.ref.shift ? constant(x.ref.name) : null;

/** A comparison as a gate: a cell against a number (or a cell that is one, `constant`), either way round; null where it is neither. */
function gateOf(e: Extract<Expr, { k: 'cmp' }>, constant: (name: string) => number | null): SumGate | null {
  const cellOf = (x: Expr) => (x.k === 'ref' && !x.ref.pick && !x.ref.slot && x.level === undefined ? x.ref : null);
  const [a, b] = [cellOf(e.a), cellOf(e.b)];
  const right = a ? edgeOf(e.b, constant) : null;
  if (a && right !== null && constant(a.name) === null) return { cell: a.name, shift: a.shift, op: e.op, edge: right };
  const left = b ? edgeOf(e.a, constant) : null;
  if (b && left !== null && constant(b.name) === null) return { cell: b.name, shift: b.shift, op: FLIPPED[e.op], edge: left };
  return null;
}

const readOf = (r: Ref): ValueRead => ({ cell: r.name, shift: r.shift, ...(r.pick ? { pick: r.pick } : {}) });

/**
 * An item of the sum as a term (cells times numbers, gated by comparisons) or a number; null where it is neither. `picks`:
 * a reference may take a part of a cell (`&x[2]`), which only a sum written out does: a product of one names notes.
 */
function itemOf(e: Expr, sign: 1 | -1, constant: (name: string) => number | null, picks: boolean): { term: SumTerm } | { constant: number } | null {
  const factors: ValueRead[] = [];
  const gates: SumGate[] = [];
  let weight: number = sign;
  for (const f of e.k === 'prod' ? e.factors : [e]) {
    if (f.k === 'num') weight *= f.value;
    else if (f.k === 'ref' && f.level === undefined && (picks || !f.ref.pick)) factors.push(readOf(f.ref));
    else if (f.k === 'cmp') {
      // (two numbers compared are a number, 1 or 0: a cell that is one number is that number, law L18)
      const [a, b] = [edgeOf(f.a, constant), edgeOf(f.b, constant)];
      const g = a === null || b === null ? gateOf(f, constant) : null;
      if (g) gates.push(g);
      else if (a !== null && b !== null) weight *= holdsGate(a, f.op, b) ? 1 : 0;
      else return null;
    } else return null;
  }
  // (numbers alone, a cell that is one number times its weight among them: a constant, decision 096)
  return factors.length || gates.length ? { term: { factors, weight, ...(gates.length ? { gates } : {}) } } : { constant: weight };
}

/** Does an expression name a cell (a bare reference, alone or in a sum or a product)? */
const names = (e: Expr): boolean =>
  e.k === 'ref' ? true : e.k === 'sum' ? e.items.some((it) => names(it.e)) : e.k === 'prod' ? e.factors.some(names) : e.k === 'cmp' ? names(e.a) || names(e.b) : false;

/**
 * Does an atom hold values alone: a number, a rest, a choice, a cell spliced that carries a value (`carriesValue`), or a
 * subsequence of them? A splice plays what the cell spliced is, in its step, whatever its sort (decision 097): a melody
 * its notes, a value its values. No sound, and nothing read through a table.
 */
const valueAtom = (atom: Token['atom'], decls: ReadonlyMap<string, CellDecl>, seen: ReadonlySet<string>): boolean =>
  atom.kind === 'note' ||
  atom.kind === 'rest' ||
  atom.kind === 'choice' ||
  (atom.kind === 'ref' && !atom.pick && !atom.slot && !atom.values && !atom.voicing && !atom.transpose && atom.shift === 0 && carriesValue(atom.name, decls, seen)) ||
  (atom.kind === 'seq' && atom.layers.every((l) => l.every((t) => valueAtom(t.atom, decls, seen))));

/**
 * Does a cell spliced carry a value into the line that splices it (decision 097)? A cell that is one number (it is the
 * number, law L18), a sum of values, a level (map=amp, db, lin), or a line of values that splices one of those. A plain
 * line of numbers carries no sort of its own (what reads it decides: degrees or values), so a line that splices plain
 * lines alone stays what it was, a pattern its reader reads (a melody of phrases, decision 087's notes).
 */
function carriesValue(name: string, decls: ReadonlyMap<string, CellDecl>, seen: ReadonlySet<string>): boolean {
  const d = decls.get(name);
  if (!d || seen.has(name) || seen.size > MAX_SPLICE_DEPTH) return false;
  if (numberCellOf(d) !== null) return true;
  if (chordOf(d)) return valueSumOf(name, decls, seen) !== null;
  if (!isValueLine(name, decls, seen)) return false;
  if (d.map && (d.map.kind === 'amp' || d.map.kind === 'db' || d.map.kind === 'lin')) return true;
  const inner = new Set([...seen, name]);
  const splices = (atom: Token['atom']): boolean =>
    atom.kind === 'ref' ? carriesValue(atom.name, decls, inner) : atom.kind === 'seq' && atom.layers.some((l) => l.some((t) => splices(t.atom)));
  return d.braid.kind === 'list' && d.braid.tokens.some((t) => splices(t.atom));
}

/**
 * Is the cell a line of values: a line of numbers and of cells spliced that carry a value (decision 097), read through
 * no table, a level (ramp, amp, db), or a sum of values? Anything that splices a sound or a plain line, sounds, names
 * a sound or reads through a table is not (a pattern of drum hits is a sound, read through its kit).
 */
export function isValueLine(name: string, decls: ReadonlyMap<string, CellDecl>, seen: ReadonlySet<string> = new Set()): boolean {
  const d = decls.get(name);
  // (read through a table, over=, a line is a pattern: a kit's hits are a sound, compile reads drum hits so)
  if (!d || d.gate || d.over || Object.keys(d.params).some((k) => VOICE_MAKERS.has(k)) || seen.size > MAX_SPLICE_DEPTH) return false;
  if (chordOf(d)) return valueSumOf(name, decls, seen) !== null;
  if (d.map && d.map.kind !== 'lin' && d.map.kind !== 'amp' && d.map.kind !== 'db') return false;
  // (a generated table that steps, a noise or a wave, is a line of the numbers it plays; one that turns, loop=, is an
  // oscillator, a sound, as before: decision 109, #929)
  if (d.braid.kind === 'noise' || d.braid.kind === 'wave') return !!d.step && !d.step.whole;
  const inner = new Set([...seen, name]);
  return d.braid.kind === 'list' && d.braid.tokens.length > 0 && d.braid.tokens.every((t) => valueAtom(t.atom, decls, inner));
}

/**
 * Does a line splice a sum of values, itself or through a line it splices (decision 097)? Such a step is the sum's value
 * while it lasts, a level or a moving value; as a note it has no pitch to play, and a pitch reading says so.
 */
export function splicesSum(name: string, decls: ReadonlyMap<string, CellDecl>, seen: ReadonlySet<string> = new Set()): boolean {
  const d = decls.get(name);
  if (!d || seen.has(name) || seen.size > MAX_SPLICE_DEPTH || chordOf(d) || d.braid.kind !== 'list') return false;
  const inner = new Set([...seen, name]);
  const atomSplices = (atom: Token['atom']): boolean =>
    atom.kind === 'ref'
      ? valueSumOf(atom.name, decls) !== null || splicesSum(atom.name, decls, inner)
      : atom.kind === 'seq' && atom.layers.some((l) => l.some((t) => atomSplices(t.atom)));
  return d.braid.tokens.some((t) => atomSplices(t.atom));
}

const isEnvelope = (d: CellDecl | undefined): boolean => d?.map?.kind === 'adsr';

/** Is there an envelope in a sum of values, in a term of it or of a sum it reads: a value of a note's own (decision 151)? */
export const shapesNotes = (name: string, decls: ReadonlyMap<string, CellDecl>): boolean =>
  !!valueSumOf(name, decls)?.terms.some((t) => t.factors.some((f) => isEnvelope(decls.get(f.cell)) || shapesNotes(f.cell, decls)));

/**
 * A declaration as a sum of values, or null: one chord, a sum (or one weighted term) of cells and numbers, each cell a
 * line of values (`isValueLine`), an envelope or a product of levels, and not a bare cell alone (`[&a]`, which names what it mixes). Anything else is a mix
 * of sounds, as it was (decision 006).
 */
export function valueSumOf(name: string, decls: ReadonlyMap<string, CellDecl>, seen: ReadonlySet<string> = new Set()): ValueSum | null {
  const exprs = chordOf(decls.get(name));
  if (!exprs || exprs.length !== 1 || seen.has(name)) return null;
  // (a weight or a constant named is the number it names, decision 088)
  const written = exprs[0]!;
  const e = inlineNumbers(written, decls);
  const items = e.k === 'sum' ? e.items : [{ e, sign: 1 as const }];
  const terms: SumTerm[] = [];
  let constant = 0;
  const fixed = (n: string) => constantOf(decls, n, new Set([...seen, name]));
  for (const it of items) {
    const x = itemOf(it.e, it.sign, fixed, e.k === 'sum');
    if (!x) return null;
    if ('term' in x) terms.push(x.term);
    else constant += x.constant;
  }
  // (no cell left: a sum of numbers alone is a value where it names one, `[&song + -.45]` with `&song .55`, decision 096)
  if (!terms.length) return names(written) ? { terms, constant } : null;
  // (a bare cell alone, `[&a]`, names what it mixes; a sum written out, `[&song + 0]`, is a sum; and so is a term a
  // comparison gates, `[&w * (&w >= .3)]`, which is a value, #1258)
  const t0 = terms[0]!;
  if (written.k !== 'sum' && terms.length === 1 && t0.factors.length === 1 && t0.weight === 1 && constant === 0 && !t0.gates) return null;
  const inner = new Set([...seen, name]);
  // (several cells multiplied are a value in a sum written out, and alone where each is a level, decision 151; plain lines
  // multiplied alone are notes with their levels, 087)
  const factor = (f: ValueRead, alone: boolean) =>
    isEnvelope(decls.get(f.cell)) ? !f.shift && !f.pick : alone ? isValueLine(f.cell, decls, inner) : carriesValue(f.cell, decls, inner);
  return terms.every((t) => t.factors.every((f) => factor(f, e.k === 'sum' || t.factors.length === 1)) && (t.gates ?? []).every((g) => isValueLine(g.cell, decls, inner)))
    ? { terms, constant }
    : null;
}

/** A cell compile makes that is a sum of values: each term cells (levels, where several) by a weight, and a constant. */
export function valueCell(name: string, span: Span, terms: readonly { readonly ref: Ref | readonly Ref[]; readonly weight: number }[], constant: number): CellDecl {
  const num = (value: number): Expr => ({ k: 'num', value, span });
  const items = [
    ...terms.map(({ ref, weight }): Expr => ({ k: 'prod', factors: [...[ref].flat().map((r): Expr => ({ k: 'ref', ref: r })), num(weight)], span })),
    num(constant),
  ].map((e) => ({ e, sign: 1 as const }));
  // (no cell in it: the number it is)
  const atom: Atom = terms.length ? { kind: 'mix', exprs: [{ k: 'sum', items, span }] } : { kind: 'note', value: constant, alter: 0 };
  return {
    name,
    span,
    over: null,
    shift: null,
    off: false,
    step: null,
    map: null,
    stride: null,
    bound: null,
    params: {},
    paramSpans: {},
    braid: { kind: 'list', tokens: [{ atom, repeat: 1, subdivide: 1, elongate: 1, span }] },
  };
}

/**
 * Notes with their levels (decision 087, #740): a cell whose one chord is a product with no sound in it and a pitch, a
 * melody and its levels named (`&cycle [&notes * &level]`). It is no instrument and no value: in a product with a sound
 * it is its own product, as written in parentheses (`[&cycle * &glass]` is `[(&notes * &level) * &glass]`; law L17),
 * and `inlineNotes` writes it so before a mix is typed.
 *
 * `sounds` says whether a cell that is not a mix is a sound (a voice, a gate, a kit read, a tape's read head, a wave):
 * the compiler's sorts know, this module doesn't; a mix among the factors is read here, as notes in turn or not at all. A product of numbers, sums of values and levels alone (no pitch) is not notes: it stays what it was; a cell that is one number or a sum of values among the factors is a level (decision 088, #856).
 */
export function notesProductOf(
  name: string,
  decls: ReadonlyMap<string, CellDecl>,
  sounds: (name: string) => boolean,
  seen: ReadonlySet<string> = new Set(),
): Extract<Expr, { k: 'prod' }> | null {
  const exprs = chordOf(decls.get(name));
  if (!exprs || exprs.length !== 1 || seen.has(name) || valueSumOf(name, decls) !== null) return null;
  const e = exprs[0]!;
  if (e.k !== 'prod') return null;
  const inner = new Set([...seen, name]);
  // (its factors: cells and numbers, each cell no sound, a named product of notes itself allowed; at least one a pitch line)
  let pitch = false;
  for (const f of e.factors) {
    if (f.k === 'num') continue;
    if (f.k !== 'ref') return null;
    const d = decls.get(f.ref.name);
    if (!d) return null;
    // (a cell that is one number is that number, decision 088: no pitch)
    if (bare(f) && numberCellOf(d) !== null) continue;
    // (a sum of values is a level in a product, as a number is, decision 088: no pitch, and notes with their levels still)
    if (bare(f) && valueSumOf(f.ref.name, decls) !== null) continue;
    // (a mix among its factors: notes named in turn, or else an instrument or a sum of values, which it can't hold)
    if (chordOf(d)) {
      if (!notesProductOf(f.ref.name, decls, sounds, inner)) return null;
      pitch = true;
    } else if (sounds(f.ref.name)) return null;
    else if (!(d.map && (d.map.kind === 'amp' || d.map.kind === 'db' || d.map.kind === 'adsr' || d.map.kind === 'lin'))) pitch = true;
  }
  return pitch ? e : null;
}

/**
 * A cell that is one number and nothing else (decision 088): its value, or null. No clock, no table, no map, no move
 * and no sound, its braid one plain number (a note by name is a pitch, not a number). Named in a mix it is the number
 * it holds: a gain in a product, semitones in a sum (law L18).
 */
export function numberCellOf(d: CellDecl | undefined): number | null {
  if (!d || d.off || d.gate || d.step || d.over || d.map || d.base || d.tonic || d.env || d.pitch) return null;
  if (d.shift !== null || d.stride !== null || d.bound !== null || Object.keys(d.params).length) return null;
  if (d.braid.kind !== 'list' || d.braid.tokens.length !== 1) return null;
  const t = d.braid.tokens[0]!;
  if (t.atom.kind !== 'note' || t.atom.pitched || t.atom.alter !== 0) return null;
  if (t.repeat !== 1 || t.subdivide !== 1 || t.elongate !== 1 || t.chance !== undefined || t.level !== undefined) return null;
  return t.atom.value;
}

/**
 * A cell's value where the piece is built (decision 105, after 093 and 096): the one number it is (088), or the value of
 * a sum of numbers alone, whatever it names, `[&seed + 1]` with `&seed 7` is 8 (a number may be generated through cells).
 * Null for anything else: a stepped cell, a table, a sound, a sum with a cell that is not a constant, a cell in a cycle.
 */
export function constantOf(decls: ReadonlyMap<string, CellDecl>, name: string, seen: ReadonlySet<string> = new Set()): number | null {
  const d = decls.get(name);
  if (!d || d.step || seen.has(name)) return null;
  const n = numberCellOf(d);
  if (n !== null) return n;
  const sum = valueSumOf(name, decls);
  if (!sum) return null;
  const inner = new Set([...seen, name]);
  let total = sum.constant;
  for (const t of sum.terms) {
    if (t.gates) return null;
    let v = t.weight;
    for (const f of t.factors) v *= (f.pick ? null : constantOf(decls, f.cell, inner)) ?? NaN;
    if (Number.isNaN(v)) return null;
    total += v;
  }
  return Math.round(total * 1e9) / 1e9;
}

/**
 * A mix's expression with every bare reference to a cell that is one number written as that number (decision 088):
 * naming a number plays as the number. A reference that picks or moves it stays a reference, read as it was.
 */
export function inlineNumbers(e: Expr, decls: ReadonlyMap<string, CellDecl>): Expr {
  if (e.k === 'num') return e;
  if (e.k === 'sum') return { ...e, items: e.items.map((it) => ({ ...it, e: inlineNumbers(it.e, decls) })) };
  if (e.k === 'prod') return { ...e, factors: e.factors.map((f) => inlineNumbers(f, decls)) };
  if (e.k === 'cmp') return { ...e, a: inlineNumbers(e.a, decls), b: inlineNumbers(e.b, decls) };
  const value = bare(e) ? numberCellOf(decls.get(e.ref.name)) : null;
  return value === null ? e : { k: 'num', value, of: e.ref.name, span: e.ref.span };
}

/** A bare reference: no pick, slot, shift, degree, transposition or hit's level; only such a one names notes whole. */
const bare = (e: Extract<Expr, { k: 'ref' }>) => !e.ref.pick && !e.ref.slot && !e.ref.shift && !e.ref.degree && !e.ref.transpose && e.level === undefined;

/**
 * A mix's expression with every bare reference to notes with their levels written as its product, as in parentheses
 * (decision 087), its own references in turn; `named` collects the cells inlined, `moved` the references that name
 * one but move or pick it (not yet: an error says so).
 */
export function inlineNotes(
  e: Expr,
  decls: ReadonlyMap<string, CellDecl>,
  sounds: (name: string) => boolean,
  found: { named: string[]; moved: Extract<Expr, { k: 'ref' }>[] } = { named: [], moved: [] },
  seen: ReadonlySet<string> = new Set(),
): Expr {
  if (e.k === 'num') return e;
  if (e.k === 'sum') return { ...e, items: e.items.map((it) => ({ ...it, e: inlineNotes(it.e, decls, sounds, found, seen) })) };
  if (e.k === 'prod') return { ...e, factors: e.factors.map((f) => inlineNotes(f, decls, sounds, found, seen)) };
  if (e.k === 'cmp') return e;
  // (a named sum of notes, whole: its parentheses, decision 153; turned or picked, the line it is)
  const sum = bare(e) && !seen.has(e.ref.name) ? decls.get(e.ref.name)?.plus?.expr : undefined;
  if (sum) return inlineNotes(sum, decls, sounds, found, new Set([...seen, e.ref.name]));
  const product = notesProductOf(e.ref.name, decls, sounds, seen);
  if (!product) return e;
  if (!bare(e)) {
    found.moved.push(e);
    return e;
  }
  found.named.push(e.ref.name);
  return inlineNotes(product, decls, sounds, found, new Set([...seen, e.ref.name]));
}
