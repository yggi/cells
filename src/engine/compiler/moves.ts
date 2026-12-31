/**
 * The numbers of a declaration that cells move (decision 151): a parameter, a swing's share, a bend's depth, a rate. Each is
 * one thing, a range or none and the cells that move it, so one walk finds them, one check says what may move them
 * (`checkMoves`), and one reading gives the value held where there is no time, each cell's first (decision 130).
 */
import { TIME_PARAMS, TIME_SLOTS } from '../attributes';
import type { CellDecl, ParamCells } from '../ast';
import { perSecond } from '../parser/units';
import { SLOTS } from '../style';
import { leaves } from '../subseq';
import { valueSumOf } from '../valuesum';

type Decls = ReadonlyMap<string, CellDecl>;

/** A number cells move, and the place it is written at, as a message names it (`lpf=`, `swing=8n:`). */
export interface Moved {
  readonly at: string;
  readonly by: ParamCells;
}

/** The declaration with every number cells move read again by `f`; the declaration itself where none changes. */
export function mapMoves(d: CellDecl, f: (by: ParamCells, key: string) => ParamCells): CellDecl {
  const params = Object.entries(d.paramCells ?? {}).map(([k, pc]) => [k, f(pc, k)] as const);
  const rate = d.step?.kind === 'rate' ? d.step.moves : undefined;
  return {
    ...d,
    ...(d.paramCells && params.some(([k, pc]) => pc !== d.paramCells![k]) ? { paramCells: Object.fromEntries(params) } : {}),
    ...(d.swingMoves ? { swingMoves: { ...d.swingMoves, ...f(d.swingMoves, 'swing') } } : {}),
    ...(d.bend?.depthMoves ? { bend: { ...d.bend, depthMoves: f(d.bend.depthMoves, 'bend') } } : {}),
    ...(d.step?.kind === 'rate' && rate ? { step: { ...d.step, moves: { ...rate, ...f(rate, 'step') } } } : {}),
  };
}

/** Every number of a declaration cells move. */
export function movesOf(d: CellDecl): Moved[] {
  const out: Moved[] = d.pitch ? [{ at: 'pitch=', by: { range: null, factors: [d.pitch], span: d.pitch.span } }] : [];
  mapMoves(d, (by, key) => {
    const at =
      by === d.swingMoves
        ? `swing=${d.swingMoves.level}:`
        : by === d.bend?.depthMoves
          ? `bend=${d.bend.level}:&${d.bend.table.name}:`
          : key === 'step'
            ? d.step!.whole
              ? 'loop='
              : 'step='
            : `${key}=`;
    out.push({ at, by });
    return by;
  });
  return out;
}

/**
 * The values a cell holds, as its text gives them: a line's, those a line reads from its table, a sum's own at the start;
 * none where the text doesn't say (a wave, a noise, an envelope).
 */
export function valuesOf(decls: Decls, name: string, seen: ReadonlySet<string> = new Set()): number[] {
  const d = decls.get(name);
  if (!d || seen.has(name) || d.map?.kind === 'adsr') return [];
  const inner = new Set([...seen, name]);
  const sum = valueSumOf(name, decls);
  if (sum) {
    const total = sum.terms.reduce((s, t) => s + t.weight * t.factors.reduce((p, f) => p * (valuesOf(decls, f.cell, inner)[0] ?? NaN), 1), sum.constant);
    return Number.isNaN(total) || sum.terms.some((t) => t.gates) ? [] : [total];
  }
  if (d.braid.kind !== 'list') return [];
  const written = d.braid.tokens
    .flatMap((t) => leaves(t.atom))
    .flatMap((a) => (a.kind === 'note' ? [a.value + a.alter] : a.kind === 'chord' ? a.notes : a.kind === 'ref' ? valuesOf(decls, a.name, inner) : []));
  const table = d.over ? valuesOf(decls, d.over.name, inner) : null;
  const read = table ? written.flatMap((v) => table[v] ?? []) : written;
  return d.map?.kind === 'db' ? read.map((v) => 10 ** (v / 20)) : read;
}

/**
 * A length given by a cell alone that holds no values (decision 154), a rate (`decay=&tempo`) or a meter (`glide=&bar`), is
 * that cell's step: its time, as `delaytime=&bar` is. A cell that holds values is those (decision 151).
 */
export function timesOf(decls: Map<string, CellDecl>): void {
  const timed = (name: string) => {
    const b = decls.get(name)?.braid;
    return !!b && !!decls.get(name)!.step && (b.kind === 'blank' || b.kind === 'scan' || (b.kind === 'list' && b.perBeat !== undefined));
  };
  for (const [name, d] of decls) {
    const lengths = Object.entries(d.paramCells ?? {}).filter(([k, pc]) => {
      const f = pc.factors[0];
      return (TIME_PARAMS.has(k) || (d.map?.kind === 'adsr' && TIME_SLOTS.has(k))) && !pc.range && f && !f.shift && !f.pick && timed(f.name);
    });
    if (!lengths.length) continue;
    const times = lengths.map(([k, pc]) => [k, { kind: 'driven' as const, driver: pc.factors[0]!, cycle: false, whole: false, ratio: 1, chain: [], span: pc.span }] as const);
    decls.set(name, {
      ...d,
      paramCells: Object.fromEntries(Object.entries(d.paramCells!).filter(([k]) => !lengths.some(([l]) => l === k))),
      paramClocks: { ...d.paramClocks, ...Object.fromEntries(times) },
    });
  }
}

/** The value a moved number holds where there is no time: its range at the product of its cells' first values, or that product; null where a cell has none. */
export function startOf(decls: Decls, { range, factors }: ParamCells): number | null {
  const share = factors.reduce((p, f) => p * (valuesOf(decls, f.name)[0] ?? NaN), 1);
  return Number.isNaN(share) ? null : range ? range[0] + (range[1] - range[0]) * share : share;
}

/** What a place can hold, and how a message says it; none where any number stands. */
export function holdsAt(d: CellDecl, at: string): { ok: (v: number) => boolean; say: string } | null {
  const key = at.slice(0, at.indexOf('='));
  const slot = d.map?.kind === 'adsr' && SLOTS.adsr!.includes(key);
  if (key === 'legato') return { ok: (v) => v > 0, say: `a share of each note's held length is above 0 (.5 staccato, 1 as written, 1.5 into the next)` };
  if (key === 'swing') return { ok: (v) => v >= 0 && v <= 1, say: 'a share is 0 to 1' };
  if (slot && key === 'sustain') return { ok: (v) => v >= 0 && v <= 1, say: 'a sustain is a level, 0 to 1' };
  if (slot) return { ok: (v) => v >= 0, say: `${key === 'attack' ? 'an' : 'a'} ${key} is seconds, 0 or more` };
  return null;
}

/** The meters' swings, the bends' depths and the rates cells move, each holding its value at the start where there is no time (a drawing, a delay as a note value). */
export function heldMoves(decls: Map<string, CellDecl>): void {
  for (const [name, d] of decls) {
    const { swingMoves, bend, step } = d;
    const held = (by: ParamCells | undefined) => (by ? startOf(decls, by) : null);
    const [swing, depth, rate] = [held(swingMoves), held(bend?.depthMoves), held(step?.kind === 'rate' ? step.moves : undefined)];
    if (swing === null && depth === null && rate === null) continue;
    decls.set(name, {
      ...d,
      ...(swing !== null && swing >= 0 && swing <= 1
        ? { params: { ...d.params, swing }, swing: (d.swing ?? []).map((l) => (l.level === swingMoves!.level ? { ...l, share: swing } : l)) }
        : {}),
      ...(depth !== null ? { bend: { ...bend!, depth } } : {}),
      ...(rate !== null && rate > 0 && step?.kind === 'rate' ? { step: { ...step, perSecond: perSecond(rate, step.moves!.unit) } } : {}),
    });
  }
}
