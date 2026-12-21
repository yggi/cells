import { type Sound } from './sounds';
import type { LiveInput } from './inputs';
import { type AudioTape, type CompileResult, type Output, type Shifts } from './program';
import { type Played } from './realize';
import type { BodyTuning, TapeSpeed } from './schedule';
/** A render's sample rate when none is given (Hz): cells' `SAMPLE_RATE`. */
export declare const DEFAULT_RATE = 48000;
/** The rates a render takes (Hz). */
export declare const RATES: {
    readonly lowest: 8000;
    readonly highest: 192000;
};
/**
 * What a stem is (decision 062): `mix`, the mix alone; `voices`, a stem for each voice heard; `entries`, a stem for each
 * entry of the sound card (each term of its mix, or of a channel's: what the piece mixes, at the level it mixes it). The
 * mix is given with either, and the stems sum to it.
 */
export type Tracks = 'mix' | 'voices' | 'entries';
export interface RenderOptions {
    /** Hz: `DEFAULT_RATE` where left out. */
    readonly sampleRate?: number;
    readonly tracks?: Tracks;
    /** What is switched off (graph ids): the piece's `off` cells where left out. */
    readonly muted?: ReadonlySet<string>;
    /** The recordings its `s=sound(…)` voices play, by what is inside the parentheses (decision 115): the host's to hand in. */
    readonly sounds?: ReadonlyMap<string, Sound>;
    /**
     * The live inputs its `s=input(…)` voices play (decision 118), by name: frames on the render's frames, written by the
     * host ahead of the frames rendered (`Inputs`). Left out, such a voice is silent and said: a render offline hears no
     * input (a take kept is a recording, `s=sound(…)`).
     */
    readonly inputs?: {
        get(name: string): LiveInput | undefined;
    };
    /**
     * A renderer this one takes over from, at its position (#1079): its voices, instruments, returns and buses whose sound
     * is unchanged go on as they were, matched by what they sound like, not by their names (a rename cuts nothing, L1); the
     * rest ring out their notes and go; drones are let go there, for the new piece to strike its own. The old renderer is
     * spent. Its rate and tracks are this one's; not by entry.
     */
    readonly from?: Renderer;
    /**
     * With `from`: a seek (#1140), the piece heard from elsewhere. Every note of the renderer taken over is let go where it
     * takes over, as its drones are, not only those of voices that change; a key held goes on.
     */
    readonly seek?: boolean;
    /**
     * With `from`: the lasting notes it ties (#1244), each by the voice it sounds on here and its frequency: held on where
     * it takes over, not let go as a lasting note is, for the new piece doesn't strike them again.
     */
    readonly keep?: readonly {
        readonly voice: string;
        readonly freq: number;
    }[];
    /**
     * Told of each lasting note a takeover lets go (#1244), by the voice it sounded on and its frequency at the start, at
     * the frame it is let go: where a probe's lasting note (its onset's end a drone's) ends.
     */
    readonly onRelease?: (release: {
        readonly frame: number;
        readonly voice: string;
        readonly freq: number;
    }) => void;
    /** Build every voice it hears and every instrument they play through now, not at their first note (a live player). */
    readonly ready?: boolean;
    /**
     * With `ready`: the renderer it is to take over from, as far as known, whose voices and instruments it would go on
     * with; those it has alike (by what they sound like, as a takeover matches them) aren't built (a live player's set,
     * #1081, builds only what the set moves).
     */
    readonly besides?: Renderer;
    /**
     * With `from`: a renderer of this same compiled piece, made ahead and never played, whose voices and instruments this
     * one takes where it has none to go on with, so a takeover builds nothing (a live player builds it when a piece is loaded).
     */
    readonly built?: Renderer;
    /** Told each time a voice or an instrument is built (its cell): a live host's check that none is built while it plays. */
    readonly onBuild?: (cell: string) => void;
    /**
     * Told of each note it will sound as the note is added (#1161, a host's probe): its onset, in the order added. Told
     * nothing of a note it leaves out (heard nowhere, a voice it can't sound). Telling changes nothing it renders.
     */
    readonly onOnset?: (onset: NoteOnset) => void;
}
/** A note's onset as the renderer sounds it (#1161): where it starts and ends, on its frames, and what it is. */
export interface NoteOnset {
    /** The frame its sound starts on: its start's frame, rounded up, or where it was added where that was later. */
    readonly frame: number;
    /** The frame its gate closes on; null for a key held, whose end is its release. */
    readonly end: number | null;
    readonly voice: string;
    /** Its frequency at the start, Hz. */
    readonly freq: number;
    /** Its level at the start: the louder of its two gains, times its volume there. */
    readonly level: number;
    /** A key pressed (decision 129), not a note of the piece. */
    readonly pressed?: true;
}
/** A hand on a resonator (decision 138): struck at `x` (0 the rim, .5 its middle) on an exciter, damped, or bowed. */
export type BodyHand = {
    readonly kind: 'strike';
    readonly x: number;
    readonly exciter: number;
} | {
    readonly kind: 'damp';
    readonly on: boolean;
} | {
    readonly kind: 'bow';
    readonly amount: number | null;
};
/** Something the renderer couldn't sound as written: a voice's parameter of a later stage, which it renders dry. */
export interface RenderDiagnostic {
    readonly voice: string;
    readonly param: string;
    readonly message: string;
}
/** Frames rendered: the mix's two channels, and each stem's (`tracks: 'voices'` or `'entries'`), by its name. */
export interface Rendered {
    readonly mix: readonly [Float32Array, Float32Array];
    readonly stems: ReadonlyMap<string, readonly [Float32Array, Float32Array]>;
}
export interface Renderer {
    readonly sampleRate: number;
    /**
     * The stems' names, in order: the voices heard, in the order the text defines them (`'voices'`); the card's entries,
     * named by the cells they name (`crackle*vinyl`, a second of a name `#2`, on a card of two channels `:left`, `:right`),
     * in the card's order (`'entries'`); none for `'mix'`.
     */
    readonly stems: readonly string[];
    /** Frames rendered so far: the next `render` starts here. */
    readonly position: number;
    readonly diagnostics: readonly RenderDiagnostic[];
    /** Notes to sound. One that starts before `position` sounds from there on. Stems by entry need each note's `output` (`eventsBetween(…, true)`). */
    add(events: readonly Played[]): void;
    /** The next `frames` frames. */
    render(frames: number): Rendered;
    /**
     * The played free()s this renderer moves live (decision 122), by their place among the code's free()s in reading
     * order (`freeList`, as `Held` counts them): today a voice's or an instrument's filters (`lpf=` … `bpq=`) and its sends
     * (`delay=`, `room=`). A played free() not listed is moved by compiling again (#1079 lays the rest at a note's start).
     */
    readonly live: readonly number[];
    /**
     * A control set: the free() at place `free` holds `value` (its own units, kept within its range) from `at` seconds on,
     * as a hold line's step would (law L27: a performance is its take written). Heard from the next 32-frame block after
     * `at`, notes that ring included; an `at` already rendered is taken as `position`. Sets are ordered by `at`, not by when
     * they are made, so a render in chunks is the render whole. False, and nothing set, where the free() isn't `live`.
     */
    set(free: number, value: number, at: number): boolean;
    /** The value each control set holds last (the latest `at`): what Keep writes into the text (`withHeld`). */
    held(): ReadonlyMap<number, number>;
    /**
     * The knobs this renderer moves live (decision 123), by the cell that holds each (`bass_cutoff`, a `Take`'s `knobs`):
     * a cell of one number, not 0, that is a factor of a voice's or an instrument's moving filter or send
     * (`lpf=70..4800 * &cutoff`).
     */
    readonly knobs: readonly string[];
    /**
     * A knob turned: the cell holds `value` from `at` seconds on in place of the number written, as if written so: what
     * it multiplies is moved by `value` over the written number, from the next 32-frame block, on the note that rings (its
     * points; an envelope's peak from the next note) and on every note after it. False, and nothing moved, where the cell
     * isn't one of `knobs`.
     */
    knob(cell: string, value: number, at: number): boolean;
    /** The value each knob turned holds last: what Keep writes into the `from` line's arguments (`withKnobs`). */
    turned(): ReadonlyMap<string, number>;
    /**
     * A key pressed (decision 129): its note (`pressedNote`), held under `id` from its start until `release`, its gate open
     * and its envelopes held at their sustain. A note that isn't held (a hit, `oneshot=1`) plays its length, and its id
     * is held only until then. A key already held under `id` is let go first, where the new one starts.
     */
    press(id: string, note: Played): void;
    /**
     * A key let go at `at` seconds (one already rendered is taken as `position`): its note sounds as a note of that length
     * would have (its gate closed there, its envelopes and moving parameters released there), and rings out its release.
     * False where no key is held under `id`.
     */
    release(id: string, at: number): boolean;
    /** The ids of the keys held now (a hit's until its length is over). */
    readonly pressed: readonly string[];
    /** Its resonators, by name, each with how many exciters it has: what a hand on a resonator may name. */
    readonly bodies: ReadonlyMap<string, number>;
    /**
     * A hand on a resonator at `at` seconds (decision 138; one already rendered is taken as `position`): a strike, a damping
     * hand down or lifted, a bow (null lifts it). It falls on its frame. False where `body` isn't one of its resonators or
     * the exciter isn't one of its.
     */
    touch(body: string, hand: BodyHand, at: number): boolean;
    /**
     * Every note of the piece sounding at `at` seconds let go there (decision 138: a pause), its gate closed and its release
     * rung out; a key held goes on. Notes laid after it are laid as before.
     */
    hush(at: number): void;
    /** Its sound tapes, by name: what a hand on a reel may name. */
    readonly soundTapes: readonly string[];
    /**
     * A hand on a sound tape's reel at `at` seconds (decision 138): `delays` gives each read's distance (s) by its distance
     * as written, where the hand holds it then (`tapeMotion` turns a hand's tape-second into these); null lets go. False
     * where `tape` isn't one of its sound tapes.
     */
    scrub(tape: string, delays: ((at: number) => number) | null, at: number): boolean;
    /**
     * Sound tapes' speeds (`tapeSpeeds`, a window's `tapes`), at seconds of the render: each tape's distances divided by
     * its speed, ramped from point to point; a tape given none runs at 1. Given with the notes of the same window.
     */
    speed(tapes: readonly TapeSpeed[]): void;
    /**
     * Resonators' fundamentals moved by cells (`bodyTunings`, a window's `tunings`), at seconds of the render: each body
     * retuned in place from the frame of each point (decision 130; the owner, 2026-12-16: "retune it in place").
     */
    tune(tunings: readonly BodyTuning[]): void;
    /**
     * The mix cells to tap (#1165), by name, where the stems are voices: each a stem `mix:<name>`, its sum (each voice, read
     * head and resonator it plays, at its level there, through the instruments in it), from the notes laid from now on. A
     * name that is no mix cell of the piece is left out; the list replaces the one before. Returns the names taken.
     */
    tapMixes(names: readonly string[]): string[];
}
/**
 * The card's scale: what its `postgain=` of 1 hears, a linear gain after everything, every voice's own level and stage left as
 * they are (decision 062 §5, #359). It sets the examples' `postgain=`, from a loudness check, about 1: their median is .96.
 */
export declare const CARD_SCALE = 2.5;
/** A compressor's settings (#1055): Web Audio's DynamicsCompressorNode's, superdough's compressor, its defaults theirs. */
export interface CompressorSettings {
    /** The level above which it compresses, dB below full scale at the voice's level into the mix (`compressor=`). */
    readonly threshold: number;
    /** How much a level over the threshold is reduced: 4 lets a quarter of it through (`compressorRatio=`, 1 to 20). */
    readonly ratio: number;
    /** The width of the soft knee around the threshold, dB (`compressorKnee=`, 0 hard). */
    readonly knee: number;
    /** How fast it clamps down, seconds (`compressorAttack=`), and lets go (`compressorRelease=`). */
    readonly attack: number;
    readonly release: number;
}
export declare const COMPRESSOR_DEFAULTS: Omit<CompressorSettings, 'threshold'>;
/**
 * A feed-forward compressor (Giannoulis, Massberg and Reiss, "Digital dynamic range compressor design", JAES 60(6),
 * 2012): its level read by a smooth decoupled peak detector (held at a peak, falling by the release, rising by the
 * attack), then the static curve's gain, a soft knee around the threshold. Stereo-linked: both channels read as their
 * louder and take one gain, so the image stays. Each sample in turn, its state carried from frame to frame, so a render
 * in chunks is the render whole. Web Audio's make-up gain after it (`makeup`).
 */
export declare class Compressor {
    private readonly s;
    private held;
    private level;
    private readonly attack;
    private readonly release;
    /**
     * Its make-up gain, dB: Web Audio's (the DynamicsCompressorNode's, superdough's), the curve's cut at full scale
     * given back to the power .6, `(1 / curve(1))^0.6`; 0 where full scale is under the knee, and the voice is as it was.
     */
    readonly makeup: number;
    constructor(s: CompressorSettings, rate: number);
    /** The gain the static curve gives a level (dB, ≤ 0). */
    curve(db: number): number;
    /** The linear gain for a frame whose louder channel is `peak` (linear, full scale 1). */
    next(peak: number): number;
}
/**
 * How a piece's resonators are wired (stage R3, #494), as Cell studio's wiring makes them (yggi/cell-studio
 * src/audio/wiring.ts @ 55e03c8): each resonator's level per channel, of every output that strikes it and every mix it
 * rings in alone; the pairs coupled (`couple=`, at `coupling=`); the voices whose sound drives one (`excite=`, at their
 * gain in the mix that drives it). A link is made only while its ends, and every cell on the flows it carries, are on.
 */
export interface ResonatorWiring {
    readonly bodies: readonly string[];
    readonly levels: ReadonlyMap<string, readonly [number, number]>;
    /** Each resonator's outputs and mixes it rings in, for its shares of a card's entries. */
    readonly parts: ReadonlyMap<string, Output['parts']>;
    readonly couples: readonly {
        readonly a: string;
        readonly b: string;
        readonly k: number;
    }[];
    /** By the voice that drives: the resonators it drives, each at its gain. */
    readonly excites: ReadonlyMap<string, readonly {
        readonly to: string;
        readonly gain: number;
    }[]>;
    /** The sound tapes threaded (those on: an off tape records nothing and its heads give nothing). */
    readonly tapes: readonly AudioTape[];
    /** By the voice (a resonator too) that records: the tapes it records onto, each at its gain in the mix written. */
    readonly records: ReadonlyMap<string, readonly {
        readonly tape: string;
        readonly gain: number;
    }[]>;
    /** Read heads back to the card: each at its gains, left and right, and through which mixes and cards (its shares). */
    readonly returns: readonly {
        readonly head: string;
        readonly tape: string;
        readonly gains: readonly [number, number];
        readonly parts: Output['parts'];
    }[];
    /** Read heads that drive a resonator, from a mix it is excited by: each at its gain there. */
    readonly heads: readonly {
        readonly head: string;
        readonly tape: string;
        readonly to: string;
        readonly gain: number;
    }[];
    /** Each resonator's and read head's level at the mix cells it goes through (its outputs' and its own), for their taps (#1165). */
    readonly mixes: ReadonlyMap<string, ReadonlyMap<string, readonly [number, number]>>;
}
/** How the resonators and sound tapes are wired, with what `muted` turns off: what the renderer sounds them by, and what S1 hears a tape by (`sameness.ts`). */
export declare function resonatorWiring(result: CompileResult, muted: ReadonlySet<string>): ResonatorWiring;
/** A renderer for a compiled piece's voices (see the module's comment). */
export declare function createRenderer(result: CompileResult, shifts: Shifts, options?: RenderOptions): Renderer;
export { knobNumber } from './series';
/**
 * The notes under way at `at` (#1140): each begun before it and ending after it, struck there for the rest of its length,
 * as a drone is struck where play starts. Its envelope opens again at `at`; its pitch, level and moving parameters start
 * from what they hold there and go on as written; its `code` stays its onset, so what is drawn for it is drawn as it was.
 * A live player's seek adds them to the renderer that takes over, with the piece's notes from `at` on.
 */
export declare function struckAt(events: readonly Played[], at: number): Played[];
/** A render's loudness: the RMS of its channels and its peak, in dB below full scale, and how many samples reached it. */
export declare function loudness(channels: readonly Float32Array[]): {
    rms: number;
    peak: number;
    clipped: number;
};
