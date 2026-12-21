/**
 * A fragment's holes (decision 047, point 1): what its text uses and doesn't define, what it defines, and what its clock
 * needs, all read off the compiler's own results, never written beside the text and never parsed a second time.
 *
 * - **Defines:** the cells its lines declare (the parser's declarations; an unnamed cell `&( … )` is part of its line).
 * - **Uses:** each name its compile reports as unknown (`CompileResult.unknown`: the compiler's one place for a name
 *   used and declared nowhere), and `key` when a line reads the main key the old way (`over=key`, #130; #301) and the text has none of its
 *   own. A name the compiler doesn't reach, for an earlier error on the same line, isn't listed; the fit's compile of the
 *   union still says it (`fit.ts`).
 * - **Clock needs:** each line that taps a meter it doesn't define (`step=16n`, the main meter; `step=&m:16n`) needs its
 *   lap to hold its braid a whole number of times, so that it comes round at the lap's end and not before or after: the
 *   taps of its level in its restart's bars (`%2m`), times its rate (`16n*2`: 2), a multiple of its steps. Stated as the smallest
 *   bar that does: a braid of 32 sixteenths on `%2m` needs bars of 16 sixteenths (or 32, 48 …), so a two-bar clave
 *   compiles under 7/8 (bars of 14) but doesn't fit it; a line of one step on `1m` needs bars of 1, any meter.
 * - **Sounds:** the uses read only as a sound, a step of a braid or a term of a mix (a groove's `&bd`), never as a table,
 *   a clock or a parameter: decision 054 rules that such a hole doesn't block the fit (the composer asks for the
 *   instrument next).
 * - **Lines:** the uses a braid reads through an operator on it (a degree `&call^-2`, `inverse(&call)`, a pick
 *   `&call[::-1]`, a shift `&call[<<]`, a transposition `&call^$7`), which only a line has the steps or the values for: a
 *   form's hole (#314), a part a text fills with a line (`&call step=8n &gypsy`), never a sound, so it is never stood in
 *   by a voice and the fit asks for it.
 * - A text with `from` lines (decision 054) is read over its expansion, given the resolver its compile reads them by
 *   (`resolve`): a used fragment's holes, sounds and clock needs are the text's, less what the text and the other used
 *   fragments define, and it defines what they give (`CompileResult.uses`). Without one, only its own lines are read.
 */
import type { Atom, CellDecl, Expr, Tap } from '../engine/ast';
import { braidReadsOf, otherReadsOf } from '../engine/compiler/builtin';
import { fillBuilt } from '../engine/compiler/built';
import { parse } from '../engine/parser';
import { tapPositions, type Meter } from '../engine/meter';
import type { CompileResult, Resolve } from '../engine/program';
import { expansion, hasFrom, signatureOf } from '../engine/use';
import { isValueLine } from '../engine/valuesum';

/** What a line's clock needs of the meter it taps: its lap of `bars` bars holds its `steps` a whole number of times. */
export interface ClockNeed {
  /** The tapping cell, as written (`&clave`). */
  readonly cell: string;
  /** The meter it taps: null for the piece's main meter (`step=16n`), else as written (`&m`, from `step=&m:16n`). */
  readonly meter: string | null;
  /** The tap as written: `16n`, `pulse`, `beat`, `1m`. */
  readonly tap: string;
  /** Its lap in bars (its clock's restart, `%2m`; 1 when it says none). */
  readonly bars: number;
  /** Its braid's length in steps. */
  readonly steps: number;
  /** Its steps per tap (`16n*2`: 2). */
  readonly rate: number;
  /** The fewest taps of its level a bar may hold: any multiple of this fits it (16 for a bar of sixteenths). */
  readonly bar: number;
}

/** A fragment's holes: what it uses and doesn't define, what it defines, what its clock needs. */
export interface Holes {
  /** Names it reads and declares nowhere (`&harm`, `&key`), and `key` for the main key read the old way (`over=key`); sorted. */
  readonly uses: readonly string[];
  /** Of those, the names read only as a sound (a braid's step, a mix's term): they don't block the fit; sorted. */
  readonly sounds: readonly string[];
  /** Of those, the names a braid reads through an operator (`&call^-2`, `&call[::-1]`): a line, not a sound; sorted. */
  readonly lines: readonly string[];
  /** Names its lines declare (`&kick`), in the order written, then those its `from` lines give. */
  readonly defines: readonly string[];
  readonly clock: readonly ClockNeed[];
  /**
   * A template's signature (decision 065, #454): its heads, its optional parameters (each with its default line) and its
   * main one (`&harm`, which `uses` lists too, the one input the template has no line for), as written; absent for a
   * collection. A template's inputs are these, never a name it happens to share with a workbench.
   */
  readonly signature?: { readonly heads: readonly string[]; readonly optional: readonly string[]; readonly main: string | null };
}

/** How far a count may sit from a whole number and still be one (a rate written as a decimal, `16n*1.5`). */
const WHOLE = 1e-9;
const isWhole = (x: number) => Math.abs(x - Math.round(x)) < WHOLE;

/** Whether a lap of `taps` taps (the meter's, in the need's bars) meets the need: its taps times its rate a multiple of its steps. */
export const lapMeets = (need: Pick<ClockNeed, 'steps' | 'rate'>, taps: number): boolean => need.steps > 0 && isWhole((taps * need.rate) / need.steps);

/**
 * The fewest taps a bar may hold for a lap of `bars` of them to meet the need; at most 4096 (a bar of 4096 taps is past any
 * meter written: 0 then, nothing meets it).
 */
function fewestBar(need: Pick<ClockNeed, 'steps' | 'rate' | 'bars'>): number {
  for (let k = 1; k <= 4096; k++) if (lapMeets(need, k * need.bars)) return k;
  return 0;
}

/** Whether a meter meets a need: its taps of the need's level in the need's bars (`tapPositions`, the compiler's own), against its steps. */
export const meterMeets = (need: ClockNeed, meter: Meter, tap: Tap): boolean => lapMeets(need, tapPositions(meter, tap, need.bars).length);

/** A need, and the tap it reads as the parser gave it (to count its positions in a meter). */
export interface TappedNeed {
  readonly need: ClockNeed;
  readonly tap: Tap;
}

/**
 * A braid of nothing but spliced lines and rests (`&phrase step=8n &call &answer`) and no restart (`%n`): a form, the splice of its
 * parts. Its lap is its parts' laps end to end, as long as they are, and it comes round after as many bars as that takes (a
 * one-bar call and answer, two), so it can't know a lap of bars to state a need for: each part states its own, where it is
 * written (#322). A step that names a sound (`&bd`, a voice, a kit, a mix or a gate) is a hit, not a spliced line: a line of
 * hits is a pattern, and keeps its need.
 */
const splicesOnly = (d: CellDecl, result: CompileResult): boolean => {
  const line = (name: string) => {
    const c = result.cells.get(name);
    return !!c && !c.voice && !c.kit && !c.mix && !c.gate;
  };
  return (
    !d.step?.restart &&
    d.braid.kind === 'list' &&
    d.braid.tokens.some((t) => t.atom.kind === 'ref') &&
    d.braid.tokens.every((t) => (t.atom.kind === 'ref' && line(t.atom.name)) || t.atom.kind === 'rest')
  );
};

/**
 * The clock needs of the cells `of` names (every cell of `text` where it names none), as `result` compiled `text`: each
 * that taps a meter not among `own` (the cells of `text`, where it names none) and that compiled with steps. A tap of the
 * main meter is a need unless the main meter is one of `own`. A cell that didn't compile states no need here.
 */
export function clockNeeds(text: string, result: CompileResult, of?: ReadonlySet<string>, own?: ReadonlySet<string>): TappedNeed[] {
  // (a count read from a cell, `step=1m%&bars`, as the piece is built reads it: decision 105)
  const decls = fillBuilt(parse(text)).cells;
  const mine = own ?? new Set(decls.map((d) => d.name));
  const mainIsMine = result.mainMeter !== undefined && mine.has(result.mainMeter);
  return decls.flatMap((d) => {
    const step = d.step;
    if (step?.kind !== 'tap' || (of && !of.has(d.name)) || splicesOnly(d, result)) return [];
    if (step.meter ? mine.has(step.meter.name) : mainIsMine) return [];
    const cell = result.cells.get(d.name);
    if (!cell || cell.voice || cell.steps <= 0) return [];
    const bars = step.restart?.bars ? Math.max(1, step.restart.n) : 1;
    const base = { cell: `&${d.name}`, meter: step.meter ? `&${step.meter.name}` : null, tap: step.tap.written, bars, steps: cell.steps, rate: step.ratio };
    return [{ need: { ...base, bar: fewestBar(base) }, tap: step.tap }];
  });
}

/** The cells a step reads through an operator (a pick, a shift, a transposition, a degree or `inverse(…)`), inside subsequences too. */
const atomLineReads = (a: Atom): string[] =>
  a.kind === 'ref'
    ? a.pick || a.shift || a.transpose || a.values || a.voicing
      ? [a.name]
      : []
    : a.kind === 'seq'
      ? a.layers.flatMap((l) => l.flatMap((t) => atomLineReads(t.atom)))
      : [];

/** The names declarations' braids read through an operator (`&call^-2`, `&call[::-1]`): as a line, which a sound isn't. */
export const readAsLine = (decls: readonly CellDecl[]): ReadonlySet<string> =>
  new Set(decls.flatMap((d) => (d.braid.kind === 'list' ? d.braid.tokens.flatMap((t) => atomLineReads(t.atom)) : [])).map((n) => `&${n}`));

/** The cells an expression names. */
const refsOf = (x: Expr): string[] =>
  x.k === 'ref'
    ? [x.ref.name]
    : x.k === 'prod'
      ? x.factors.flatMap(refsOf)
      : x.k === 'sum'
        ? x.items.flatMap((i) => refsOf(i.e))
        : x.k === 'cmp'
          ? [...refsOf(x.a), ...refsOf(x.b)]
          : [];

/**
 * The cells a mix's sum names beside a value (`[&song + -.3]`, `[&song + &fall * -.45]`, `(&theme + 12)`): a number
 * added, or a line of values the text declares, makes it a sum of values or a pitch sum, never a sum of sounds.
 */
const addedToValue = (e: Expr, value: (name: string) => boolean): string[] => {
  // (a comparison is a value, and so is what it gates, #1258: `[&w * (&w >= .3)]`)
  if (e.k === 'cmp' || (e.k === 'prod' && e.factors.some((f) => f.k === 'cmp'))) return refsOf(e);
  if (e.k === 'prod') return e.factors.flatMap((f) => addedToValue(f, value));
  if (e.k !== 'sum') return [];
  const isValue = (x: Expr): boolean =>
    x.k === 'num' || (x.k === 'ref' && value(x.ref.name)) || (x.k === 'prod' && x.factors.every((f) => f.k === 'num' || (f.k === 'ref' && value(f.ref.name))));
  return e.items.some((i) => isValue(i.e)) ? e.items.flatMap((i) => refsOf(i.e)) : e.items.flatMap((i) => addedToValue(i.e, value));
};
const atomAdded = (a: Atom, value: (name: string) => boolean): string[] =>
  a.kind === 'mix' ? a.exprs.flatMap((e) => addedToValue(e, value)) : a.kind === 'seq' ? a.layers.flatMap((l) => l.flatMap((t) => atomAdded(t.atom, value))) : [];

/** The names declarations' mixes add a value to: a line or a value (decisions 079, 096), which a sound isn't. */
export const readAsAdded = (decls: readonly CellDecl[]): ReadonlySet<string> => {
  const byName = new Map(decls.map((d) => [d.name, d]));
  const value = (name: string) => byName.has(name) && isValueLine(name, byName);
  return new Set(decls.flatMap((d) => (d.braid.kind === 'list' ? d.braid.tokens.flatMap((t) => atomAdded(t.atom, value)) : [])).map((n) => `&${n}`));
};

/**
 * Whether declarations read a name (`&bd`) only as a sound: a step of a braid or a term of a mix, never a table, a clock,
 * a parameter, or through an operator on a step (a line: a form's `&call^-2`).
 */
export function readOnlyAsSound(decls: readonly CellDecl[]): (name: string) => boolean {
  const inBraid = new Set(decls.flatMap((d) => braidReadsOf(d)).map((n) => `&${n}`));
  const elsewhere = new Set([...decls.flatMap((d) => otherReadsOf(d)).map((n) => `&${n}`), ...readAsLine(decls), ...readAsAdded(decls)]);
  return (name) => inBraid.has(name) && !elsewhere.has(name);
}

/**
 * The lines a text's compile reads: its expansion where it has `from` lines and a resolver (decision 054: a used
 * fragment's holes are the text's), else the text.
 */
export const linesRead = (text: string, resolve?: Resolve): string => (resolve && hasFrom(text) ? expansion(text, { resolve }).text : text);

/** The line that stands in for a sound hole while a fragment is judged without its instrument (`&bd s=white`). */
export const standIn = (name: string): string => `${name} s=white`;

/** A fragment's holes, read off its declarations and its compile alone (`compiled`, which may be cached by text). */
export function holesOf(text: string, compiled: (text: string) => CompileResult, resolve?: Resolve): Holes {
  const read = linesRead(text, resolve);
  const all = parse(read).cells;
  const decls = all.filter((d) => !d.lambda);
  const result = compiled(text);
  const unknown = result.unknown.map((u) => `&${u.name}`);
  const sound = readOnlyAsSound(all);
  // A line that strikes a hole (`&clave`'s `&claves`) doesn't compile until an instrument fills it, and the compile says
  // one unknown cell a line: so each sound hole is stood in by a voice, and the compile asked again for the next, until
  // none is left (#244). The clock is read there too: the need is the line's whatever sounds it.
  const found = new Set(unknown.filter(sound));
  // (and every name a braid reads only as a sound and no line declares: once one of a chord's hits is stood in, `[&hh,&sd]`
  // reads as a chord of voices, and the compile no longer says &sd is unknown, so the loop alone would stop short of it)
  const declared = new Set(all.map((d) => `&${d.name}`));
  if (found.size) for (const n of new Set(decls.flatMap((d) => braidReadsOf(d)).map((m) => `&${m}`))) if (sound(n) && !declared.has(n)) found.add(n);
  let last = result;
  for (;;) {
    if (!found.size) break;
    last = compiled(`${text}\n${[...found].map(standIn).join('\n')}`);
    const more = last.unknown.map((u) => `&${u.name}`).filter((n) => sound(n) && !found.has(n));
    if (!more.length) break;
    more.forEach((n) => found.add(n));
  }
  const uses = [...new Set([...unknown, ...found])].sort();
  const sounds = uses.filter(sound);
  const asLine = readAsLine(all);
  const stand = sounds.map(standIn).join('\n');
  const filled = stand ? `${read}\n${stand}` : read;
  const signature = signatureOf(text);
  return {
    uses,
    sounds,
    lines: uses.filter((n) => asLine.has(n)),
    defines: [...new Set([...decls.map((d) => `&${d.name}`), ...(result.takes ?? []).flatMap((u) => u.gave)])],
    clock: clockNeeds(filled, stand ? last : result).map((t) => t.need),
    ...(signature ? { signature: { heads: signature.names, optional: signature.optional, main: signature.main } } : {}),
  };
}
