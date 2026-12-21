/**
 * Sameness: do two texts sound the same, at some rung of decision 050's ladder? The sound rungs (S); the text rungs (E)
 * are `identity.ts`'s. Every tool that rewrites a piece promises S1 (decision 049): Migrate, Normalise and Shorten check a
 * rewrite against it before they offer or apply it. Lifted out of `shorten/harness.ts` (#155). Pure.
 *
 *  - S1 `soundsIdentical`: every event alike to the ear (decision 070, `HEARD`), voice (by its sound, and on a MIDI card
 *    what it sends: decision 057), onset, length, pitch, gains, bends, levels, moving parameters, envelope, a noise by its
 *    colour and level; and a sound tape's read head, which plays no event, by what it plays back (#1242); the snapshot's hashes stay exact, stricter than S1; over
 *    the whole piece (`wholeWindow`): what the tools check a rewrite by. `samePiece` is S1 over the first minute, kept for the tests of equal spellings and its public subpath.
 *  - S2 `playsSameNotes`: every event's voice (as S1 reads it), onset, length and pitch alike to the ear, gains and the rest free.
 *  - S3 `sameNotes`: the named cells' flattened steps alike.
 *  - `residual`: where S2 fails, the notes each text plays that the other doesn't (#967), read by the same matcher, so
 *    `playsSameNotes(a, b)` is `residual(a, b)` empty (law L22).
 *  - `soundResidual` and `stepsResidual` do the same for S1 and S3 (#985): each rung's remainder, empty exactly where the
 *    rung holds (laws L25, L26).
 */
import { compileSource } from './compile';
import { type CompileOptions } from './program';
type Result = ReturnType<typeof compileSource>;
/** S3: do these cells play the same notes (value, place, length) in both programs? Their `from` lines read through `options`. */
export declare function sameNotes(a: string, b: string, names: readonly string[], options?: CompileOptions): boolean;
/**
 * How many seconds two spellings are compared over: the tools' check and the tests of equal spellings use the same. A minute is
 * the longest cycle of most pieces (the longest layers, a day in the sun pieces or twenty minutes in Royal, are never run to the end).
 */
export declare const SAMENESS_SECONDS = 60;
/**
 * What a listener can't tell apart (decision 070, #483): each threshold a fraction of the smallest difference people hear
 * in the best conditions, so two texts S1 calls identical sound alike to every listener, not to most. The sources and the
 * fractions are the decision's.
 *  - `cents`: pitch, a note's, a bend's and a voice's own, 0.5 cent (the frequency JND is about 2 to 5 cents for tones
 *    in the middle of hearing, 0.2 to 0.3 %: Wier, Jesteadt & Green 1977; Moore 2012).
 *  - `db`: level, per channel, 0.1 dB (the intensity JND is about 0.5 to 1 dB: Jesteadt, Wier & Green 1977; an
 *    interaural level difference about 0.5 to 1 dB: Mills 1960).
 *  - `seconds`: where a note starts and ends, 0.25 ms (two onsets about 1 to 2 ms apart are heard as two: Zera & Green
 *    1993; a gap in noise about 2 to 3 ms: Fitzgibbons & Wightman 1982).
 *  - `silent`: an amplitude below −100 dB is none.
 */
export declare const HEARD: {
    readonly cents: 0.5;
    readonly db: 0.1;
    readonly seconds: 0.00025;
    readonly silent: 0.00001;
};
/** Does the whole piece play the same notes (voice, onset, length, pitch, level per channel, bends, volumes, moving parameters, envelope) in both, for its first minute? */
export declare function samePiece(a: string, b: string, until?: number): boolean;
/**
 * The longest a piece is compared over to its end, in seconds: twenty minutes, past every example that ends (BWV 847 is
 * 189 s), short of a day-long piece (law=fiveto12), which is compared over its first twenty minutes.
 */
export declare const WHOLE_PIECE_LIMIT = 1200;
/**
 * Where two pieces are compared to (#180): the later of their ends, each piece's end where it ends (laps=) and its first
 * minute where it goes on (`SAMENESS_SECONDS`), at most `WHOLE_PIECE_LIMIT`.
 */
export declare function wholeWindow(a: Result, b: Result): number;
/**
 * S1, **sounds identical** (#180; the owner: the snapshot's `notes` and `events` hashes agree): every event alike, its
 * voice, onset, length, pitch, gains, bends, levels, moving parameters and envelope, over the whole piece (`wholeWindow`),
 * or to `until` seconds. A text's `from` lines (decision 054) read through `options`.
 */
export declare function soundsIdentical(a: string, b: string, until?: number, options?: CompileOptions): boolean;
/** S1 over two pieces compiled: a piece with its numbers moved (`movesOf`, #1081) against the text compiled with the value written. */
export declare function resultsSoundIdentical(a: Result, b: Result, until?: number): boolean;
/** S2, **plays the same notes** (#180): every event's voice, onset, length and pitch alike, its gains and the rest free, over the whole piece or to `until`. */
export declare function playsSameNotes(a: string, b: string, until?: number, options?: CompileOptions): boolean;
/** A note of a residual: its voice's name in its own text, where it starts and how long it lasts (seconds), its pitch in Hz (null for a noise). */
export interface ResidualNote {
    readonly voice: string;
    readonly at: number;
    readonly dur: number;
    readonly freq: number | null;
}
/**
 * The notes one text plays and the other doesn't (#967): `missing`, what `heard` plays that `model` doesn't, and `extra`,
 * what `model` plays that `heard` doesn't, each in time order. A note is read as S2 reads it (its voice by its sound,
 * decision 057; its onset, length and pitch within decision 070's thresholds), and the two are matched by S2's own
 * matcher, so the residual is empty exactly where `playsSameNotes` holds. Notes alike in all but their channels count once,
 * as S2 hears them. Over the whole piece (`wholeWindow`), or to `until` seconds; `from` lines read through `options`.
 * Throws where either text doesn't compile.
 */
export declare function residual(heard: string, model: string, until?: number, options?: CompileOptions): {
    readonly missing: ResidualNote[];
    readonly extra: ResidualNote[];
};
/** An event of S1's residual: a note of the residual, and what else S1 hears of it: its level per channel, and its bends, levels, moving parameters and envelope. */
export interface ResidualEvent extends ResidualNote {
    readonly gains: readonly [number, number];
    readonly rest: unknown;
}
/**
 * S1's remainder (#985): `missing`, the events `heard` plays that `model` doesn't, and `extra`, those `model` plays that
 * `heard` doesn't, each in time order. Each event is read as S1 reads it (voice by its sound, onset, length, pitch, levels
 * per channel within decision 070's thresholds, bends, volumes, moving parameters, envelope; a noise by its colour and
 * level; events alike but for their channels summed, the silent left out) and matched by S1's own matcher. So it is empty
 * exactly where `soundsIdentical` holds (law L25): a note heard otherwise is one missing and one extra. Over the whole
 * piece (`wholeWindow`), or to `until` seconds; `from` lines read through `options`. Throws where either text doesn't
 * compile.
 */
export declare function soundResidual(heard: string, model: string, until?: number, options?: CompileOptions): {
    readonly missing: ResidualEvent[];
    readonly extra: ResidualEvent[];
};
/** A step of S3's residual: the cell it is in, and the step as S3 reads it (`place:length:value:table`). */
export interface ResidualStep {
    readonly cell: string;
    readonly step: string;
}
/**
 * S3's remainder (#985): for each named cell, the steps `heard` writes that `model` doesn't (`missing`) and those `model`
 * writes that `heard` doesn't (`extra`). A step is read as S3 reads it (its place, its length, its value moved, the table
 * it reads), and the two lists are matched in order: each step of `heard` takes the next of `model` alike to it, so a step
 * moved in the order counts, as S3 counts it. So it is empty exactly where `sameNotes` holds (law L26). A name a text
 * doesn't define has no steps in it. `from` lines read through `options`. Throws where either text doesn't compile.
 */
export declare function stepsResidual(heard: string, model: string, names: readonly string[], options?: CompileOptions): {
    readonly missing: ResidualStep[];
    readonly extra: ResidualStep[];
};
export {};
