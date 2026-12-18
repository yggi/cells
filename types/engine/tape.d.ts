import type { AudioTape } from './program';
import type { Sound } from './sounds';
/** The longest a head reaches back (s): Cell studio's delays' bound. */
export declare const TAPE_REACH = 179;
/** The longest strip a tape holds when play begins (s, decision 117): 180 s of stereo; a longer one is not laid. */
export declare const STRIP_REACH = 180;
/** A delay's time over time: ramped linearly from one point to the next, held before the first and after the last. */
declare class Ramp {
    private readonly value0;
    private points;
    private i;
    constructor(value0: number);
    push(at: number, value: number): void;
    at(t: number): number;
}
/** A gain moved by `setTargetAtTime`: toward each target from its time, by its time constant, a frame at a time. */
declare class Target {
    private events;
    private now;
    value: number;
    set(at: number, target: number, tau: number): void;
    step(t: number, rate: number): number;
}
/** A hand's ramp to its distance (s). */
export declare const SCRUB_RAMP = 0.015;
/** A read let go splices back in this long (s). */
export declare const SPLICE = 0.02;
/** A hand on one read: from `t0` it goes from `d0` to `d1` in `SCRUB_RAMP`, then grows; let go at `free`, held to `join`. */
interface Held {
    readonly t0: number;
    readonly d0: number;
    readonly d1: number;
    free?: {
        readonly d: number;
        readonly join: number;
    };
}
/** A read of the bus: its distance as written (s), and a hand on it, if any. */
interface Read {
    readonly at: number;
    held: Held | null;
}
interface Head {
    readonly name: string;
    readonly at: number;
    readonly wander: number;
    readonly wanderhz: number;
    readonly delay: Ramp;
    readonly print: Ramp | null;
    readonly gain: Target;
    /** Its read, and its print-through's: what a hand moves. */
    readonly read: Read;
    readonly printRead: Read | null;
    /** Its read this frame, each channel. */
    readonly out: [number, number];
}
/** A tape built from its settings (`AudioTape`); `key` says what it is built from, for a takeover to go on with it. */
export declare class SoundTape {
    private readonly tp;
    private readonly rate;
    readonly key: string;
    readonly name: string;
    readonly heads: readonly Head[];
    /** What is written to it this block, each channel (summed from the voices that record onto it). */
    readonly input: [Float64Array, Float64Array];
    private readonly bus;
    private readonly size;
    private w;
    private readonly loop;
    private readonly maxDelay;
    private readonly hiss;
    /** Hiss stops on a tape let go, so it can ring out and go quiet. */
    hissing: boolean;
    /** How long its strip is, laid (frames; decision 117): 0 for a blank tape. */
    readonly stripFrames: number;
    /**
     * `strip`: the recordings its strip holds (`tp.strip`, decision 117), each the host's or undefined where none was handed
     * in (laid as nothing); at most `STRIP_REACH` seconds of them, or none is laid.
     */
    constructor(tp: AudioTape, rate: number, block: number, pink: Float32Array, strip?: readonly (Sound | undefined)[]);
    private clamp;
    /** Its speed at these points (player seconds): every distance divided by it, ramped to there; dropouts where they fall. */
    speed(points: readonly {
        readonly at: number;
        readonly speed: number;
    }[]): void;
    /** The bus `seconds` ago on channel `ch`, read between two frames where it falls between them. */
    private at;
    private scrubs;
    /**
     * A hand on its reel at frame `frame` (decision 138): `delays` gives each read's distance (s) by its distance as
     * written, where the hand holds the tape then; null lets go. Hands may come in any order; each waits for its frame.
     */
    scrub(frame: number, delays: ((at: number) => number) | null): void;
    /** Whether a hand holds it, or a read it let go hasn't spliced back yet. */
    get held(): boolean;
    /** A read's distance at `t`: the hand's where one holds it, else `normal`. */
    private distance;
    private hand;
    /** Each head's read at `frame` (`heads[].out`): what was written at least a frame before. */
    read(frame: number): void;
    /** Write `frame`, `i` its place in the block: what is recorded (`input`), the hiss, and the loop come round. */
    write(frame: number, i: number): void;
}
export {};
