/**
 * A style read by a voice (decision 063 §3): `lpf=300..1200 * &style[bite]`. A moving parameter multiplies its factors'
 * series (`realize.ts`), each the whole of a cell; a factor picked by a slot (`&style[bite]`, `&pluck[sustain]`, read as
 * `[$i]` by `compiler/slots.ts`) is given a cell of its own here, before compile, that holds what it reads:
 *
 * - a slot of a style (`map=style`) or an envelope (`map=adsr`): that one value, held;
 * - an axis of a cell with `style=`: the style's value on it, held; for a range, `style=a..b`, a glide from a's value to
 *   b's over the cell's scope, the piece's length (`Scope`): in a straight line, sixteen steps a bar (`step=1m*16`), b's
 *   on the last, so it comes round with the piece (#376: on the meter, it is the piece's time) and follows the tempo.
 *   With no meter, it glides in seconds on a clock of its own. With no scope known yet, it holds a's value.
 *
 * And every `style=` is read: a style cell (`map=style`), an unnamed one, or a mix of them by weight, which is exact by
 * definition (the point it computes); each end within the axes' ranges.
 */
import type { CellDecl, Diagnostic, Expr, ParamCells, ParseResult, Ref, StylePoint, Token } from './ast';
import { parse } from './parser';
import { AXES, CENTRE, STYLE } from './style';
import { valueSumOf } from './valuesum';
import { unitsOf } from './compiler/tables';

/** The span a glide runs over: the piece's meter and its steps over the piece, or seconds where it has no meter. */
export type Scope = { readonly bars: number } | { readonly seconds: number };

/** A cell's values as written, where every step is a plain number; null otherwise. */
const valuesOf = (d: CellDecl | undefined): number[] | null => {
  if (!d || d.braid.kind !== 'list') return null;
  const v = d.braid.tokens.map((t) => (t.atom.kind === 'note' && t.repeat === 1 && t.elongate === 1 && t.subdivide === 1 ? t.atom.value : NaN));
  return v.some((x) => Number.isNaN(x)) ? null : v;
};

/** A glide's steps a bar: b's value is reached on the bar's last sixteenth. */
const GLIDE_STEPS = 16;

/** A token with each number v in it read as f(v): a note's, a choice's, and those in a subsequence, as deep as they go. */
function mapNumbers(t: Token, f: (v: number) => number): Token {
  const a = t.atom;
  if (a.kind === 'note') return { ...t, atom: { ...a, value: f(a.value) } };
  if (a.kind === 'choice') return { ...t, atom: { ...a, values: a.values.map(f) } };
  if (a.kind === 'seq') return { ...t, atom: { ...a, layers: a.layers.map((l) => l.map((u) => mapNumbers(u, f))) } };
  return t;
}

/** A share of an axis held to 0…1: an axis has no value below its low end or above its high one, whatever a sum of offsets adds up to. */
const share = (v: number) => Math.min(1, Math.max(0, v));

/** A cell's braid with each number v read as a + (b − a)·v: a curve from 0 to 1 laid between two values. */
function between(d: CellDecl, a: number, b: number, name: string, span: CellDecl['span']): CellDecl {
  const braid = d.braid.kind === 'list' ? { ...d.braid, tokens: d.braid.tokens.map((t) => mapNumbers(t, (v) => a + (b - a) * share(v))) } : d.braid;
  return { ...d, name, span, braid, label: null, about: undefined, ...(d.style ? { style: undefined } : {}) };
}

/** Numbers as a braid writes them: short, and exact enough. */
const text = (x: number) => String(Math.round(x * 1e9) / 1e9);

/**
 * The piece with a cell for each picked factor of a style or an envelope, and `glides`: whether a range of styles is
 * read, which needs the piece's scope (compile once without it, then with it: `compile.ts`).
 */
export function readStyles(parsed: ParseResult, scope: Scope | null): { parsed: ParseResult; glides: boolean } {
  const decls = new Map(parsed.cells.map((c) => [c.name, c]));
  const diagnostics: Diagnostic[] = [];
  const error = (message: string, span: CellDecl['span']) => diagnostics.push({ severity: 'error', message, span });

  /** A style cell's point, or null (an error says why, where it is read). */
  const styleCell = (r: Ref): number[] | null => {
    const d = decls.get(r.name);
    if (!d) return null; // (an unknown cell: compile says so)
    const v = valuesOf(d);
    if (d.map?.kind !== 'style' || !v || v.length !== AXES.length) {
      error(`style=&${r.name}: a style is a map=style cell (&${r.name} map=style .3 .45 .55 .55), or a mix of them by weight`, r.span);
      return null;
    }
    return v;
  };
  /** A style as style= writes it: a cell's point, or a mix's weighted sum. */
  const pointOf = (p: StylePoint): number[] | null => {
    if (p.kind === 'cell') return styleCell(p.ref);
    const terms = p.terms.map((t) => ({ v: styleCell(t.ref), w: t.weight }));
    if (terms.some((t) => !t.v)) return null;
    return AXES.map((_, i) => terms.reduce((a, t) => a + t.w * t.v![i]!, 0));
  };
  /** Each cell's style= read: its ends, each within the axes' ranges. */
  const styles = new Map<string, { from: number[]; to: number[] | null; curve: Ref | null }>();
  for (const d of parsed.cells) {
    if (!d.style) continue;
    // (a set, decision 089 §7: each style read, none of them the cell's one value)
    if (d.style.set) {
      for (const m of d.style.set) pointOf(m.point);
      if (d.name === STYLE) error(`&${STYLE} style=( … | … ): the section's style is one point, not a set (a set says where a cell belongs: &${STYLE} style=&funk)`, d.style.span);
      continue;
    }
    const from = pointOf(d.style.from);
    const to = d.style.to ? pointOf(d.style.to) : null;
    if (!from || (d.style.to && !to)) continue;
    const outside = [from, ...(to ? [to] : [])].flatMap((p) => AXES.filter((a, i) => !(p[i]! >= a.range[0] - 1e-9 && p[i]! <= a.range[1] + 1e-9)));
    if (outside.length) {
      error(
        `&${d.name} style=: its style lies outside the axes on ${[...new Set(outside.map((a) => a.name))].join(', ')} (each ${AXES[0]!.range[0]} to ${AXES[0]!.range[1]}); a mix's weights sum its styles' points`,
        d.style.span,
      );
      continue;
    }
    const curve = d.style.curve ?? null;
    if (curve && !decls.has(curve.name)) continue; // (an unknown cell: compile says so)
    const line = curve ? decls.get(curve.name)!.braid : null;
    if (curve && !(line?.kind === 'list' && line.tokens.every((t) => t.atom.kind === 'note'))) {
      error(`style=a..b * &${curve.name}: a curve is a line of numbers from 0 to 1 (&${curve.name} ramp step=1m 0 .5 1)`, curve.span);
      continue;
    }
    styles.set(d.name, { from, to, curve });
  }

  // the cells made: one for each (cell, slot) a factor reads, shared by every factor that reads it
  const made = new Map<string, CellDecl>();
  let glides = false;
  let centred = false;
  // (a gate: play= with a braid of voices, as compiler/parts.ts reads one)
  const performed = parsed.cells.some((c) => typeof (c.params.play ?? c.params.trigger) === 'string' && c.braid.kind !== 'blank');
  const cellOf = (r: Ref): string | null => {
    if (!r.pick || r.pick.kind !== 'at' || !r.pick.abs) return null;
    const i = r.pick.i;
    const d = decls.get(r.name);
    const style = styles.get(r.name);
    let body: string | null = null;
    // a moving axis (sync=0..1 * &walk, #576): what reads it reads the cell that moves it, its numbers (0 to 1) laid within
    // the range, on that cell's own clock; through &style style=&mine as on &mine itself; a sum of cells (decision 079)
    // laid term by term; through a mix of styles, the mix's weighted sum, a still style a constant in it
    const axis = AXES[i]?.name;
    const movingOf = (name: string): ParamCells | undefined => {
      const sd = decls.get(name);
      return sd?.map?.kind === 'style' && axis ? sd.paramCells?.[axis] : undefined;
    };
    const written = d?.style;
    if (written?.set) {
      error(`&${r.name}[${AXES[i]?.name ?? i}]: a set has no one value: pick from one of its styles`, r.span);
      return null;
    }
    const named = written ? [written.from, ...(written.to ? [written.to] : [])].flatMap((p) => (p.kind === 'cell' ? [p.ref] : p.terms.map((t) => t.ref))) : [];
    const ownMoving = d?.map?.kind === 'style' ? movingOf(r.name) : undefined;
    if (!ownMoving && named.some((n) => movingOf(n.name)) && (written!.to || (written!.from.kind !== 'cell' && written!.from.kind !== 'mix'))) {
      error(`&${r.name}[${axis}]: a range of styles doesn't move with a moving one yet; name the moving style alone, style=&${named.find((n) => movingOf(n.name))!.name}`, r.span);
      return null;
    }
    /** A sum cell of laid terms by weight and a constant, made under `name` (decision 079): its cell's name. */
    const sumCell = (name: string, terms: readonly { cell: string; weight: number; shift: number }[], constant: number): string => {
      const at = r.span;
      const item = (cell: string, weight: number, shift: number) => ({
        e: {
          k: 'prod' as const,
          factors: [
            { k: 'ref' as const, ref: { name: cell, pick: null, shift, span: at } },
            { k: 'num' as const, value: weight, span: at },
          ],
          span: at,
        },
        sign: 1 as const,
      });
      const items = [...terms.map((t) => item(t.cell, t.weight, t.shift)), ...(constant !== 0 ? [{ e: { k: 'num' as const, value: constant, span: at }, sign: 1 as const }] : [])];
      const exprs = [{ k: 'sum' as const, items, span: at }];
      made.set(name, {
        ...(made.get(terms[0]!.cell) ?? decls.get(terms[0]!.cell))!,
        name,
        span: at,
        params: {},
        paramSpans: {},
        paramCells: undefined,
        paramClocks: undefined,
        map: null,
        step: null,
        label: null,
        about: undefined,
        style: undefined,
        braid: { kind: 'list', tokens: [{ atom: { kind: 'mix', exprs }, repeat: 1, subdivide: 1, elongate: 1, span: at }] },
      } as CellDecl);
      return name;
    };
    /** A moving cell laid within a..b, made under `name`: a line's numbers mapped, or a sum's terms each laid. */
    const laid = (cell: string, a: number, b: number, name: string, span: CellDecl['span']): string | null => {
      if (made.has(name)) return name;
      const sum = valueSumOf(cell, decls);
      // (a sum of numbers alone, a cell that is one number among them: one number, laid, decision 096)
      if (sum && !sum.terms.length) {
        const at = decls.get(cell)!.span;
        made.set(name, {
          ...decls.get(cell)!,
          name,
          span: at,
          params: {},
          paramSpans: {},
          paramCells: undefined,
          paramClocks: undefined,
          map: null,
          step: null,
          label: null,
          about: undefined,
          style: undefined,
          braid: { kind: 'list', tokens: [{ atom: { kind: 'note', value: a + (b - a) * share(sum.constant), alter: 0 }, repeat: 1, subdivide: 1, elongate: 1, span: at }] },
        } as CellDecl);
        return name;
      }
      if (sum) {
        const w = sum.terms.reduce((s, t) => s + t.weight, 0);
        const terms = sum.terms.map((t, k) => ({ cell: laid(t.cell, a, b, `${name}_${k}`, span), weight: t.weight, shift: t.shift }));
        if (terms.some((t) => t.cell === null)) return null;
        // (a + (b − a)·(Σ wₖvₖ + c) = Σ wₖ(a + (b − a)vₖ) + a(1 − Σ wₖ) + (b − a)c)
        return sumCell(name, terms as { cell: string; weight: number; shift: number }[], a * (1 - w) + (b - a) * sum.constant);
      }
      const written = decls.get(cell);
      if (!written) return null; // (an unknown cell: compile says so)
      // (a generated table, a noise or a wave, read as the numbers it plays, as its cell plays them: decision 109, #929)
      const g = written.braid;
      const f: CellDecl =
        g.kind === 'noise' || g.kind === 'wave' ? { ...written, braid: { kind: 'list', tokens: unitsOf(decls, written).map((u) => ({ ...u, span: g.span })) } } : written;
      if (f.braid.kind !== 'list') {
        error(`${axis}=… * &${f.name}: an axis moves by a line of numbers from 0 to 1, like &${f.name} step=1m*8 [0|.25|.5|.75|1], or a sum of them`, span);
        return null;
      }
      // (a cell it splices is laid as it is, so a spliced value moves the axis as a written one does: decision 097)
      const layRefs = (t: Token): Token | null => {
        const x = t.atom;
        if (x.kind === 'ref') {
          if (x.pick || x.slot || x.values || x.voicing || x.transpose) return t;
          const into = laid(x.name, a, b, `${name}_${x.name}`, span);
          return into === null ? null : { ...t, atom: { ...x, name: into } };
        }
        if (x.kind !== 'seq') return t;
        const layers = x.layers.map((l) => l.map(layRefs));
        return layers.some((l) => l.some((u) => u === null)) ? null : { ...t, atom: { ...x, layers: layers as Token[][] } };
      };
      const tokens = f.braid.tokens.map(layRefs);
      if (tokens.some((t) => t === null)) return null;
      made.set(name, between({ ...f, braid: { ...f.braid, tokens: tokens as Token[] } }, a, b, name, span));
      return name;
    };
    /** A style cell's moving axis laid within its range, made under `name`; null (an error says why) where it can't be. */
    const movingCell = (pc: ParamCells, name: string): string | null => {
      if (pc.factors.length !== 1 || pc.factors[0]!.pick) {
        error(`${axis}=… * &x: an axis moves by one cell, a line of numbers or a sum of them, &drift [&a * .5 + &b * .5] (decision 079)`, pc.span);
        return null;
      }
      const [a, b] = pc.range ?? AXES[i]!.range;
      return laid(pc.factors[0]!.name, a, b, name, pc.factors[0]!.span);
    };
    if (ownMoving) return movingCell(ownMoving, `λ${r.name}_${i}`);
    if (written?.from.kind === 'cell' && !written.to) {
      const m = movingOf(written.from.ref.name);
      if (m) return movingCell(m, `λ${written.from.ref.name}_${i}`);
    }
    if (written?.from.kind === 'mix' && !written.to && named.some((n) => movingOf(n.name))) {
      // (a mix of styles where one moves: Σ wⱼ·axisⱼ, a moving style's laid cell a term, a still one's value a constant)
      const name = `λ${r.name}_${i}`;
      if (made.has(name)) return name;
      const terms: { cell: string; weight: number; shift: number }[] = [];
      let constant = 0;
      for (const t of written.from.terms) {
        const m = movingOf(t.ref.name);
        if (m) {
          const c = movingCell(m, `λ${t.ref.name}_${i}`);
          if (c === null) return null;
          terms.push({ cell: c, weight: t.weight, shift: 0 });
        } else constant += t.weight * (valuesOf(decls.get(t.ref.name))?.[i] ?? 0);
      }
      return sumCell(name, terms, constant);
    }
    if (!d && r.name === STYLE) {
      // (the section's style, which no line writes: the centre, said once; the composer writes &style, never a fragment)
      body = text(CENTRE[i]!);
      // (said in a piece with performers, a score played, as a missing part is: not an instrument heard alone, compiler/parts.ts)
      if (!centred && performed)
        diagnostics.push({
          severity: 'info',
          message: `no line writes &${STYLE}: &${STYLE}[${AXES[i]!.name}] reads the centre of style space, ${text(CENTRE[i]!)} on each axis (a score names its style as the note &${STYLE} style=…, decision 063)`,
          span: r.span,
        });
      centred = true;
    } else if (style) {
      const a = style.from[i]!;
      const b = style.to ? style.to[i]! : a;
      if (style.to && !style.curve) glides = true;
      const curve = style.curve ? decls.get(style.curve.name) : undefined;
      if (curve && a !== b) {
        // (a curve written out: its values, 0 to 1, laid between the two ends, on its own clock)
        const name = `λ${r.name}_${i}`;
        if (!made.has(name)) made.set(name, between(curve, a, b, name, r.span));
        return name;
      }
      if (a === b || !scope) body = text(a);
      else if ('bars' in scope) {
        // (each step's start at its share of the scope: a bar k of n begins at a + (b − a)·k/n)
        const n = scope.bars * GLIDE_STEPS;
        body = `ramp step=1m*${GLIDE_STEPS} ${Array.from({ length: n }, (_, k) => text(a + ((b - a) * k) / n)).join(' ')}`;
      } else body = `ramp step=${text(1 / scope.seconds)}hz ${text(a)} ${text(b)}`;
    } else if (d && (d.map?.kind === 'style' || d.map?.kind === 'adsr')) {
      const v = valuesOf(d)?.[i];
      if (v !== undefined) body = text(v);
    }
    if (body === null) return null;
    const name = `λ${r.name}_${i}`;
    if (!made.has(name)) {
      const holder = parse(`&styleRead lpf=0..1 * &(${body})`).cells.find((c) => c.name !== 'styleRead');
      if (holder) made.set(name, { ...holder, name, span: r.span });
    }
    return made.has(name) ? name : null;
  };

  // (each cell made for a slot read, and the slot it reads: the graph draws the style into it)
  const slotReads = new Map<string, NonNullable<CellDecl['readsSlot']>>();
  let changed = false;
  /** A term of a sum that reads a slot of a style (`&funk[bite] + &dsect`) as the cell made for that read (an offset on one axis). */
  const reslotted = (e: Expr, d: CellDecl): Expr => {
    if (e.k === 'sum') {
      const items = e.items.map((it) => {
        const x = reslotted(it.e, d);
        return x === it.e ? it : { ...it, e: x };
      });
      return items.every((it, k) => it === e.items[k]) ? e : { ...e, items };
    }
    if (e.k === 'prod') {
      const factors = e.factors.map((f) => reslotted(f, d));
      return factors.every((f, k) => f === e.factors[k]) ? e : { ...e, factors };
    }
    if (e.k !== 'ref' || e.ref.pick?.kind !== 'at' || !e.ref.pick.abs) return e;
    const target = decls.get(e.ref.name);
    if (!target || (target.map?.kind !== 'style' && !target.style)) return e;
    const name = cellOf(e.ref);
    if (!name) return e;
    slotReads.set(name, { cell: e.ref.name, slot: e.ref.pick.i, ...(e.ref.slot ? { named: e.ref.slot } : {}) });
    return { ...e, ref: { ...e.ref, name, pick: null, slot: undefined } };
  };
  // (a sum of values that reads an axis: a mix's term, `&bite [&funk[bite] + &dsong + &dsect]`; read first, so every cell
  // that lays a sum sees the cell made for each slot it reads)
  const reslottedCells = new Map<string, CellDecl>();
  for (const d of parsed.cells) {
    if (d.braid.kind !== 'list' || !d.braid.tokens.some((t) => t.atom.kind === 'mix')) continue;
    let touched = false;
    const tokens = d.braid.tokens.map((t) => {
      const atom = t.atom;
      if (atom.kind !== 'mix') return t;
      const exprs = atom.exprs.map((e) => reslotted(e, d));
      if (exprs.every((e, k) => e === atom.exprs[k])) return t;
      touched = true;
      return { ...t, atom: { ...atom, exprs } };
    });
    if (!touched) continue;
    const next = { ...d, braid: { ...d.braid, tokens } };
    reslottedCells.set(d.name, next);
    decls.set(d.name, next);
  }
  const cells = parsed.cells.map((d0) => {
    const d = reslottedCells.get(d0.name) ?? d0;
    if (d !== d0) changed = true;
    if (!d.paramCells) return d;
    let paramCells: Record<string, NonNullable<CellDecl['paramCells']>[string]> | null = null;
    for (const [key, pc] of Object.entries(d.paramCells)) {
      const factors = pc.factors.map((f) => {
        const name = cellOf(f);
        if (name && f.pick?.kind === 'at') slotReads.set(name, { cell: f.name, slot: f.pick.i, ...(f.slot ? { named: f.slot } : {}) });
        return name ? { name, pick: null, shift: 0, span: f.span } : f;
      });
      if (factors.some((f, k) => f !== pc.factors[k])) (paramCells ??= { ...d.paramCells })[key] = { ...pc, factors };
    }
    if (!paramCells) return d;
    changed = true;
    return { ...d, paramCells };
  });
  if (!changed && !diagnostics.length) return { parsed, glides };
  return {
    parsed: {
      ...parsed,
      cells: [...cells, ...[...made].map(([name, d]) => (slotReads.has(name) ? { ...d, readsSlot: slotReads.get(name) } : d))],
      diagnostics: [...parsed.diagnostics, ...diagnostics],
    },
    glides,
  };
}
