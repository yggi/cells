import { type CompileOptions, type CompileResult, type Env } from './program';
import type { Diagnostic } from './ast';
import { type RenderDiagnostic, type Rendered } from './render';
import type { Sound } from './sounds';
/** A window's length when none is given (frames): 2048, 43 ms at 48 kHz, the longest a set at a note's start waits (#1081). */
export declare const DEFAULT_WINDOW = 2048;
export interface PlayerOptions {
    /** Hz: `DEFAULT_RATE` where left out. */
    readonly sampleRate?: number;
    /** The mix alone, or a stem a voice too (`'voices'`). */
    readonly tracks?: 'mix' | 'voices';
    /** The recordings its `s=sound(…)` voices play (decision 115). */
    readonly sounds?: ReadonlyMap<string, Sound>;
    /** How many frames of notes it lays at once: a whole number of 32-frame blocks, 32 to 16384. */
    readonly window?: number;
    /** What a piece's `from` lines read through, and its lockfile (`compileSource`'s). */
    readonly env?: Env;
    readonly compile?: CompileOptions;
}
/** What a load did: compiled or not (a piece that doesn't compile changes nothing), and where it takes over (seconds). */
export interface Loaded {
    readonly ok: boolean;
    readonly diagnostics: readonly Diagnostic[];
    /** The second it is heard from: a window's start, or the bar line where it waits for one; null if it didn't compile. */
    readonly at: number | null;
}
/**
 * What it has done so far, for a host's checks: compiles (a load's, and two more for each free() it reads as notes start,
 * to find what that moves; a set compiles nothing), and voices or instruments built while playing.
 */
export interface PlayerStats {
    readonly compiles: number;
    readonly builtWhilePlaying: number;
}
export interface Player {
    readonly sampleRate: number;
    readonly window: number;
    /** Frames rendered so far: the next `render` starts here. */
    readonly position: number;
    /** The piece playing now (the last loaded once it has taken over), or null before the first load. */
    readonly result: CompileResult | null;
    /** The played free()s of the piece playing now that a set moves live (decision 122), by their place among its free()s. */
    readonly live: readonly number[];
    /** Its renderer's diagnostics: what it couldn't sound as written. */
    readonly diagnostics: readonly RenderDiagnostic[];
    /** Compile a piece and swap it in at the first window at or after `at` seconds (now where left out), or at the bar line. */
    load(code: string, at?: number): Loaded;
    /**
     * The played free()s of the piece playing now read as notes start that a set moves with no compile (decision 127):
     * from the first window at or after the set, its beat kept, or from the bar line for a swing's share or a depth.
     */
    readonly starts: readonly number[];
    /**
     * A played free() of the piece playing at `at` seconds (now where left out) holds `value` from then on: false where
     * neither the renderer moves it (`live`) nor its numbers do (`starts`), and a load of the text moves it.
     */
    set(free: number, value: number, at?: number): boolean;
    /** The values set on the piece playing now, the last of each: what Keep writes (`withHeld`). */
    held(): ReadonlyMap<number, number>;
    /** The knobs of the piece playing now that a turn moves live (decision 123), by the cell that holds each (`knobsOf`). */
    readonly knobs: readonly string[];
    /**
     * A knob of the piece playing at `at` seconds (now where left out) holds `value` from then on (decision 123): false where
     * it isn't live. It goes on through a load while its number is written as it was (#1088).
     */
    knob(cell: string, value: number, at?: number): boolean;
    /** The value each knob turned holds last: what Keep writes into the `from` lines (`withKnobs`). */
    turned(): ReadonlyMap<string, number>;
    /** The next `frames` frames. */
    render(frames: number): Rendered;
    stats(): PlayerStats;
}
export declare function createPlayer(options?: PlayerOptions): Player;
