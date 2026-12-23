import { type Sound } from './sounds';
/** How long an input is kept for a take, by default (s): 60 s, 23 MB at 48 kHz. */
export declare const INPUT_REACH = 60;
/** One input: its frames on the player's frames, the last `reach` seconds of them kept. */
export declare class LiveInput {
    readonly rate: number;
    readonly reach: number;
    /** Frames kept: a ring a side, left and right. */
    private chans;
    private readonly size;
    /** The first frame written (−1: none yet), and the frame after the last written. */
    private first;
    private next;
    /** The last frame read before it was written, so a frame read by several voices counts once. */
    private lateAt;
    /** Frames read before they were written: heard as silence. */
    late: number;
    /** Frames skipped between two writes: written as silence. */
    lost: number;
    constructor(rate: number, reach?: number);
    /** The frames written so far: from the first to the one after the last; null before any. */
    get span(): {
        readonly from: number;
        readonly to: number;
    } | null;
    /**
     * Write frames from the player's frame `at` on: one channel (the same on both sides) or two, of one length. A frame already written stays as it
     * was (a write that overlaps one before it gives only what follows); frames skipped since the last write are silence,
     * counted (`lost`).
     */
    write(at: number, channels: readonly Float32Array[]): void;
    /** Its frame `frame` on channel `ch` (0 left, 1 right): silence where none is kept. */
    read(frame: number, ch: 0 | 1): number;
    /**
     * A take: frames [from, to) as they were written, bit for bit, two channels, silence where none was (before the input began, after
     * the last written). At most `reach` seconds back from the last written; further back is a RangeError.
     */
    take(from: number, to: number): Sound;
}
/** A host's inputs, by name (as `input(…)` names one): each made at its first write. */
export declare class Inputs {
    readonly rate: number;
    readonly reach: number;
    private readonly byName;
    constructor(rate: number, reach?: number);
    get(name: string): LiveInput | undefined;
    /** Write an input's frames from the player's frame `at` (`LiveInput.write`). */
    write(name: string, at: number, channels: readonly Float32Array[]): void;
    /** The inputs written so far, by name. */
    names(): string[];
    /** Frames read before they were written, and skipped between writes, over every input. */
    stats(): {
        readonly late: number;
        readonly lost: number;
    };
}
/**
 * A take kept (decision 118): every `s=input(<input>)` of a text written `s=sound(<ref>)`, the take's reference in the
 * host's sound store (its hash, `sha256:…`, as decision 115 names one). Nothing else moves, comments and labels
 * included, so the text plays the take where it played the input, and a render offline hears it. A reference that isn't
 * one is a RangeError.
 */
export declare function withInputKept(source: string, input: string, ref: string): string;
