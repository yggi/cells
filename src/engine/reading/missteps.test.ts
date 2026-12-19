import { describe, expect, it } from 'vitest';
import { CORRECTION_REACH, CORRECTION_STEPS, inClasses, withoutMissteps } from './missteps';
import type { HeardNote } from './phrase';

const A_MINOR = [9, 11, 0, 2, 4, 5, 7];
const C_MAJOR = [0, 2, 4, 5, 7, 9, 11];
const G_MAJOR = [7, 9, 11, 0, 2, 4, 6];

const note = (n: number, position: number, end: number | null, source = 'Ada'): HeardNote => ({
  note: n,
  velocity: 100,
  source,
  position,
  end,
});

describe('a corrected misstep (yggi/jambot#747, yggi/jambot#580 rung 5)', () => {
  it('drops a short note off the key followed at once by a neighbour on it', () => {
    // (G# in A minor, then A 40 ms later at 120 bpm: 0.32 of a step)
    const wrong = note(68, 4, 4.32);
    const right = note(69, 4.32, 6);
    expect(withoutMissteps([wrong, right], A_MINOR)).toEqual([right]);
    // (a semitone down or two up, either way, is a neighbour too)
    for (const [miss, meant] of [
      [70, 69],
      [66, 64],
      [61, 62],
    ] as const)
      expect(withoutMissteps([note(miss, 0, 0.3), note(meant, 0.3, 2)], A_MINOR).map((n) => n.note)).toEqual([meant]);
  });

  it('keeps it where the correction comes later than CORRECTION_STEPS, or lies further than CORRECTION_REACH', () => {
    expect([CORRECTION_STEPS, CORRECTION_REACH]).toEqual([0.6, 2]);
    const late = [note(68, 4, 4.5), note(69, 4 + CORRECTION_STEPS + 0.01, 6)];
    expect(withoutMissteps(late, A_MINOR)).toEqual(late);
    const far = [note(68, 4, 4.2), note(71, 4.2, 6)];
    expect(withoutMissteps(far, A_MINOR)).toEqual(far);
  });

  it('keeps a chromatic passing note a tight hand plays a sixteenth before its neighbour', () => {
    // (G A A# B in A minor, sixteenths 10 ms off: the A# comes a step before the B)
    const run = [note(67, 0, 1), note(69, 1.05, 2), note(70, 1.98, 3), note(71, 3.04, 4)];
    expect(withoutMissteps(run, A_MINOR)).toEqual(run);
  });

  it('keeps a note on the key whatever follows it, and one off the key followed by another off it', () => {
    const onIt = [note(69, 0, 0.3), note(70, 0.3, 2)];
    expect(withoutMissteps(onIt, A_MINOR)).toEqual(onIt);
    const both = [note(68, 0, 0.3), note(70, 0.3, 2)];
    expect(withoutMissteps(both, A_MINOR)).toEqual(both);
  });

  it('keeps one held longer than CORRECTION_STEPS, a note meant, not slipped', () => {
    const held = [note(68, 4, 5), note(69, 4.3, 6)];
    expect(withoutMissteps(held, A_MINOR)).toEqual(held);
  });

  it('reads one still held as a slip where its correction comes', () => {
    const live = [note(68, 4, null), note(69, 4.3, null)];
    expect(withoutMissteps(live, A_MINOR)).toEqual([live[1]]);
  });

  it('corrects a source by its own notes only: another player’s note is no correction', () => {
    const two = [note(68, 4, 4.3, 'Ada'), note(69, 4.3, 6, 'Bo')];
    expect(withoutMissteps(two, A_MINOR)).toEqual(two);
  });

  it('reads the scale it is given: an F# before a G is a slip in C major, and a note meant in G major', () => {
    const slip = [note(66, 0, 0.3), note(67, 0.3, 2)];
    expect(withoutMissteps(slip, C_MAJOR).map((n) => n.note)).toEqual([67]);
    expect(withoutMissteps(slip, G_MAJOR)).toEqual(slip);
  });

  it('keeps every note in the order heard, the same objects', () => {
    const heard = [note(60, 0, 1), note(68, 1, 1.2), note(69, 1.2, 2), note(72, 2, 3)];
    const kept = withoutMissteps(heard, A_MINOR);
    expect(kept).toEqual([heard[0], heard[2], heard[3]]);
    expect(kept[1]).toBe(heard[2]);
  });
});

describe('pitch classes', () => {
  it('hold a note in every octave, below 0 too, whatever octave the classes are written in', () => {
    for (let n = -12; n < 128; n++) {
      const pc = ((n % 12) + 12) % 12;
      expect(inClasses(n, [2, 21]), String(n)).toBe(pc === 2 || pc === 9);
    }
  });
});

describe('a misstep off the chord in force (yggi/jambot#580 rung 7)', () => {
  // (A minor's i, A C E, over the first bar; its V, E G# B, over the second)
  const chordAt = (position: number) => (position < 16 ? [9, 0, 4] : [4, 8, 11]);

  it('drops a short note on the scale but off the chord, corrected onto the chord at once', () => {
    // (D over A minor, then C 40 ms later)
    const slip = [note(62, 4, 4.3), note(60, 4.3, 6)];
    expect(withoutMissteps(slip, A_MINOR, chordAt).map((n) => n.note)).toEqual([60]);
    // (against the scale alone both are meant)
    expect(withoutMissteps(slip, A_MINOR)).toEqual(slip);
  });

  it('keeps a chromatic chord tone: G# over the V is no slip, though off the scale', () => {
    const tone = [note(68, 20, 20.3), note(69, 20.3, 22)];
    expect(withoutMissteps(tone, A_MINOR, chordAt)).toEqual(tone);
    expect(withoutMissteps(tone, A_MINOR).map((n) => n.note)).toEqual([69]);
  });

  it('keeps a note whose correction lands off the chord too, and reads the scale where no chord is in force', () => {
    const missed = [note(62, 4, 4.3), note(65, 4.3, 6)];
    expect(withoutMissteps(missed, A_MINOR, chordAt)).toEqual(missed);
    const none = [note(68, 4, 4.3), note(69, 4.3, 6)];
    expect(withoutMissteps(none, A_MINOR, () => null).map((n) => n.note)).toEqual([69]);
  });

  it('keeps a tight hand’s passing tone a sixteenth before the chord tone it leads to', () => {
    const run = [note(64, 0, 1), note(62, 1.03, 2), note(60, 2.01, 3)];
    expect(withoutMissteps(run, A_MINOR, chordAt)).toEqual(run);
  });
});
