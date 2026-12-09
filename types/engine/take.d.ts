import { type CompileOptions, type CompileResult } from './program';
/** Steps of a take's line to a whole note: 64 to a bar of 4/4 (`step=64n`). */
export declare const TAKE_GRID = 64;
/** Steps a second of a take's line in a piece with no meter: 64 to a bar of 4/4 at 120 bpm. */
export declare const TAKE_GRID_RATE = 32;
/** A control moved: it holds `value` from `at` seconds of the piece on, in the control's own units. */
export interface TakeMove {
    readonly at: number;
    readonly value: number;
}
export interface Takes {
    /** A played `free()`'s moves, by its place among the code's free()s (`controlsOf`, `set`'s `free`). */
    readonly frees?: ReadonlyMap<number, readonly TakeMove[]>;
    /** A knob's moves, by the cell that holds it (`knobsOf`'s `cell`, `knob`'s `cell`). */
    readonly knobs?: ReadonlyMap<string, readonly TakeMove[]>;
}
export interface TakeOptions {
    /** Seconds the performance lasted: the line holds the last move to here at least (its last move's time where left out). */
    readonly seconds?: number;
    /** How the source compiles (its `from` lines' fragments). */
    readonly compile?: CompileOptions;
}
export interface TakeWritten {
    readonly text: string;
    /** The lines written, by the cell each defines: its grid and its values. */
    readonly lines: ReadonlyMap<string, {
        readonly step: string;
        readonly values: readonly number[];
    }>;
    /** What couldn't be written, and why. */
    readonly problems: readonly string[];
}
/**
 * The text with each control's take written (decision 126). The grid is the piece's own, read from a line written on
 * it: a swing, a tempo moved or a motor place its steps as they place any `64n`. Its length runs to the later of the
 * performance's end and the piece's (where the piece ends), the last value held there; a loop comes round with it.
 */
export declare function withTake(source: string, result: CompileResult, takes: Takes, options?: TakeOptions): TakeWritten;
