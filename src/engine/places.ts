/**
 * Places (decision 149): a mix is a place. What plays into it is summed there once, what its line writes acts on that sum,
 * and whatever names the mix hears the result. A voice, a tape's head, a resonator, a live input and a mix are all sources;
 * a card, a filter, a tape (`write=`), a resonator (`excite=`) and a compressor's key are all readers, and take any of them.
 *
 * What a line does to a sum is mostly what it would do to each sound in it (a filter is linear), so it is done there, each
 * sound on its own way (`Output.through`); where it isn't (`isPlace`), the sounds meet first. The compiler says which places
 * each sound comes through and at what level (`Output.places`, `Ring.places`: `compiler/bindings.ts`); this module says what
 * reads them, for the renderer (`render.ts`) and for S1 (`sameness.ts`).
 */
import { filterModel } from './attributes';
import { flows } from './flows';
import { cellId } from './ids';
import { COUPLING, isBody } from './resonator';
import type { AudioTape, CompileResult, MixLevels, Output, ResolvedCell, Ring } from './program';

const num = (c: ResolvedCell, k: string): number | null => (typeof c.params[k] === 'number' ? c.params[k] : null);

/** Does a mix's line do to its sum what it doesn't do to each of its sounds alone: grit, a ladder, a compressor? */
export function isPlace(c: ResolvedCell): boolean {
  const crush = num(c, 'crush');
  const moves = (k: string) => !!c.paramCells[k];
  const ladder = filterModel(c.params.ftype) === 'ladder' && (num(c, 'lpf') !== null || moves('lpf'));
  return (
    !!c.mix &&
    ((num(c, 'distort') ?? 0) > 0 || (crush !== null && crush >= 1 && crush < 16) || num(c, 'compressor') !== null || ladder || ['distort', 'crush', 'compressor'].some(moves))
  );
}

/** What reads sound by a cell's name, with what is switched off left out. */
export interface Readers {
  /** The sound tapes threaded (an off tape records nothing and its heads give nothing), each recording its `source`. */
  readonly tapes: readonly AudioTape[];
  readonly bodies: readonly string[];
  /** The mix that drives each resonator (`excite=`). */
  readonly excites: ReadonlyMap<string, string>;
  /** The pairs coupled (`couple=`, at `coupling=`). */
  readonly couples: readonly { readonly a: string; readonly b: string; readonly k: number }[];
  /** The mix each mix's or head's compressor listens to (`compressorkey=`). */
  readonly keys: ReadonlyMap<string, string>;
  /** The mixes read: by a tape, a resonator or a compressor. */
  readonly mixes: ReadonlySet<string>;
}

export function readersOf(result: CompileResult, muted: ReadonlySet<string>): Readers {
  const on = (...names: string[]) => names.every((n) => !muted.has(cellId(n)));
  const cells = [...result.cells.values()].filter((c) => on(c.name));
  const bodies = cells.filter((c) => isBody(c));
  const tapes = result.tapes.filter((t) => on(t.name, t.source));
  const named = (cs: readonly ResolvedCell[], key: string) =>
    new Map(cs.flatMap((c) => (typeof c.params[key] === 'string' && on(c.params[key]) ? [[c.name, c.params[key]] as const] : [])));
  const [excites, keys] = [named(bodies, 'excite'), named(cells, 'compressorkey')];
  const couples = bodies.flatMap((c) => {
    const o = result.cells.get(String(c.params.couple));
    return typeof c.params.couple === 'string' && isBody(o) && on(o!.name) ? [{ a: c.name, b: o!.name, k: Math.min(0.2, Math.max(0, num(c, 'coupling') ?? COUPLING)) }] : [];
  });
  return { tapes, bodies: bodies.map((c) => c.name), excites, couples, keys, mixes: new Set([...tapes.map((t) => t.source), ...excites.values(), ...keys.values()]) };
}

/** The mixes a sound is read in, each at its level there, from the source (`after` 0) or from a place it came through. */
export const readIn = (x: Pick<Output | Ring, 'mixes'>, readers: Pick<Readers, 'mixes'>): MixLevels => (x.mixes ?? []).filter((m) => m.read && readers.mixes.has(m.mix));

/** Sound that comes back to where it came from through no tape, each once: the line that closes it, what it says there, and the way round. */
export function loopsOfSound(cells: ReadonlyMap<string, ResolvedCell>): { readonly cell: string; readonly key: 'excite' | 'compressorkey'; readonly way: readonly string[] }[] {
  // (every way sound goes but on and off a tape, and between bodies coupled, each a moment behind the other)
  const { from: next } = flows({ cells, tapes: [] });
  const out: { cell: string; key: 'excite' | 'compressorkey'; way: string[] }[] = [];
  for (const c of cells.values())
    for (const key of ['excite', 'compressorkey'] as const) {
      const start = c.params[key];
      if (typeof start !== 'string') continue;
      // (the shortest way from what the line reads back to it)
      const back = new Map<string, string>([[c.name, start]]);
      const queue = [c.name];
      for (let n = queue.shift(); n !== undefined && !back.has(start); n = queue.shift())
        for (const { to, kind } of next.get(n) ?? []) if (kind !== 'couple' && !back.has(to)) (back.set(to, n), queue.push(to));
      if (!back.has(start)) continue;
      const way = [start];
      for (let n = back.get(start)!; n !== c.name; n = back.get(n)!) way.unshift(n);
      if (!out.some((x) => way.includes(x.cell) && x.way.includes(c.name))) out.push({ cell: c.name, key, way: [c.name, ...way] });
    }
  return out;
}
