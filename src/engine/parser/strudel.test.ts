// I9, Strudel conformance (#45, decision 027): a braid written in Strudel's mini-notation plays the events Strudel's own
// parser gives it, cycle for cycle. `@strudel/mini` is the oracle, a dev dependency read by this test alone (the owner,
// 2026-09-26). A cell's lap is Strudel's cycle: each string is a line stepped so its lap lasts a second, and both are
// read over four laps (onset, length and value: semitones from C4). Where they differ, the string is listed below with
// why, a list that only shrinks: a deliberate difference says its decision, one cells doesn't read yet its message.
import { describe, expect, it } from 'vitest';
import { mini } from '@strudel/mini';
import { planOf } from '../host';
import { eventsBetween } from '../realize';

const LAPS = 4;
type Event = readonly [at: number, length: number, value: number];
const near = (x: number) => Math.round(x * 1e6) / 1e6;
const ordered = (es: Event[]) => es.sort((a, b) => a[0] - b[0] || a[2] - b[2]);

/** Strudel's events of a string over the first laps: each with an onset, its whole's start, length and value. */
function strudel(source: string): Event[] {
  const haps = mini(source)
    .queryArc(0, LAPS)
    .filter((h) => h.hasOnset());
  return ordered(haps.map((h) => [near(h.whole.begin.valueOf()), near(h.whole.end.sub(h.whole.begin).valueOf()), near(Number(h.value))]));
}

/** Cells' events of a string as a line's braid, its lap a second; or the compile's first error. */
function cells(source: string): Event[] | string {
  const text = (rate: string) => `&x step=${rate} ${source}\n&v s=sine loop=C4\n&out map=sample [&x * &v]`;
  const first = planOf(text('1'));
  const error = first.result.diagnostics.find((d) => d.severity === 'error');
  if (error) return error.message;
  // (its lap in steps: each top-level step's weight, x@n and x!n counted)
  const steps = first.result.cells.get('x')!.units.reduce((n, u) => n + u.elongate * u.repeat, 0);
  const p = planOf(text(`${60 * steps}bpm`));
  const events = eventsBetween(p, 0, LAPS).filter((e) => e.at < LAPS - 1e-9);
  return ordered(events.map((e) => [near(e.at), near(e.dur), near(12 * Math.log2(e.freq / 261.6255653005986))]));
}

/** Every placing of a line on a bar of eight, its first step sounding: each step its place's number, or a rest. */
const PLACINGS = Array.from({ length: 128 }, (_, k) => Array.from({ length: 8 }, (_, i) => (i === 0 || (k >> (i - 1)) & 1 ? String(i) : '~')).join(' '));

/** Each operator the two share, in at least three strings. */
const OPERATORS = [
  // a subsequence
  '0 [1 2] 3',
  '[0 1] [2 3 4]',
  '0 [1 [2 3]] 4',
  // a rest, a hold
  '0 ~ 2 _',
  '~ 0',
  '0 [~ 1]',
  '0 1 _ 2',
  '0 ~@3',
  // a weight, a repeat
  '0@3 1',
  '0 [1 2 3]@2',
  '0!2 1',
  '<0 1>!2',
  '0 [1 2]!2',
  '[0 1]!2 2',
  // fast and slow
  '0*2 1',
  '0 1*3',
  '<0 1>*2',
  '[0 1]/2',
  '0 [1 2]/2',
  '<0 1 2>/2',
  // a turn each lap
  '<0 1> 2',
  '0 <1 2 3>',
  '<0 [1 2]>',
  '<[0 1] 2>',
  '0 <1 [2 3]>*2',
  // euclid, its rotation Strudel's
  '0(3,8)',
  '0(3,8,2)',
  '0(5,8,-1)',
  // chords and voices at once
  '[0,4] 2',
  '[0,4,7] [2,5]',
  '[0 1, 2 3 4]',
  // negatives and decimals as values
  '-1 2.5',
  '-12 0 12',
  '0.5 7.25',
];

/** Strings the two read differently, each with why. A string that comes to agree is taken off. */
const DIFFERENCES: Readonly<Record<string, string>> = {
  // deliberate (cells reads these on purpose otherwise)
  '0 1/2': "a number's own n/d is a fraction, 1/2 a half (reference: x/n); Strudel's slow of one note is [1]/2",
  '0 1?': "chance is keyed on cells' own seed and time (decision 031), not Strudel's; which steps drop differs",
  '0 1? 2?': "chance is keyed on cells' own seed and time (decision 031), not Strudel's; which steps drop differs",
  '[0|1|2]': "a choice is drawn as cells' chance is (decision 031), not Strudel's; which value differs",
  // not read: cells names what it is and says its own spelling (`UNREAD` in braid.ts)
  '0@1.5 1': 'a weight that is not a whole number: not read',
  '0@0.5 1': 'a weight that is not a whole number: not read',
  '[0 1]*1.5': 'a fast that is not a whole number: not read',
  '0 1!': 'a bare ! (the step again): not read',
  '0 1 2!': 'a bare ! (the step again): not read',
  '0(<3 5>,8)': "euclid's arguments as patterns: not read",
  '0(3,8,<0 2>)': "euclid's arguments as patterns: not read",
  '0 . 1 2': "Strudel's . grouping: not read",
  '0 1 . 2 3 4': "Strudel's . grouping: not read",
  '{0 1 2}%4': "Strudel's polymeter {…}%n: not read",
  '{0 1, 2 3 4}': "Strudel's polymeter {…}: not read",
  '0 2|4': 'a bare | outside brackets: not read',
};

describe('I9: a braid in mini-notation plays as Strudel plays it', () => {
  it('agrees on every placing of a line on a bar of eight', () => {
    const differ = PLACINGS.filter((s) => JSON.stringify(cells(s)) !== JSON.stringify(strudel(s)));
    expect(differ).toEqual([]);
  });

  it('agrees on each operator the two share, and differs exactly where listed', () => {
    const all = [...OPERATORS, ...Object.keys(DIFFERENCES)];
    const differ = all.filter((s) => JSON.stringify(cells(s)) !== JSON.stringify(strudel(s)));
    expect(differ).toEqual(Object.keys(DIFFERENCES));
  });

  it("names each form it doesn't read, and says cells' own spelling, which it reads", () => {
    const said = Object.entries(DIFFERENCES)
      .filter(([, why]) => why.includes('not read'))
      .map(([s]) => [s, cells(s)] as const);
    expect(said.length).toBeGreaterThan(0);
    for (const [s, message] of said) {
      expect(message, s).toMatch(/Strudel's|takes a whole number/);
      expect(message, s).not.toMatch(/^(Unexpected|Expected)/);
    }
    // (inside brackets, beside a space, after a rest: the same)
    for (const [s, name] of [
      ['0 [1 . 2]', 'grouping'],
      ['0 ~ | ~', 'choice'],
      ['0 [1 {2 3}%4]', 'polymeter'],
      ['<0 1>! 2', 'step again'],
    ] as const)
      expect(cells(s), s).toMatch(name);
    for (const s of ['[0 1] [2 3]', '[0 2 | 4]', '0!2', '0@3 1@2', '[0 1]*3/2', '<0(3,8) 0(5,8)>']) expect(typeof cells(s), s).toBe('object');
  });
});
