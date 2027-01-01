import { type Resolved } from './helix';
import { type StepEvent } from './flatten';
import type { Plan } from './realize';
import type { CompileResult, Output, Pace } from './program';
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
    /** The line it is, where its words place its chords (`lead`, `each`): held under another it plays as it does alone (#1308). */
    readonly words?: {
        readonly line: string;
        readonly shift: number;
    };
    /**
     * A step as it is drawn on a lap (`<a b>`, `x?`, `[a|b]`: decision 031, keyed on the seed, the cell, the lap and the step,
     * as a melody's are), or null where it doesn't play; absent, each step as written.
     */
    readonly drawn?: (e: StepEvent, lap: number, base?: number) => StepEvent | null;
    /**
     * Its steps on a lap with each ratchet a stepped cell counts (`[1 .5]*&r`) opened into its copies, as a melody's are
     * (#1330); absent where it has none.
     */
    readonly ratcheted?: (lap: number, base?: number) => readonly StepEvent[];
    /** The cell it is, where a section steps it: read in the section's own time (`sectiontime.ts`, #1321). */
    readonly section?: string | undefined;
    /** Read in a section's time: the step of its own its laps count from; absent, 0. */
    readonly base?: number;
    /**
     * A sum of values (decision 079): its terms, each its factors' series multiplied by its weight, and a constant; read as
     * their sum. `share`: a range reads it, so it is held to 0…1 (decision 151).
     */
    readonly sum?: {
        readonly terms: readonly {
            readonly factors: readonly Series[];
            readonly weight: number;
            /** Comparisons the term is multiplied by, 1 where each holds and 0 where it doesn't (#1258). */
            readonly gates: readonly {
                readonly series: Series;
                readonly op: Comparison;
                readonly edge: number;
            }[];
        }[];
        readonly constant: number;
        readonly share?: true;
    };
    /** An envelope, in a sum of values a note reads (decision 151): 0 to 1 and back over the note it is read for. */
    readonly env?: Envelope;
    /** With `env`: its cell, whose slots may move (`attack=0..2 * &a`), each read where the note starts. */
    readonly envCell?: string;
    /** `map=&curve` on a value (decision 156): the table it goes through, a share from 0 to 1 across its entries. */
    readonly curve?: string;
    /** The sums of values its steps splice, each by name (decision 097): a step that reads one is its value while it lasts. */
    readonly reads?: ReadonlyMap<string, Series>;
}
export interface Envelope {
    readonly attack: number;
    readonly decay: number;
    readonly sustain: number;
    readonly release: number;
}
/** A stream's value from a time on: held to the next point, or, where that one is `ramp`, on its way to it. */
export interface Point {
    readonly at: number;
    readonly value: number;
    readonly ramp?: boolean;
}
export interface VoiceParam {
    readonly range: readonly [number, number] | null;
    readonly series: readonly Series[];
    /** It takes values below 0 (a compressor's dB): any other holds them at 0. */
    readonly signed?: boolean;
    /** Which of `series` are knobs written 0 that a renderer turns (decision 123, #1096): a note's track has a `unit` beside it. */
    readonly zero?: readonly number[];
    readonly env: Envelope | null;
    /** With `env`: its cell, as a series'. */
    readonly envCell?: string;
    /** A length that follows a tempo (decision 154), and no series. */
    readonly length?: Pace;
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
    readonly points: readonly Point[];
    /** With an envelope in it, the shortest it holds (attack and decay): its release follows the note's end, a key's when it is let go. */
    readonly holds?: number;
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
/** An envelope as a note starting at `at` plays it: its moving slots read then (#411), the rest as written. */
export declare function envelopeAt<E extends {
    readonly attack: number;
    readonly decay: number;
    readonly sustain: number;
    readonly release: number;
} | null>(p: Plan, cell: string | null | undefined, env: E, at: number): E;
/** A moving value at one moment: its factors multiplied there, laid on its range (an envelope's slot at a note's start, #411). */
export declare function paramAt(p: Plan, prm: VoiceParam, at: number, unset?: boolean): number;
/** What a moving value holds over [from, to): its factors multiplied, laid on its range, an envelope among them from `from`; not set (NaN) where a factor rests. */
export declare function pointsOver(p: Plan, prm: VoiceParam, from: number, to: number): Point[];
/** A voice's moving parameters over one note [at, at + dur). */
export declare function paramTracks(p: Plan, voice: string, at: number, dur: number, sent?: boolean): Record<string, ParamTrack> | undefined;
/**
 * Pitch of a step event, in semitones, looking tables up as they stand at `at`. `nth`: under `each` (#1245), the chord
 * built on the nth lowest note its `on=` holds, not the lowest.
 */
export declare function pitchOf(p: Plan, e: StepEvent, at: number, nth?: number): number;
/** Which of its own chords the `nth` note of a step is on (`each`), the rest of `nth` counting what a sum adds (decision 153). */
export declare const ownNote: (p: Plan, e: StepEvent, at: number, nth: number) => number;
/** Where a step event is on its grid at `at` (`pitchOf`, in the grid's own steps); null where it plays nothing. */
export declare function placeOf(p: Plan, e: StepEvent, at: number, nth?: number): Resolved | null;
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
export declare function modulation(p: Plan, m: Series, from: number, to: number, pick?: number): Point[];
/**
 * How many entries the chord a held pitch term holds at a time has (#978): a chord held under the term that starts notes
 * voices each note once an entry, as Strudel's `add` does (`n("[0,4,7]").add("<0 12>")` plays the chord on each step).
 * A step alone, a ramped term (it reads a chord's first entry) and an empty one: 1.
 */
export declare function chordSizeAt(p: Plan, of: Series, when: number): number;
/**
 * A held series' step in force at a time (a kit read under the term that starts notes: the number that picks the
 * member, decision 029); a static one holds its first.
 */
export declare function heldAt(p: Plan, of: Series, when: number): StepEvent | null;
/**
 * The step a series sounds at a time, as drawn on its lap: null where it rests there (decision 143: a moving amount read
 * at a step, where a rest sets nothing). A static one sounds its first.
 */
export declare function soundingAt(p: Pick<Plan, 'result' | 'statics'>, of: Series, when: number): StepEvent | null;
/**
 * A level line as one note of a chord reads it (decision 156): of each chord of levels, `[1,.5,.3]`, its own, paired as
 * written, the last for the notes past it; a single level is every note's. Read by no chord's note (`tone` absent), a chord
 * of levels is its loudest.
 */
export declare function levelFor(m: Series, tone: number | undefined): Series;
/**
 * A volume stream over [from, to): its level at `from`, then each change.
 * Levels are the values as written (map=amp: 1 full, 0 silent); a rest is
 * silence; a stream that doesn't move holds its first value.
 */
export declare function levelSeries(p: Plan, m: Series, from: number, to: number, written?: number, signed?: boolean, unset?: boolean): Point[];
/**
 * A series' value at a time: held series hold their last point; ramped ones
 * (any point with ramp) are interpolated between the points around it.
 */
export declare function valueThen(s: readonly Point[], time: number): number;
/** Values multiplied: levels, a share's factors. */
export declare const product: (xs: readonly number[]) => number;
export declare const total: (xs: readonly number[]) => number;
/**
 * Several streams over one span as one: `combine` of their values at each moment any of them changes (a sum of semitones,
 * a product of levels), ramped where one ramps there; just `combine` of nothing at `from` where there is none. A step one
 * takes while another is on its way stays a step: there up to it, and from it on. In one pass over the points (a drone's
 * note is long: a search at each would be quadratic).
 */
export declare function joined(parts: readonly (readonly Point[])[], combine: (values: readonly number[], at: number) => number, from: number): Point[];
