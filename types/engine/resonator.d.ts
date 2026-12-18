import { type Exciter } from './program';
/** A sound driving a body enters at a tenth: a bed under what drives it, not over it (Cell studio's `driveScale`). */
export declare const DRIVE = 0.1;
/** Coupled resonators' `coupling=` where a line doesn't say (Cell studio's wiring). */
export declare const COUPLING = 0.02;
/** A delay line: what was written `frames` frames ago. */
export declare class Delay {
    readonly frames: number;
    private readonly buf;
    private w;
    constructor(frames: number);
    read(): number;
    write(x: number): void;
}
/** A delay of `seconds` in a loop, at `rate`: a render quantum at least, as Web Audio's. */
export declare const loopDelay: (seconds: number, rate: number) => Delay;
/** A damping hand's time constants (s): down, and lifted (Cell studio's). */
export declare const DAMP_ON = 0.02;
export declare const DAMP_OFF = 0.05;
/** What a damping hand leaves: each mode's Q at most this, a spring's feedback this. */
export declare const DAMPED_Q = 2;
export declare const DAMPED_FEEDBACK = 0.1;
/** A bow's level moves at this time constant (s), toward the hand's amount, at most `BOW_MAX`. */
export declare const BOW_TAU = 0.03;
export declare const BOW_MAX = 0.6;
/** A resonator's cell as it needs it: its parameters, its pitch, its exciters, its seed (the bow's noise). */
export interface ResonatorCell {
    readonly params: Readonly<Record<string, number | string>>;
    readonly freq: number;
    readonly exciters?: readonly Exciter[];
    readonly seed?: number;
}
/** Is it a resonator: a voice whose `body=` is one of `BODIES`. */
export declare const isBody: (c: {
    readonly voice?: unknown;
    readonly params: Readonly<Record<string, number | string>>;
} | undefined) => boolean;
export declare class Resonator {
    private readonly rate;
    /** Its fundamental (Hz): as built, then as tuned (`tune`). */
    f0: number;
    private readonly parts;
    private readonly board;
    private readonly k;
    private readonly spread;
    private readonly burst;
    private readonly toBoard;
    private readonly fromBoard;
    private waiting;
    private strikes;
    private hands;
    /** The damping hand: how far down (0 to 1), where it is going, its per-frame pull there, and what Q was last set at. */
    private damping;
    private dampTo;
    private dampPull;
    private dampSet;
    /** The bow: its level, where it is going, its per-frame pull there, and its noise (made at the first bow). */
    private bowing;
    private bowTo;
    private readonly bowPull;
    private bowNoise;
    private readonly seed;
    /** Its ring (s) and its mallet (0 to 1), the cell's: as built, then as set (`setRing`, `setHard`). */
    private ring;
    private hard;
    /** Its mallet where a strike falls, read at the strike's frame (`hard=` moving, #1185): none, the one it has. */
    hardAt: ((frame: number) => number) | null;
    /** Its motion this frame: what a resonator coupled to it feels. */
    motion: number;
    /** Its motion as a coupled resonator reads it, a coupling's delay ago. */
    readonly coupled: Delay;
    constructor(c: ResonatorCell, rate: number);
    /**
     * Its fundamental moved while it rings (decision 130, the owner 2026-12-16: "retune it in place"): each mode set to its
     * place at the new pitch, its ring and its level as a body built there has them, what it rings kept. A mode built above
     * 18 kHz stays out; one a retune puts above it falls silent until it comes back down.
     */
    tune(f0: number): void;
    /**
     * How long it rings (s), moved while it rings (`ring=` moving, #1185): each mode's Q, and its sound made up by it, as a
     * body built with that ring has them (a spring's feedback too; the board rings .15 of it, .3 s at least); an exciter
     * with a ring of its own keeps it. Set at a block, as a knob turns.
     */
    setRing(ring: number): void;
    /** Its mallet (0 felt to 1 steel), moved (`hard=` moving, #1185): what each strike from now on is struck with, and a spring's darkness; an exciter's own kept. */
    setHard(hard: number): void;
    private ringAt;
    /** Each of a body's modes at its place for its fundamental and its ring: its frequency, its Q, its sound and its motion. */
    private place;
    /** A mode's Q as the damping hand leaves it now (as Web Audio's Q moved by `setTargetAtTime`, its make-up kept). */
    private damped;
    /** Every mode's Q and every spring's feedback set to where the damping hand has them. */
    private setDamping;
    private bodies;
    private body;
    /** The exciter a note of `freq` Hz plays: the nearest by pitch. */
    nearest(freq: number): number;
    /** Strike exciter `part` at frame `frame`, at `x` (0 to 1). Strikes may come in any order; each waits for its frame. */
    strike(frame: number, part: number, x: number): void;
    /** An exciter's pitch now (Hz): its fundamental's, shifted by its place in the braid. */
    pitchOf(part: number): number;
    /** The number of exciters it has: what a hand's `exciter` indexes. */
    get exciters(): number;
    /** A damping hand down (`on`) or lifted at frame `frame`. Hands may come in any order; each waits for its frame. */
    damp(frame: number, on: boolean): void;
    /** A bow at frame `frame`, its amount 0 to .6 (null lifts it). */
    bow(frame: number, amount: number | null): void;
    /** Whether a hand holds it: down to damp it, or bowing (at any level not yet died away). */
    get held(): boolean;
    private hand;
    /** Is it quiet with nothing to come: no strike or hand waiting or under way (what it still rings is the caller's to judge). */
    get idle(): boolean;
    /** One frame: `ext` what drives it from outside (a mix, a resonator coupled to it); its sound, mono. */
    step(frame: number, ext: number): number;
    /** A body's sound this frame, its motion left in `own`. */
    private run;
    /** The bow's noise: white, from the cell's seed + 4, as Cell studio's is. */
    private noise;
}
