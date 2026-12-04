/**
 * The lap: what a braid of n values gives at any index or time (#1029, docs/notes/1029-lap-engine.md).
 *
 * One function, `value`, with two rules as data:
 * - **between** (the inner phase): what lies between two neighbours, `hold`, `ramp` or `smooth`;
 * - **beyond** (the outer phase): what lies outside the braid, which is also what lies between its
 *   last value and its first: a **tile** (the braid repeated under a lap map) or a **pad** (`edge`,
 *   `rest`, `error`).
 *
 * A tile's lap map acts on both sides of a lookup, as a pair: on the index (an offset where lap 0
 * starts, a turn per lap, a reflection every other lap: the braid's dihedral symmetries) and on the
 * value (`x ↦ scale·x + span`: circle, helix, inversion, a decay). A pad is the lap map whose value
 * side is constant, so its index side doesn't matter. The seam is never written: `value` reads the
 * far neighbour through the same beyond rule, so a ramp's last step ramps to the next lap's first.
 *
 * Nothing reads this module yet; the engine's paths move onto it one at a time (#1029's rungs).
 */

/** The inner phase: what lies between v[k] and v[k+1]. */
export type Between = 'hold' | 'ramp' | 'smooth';

/** A tile: the braid repeated, each lap moved by the lap map. Every field defaults to the circle's. */
export interface Tile {
  readonly kind: 'tile';
  /** Where lap 0 starts in the braid (today's `shift=`). */
  readonly shift?: number;
  /** How far each lap turns the index (today's `stride=`). */
  readonly stride?: number;
  /** Every other lap reads the braid backwards (`mirror`), reflected at the end of the braid's extent. */
  readonly mirror?: boolean;
  /** Each lap moves a value by `x ↦ scale·x + span`: 1, 0 is the circle; 1, s the helix; −1, 2c an inversion about c. */
  readonly scale?: number;
  readonly span?: number;
  /** Laps are counted modulo this: a restart every `every` laps (`%`). */
  readonly every?: number;
}

/** A pad: past the braid, its edge value, a rest (the neutral value), or no value at all. */
export type Pad = { readonly kind: 'edge' } | { readonly kind: 'rest'; readonly value: number } | { readonly kind: 'error' };

export type Beyond = Tile | Pad;

export const circle: Tile = { kind: 'tile' };

/**
 * A braid's extent: values are **steps** (each value lasts until the next, the last one until n) or
 * **posts** (each value is a point; the braid ends at its last post, n − 1). It decides where a mirror
 * reflects: steps `0 1 2` mirror to `0 1 2 2 1 0` (one reflection of time at n, the last step held
 * across it), posts to `0 1 2 1 0` (the reflection at the last post). A circle's period is n either way.
 */
export type Extent = 'steps' | 'posts';

/** The extent a reading implies: a held value is a step, a ramped or smoothed one a post. */
export const extentOf = (between: Between): Extent => (between === 'hold' ? 'steps' : 'posts');

const mod = (a: number, n: number) => ((a % n) + n) % n;

/** Where integer index k lands under a tile: the braid's index, and how many laps the value moves. */
export function place(n: number, k: number, tile: Tile, extent: Extent = 'steps'): { index: number; lap: number } {
  if (n <= 0) throw new RangeError('an empty braid has no places');
  const { shift = 0, stride = 0, mirror = false } = tile;
  if (mirror) {
    // The braid's lap: n steps, or n − 1 intervals between posts; out and back is two of them.
    const len = extent === 'steps' ? n : n - 1;
    if (len === 0) return { index: 0, lap: Math.floor(k) };
    const j = k + shift;
    const lap = Math.floor(j / len);
    const r = mod(j, 2 * len);
    const index = extent === 'steps' ? (r < n ? r : 2 * n - 1 - r) : r <= len ? r : 2 * len - r;
    return { index, lap };
  }
  const lap0 = Math.floor(k / n);
  // A turn moves the index; an index that passes the braid's end is a lap further on (it climbs).
  const j = k - lap0 * n + shift + lap0 * stride;
  return { index: mod(j, n), lap: lap0 + Math.floor(j / n) };
}

/** A value moved `lap` laps by `x ↦ scale·x + span`, in closed form (a negative lap runs it backwards). */
export function moved(x: number, lap: number, scale = 1, span = 0): number {
  if (lap === 0) return x;
  if (scale === 1) return x + lap * span;
  if (scale === 0) return lap > 0 ? span : NaN; // a constant map has no way back
  const p = scale ** lap;
  return p * x + (span * (p - 1)) / (scale - 1);
}

/** The value at integer index k: inside the braid, its value; beyond it, the beyond rule's. Undefined only under `error`. */
export function at(braid: readonly number[], k: number, beyond: Beyond = circle, extent: Extent = 'steps'): number | undefined {
  const n = braid.length;
  if (beyond.kind !== 'tile') {
    if (k >= 0 && k < n) return braid[k];
    if (beyond.kind === 'edge') return braid[k < 0 ? 0 : n - 1];
    if (beyond.kind === 'rest') return beyond.value;
    return undefined;
  }
  const kk = beyond.every ? mod(k, period(n, beyond, extent)) : k;
  return lookup(braid, kk, beyond, extent);
}

function lookup(braid: readonly number[], k: number, tile: Tile, extent: Extent): number {
  const { index, lap } = place(braid.length, k, tile, extent);
  return moved(braid[index], lap, tile.scale, tile.span);
}

/** A tile's period in indices once it restarts (`every` laps), or Infinity if it never does. */
export function period(n: number, tile: Tile, extent: Extent = 'steps'): number {
  if (!tile.every) return Infinity;
  const len = tile.mirror && extent === 'posts' ? n - 1 : n;
  return tile.every * len;
}

const eased = (f: number) => (1 - Math.cos(Math.PI * f)) / 2;

/**
 * The value at position t (an index, or a time in steps): the beyond rule places the two neighbours,
 * the between rule fills the gap. A restart (`every`) reduces t first, so the step before it still
 * ramps toward the lap it would have reached: a saw is the phase, `0` ramped under `span: 1, every: 1`.
 */
export function value(braid: readonly number[], t: number, between: Between = 'hold', beyond: Beyond = circle): number | undefined {
  const extent = extentOf(between);
  const tt = beyond.kind === 'tile' && beyond.every ? mod(t, period(braid.length, beyond, extent)) : t;
  const k = Math.floor(tt);
  const f = tt - k;
  const near = beyond.kind === 'tile' ? lookup(braid, k, beyond, extent) : at(braid, k, beyond, extent);
  if (between === 'hold' || f === 0 || near === undefined) return near;
  const far = beyond.kind === 'tile' ? lookup(braid, k + 1, beyond, extent) : at(braid, k + 1, beyond, extent);
  if (far === undefined) return undefined;
  return near + (far - near) * (between === 'ramp' ? f : eased(f));
}

/**
 * The inverse lookup (a tap): the position t at which a rising braid, ramped and climbing by `span`
 * each lap, reaches y. Defined when the braid rises strictly and its last value sits below the next
 * lap's first (`braid[n−1] < braid[0] + span`): a meter of positive beats, a helix of positive intervals.
 */
export function inverse(braid: readonly number[], y: number, span: number): number {
  const n = braid.length;
  const ok = span > 0 && braid.every((v, i) => (i + 1 < n ? v < braid[i + 1] : v < braid[0] + span));
  if (!ok) throw new RangeError('only a braid rising through its laps has an inverse');
  const lap = Math.floor((y - braid[0]) / span);
  const r = y - lap * span;
  let k = n - 1;
  while (k > 0 && braid[k] > r) k--;
  const next = k + 1 < n ? braid[k + 1] : braid[0] + span;
  return lap * n + k + (r - braid[k]) / (next - braid[k]);
}
