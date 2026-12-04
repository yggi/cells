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
export type Pad = {
    readonly kind: 'edge';
} | {
    readonly kind: 'rest';
    readonly value: number;
} | {
    readonly kind: 'error';
};
export type Beyond = Tile | Pad;
export declare const circle: Tile;
/**
 * A braid's extent: values are **steps** (each value lasts until the next, the last one until n) or
 * **posts** (each value is a point; the braid ends at its last post, n − 1). It decides where a mirror
 * reflects: steps `0 1 2` mirror to `0 1 2 2 1 0` (one reflection of time at n, the last step held
 * across it), posts to `0 1 2 1 0` (the reflection at the last post). A circle's period is n either way.
 */
export type Extent = 'steps' | 'posts';
/** The extent a reading implies: a held value is a step, a ramped or smoothed one a post. */
export declare const extentOf: (between: Between) => Extent;
/** Where integer index k lands under a tile: the braid's index, and how many laps the value moves. */
export declare function place(n: number, k: number, tile: Tile, extent?: Extent): {
    index: number;
    lap: number;
};
/** A value moved `lap` laps by `x ↦ scale·x + span`, in closed form (a negative lap runs it backwards). */
export declare function moved(x: number, lap: number, scale?: number, span?: number): number;
/** The value at integer index k: inside the braid, its value; beyond it, the beyond rule's. Undefined only under `error`. */
export declare function at(braid: readonly number[], k: number, beyond?: Beyond, extent?: Extent): number | undefined;
/** A tile's period in indices once it restarts (`every` laps), or Infinity if it never does. */
export declare function period(n: number, tile: Tile, extent?: Extent): number;
/**
 * The value at position t (an index, or a time in steps): the beyond rule places the two neighbours,
 * the between rule fills the gap. A restart (`every`) reduces t first, so the step before it still
 * ramps toward the lap it would have reached: a saw is the phase, `0` ramped under `span: 1, every: 1`.
 */
export declare function value(braid: readonly number[], t: number, between?: Between, beyond?: Beyond): number | undefined;
/**
 * The inverse lookup (a tap): the position t at which a rising braid, ramped and climbing by `span`
 * each lap, reaches y. Defined when the braid rises strictly and its last value sits below the next
 * lap's first (`braid[n−1] < braid[0] + span`): a meter of positive beats, a helix of positive intervals.
 */
export declare function inverse(braid: readonly number[], y: number, span: number): number;
