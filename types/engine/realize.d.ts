/**
 * From a compiled program + shifts to sound: the plan (every output's braid
 * flattened, once) and the notes that start in a window (`eventsBetween`).
 * Times are seconds at the code's rates; the transport scales them (tempo
 * control). Pitches become frequencies: a voice steps at its own rate ×
 * 2^(semitones/12). When clocks step is in `clocking.ts`, the braids as
 * numbers in `flatten.ts`, streams of values over a note in `series.ts`.
 */
import type { Pick } from './ast';
import { type CompileResult, type Output, type Shifts } from './program';
import { type StepEvent } from './flatten';
import { type ParamTrack, type Series, type VoiceParam } from './series';
export { SILENT } from './silence';
export interface Played {
    /** Absolute start in seconds at the code's rates. */
    readonly at: number;
    /** Its start in the code's seconds when `at` is on another clock (`retime` keeps it): what a note's own chance is keyed on, so a live play and a render agree. */
    readonly code?: number;
    readonly dur: number;
    /** Voice cell that sounds it, and at what frequency (modulation at the start included). */
    readonly voice: string;
    readonly freq: number;
    /** Pitch changes while it sounds, from modulating terms: cents relative to the start (ramp: glide there). */
    readonly bends: readonly {
        readonly at: number;
        readonly cents: number;
        readonly ramp?: boolean;
    }[];
    /** Level per channel [left, right], from the mixes. */
    readonly gains: readonly [number, number];
    /** Volume over the note: its level at the start, then each change (volume streams, a gate). */
    readonly levels: readonly {
        readonly at: number;
        readonly level: number;
        readonly ramp?: boolean;
    }[];
    /** The instrument (a mix used like a voice) it plays through, if any. */
    readonly instrument?: string;
    /** Its voice's moving parameters over the note (lpf=200..3000 * &fenv …). */
    readonly params?: Readonly<Record<string, ParamTrack>>;
    /**
     * The instruments it plays through that carry sound parameters of their own (decision 067), the innermost first,
     * each with its moving parameters over the note: a module after its voice, in series after the voice's own chain.
     */
    readonly through?: readonly {
        readonly instrument: string;
        readonly params?: Readonly<Record<string, ParamTrack>>;
    }[];
    /** The value that started it (a resonator reads it as where it's struck). */
    readonly value?: number;
    /** Its envelope (map=adsr, seconds), or absent for the voice's own. */
    readonly env?: {
        readonly attack: number;
        readonly decay: number;
        readonly sustain: number;
        readonly release: number;
    };
    /** Heard nowhere: its gains are 0 on every card that is on (a sound card's, or a MIDI card's entry: decision 064). The voices leave it out. */
    readonly unheard?: true;
    /** A note of a line stepped by a stepless one (`Clock.held`, #1234): let go where a piece takes over, and struck there by the one taking over (`lastingAt`). */
    readonly lasting?: true;
    /** A note of a line that ties (#1244): where the same note sounds up to its start, it holds on, not struck again. */
    readonly ties?: true;
    /** The MIDI cards' entries it goes out on (those switched on): MIDI out sends it there and nowhere else. */
    readonly midi?: Output['midi'];
    /** The output it comes from (`Output.id`), when asked for (`eventsBetween(…, true)`): which mixes' wheels hear it (Cell studio's audio wiring). */
    readonly output?: string;
    /** With `output`: its gains beside its output's (its voice's `gain=`, a kit member's place, a moving `pan=`): what it reaches each mix of the output's at, times its level there. */
    readonly own?: readonly [number, number];
    /**
     * A drone's note (a voice alone, decision 028): held from where play starts until play stops or the piece ends, so it
     * isn't articulated (no gate shortened under it); `dur` is to the piece's end, to where the asker stops listening, or
     * HELD at most (then it is struck again).
     */
    readonly held?: true;
    /**
     * A glide's run (`glide=`, its voice's): the notes it is made of, each as it would sound alone (its start, length,
     * frequency and its own bends), and the slide's time. The run plays as one note; MIDI out sends its notes, each
     * overlapping the next by the slide (#334: a synth hears a legato run, and Convert to cells reads it back).
     */
    readonly legato?: {
        readonly glide: number;
        readonly notes: readonly RunNote[];
    };
}
/** A note of a glide's run, as it would sound alone (`Played.legato`). */
interface RunNote {
    readonly at: number;
    readonly dur: number;
    readonly freq: number;
    readonly bends: Played['bends'];
}
/** How long a drone's note is held at a time, at most (s): ten minutes, then it is struck again. What moves in it (a vibrato, a level, a moving parameter) is worked out a note at a time, so this bounds that work. */
export declare const HELD = 600;
/** Where a run of windows began and where its listener stops: a drone's note starts at `begins` (0, the piece's start, by default) and is held to `until` at most. */
export interface Held {
    readonly begins?: number;
    readonly until?: number;
}
/** A drone: a voice alone, its own pitch held (its own pitch= and the levels in its product move it). */
interface DroneTrack {
    readonly output: Output;
    readonly mods: readonly Series[];
    readonly levels: readonly Series[];
}
interface PlanTrack extends Series {
    readonly output: Output;
    readonly clock: string;
    readonly mods: readonly Series[];
    /** A kit read held under the term that starts notes: its number picks the member (decision 029). */
    readonly picker?: Series;
    /** Volume streams (map=amp). */
    readonly levels: readonly Series[];
    /** The selectors it plays through, with the entry that picks it (and how many entries they read). */
    readonly selects: readonly {
        readonly series: Series;
        readonly entry: number;
        readonly entries: number;
    }[];
    /** When it stops, in seconds (laps= on a cell that drives it); Infinity if it loops. */
    readonly end: number;
    /**
     * Its line's `legato=` (#94): the share of its written length (its steps) each note sounds, its end then placed by the
     * time map as its onset is (#120), a number (1: as written), or cells read at the note's onset (their product, scaled by
     * a range when one is written).
     */
    readonly share: number | {
        readonly range: readonly [number, number] | null;
        readonly series: readonly Series[];
        readonly own: number;
    };
    /**
     * Its line's `pan=` (#739, as `legato=` is a line's): where the notes it plays sit, read at each onset, a balance after
     * its voice's own; null where the line writes none, or is the voice itself (a voice alone: its pan= is its voice's).
     */
    readonly place: number | {
        readonly range: readonly [number, number] | null;
        readonly series: readonly Series[];
    } | null;
}
/** The static part of playback (braids flattened); pitches are resolved per moment. */
export interface Plan {
    readonly result: CompileResult;
    readonly statics: Shifts;
    readonly muted: ReadonlySet<string>;
    readonly tracks: readonly PlanTrack[];
    /** Drones (decision 028): voices alone, each one held note; they don't end the piece or give it a length. */
    readonly drones: readonly DroneTrack[];
    readonly played: ReadonlySet<string>;
    /** Each voice's moving parameters: their cells as series (an envelope among them, apart). */
    readonly voiceParams: ReadonlyMap<string, Readonly<Record<string, VoiceParam>>>;
    /** Each envelope's moving slots (`attack=.3..0.01 * &style[bite]`, #411): read at each note's start (`envelopeAt`). */
    readonly envParams: ReadonlyMap<string, Readonly<Record<string, VoiceParam>>>;
    /** When the piece ends, in seconds: the last track's end — Infinity if anything loops (or nothing plays). */
    readonly end: number;
    /** A cell's values as a series, read as a moving parameter reads it (`levelSeries`): `styleAt` reads a style's axes so. */
    readonly seriesOf: (cell: string, pick?: Pick | null, shift?: number) => Series;
    /**
     * The harmonies struck anew at a second of the piece (#1222): a live host's line loaded with other notes (the keys held,
     * `withHeldNotes`), where the text alone can't say when. A figure over one counts its steps from there, so a chord
     * struck starts it again from its first note, as a score's chord does. Set by the player at a load (`struckAnew`).
     */
    readonly struck?: ReadonlyMap<string, number>;
    /**
     * The chord sounding where a live host's load took over, by output (#1243): its notes in semitones (MIDI's numbers),
     * and the second of this piece it took over at. A line under `lead` leads the step under way there from it, as it
     * leads any step from the one before. Set by the player at a load.
     */
    readonly led?: ReadonlyMap<string, {
        readonly at: number;
        readonly notes: readonly number[];
    }>;
    /**
     * A moving amount (decision 143, point 3): the value a stepped cell sounds at a second, null where it rests (a rest sets
     * nothing there). Read where a step begins by the steps whose ratchet or chance it gives (`x*&r`, `x?&p`, `chance=&p`).
     */
    readonly amountAt?: (cell: string, at: number) => number | null;
}
/**
 * The plan with `cells` struck anew at `at`, a second of the piece (#1222), beside those it says already: for a host that
 * plans windows itself (a live MIDI out) and loads the keys held as a line, as the player does at each load.
 */
export declare function struckAnew(p: Plan, cells: Iterable<string>, at: number): Plan;
/**
 * When an output stops: laps= on its cell, the chain of cells that step it, its
 * clock, or a selector it plays through — the earliest of those. Infinity: it loops.
 */
export declare function endOf(result: CompileResult, statics: Shifts, o: Output): number;
/** Where a drone stops (decision 028): where the rest of the piece ends (laps=), or never — a drone alone doesn't end it. */
export declare function droneEnd(result: CompileResult, statics: Shifts): number;
/** A number in [0, 1) from a text: the same text, the same number (cyrb53). */
export declare function chanceOf(text: string): number;
/** The entries a selector picks right now. */
export declare function picksNow(result: CompileResult, statics: Shifts, name: string, seconds: number): Set<number>;
export declare const chainMuted: (result: CompileResult, table: string, muted: ReadonlySet<string>) => boolean;
/** An output's level per channel, leaving out mixes (or sound cards) that are switched off. */
export declare function liveGains(o: Output, muted: ReadonlySet<string>): [number, number];
/**
 * An output's level as heard (decision 064): on a sound card, its gains there (`liveGains`); on MIDI cards alone, the
 * loudest of its entries' gains there, in the middle (a MIDI card is heard as well as sent). A send is heard only in what
 * it feeds.
 */
export declare function heardGains(o: Output, muted: ReadonlySet<string>): [number, number];
/** What a read head's return or a resonator ringing alone in a mix reaches the sound card at, with what is switched off. */
export declare function returnGains(x: {
    readonly parts: Output['parts'];
    readonly through: Output['through'];
}, muted: ReadonlySet<string>): [number, number];
/** Is it heard: on, and reaching a card (a sound card, or a MIDI card: decision 064) through what is on (a send: into what it feeds)? */
export declare function outputSounds(result: CompileResult, o: Output, muted: ReadonlySet<string>): boolean;
/** Does it play at all: heard (`outputSounds`), or sent on a MIDI card that is on (`outputSent`)? What the plan plays. */
export declare function outputPlays(result: CompileResult, o: Output, muted: ReadonlySet<string>): boolean;
/**
 * A line's events laid on a lap of `lap` steps, which it comes round at (#116, decision 040: a restart, `%nm`, on a tapped line
 * runs it n bars before it comes round): its braid begins again at each lap, a step past the lap is dropped (a note
 * that crosses it cut there), and a braid shorter than the lap repeats up to its end. Without one a tapped line walks
 * its own braid across the bar line, as a melody does.
 */
export declare function comeRound(events: readonly StepEvent[], period: number, lap: number): {
    period: number;
    events: StepEvent[];
};
/**
 * A line's events where it comes round on another's strikes (`step=16n%&chords`, decision 121): its braid begins again at
 * each strike and lasts until the next, cut there (a note that crosses it cut too), repeating up to it where it is
 * shorter; the lap is the other's, in the line's steps. A strike after the lap's first is wrapped round its end, so
 * what plays before the first strike is the last one's.
 */
export declare function strikeRound(events: readonly StepEvent[], period: number, strikes: readonly number[], lap: number): {
    period: number;
    events: StepEvent[];
};
/** What to play. A program with errors plays nothing: it may name cells it doesn't have. */
export declare function plan(result: CompileResult, statics: Shifts, muted?: ReadonlySet<string>): Plan;
/**
 * A meter's swing in a bar, as the plan plays it (decision 081): its levels, each bar's share where a cell moves it; null
 * where it doesn't swing. For a host that builds its performer's frames from a cells meter, one bar at a time.
 */
export declare function swingOfBar(p: Plan, meter: string, bar: number): readonly {
    readonly level: string;
    readonly share: number;
}[] | null;
/** Which voice a number plays on, and that voice's base frequency. */
export declare function voiceFor(result: CompileResult, o: Output, value: number): {
    voice: string;
    freq: number;
} | null;
/** The member a kit read held under a melody picks at a moment (decision 029); null: none, or the output has no such read. */
export declare function kitPickAt(p: Plan, o: Output, at: number): string | null;
/**
 * Everything that starts in [from, to). The triggering term's pitch (tables as
 * they stand at that moment) plus every modulating term sets the voice's rate:
 * freq = voice rate × 2^(semitones / 12). A kit read takes its number as an index and adds no pitch (decision 029).
 * `outputs`: each note names the output it comes from (for the audio: which mixes' wheels hear it); left out,
 * a note is only what sounds.
 */
export declare function eventsBetween(p: Plan, from: number, to: number, outputs?: boolean, held?: Held): Played[];
/** A note's moving parameters and its instruments' (decision 067), their points on another clock (`at`: a tape's time map, the player's). */
export declare const retimedParams: (e: Played, at: (x: number) => number) => {
    params?: Played["params"];
    through?: Played["through"];
};
/**
 * Several streams over one note as one: their value at each moment any of them changes, `combine` folding the values
 * (a sum of semitones, a product of levels); ramped where one ramps there. In one pass over the points (a drone's note
 * is long: `valueThen` at each point would be quadratic).
 */
export declare function merged<T extends {
    at: number;
    ramp?: boolean;
}>(series: readonly (readonly T[])[], v: (x: T) => number, combine: (a: number, b: number) => number, unit: number): {
    at: number;
    value: number;
    ramp?: boolean;
}[];
/** What a key pressed into an instrument asks (decision 129): its cell, its key, how hard, from when. */
export interface Press {
    /** The voice it sounds: a voice cell of the piece, a kit's member among them, by name. */
    readonly voice: string;
    /** Semitones from C4, in concert pitch (a MIDI key less 60); absent: the voice's own 0, its reference, as written. */
    readonly key?: number;
    /** How hard, 0 to 1 (a MIDI velocity over 127): the note's level is its square, as MIDI out sends a level back. */
    readonly velocity: number;
    /** Seconds, on the piece's clock. */
    readonly at: number;
}
/**
 * A key pressed into an instrument (decision 129): the note a line playing its voice would start there, held open
 * (`dur` HELD, `held`, so its gate isn't shortened) until a release closes it. It sounds as the first output that plays
 * the voice sounds it (the line's gain in the mix, the instruments it plays through, its envelope, the MIDI entries it
 * goes out on), or, where no output plays it, as the voice alone would; at its own key, in concert pitch, not the
 * line's. A string: why it can't be pressed.
 */
export declare function pressedNote(p: Plan, press: Press): Played | string;
