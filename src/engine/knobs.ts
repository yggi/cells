/**
 * What a knob reaches (decisions 123, 156): a cell of one number, worked through the cells that read it and nothing else, a sum with a
 * depth and an offset (`[&cut * .5 + .2]`), another such cell (`&x &cut`), a curve (`map=&curve`), to the number a parameter
 * is multiplied by. A cell that a moving line goes into too is none of these: what it holds isn't the knobs' alone.
 */
import type { Atom, Expr } from './ast';
import type { CompileResult, ResolvedCell } from './program';
import { knobNumber } from './series';
import { leaves } from './subseq';
import { holdsGate } from './valuesum';

/**
 * A table read as a curve (`map=&curve` on a value, decision 156): a share from 0 to 1 across its entries, the first at 0,
 * the last at 1, straight between two. Null where the cell is no table of numbers.
 */
export function curveOf(result: CompileResult, table: string): readonly number[] | null {
  const c = result.cells.get(table);
  if (!c?.units.length) return null;
  const out: number[] = [];
  for (const { atom, repeat } of c.units) {
    if (atom.kind !== 'note') return null;
    for (let k = 0; k < repeat; k++) out.push(atom.value + atom.alter);
  }
  return out;
}

/** A curve's value at a share. */
export function along(curve: readonly number[], x: number): number {
  const at = Math.min(1, Math.max(0, x)) * (curve.length - 1);
  const i = Math.min(curve.length - 1, Math.floor(at));
  const a = curve[i]!;
  return i === curve.length - 1 || at === i ? a : a + (curve[i + 1]! - a) * (at - i);
}

/** What a cell holds once mapped, decibels or a curve: a level, 0 or more, unless what reads it takes a sign. */
const mapped = (result: CompileResult, c: ResolvedCell, x: number, signed: boolean): number | null => {
  if (c.map?.kind === 'table') {
    const curve = curveOf(result, c.map.table);
    return curve && along(curve, x);
  }
  if (c.map && c.map.kind !== 'amp' && c.map.kind !== 'db') return null;
  return c.map?.kind === 'db' ? 10 ** (x / 20) : signed ? x : Math.max(0, x);
};

/** What a cell holds with each knob at `value`, or null where it isn't numbers and knobs alone. `share`: a sum is held to 0…1, as a range reads one. */
export function heldWith(result: CompileResult, name: string, value: (knob: string) => number, { signed = false, share = false } = {}, depth = 0): number | null {
  const c = result.cells.get(name);
  if (!c || depth > 16 || c.voice || c.over || c.rate !== 0 || c.units.length !== 1) return null;
  const inner = (n: string) => heldWith(result, n, value, { signed: true }, depth + 1);
  const atom = c.units[0]!.atom;
  const own = knobNumber(result, name);
  let x: number | null = null;
  if (own !== null) x = value(name);
  else if (atom.kind === 'ref' && !atom.pick && !atom.shift) x = inner(atom.name);
  else if (atom.kind === 'mix' && c.sum && atom.exprs.length === 1) {
    x = worked(atom.exprs[0]!, inner);
    if (x !== null && share && !c.map) return Math.min(1, Math.max(0, x));
  }
  return x === null ? null : mapped(result, c, x, signed);
}

/** An expression of numbers and the cells `inner` gives a number, worked out. */
function worked(e: Expr, inner: (name: string) => number | null): number | null {
  const all = (xs: readonly Expr[], f: (ys: number[]) => number) => {
    const ys = xs.map((x) => worked(x, inner));
    return ys.some((y) => y === null) ? null : f(ys as number[]);
  };
  if (e.k === 'num') return e.value;
  if (e.k === 'ref') return e.ref.pick || e.ref.shift || e.ref.slot || e.level !== undefined ? null : inner(e.ref.name);
  if (e.k === 'sum')
    return all(
      e.items.map((it) => it.e),
      (ys) => ys.reduce((a, y, i) => a + e.items[i]!.sign * y, 0),
    );
  if (e.k === 'prod') return all(e.factors, (ys) => ys.reduce((a, y) => a * y, 1));
  return all([e.a, e.b], ([a, b]) => (holdsGate(a!, e.op, b!) ? 1 : 0));
}

/** The cells an atom names, in a mix's sums and products. */
export function cellsIn(atom: Atom): string[] {
  const named = (e: Expr): string[] =>
    e.k === 'num' ? [] : e.k === 'ref' ? [e.ref.name] : (e.k === 'sum' ? e.items.map((it) => it.e) : e.k === 'prod' ? e.factors : [e.a, e.b]).flatMap(named);
  return leaves(atom).flatMap((a) => (a.kind === 'ref' ? [a.name] : a.kind === 'mix' ? a.exprs.flatMap(named) : []));
}

/** The knobs a cell is worked out from, through the cells it reads: itself, where it is one. */
export function knobsIn(result: CompileResult, name: string, depth = 0): string[] {
  const c = result.cells.get(name);
  if (!c || depth > 16) return [];
  if (knobNumber(result, name) !== null) return [name];
  const reads = c.units.flatMap(({ atom }) => (atom.kind === 'ref' || c.sum ? cellsIn(atom) : []));
  return [...new Set(reads.flatMap((n) => knobsIn(result, n, depth + 1)))];
}

/** A cell with the knobs at the numbers written. */
export const asWritten = (result: CompileResult, name: string, how: { readonly signed?: boolean; readonly share?: boolean } = {}): number | null =>
  heldWith(result, name, (k) => knobNumber(result, k)!, how);

/** An envelope's times and its sustain that knobs alone move (decision 156): each slot, its range and its cells. */
export function knobbedSlots(
  result: CompileResult,
  envelope: string,
): { readonly slot: string; readonly range: readonly [number, number] | null; readonly factors: readonly string[] }[] {
  const c = result.cells.get(envelope);
  if (c?.map?.kind !== 'adsr') return [];
  return Object.entries(c.paramCells ?? {}).flatMap(([slot, { range, factors, length }]) =>
    !length && factors.length && factors.every((f) => asWritten(result, f) !== null) && factors.some((f) => knobsIn(result, f).length) ? [{ slot, range, factors }] : [],
  );
}

/** A moved number at what its factors hold: their product, laid on its range. */
export const laidAt = (range: readonly [number, number] | null, factors: readonly number[]): number => {
  const x = factors.reduce((a, f) => a * f, 1);
  return range ? range[0] + (range[1] - range[0]) * x : x;
};
