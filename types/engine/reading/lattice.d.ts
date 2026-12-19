/**
 * Note values: the lattice a phrase's onsets sit on (yggi/jambot#204, H2 and H3).
 *
 * A hand puts an onset a fraction of a step from where it meant, and the
 * nearest step is right only while the hand is within half a step. But a
 * phrase of eighth notes has no onsets on odd steps, and a hand that keeps
 * to that can be a whole step off and still be read right. So the reader
 * asks what note value the onsets sit on, a lattice `k·value` of a
 * sixteenth, an eighth, a quarter or a half, and snaps them to it.
 *
 * - **H2, the note value:** notes of about equal length are equal. The
 *   value of the phrase is the lattice its onsets fit at the least cost: a
 *   description of where each is (one of a bar's `16 / value` places, in
 *   nats) and how far it is from the place (the hand's looseness, a normal
 *   spread, the one looseness for every lattice). A finer lattice always
 *   fits closer and costs more places, so a coarser one is preferred
 *   whenever the onsets sit on it.
 * - **H3, the hierarchy:** several lengths show their order by their
 *   ratios, two eighths in a quarter. The lattices are nested, so every
 *   onset of a longer note is a place of the finer lattice that the
 *   shorter notes ask for: one lattice holds the hierarchy. Letting each
 *   beat take a lattice of its own, nested in the phrase's, was measured
 *   and made the reading worse, on phrases of one value and on beats that
 *   divide by themselves alike (E17), so it is not done.
 *
 * Every cost is a sum of constants and squares, so no transcendental
 * function decides a step (yggi/jambot#45).
 *
 * Lifted from yggi/jambot packages/engine/src/lattice.ts @ f9ab343 (yggi/jambot#580 rung 7, #512 rung 2).
 */
/** Note values a lattice can be, in steps, coarse to fine: a half, a quarter, an eighth, a sixteenth. */
export declare const VALUES: readonly [8, 4, 2, 1];
/** The least looseness of a hand, in steps: an exact hand is not exact to the step. */
export declare const LOOSENESS_FLOOR = 0.08;
/** The distance from a position to the lattice `k·value`, whose places are the bar's own: a bar starts on a place of every value. */
export declare function distance(x: number, value: number): number;
/**
 * How far apart two onsets are, in steps, at least, if they are two notes:
 * a lattice that puts two onsets that far apart on one place is not the
 * note value they were played in (a chord's notes are struck together, not
 * a step apart).
 */
export declare const MERGE_LIMIT = 0.75;
/**
 * What describing `xs` costs on the lattice that describes it best, in nats
 * (yggi/jambot#580): `cost` at the cheapest of `VALUES`. A phrase read at another
 * offset is weighed by it (`phrase.ts`'s `offsetOf`), so eighths on the beat
 * cost less than the same eighths a sixteenth later, which need the
 * sixteenths, and a loose hand's quarters less than a rhythm that fits its
 * every slip.
 */
export declare function leastCost(xs: readonly number[], looseness: number): number;
/**
 * The value of a phrase: the lattice its onsets fit at the least cost, the
 * coarser where two cost the same, and the finest where every one is ruled
 * out.
 */
export declare function valueOf(xs: readonly number[], looseness: number): number;
/**
 * Where onsets sit on their lattice, in steps, for positions `xs` in time
 * order whose first is the phrase's start, which stays at `start`. Positions
 * are as the hand played them, less the phrase's offset; the first is not
 * weighed, since the phrase's start is decided elsewhere (the beat), and
 * may be off the lattice the rest sits on. A lattice's places are the
 * bar's own, since the player is aiming at the band's grid.
 */
export declare function snapToValues(xs: readonly number[], start: number, looseness: number): number[];
