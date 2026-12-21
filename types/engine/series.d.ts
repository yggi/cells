import { type StepEvent } from './flatten';
import type { Plan } from './realize';
import type { CompileResult, Output } from './program';
import type { Comparison } from './ast';
export interface Series {
    readonly sign: 1 | -1;
    /** How many of its output's scale locks it is inside, as a pitch term (`Output.locks`, #1246); absent: none. */
    readonly depth?: number;
    /** ramp: values ramp from step to step instead of holding. */
    readonly lin: boolean;
    /**
     * A ramp's end (#1030): its last step ramps to the next lap's first, as that lap draws it (the default, the circle), or,
     * with `edge`, holds to the end of the lap, the next starting as a step.
     */
    readonly edge?: boolean;
    /** map=db: values are decibels (0 full, −6 about half). */
    readonly db: boolean;
    /** null: a static term (no clock) — it holds its first value. */
    readonly clock: string | null;
    readonly rate: number;
    /** The cell's length in its own steps. */
    readonly period: number;
    readonly events: readonly StepEvent[];
    /**
     * A step as it is drawn on a lap (`<a b>`, `x?`, `[a|b]`: decision 031, keyed on the seed, the cell, the lap and the step,
     * as a melody's are), or null where it doesn't play; absent, each step as written.
     */
    readonly drawn?: (e: StepEvent, lap: number) => StepEvent | null;
    /** A sum of values (decision 079): its terms' series, each by its weight, and a constant; read as their weighted sum. */
    readonly sum?: {
        readonly terms: readonly {
            readonly series: Series;
            readonly weight: number;
            /** Comparisons the term is multiplied by, 1 where each holds and 0 where it doesn't (#1258). */
            readonly gates?: readonly {
                readonly series: Series;
                readonly op: Comparison;
                readonly edge: number;
            }[];
            /** The term is its gates alone: 1 times its weight where they hold. */
            readonly one?: true;
        }[];
        readonly constant: number;
    };
    /** The sums of values its steps splice, each by name (decision 097): a step that reads one is its value while it lasts. */
    readonly reads?: ReadonlyMap<string, Series>;
}
export interface VoiceParam {
    readonly range: readonly [number, number] | null;
    readonly series: readonly Series[];
    /** Which of `series` are knobs written 0 that a renderer turns (decision 123, #1096): a note's track has a `unit` beside it. */
    readonly zero?: readonly number[];
    readonly env: {
        readonly attack: number;
        readonly decay: number;
        readonly sustain: number;
        readonly release: number;
    } | null;
}
/**
 * A parameter over one note: points (held, or ramp: glide there), or an
 * envelope from `from` up to `peak` and down to its sustain, released after the note.
 */
/**
 * A voice's moving parameter over one note. A point whose value is NaN is not set there (decision 143, #1252: a rest in a
 * line the parameter reads): the voice's own value, as if the parameter weren't written; each reader says what that is.
 */
export type ParamTrack = ({
    readonly kind: 'points';
    readonly points: readonly {
        readonly at: number;
        readonly value: number;
        readonly ramp?: boolean;
    }[];
} | {
    readonly kind: 'env';
    readonly from: number;
    readonly peak: number;
    readonly attack: number;
    readonly decay: number;
    readonly sustain: number;
    readonly release: number;
}) & {
    /**
     * The track with each knob written 0 at 1 (decision 123, #1096): what a renderer scales when the knob is turned, so a
     * knob at 0 stays live. The track itself is what plays: at its range's bottom while the knob holds 0.
     */
    readonly unit?: ParamTrack;
};
/** A knob's written number (decision 123): the value of a cell of one number on no clock (`&cutoff .5`), or null. */
export declare function knobNumber(result: CompileResult, cell: string): number | null;
/** A moving value at one moment: its factors multiplied there, laid on its range (an envelope's slot at a note's start, #411). */
export declare function paramAt(p: Plan, prm: VoiceParam, at: number, unset?: boolean): number;
/** A voice's moving parameters over one note [at, at + dur). */
export declare function paramTracks(p: Plan, voice: string, at: number, dur: number, sent?: boolean): Record<string, ParamTrack> | undefined;
/**
 * Pitch of a step event, in semitones, looking tables up as they stand at `at`. `nth`: under `each` (#1245), the chord
 * built on the nth lowest note its `on=` holds, not the lowest.
 */
export declare function pitchOf(p: Plan, e: StepEvent, at: number, nth?: number): number;
/**
 * A note's pitch through its output's scale locks (`snap=`, #1246): each lock, the innermost first, moves the pitch of
 * what is inside it onto its table as the table stands at `at`, and what is outside a lock is added after it. `parts` are
 * the terms' semitones, each with how many locks it is inside; the output's constant semitones are placed by its locks.
 */
export declare function lockedPitch(p: Plan, o: Output, parts: readonly {
    readonly depth: number;
    readonly semis: number;
}[], at: number): number;
/**
 * A pitch `x` (semitones from the voice) moved onto a lock's table as it stands at `at` (#1246): to the nearest degree, a
 * tie going down (`snap` 0), the degree at or below it (1), at or above it (2), or left as it is (3). The table's degrees
 * are walked from its degree 0, as far as they rise: no reach is set, and a table that stops rising stops the walk.
 */
export declare function snapTo(p: Plan, lock: NonNullable<Output['locks']>[number], x: number, at: number): number;
/**
 * How many chords a line under `each` builds where `e` starts, at `at` (#1245): one on each note its `on=` holds, at least
 * one. The caller asks it of a line under `each` alone.
 */
export declare function chordsOn(p: Plan, e: StepEvent, at: number): number;
/**
 * A modulating term over [from, to): its value at `from`, then each change
 * (hold between steps). Rests hold the previous value; a static term holds
 * its first.
 */
export declare function modulation(p: Plan, m: Series, from: number, to: number, pick?: number): {
    at: number;
    semis: number;
    ramp?: boolean;
}[];
/**
 * How many entries the chord a held pitch term holds at a time has (#978): a chord held under the term that starts notes
 * voices each note once an entry, as Strudel's `add` does (`n("[0,4,7]").add("<0 12>")` plays the chord on each step).
 * A step alone, a ramped term (it reads a chord's first entry) and an empty one: 1.
 */
export declare function chordSizeAt(p: Plan, m: Series, at: number): number;
/**
 * A held series' step in force at a time (a kit read under the term that starts notes: the number that picks the
 * member, decision 029); a static one holds its first.
 */
export declare function heldAt(p: Plan, m: Series, at: number): StepEvent | null;
/**
 * The step a series sounds at a time, as drawn on its lap: null where it rests there (decision 143: a moving amount read
 * at a step, where a rest sets nothing). A static one sounds its first.
 */
export declare function soundingAt(p: Pick<Plan, 'result' | 'statics'>, m: Series, at: number): StepEvent | null;
/**
 * A volume stream over [from, to): its level at `from`, then each change.
 * Levels are the values as written (map=amp: 1 full, 0 silent); a rest is
 * silence; a stream that doesn't move holds its first value.
 */
export declare function levelSeries(p: Plan, m: Series, from: number, to: number, written?: number, signed?: boolean, unset?: boolean): {
    at: number;
    level: number;
    ramp?: boolean;
}[];
/**
 * A series' value at a time: held series hold their last point; ramped ones
 * (any point with ramp) are interpolated between the points around it.
 */
export declare function valueThen<T extends {
    at: number;
    ramp?: boolean;
}>(s: readonly T[], time: number, v: (x: T) => number): number;
