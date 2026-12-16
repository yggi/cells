import type { Rendered } from './render';
/** The most readings a second (and the number where none is given): a page's frame rate halved, plenty for a meter. */
export declare const TAP_HZ = 30;
/** The mix's source. */
export declare const MIX = "mix";
/** A voice's source: `voice:` and its name. */
export declare const voiceTap: (name: string) => string;
/** A mix cell's source (#1165): `mix:` and its name, the stem of that name where the player taps it (`tapMixes`). */
export declare const mixTap: (name: string) => string;
/** A waveform's frames, fewest and most. */
export declare const WAVE: {
    readonly fewest: 32;
    readonly most: 8192;
};
/** A spectrum's frames, a power of two: an `AnalyserNode`'s `fftSize`, fewest and most. */
export declare const SPECTRUM: {
    readonly fewest: 32;
    readonly most: 32768;
};
/** What a source is read for besides its levels. */
export interface TapAsk {
    /** Its last frames as they sound (the channels' mean): `WAVE`'s fewest to most; none where left out. */
    readonly wave?: number;
    /** Its spectrum over its last frames, a power of two in `SPECTRUM`: half as many bins, in dB; none where left out. */
    readonly spectrum?: number;
    /** How much of a spectrum's last reading each holds, 0 to 1 (an `AnalyserNode`'s `smoothingTimeConstant`): 0 where left out. */
    readonly smoothing?: number;
}
/** A source read over a period. */
export interface TapReading {
    readonly source: string;
    /** The loudest sample on each channel, as a magnitude. */
    readonly peak: readonly [number, number];
    /** Each channel's RMS. */
    readonly rms: readonly [number, number];
    readonly wave?: Float32Array;
    /** dB, bin `k` at `k · sampleRate / spectrum` Hz; −Infinity where a bin is silent. */
    readonly spectrum?: Float32Array;
}
/** A period's readings, at the player's frame it ends on. */
export interface TapFrame {
    readonly frame: number;
    readonly readings: readonly TapReading[];
}
export interface TapsOptions {
    /** Hz, as the player renders. */
    readonly sampleRate: number;
    /** Readings a second, more than 0 and at most `TAP_HZ` (where left out). */
    readonly hz?: number;
}
export interface Taps {
    /** A period's frames. */
    readonly period: number;
    /** The sources read, in the order opened. */
    readonly sources: readonly string[];
    /** Read a source from the next frame fed (again: what it asks for anew, its levels going on). A RangeError says what is wrong. */
    open(source: string, ask?: TapAsk): void;
    /** Stop reading a source: false where it wasn't. */
    close(source: string): boolean;
    /** The frames the player rendered from its frame `at` (the frame after the last fed); the periods they end. */
    feed(rendered: Rendered, at: number): TapFrame[];
}
export declare function createTaps(options: TapsOptions): Taps;
