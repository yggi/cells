/**
 * Missteps (yggi/jambot#747, yggi/jambot#580 rung 5): a player who strikes a wrong key and corrects it at once meant the
 * second note, not both. A note is heard as such a slip, and dropped before a phrase is read, where it is off the scale,
 * short, and the same source strikes a note on the scale at most `CORRECTION_REACH` semitones from it within
 * `CORRECTION_STEPS` of its onset. The margins are fractions of a step: a correction comes in tens of milliseconds, where
 * a tight hand's chromatic passing sixteenth comes a whole step before its neighbour, and is kept.
 *
 * Given the chord in force (`chordAt`, its pitch classes at a position), a note is read against the chord where one is in
 * force, and against the scale where none is: a short note off the chord, in the scale or not, that the same source
 * corrects onto the chord within the same margins is a slip too, and a chromatic chord tone (a secondary dominant's
 * leading tone) is none. Without `chordAt` a note is read against the scale alone, as Jambot's Muse read it before the
 * lift.
 *
 * Pure: pitch classes in, the notes kept out.
 *
 * Lifted from yggi/jambot packages/engine/src/missteps.ts @ f9ab343 (yggi/jambot#580 rung 7, #512 rung 2): the key is
 * its scale's pitch classes, and the chord in force is new.
 */
import type { HeardNote } from './phrase';
/** How soon a correction follows a slip, and how long the slip sounds at most: 0.6 of a step, 75 ms at 120 bpm. */
export declare const CORRECTION_STEPS = 0.6;
/** How far, in semitones, the note meant lies from the slip: the keys either side, and the next ones. */
export declare const CORRECTION_REACH = 2;
/** The pitch classes in force at a position (a chord's), or null where none is. */
export type PitchClassesAt = (position: number) => readonly number[] | null;
/** Whether a note's pitch class is one of these. */
export declare const inClasses: (note: number, classes: readonly number[]) => boolean;
/**
 * The notes heard, a corrected misstep left out, in the order heard: the same objects. `scale` is the key's pitch
 * classes; `chordAt`, where given, the chord in force at a position.
 */
export declare function withoutMissteps<N extends HeardNote>(notes: readonly N[], scale: readonly number[], chordAt?: PitchClassesAt): N[];
