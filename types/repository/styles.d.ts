import { type Fragment, type StylePoint } from './fragments';
/** The styles built so far: the collection `styles`, associated as the facet `style` at each of its points. */
export declare const STYLE_FRAGMENTS: readonly Fragment[];
/**
 * One preset style: its id (its cell's name), its display name, its point on the axes, its default tempo in bpm, and its
 * breadth where it has one: its reach on each axis it is written with (`sync=0.1..0.5`, or `sync=.3 ± .2`, decisions 089 §6, 108, 132), how far a
 * genre spreads around its centre. A style written with none is a point. A name in `style=` carries it, so what is placed at a style is found anywhere in its area (decision 132); a query at a style reads its point alone.
 */
export interface Style {
    readonly id: string;
    readonly name: string;
    readonly point: StylePoint;
    readonly tempo: number;
    readonly reach?: StylePoint;
}
/**
 * Whether a style lies within another (decision 108): on every axis, its area (its point ± its reach, a point where it has
 * none) inside the other's. A sub-genre lies within its genre: Synth-pop within Pop.
 */
export declare function within(inner: Style, outer: Style): boolean;
/** The preset styles, in the collection's order: what a frontend offers as its presets. */
export declare const STYLES: readonly Style[];
/** A preset style's point by its id; it throws on an id the collection lacks. */
export declare function stylePoint(id: string): StylePoint;
/** A style and how far a point is from it. */
export interface NearStyle {
    readonly style: Style;
    readonly distance: number;
}
/**
 * The styles nearest a point, nearest first, by the distance between two styles (`pointDistance`: over the axes both
 * have, each weighing 1 unless `axisWeights` says), ties in the styles' order; the k nearest, or all. A frontend that
 * ranks on more than the point (Jambot's tempo) hands `styles` with its own axes added to each point.
 */
export declare function nearestStyle(point: StylePoint, options?: {
    readonly k?: number;
    readonly axisWeights?: StylePoint;
    readonly styles?: readonly Style[];
}): NearStyle[];
/** A point on the four axes, for a place that is not a preset's (a test's, a fragment's). */
export declare const at: (sync: number, harm: number, bite: number, mood: number) => StylePoint;
export declare const SYNTH_POP: Readonly<Record<string, number>>;
export declare const TECHNO: Readonly<Record<string, number>>;
export declare const DEEP_HOUSE: Readonly<Record<string, number>>;
export declare const AMBIENT: Readonly<Record<string, number>>;
export declare const LO_FI: Readonly<Record<string, number>>;
export declare const FUNK: Readonly<Record<string, number>>;
export declare const BOSSA_NOVA: Readonly<Record<string, number>>;
export declare const SWING_JAZZ: Readonly<Record<string, number>>;
export declare const ELECTRO_SWING: Readonly<Record<string, number>>;
export declare const SPOOKY: Readonly<Record<string, number>>;
export declare const KINDERLIED: Readonly<Record<string, number>>;
export declare const POP: Readonly<Record<string, number>>;
