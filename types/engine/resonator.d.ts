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
/** A resonator's cell as it needs it: its parameters, its pitch, its exciters. */
export interface ResonatorCell {
    readonly params: Readonly<Record<string, number | string>>;
    readonly freq: number;
    readonly exciters?: readonly Exciter[];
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
    private body;
    /** The exciter a note of `freq` Hz plays: the nearest by pitch. */
    nearest(freq: number): number;
    /** Strike exciter `part` at frame `frame`, at `x` (0 to 1). Strikes may come in any order; each waits for its frame. */
    strike(frame: number, part: number, x: number): void;
    /** Is it quiet with nothing to come: no strike waiting or under way (what it still rings is the caller's to judge). */
    get idle(): boolean;
    /** One frame: `ext` what drives it from outside (a mix, a resonator coupled to it); its sound, mono. */
    step(frame: number, ext: number): number;
    /** A body's sound this frame, its motion left in `own`. */
    private run;
}
