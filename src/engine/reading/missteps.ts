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
export const CORRECTION_STEPS = 0.6;

/** How far, in semitones, the note meant lies from the slip: the keys either side, and the next ones. */
export const CORRECTION_REACH = 2;

/** The pitch classes in force at a position (a chord's), or null where none is. */
export type PitchClassesAt = (position: number) => readonly number[] | null;

const pcOf = (note: number) => ((note % 12) + 12) % 12;

/** Whether a note's pitch class is one of these. */
export const inClasses = (note: number, classes: readonly number[]): boolean => classes.some((c) => pcOf(c) === pcOf(note));

/** Whether a note sits where a correction may land, and so is no slip: on the chord in force where one is, else on the scale. */
function fits(n: HeardNote, scale: readonly number[], chordAt?: PitchClassesAt): boolean {
  const chord = chordAt?.(n.position);
  return inClasses(n.note, chord ?? scale);
}

/** Whether `wrong` is a slip `right` corrects (see the module's comment). */
function corrects(wrong: HeardNote, right: HeardNote, scale: readonly number[], chordAt?: PitchClassesAt): boolean {
  const gap = right.position - wrong.position;
  const apart = Math.abs(right.note - wrong.note);
  return right.source === wrong.source && gap > 0 && gap <= CORRECTION_STEPS && apart > 0 && apart <= CORRECTION_REACH && fits(right, scale, chordAt);
}

/**
 * The notes heard, a corrected misstep left out, in the order heard: the same objects. `scale` is the key's pitch
 * classes; `chordAt`, where given, the chord in force at a position.
 */
export function withoutMissteps<N extends HeardNote>(notes: readonly N[], scale: readonly number[], chordAt?: PitchClassesAt): N[] {
  return notes.filter((wrong) => {
    if (fits(wrong, scale, chordAt)) return true;
    // (one still held is short as far as it has sounded: its correction says it slipped)
    if (wrong.end !== null && wrong.end - wrong.position > CORRECTION_STEPS) return true;
    return !notes.some((right) => corrects(wrong, right, scale, chordAt));
  });
}
