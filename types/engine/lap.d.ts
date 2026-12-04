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
/**
 * A pad: past the braid, its edge value, a rest (the neutral value), or no value at all. With `every`, it starts again
 * every `every` laps (a one-shot retriggered: today's `ramp loop=`, each lap ramping through its values and holding the last).
 */
export type Pad = {
    readonly kind: 'edge';
    readonly every?: number;
} | {
    readonly kind: 'rest';
    readonly value: number;
    readonly every?: number;
} | {
    readonly kind: 'error';
    readonly every?: number;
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
/** The period in indices once the beyond rule restarts (`every` laps), or Infinity if it never does. */
export declare function period(n: number, beyond: Beyond, extent?: Extent): number;
/**
 * The value at position t (an index, or a time in steps): the beyond rule places the two neighbours,
 * the between rule fills the gap. A restart (`every`) reduces t first, so the step before it still
 * ramps toward the lap it would have reached: a saw is the phase, `0` ramped under `span: 1, every: 1`.
 */
export declare function value(braid: readonly number[], t: number, between?: Between, beyond?: Beyond): number | undefined;
/**
 * The inverse lookup (a tap): the position t at which a braid that never falls, ramped and climbing by `span` each lap,
 * reaches y. Defined when the braid doesn't fall and its last value sits at most at the next lap's first
 * (`braid[n−1] ≤ braid[0] + span`, `span > 0`): a meter of beats, a helix of intervals. Where steps have no width, y lands
 * on the last of them.
 */
export declare function inverse(braid: readonly number[], y: number, span: number): number;
/** The inverse lookup in parts: the lap, the step and how far into it (`inverse` adds them up). */
export declare function locate(braid: readonly number[], y: number, span: number): {
    lap: number;
    k: number;
    f: number;
};
/**
 * Re-timing: a place read up through one braid and down through another, both climbing by `span` each lap: where a
 * written place is played under a swing (`from` the written knots, `to` the swung ones), and back with the two swapped.
 * It is `value(to, inverse(from, y), 'ramp', helix by span)`, the step and its fraction kept apart so nothing is rounded
 * on the way.
 */
export declare function retime(from: readonly number[], to: readonly number[], y: number, span: number): number;
/**
 * A braid that changes from lap to lap (a bend whose depth moves, a swing moved by cells): lap L's step i is
 * `entry(L, i)`, n steps a lap, climbing by `span`, ramped between; the step that ends a lap ramps to the next lap's first.
 */
export declare function valueAcross(entry: (lap: number, i: number) => number, n: number, t: number, span: number): number;
/**
 * A tower: a braid of widths, nested. A number is a leaf of that width; a list is a level whose children follow one
 * another. `[[1, 1, 1], [1, 1], [1, 1]]` is a bar of seven pulses grouped 3+2+2; `[2, 2, 1, 2, 2, 2, 1]` is the major
 * scale in semitones; `uniform(24, 60, 60)` is a day in seconds.
 */
export type Tower = number | readonly Tower[];
/** A tower of equal places: `uniform(24, 60, 60)`, every leaf of width 1. */
export declare const uniform: (...radices: number[]) => Tower;
/** A tower's width: its leaf, or the sum of its children's. */
export declare const widthOf: (t: Tower) => number;
/**
 * A position as a mixed-radix number: the laps of the whole tower (the helix beyond it), the child taken at each level
 * (the braid between), and the fraction of the leaf it lands in. A meter's bar.beat.pulse, a clock's hour.minute.second,
 * a pitch's octave.degree and its alteration (the fraction of the degree's width) are this one reading.
 */
export interface Digits {
    readonly lap: number;
    readonly path: readonly number[];
    readonly frac: number;
}
/** The digits of position x in a tower (the inverse lookup, generalized from a braid to a tree). */
export declare function digits(tower: Tower, x: number): Digits;
/** The position of digits in a tower: the inverse of `digits`. Digits past a level's end carry into the level above. */
export declare function position(tower: Tower, d: Digits): number;
