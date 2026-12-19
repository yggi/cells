import { describe, expect, it } from 'vitest';
import { CLOCK_4_4, clockOf, EARLIEST, EMPTY_BAR, type HeardNote, LATEST, phrasesOf, readHeard, readPhrase } from './phrase';
import { BAR_4_4, type Bar } from './style';

const BAR_STEPS = BAR_4_4.steps;

/** Bars of other meters, in sixteenths, their pulses where `barOf` lays them. */
const BARS: Record<string, Bar> = {
  '2/4': { steps: 8, pulses: [0, 4] },
  '3/4': { steps: 12, pulses: [0, 4, 8] },
  '4/4': BAR_4_4,
  '5/4': { steps: 20, pulses: [0, 4, 8, 12, 16] },
  '6/8': { steps: 12, pulses: [0, 6] },
  '7/8': { steps: 14, pulses: [0, 6, 10] },
  '12/8': { steps: 24, pulses: [0, 6, 12, 18] },
};

/** Notes struck at these positions, each released at `end` or held. */
const heard = (positions: number[], end?: (p: number) => number | null): HeardNote[] =>
  positions.map((position) => ({
    note: 60,
    velocity: 100,
    source: 'a hand',
    position,
    end: end ? end(position) : null,
  }));
const positionsOf = (notes: HeardNote[]) => notes.map((n) => n.position);

describe('phrases', () => {
  it('end at an empty bar and not at a shorter rest (Q12)', () => {
    const short = heard([0, 4, 4 + EMPTY_BAR - 1]);
    expect(phrasesOf(short)).toHaveLength(1);
    const empty = heard([0, 4, 4 + EMPTY_BAR]);
    expect(phrasesOf(empty).map(positionsOf)).toEqual([[0, 4], [4 + EMPTY_BAR]]);
  });

  it('are one at any silence shorter than a bar, whatever the notes in between', () => {
    for (let gap = 1; gap < EMPTY_BAR; gap++) expect(phrasesOf(heard([0, gap]))).toHaveLength(1);
    expect(phrasesOf(heard([0, EMPTY_BAR]))).toHaveLength(2);
  });

  it('count from a note’s release, so a held note keeps the phrase going', () => {
    const held = heard([0, 2 * BAR_STEPS], (p) => (p === 0 ? 2 * BAR_STEPS - 4 : null));
    expect(phrasesOf(held)).toHaveLength(1);
    expect(phrasesOf(heard([0, 2 * BAR_STEPS], (p) => (p === 0 ? 2 : null)))).toHaveLength(2);
  });

  it('are found in time whatever order the notes arrived in', () => {
    const shuffled = heard([40, 2, 0, 4, 42]);
    expect(phrasesOf(shuffled).map(positionsOf)).toEqual([
      [0, 2, 4],
      [40, 42],
    ]);
  });

  it('are none in nothing', () => {
    expect(phrasesOf([])).toEqual([]);
    expect(readHeard([])).toEqual([]);
  });
});

describe('reading a phrase', () => {
  it('leaves a phrase played exactly, each note held to the next, exactly as it was', () => {
    const at = [16, 18, 20, 24, 28, 30, 31];
    const exact = heard(at, (p) => (at[at.indexOf(p) + 1] ?? 32) as number);
    expect(readPhrase(exact)).toEqual(exact);
  });

  it('keeps a rest that is a rest, and only its length', () => {
    // A quarter note, then a quarter rest, then the rest of the bar legato.
    const at = [16, 24, 28, 30];
    const ends = new Map([
      [16, 20],
      [24, 28],
      [28, 30],
      [30, 32],
    ]);
    const exact = heard(at, (p) => ends.get(p)!);
    expect(readPhrase(exact)).toEqual(exact);
  });

  it('reads a release short of the next onset as articulation, not a rest, when the player does it throughout', () => {
    const at = [16, 20, 24, 28];
    const staccato = heard(at, (p) => p + 3);
    expect(readPhrase(staccato).map((n) => n.end)).toEqual([20, 24, 28, 32]);
    // Eighths held a step, the bar's last note aside, whose silence to the bar's end is a rest of its own.
    const eighths = heard([16, 18, 20, 22], (p) => p + 1);
    expect(
      readPhrase(eighths)
        .map((n) => n.end)
        ?.slice(0, 3),
    ).toEqual([18, 20, 22]);
  });

  it('does not make a rest of a release that is only loose', () => {
    // Releases and onsets a fraction of a step either side of the next onset.
    const at = [16.3, 19.8, 24.2, 27.7, 32.3];
    const ends = [19.5, 24.6, 27.5, 32.4, 35.7];
    const notes = at.map((position, i) => ({ ...heard([position])[0]!, end: ends[i]! }));
    const read = readPhrase(notes);
    expect(read.map((n) => n.position)).toEqual([16, 20, 24, 28, 32]);
    expect(read.map((n) => n.end)).toEqual([20, 24, 28, 32, 36]);
  });

  it('makes a rest of a gap that stands out from the rest, of the nearest plausible length', () => {
    // Legato but for a gap of 4.1 steps after the second note.
    const notes = [
      { ...heard([16])[0]!, end: 20 },
      { ...heard([20])[0]!, end: 23.9 },
      { ...heard([28])[0]!, end: 32 },
    ];
    expect(readPhrase(notes).map((n) => n.end)).toEqual([20, 24, 32]);
  });

  it('takes an odd gap for what it is from a tight hand, and for a plausible rest from a loose one', () => {
    // A gap of 4.7 steps after the second note: five, or a quarter?
    const tight = [
      { ...heard([16])[0]!, end: 20 },
      { ...heard([20])[0]!, end: 23.3 },
      { ...heard([28])[0]!, end: 32 },
    ];
    expect(readPhrase(tight).map((n) => n.end)).toEqual([20, 23, 32]);
    const loose = [
      { ...heard([16.3])[0]!, end: 19.8 },
      { ...heard([19.7])[0]!, end: 23.3 },
      { ...heard([28.3])[0]!, end: 31.7 },
      { ...heard([31.7])[0]!, end: 34.3 },
    ];
    expect(readPhrase(loose)[1]!.end).toBe(24);
  });

  it('gives a note whose release is unknown none', () => {
    expect(readPhrase(heard([16, 20, 24])).map((n) => n.end)).toEqual([null, null, null]);
  });

  it('puts an early first note on the bar it meant, not the one before', () => {
    // Struck 0.55 of a step before the bar, which rounds to the step before it; a loose hand round the rest.
    const notes = heard([15.45, 20.3, 23.7, 28.3, 31.7]);
    expect(positionsOf(readPhrase(notes))[0]).toBe(16);
    expect(Math.round(notes[0]!.position)).toBe(15);
  });

  it('takes a phrase that all came early as one, by its offset', () => {
    const early = heard([15.6, 19.6, 23.6, 27.6, 31.6]);
    expect(positionsOf(readPhrase(early))).toEqual([16, 20, 24, 28, 32]);
  });

  it('leaves a first note where it was when the hand is tight and it is really off the beat', () => {
    const tight = heard([18.02, 20, 24, 28.02, 32]);
    expect(readPhrase(tight)[0]!.position).toBe(18);
  });

  it('pulls a first note in only to the beat it is near, not to any beat', () => {
    const loose = [20.3, 23.7, 28.3, 31.7];
    expect(readPhrase(heard([17.6, ...loose]))[0]!.position).toBe(18);
    expect(readPhrase(heard([19.45, ...loose]))[0]!.position).toBe(20);
  });

  it('keeps pitch, velocity and source, and gives every release a step past its onset', () => {
    const notes = heard([0.1, 4.1], () => 0.15).map((n, i) => ({
      ...n,
      note: 60 + i,
      velocity: 90,
    }));
    const read = readPhrase(notes);
    expect(read.map((n) => [n.note, n.velocity, n.source])).toEqual([
      [60, 90, 'a hand'],
      [61, 90, 'a hand'],
    ]);
    read.forEach((n) => expect(n.end).toBeGreaterThan(n.position));
  });

  it('reads eighths struck 0.6 of a step off, either way, as eighths', () => {
    const late = heard([16.3, 18.6, 20.4, 22.6, 24.4, 26.6, 28.4]);
    expect(positionsOf(readPhrase(late))).toEqual([16, 18, 20, 22, 24, 26, 28]);
  });

  it('reads each phrase of a performance on its own offset', () => {
    const both = heard([15.7, 19.7, 23.7, 27.7, 16 * 5 + 0.3, 16 * 5 + 4.3, 16 * 5 + 8.3]);
    expect(positionsOf(readHeard(both))).toEqual([16, 20, 24, 28, 80, 84, 88]);
  });
});

describe('a clock of one bar', () => {
  it('lays the bar end to end, its beats its pulses, before the start too', () => {
    const c = clockOf(BARS['7/8']!);
    expect([0, 5, 6, 13, 14, 20, 27, -1].map(c.barAt)).toEqual([0, 0, 0, 0, 1, 1, 1, -1]);
    expect([0, 5, 6, 10, 13, 14, 20, 24, -1].map(c.beatAt)).toEqual([0, 0, 1, 2, 2, 3, 4, 5, -1]);
    expect([0, 1, 2, 3, 4, 5, -1].map(c.beatStart)).toEqual([0, 6, 10, 14, 20, 24, -4]);
    expect([c.barStart(2), c.barSteps(5)]).toEqual([28, 14]);
    expect([0, 3, 4, 15, 16, 17].map(CLOCK_4_4.beatAt)).toEqual([0, 0, 1, 3, 4, 4]);
  });
});

describe('phrases on other meters (yggi/jambot#260)', () => {
  it('end at an empty bar of the meter and not at a shorter rest, 4/4’s 15 steps being the bar less a step only in 4/4 (finite: every meter)', () => {
    for (const [name, b] of Object.entries(BARS)) {
      const clock = clockOf(b);
      const bar = b.steps - 1;
      expect(phrasesOf(heard([0, 4, 4 + bar - 1]), clock).length, name).toBe(1);
      expect(phrasesOf(heard([0, 4, 4 + bar]), clock).map(positionsOf), name).toEqual([[0, 4], [4 + bar]]);
    }
    // In 4/4 it is the constant it was.
    expect(phrasesOf(heard([0, 4, 4 + EMPTY_BAR]), clockOf(BAR_4_4))).toHaveLength(2);
  });
});

/** Eighths `0 2 4 2 0` on the beat from bar 1, every onset `late` steps late and off it by a jitter of under a 25th of a step. */
const eighths = (late: number) => heard([0, 2, 4, 6, 8].map((at, i) => 16 + at + late + [0.04, -0.03, 0.05, -0.02, 0.01][i]!));

describe('a hand late or early by a steady latency (yggi/jambot#580)', () => {
  it('reads eighths played on the beat by a tight hand 70 ms late on the beat, not a sixteenth later (the owner’s example)', () => {
    // (at 120 bpm a step is 125 ms: 70 ms is 0.56 of a step, past the halfway, where the nearest step reads `1 3 5 7 9`)
    expect(positionsOf(readPhrase(eighths(0.56)))).toEqual([16, 18, 20, 22, 24]);
    expect(positionsOf(readPhrase(eighths(0.4)))).toEqual([16, 18, 20, 22, 24]);
  });

  it('reads them on the beat from a hand 70 ms early too', () => {
    expect(positionsOf(readPhrase(eighths(-0.56)))).toEqual([16, 18, 20, 22, 24]);
  });

  it('keeps a tight hand’s offbeats on time where it played them: a syncopation is not moved onto the beat', () => {
    expect(positionsOf(readPhrase(eighths(1)))).toEqual([17, 19, 21, 23, 25]);
    const clave = [0, 3, 6, 10, 12].map((at) => 16 + at);
    expect(positionsOf(readPhrase(heard(clave)))).toEqual(clave);
    expect(positionsOf(readPhrase(heard(clave.map((at) => at + 0.56))))).toEqual(clave);
  });

  it('reads a hand later than LATEST or earlier than EARLIEST as the nearest steps do: past them a phase is not tried', () => {
    expect([LATEST, EARLIEST]).toEqual([0.75, 0.6]);
    expect(positionsOf(readPhrase(eighths(0.85)))).toEqual([17, 19, 21, 23, 25]);
    expect(positionsOf(readPhrase(eighths(-0.7)))).toEqual([15, 17, 19, 21, 23]);
  });
});
