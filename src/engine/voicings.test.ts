import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { eventsBetween, plan } from './realize';
import { codeShifts } from './program';
import { parse } from './parser';

// invert(&x, n), drop(&x, k), spread(&x, n): a stack's tones moved by octaves of its table (#1247, decision 143).

const tail = '\n&v s=sine loop=C4\n&out map=sample [&t * &v]';
/** The notes &t plays in its first step, as MIDI note numbers, in the order they sound from the lowest. */
const notes = (src: string) => {
  const r = compileSource(src + tail);
  expect(r.diagnostics.filter((d) => d.severity === 'error').map((d) => d.message)).toEqual([]);
  return eventsBetween(plan(r, codeShifts(r)), 0, 0.4)
    .map((e) => Math.round(69 + 12 * Math.log2(e.freq / 440)))
    .sort((a, b) => a - b);
};
const errors = (src: string) =>
  parse(src)
    .diagnostics.filter((d) => d.severity === 'error')
    .map((d) => d.message);
const over = (shape: string, braid: string, key = 'scale(major, C)') => `&s ${shape}\n&t over=${key} step=2 ${braid}`;
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const named = (ns: readonly number[]) => ns.map((n) => `${NAMES[n % 12]}${Math.floor(n / 12) - 1}`).join(' ');

describe('voicings of a stack, counted in octaves of its table (#1247)', () => {
  it("the issue's bounds over C major: invert a triad once is E G C, drop-2 of a seventh G C E B, spread a triad C G E", () => {
    expect(named(notes(over('[0,2,4]', 'invert(&s, 1)')))).toBe('E4 G4 C5');
    expect(named(notes(over('[0,2,4,6]', 'drop(&s, 2)')))).toBe('G3 C4 E4 B4');
    expect(named(notes(over('[0,2,4]', 'spread(&s, 1)')))).toBe('C4 G4 E5');
  });

  it('invert turns it n times, a negative n the other way; it comes round an octave up after as many turns as tones', () => {
    expect(named(notes(over('[0,2,4]', 'invert(&s, 2)')))).toBe('G4 C5 E5');
    expect(notes(over('[0,2,4]', 'invert(&s, 3)'))).toEqual(notes(over('[0,2,4]', 'degree(&s, 7)')));
    expect(named(notes(over('[0,2,4]', 'invert(&s, -1)')))).toBe('G3 C4 E4');
    expect(notes(over('[0,2,4]', 'invert(invert(&s, 2), -2)'))).toEqual(notes(over('[0,2,4]', '&s')));
    expect(notes(over('[0,2,4]', 'invert(&s, 0)'))).toEqual(notes(over('[0,2,4]', '&s')));
  });

  it('drop counts from the top: drop-3 of a seventh, drop 1 the top tone, 0 and past the stack nothing', () => {
    expect(named(notes(over('[0,2,4,6]', 'drop(&s, 3)')))).toBe('E3 C4 G4 B4');
    expect(named(notes(over('[0,2,4]', 'drop(&s, 1)')))).toBe('G3 C4 E4');
    expect(notes(over('[0,2,4]', 'drop(&s, 0)'))).toEqual(notes(over('[0,2,4]', '&s')));
    expect(notes(over('[0,2,4]', 'drop(&s, 5)'))).toEqual(notes(over('[0,2,4]', '&s')));
  });

  it('spread moves every other tone from the second up n octaves', () => {
    expect(named(notes(over('[0,2,4,6]', 'spread(&s, 1)')))).toBe('C4 G4 E5 B5');
    expect(named(notes(over('[0,2,4]', 'spread(&s, 2)')))).toBe('C4 G4 E6');
    expect(notes(over('[0,2,4]', 'spread(&s, 0)'))).toEqual(notes(over('[0,2,4]', '&s')));
  });

  it('an octave is a lap of the table: 5 steps over a pentatonic, 12 over the grid itself, 3 over an even(3, 12)', () => {
    // (C D E G A: a triad of every other entry, C E A, turned once: E A C)
    expect(named(notes(over('[0,2,4]', 'invert(&s, 1)', 'scale(pentatonic, C)')))).toBe('E4 A4 C5');
    expect(named(notes('&s [0,4,7]\n&t step=2 invert(&s, 1)'))).toBe('E4 G4 C5');
    expect(named(notes('&aug even(3, 12)\n' + over('[0,1,2]', 'invert(&s, 1)', '&aug')))).toBe('E4 G#4 C5');
  });

  it('each onset is its own stack, and a step of one tone turns by itself an octave', () => {
    const r = compileSource('&s [0,2,4] [1,3,5] 0\n&t over=scale(major, C) step=2 invert(&s, 1)' + tail);
    const byStep = new Map<number, number[]>();
    for (const e of eventsBetween(plan(r, codeShifts(r)), 0, 1.4)) {
      const at = Math.round(e.at * 4);
      byStep.set(
        at,
        [...(byStep.get(at) ?? []), Math.round(69 + 12 * Math.log2(e.freq / 440))].sort((a, b) => a - b),
      );
    }
    expect([...byStep.values()].map(named)).toEqual(['E4 G4 C5', 'F4 A4 D5', 'C5']);
  });

  it('they compose with degree and inverse, which move the stack as voiced (and are read inside it as written)', () => {
    // (a degree round a voicing moves the voiced stack: D minor's first inversion)
    expect(named(notes(over('[0,2,4]', 'degree(invert(&s, 1), 1)')))).toBe('F4 A4 D5');
    expect(notes(over('[0,2,4]', 'degree(invert(&s, 1), 1)'))).toEqual(notes(over('[0,2,4]', 'invert(degree(&s, 1), 1)')));
    // (under a mirror inside it the stack is upside down: C A F, its lowest F turned up an octave)
    expect(named(notes(over('[0,2,4]', 'inverse(&s)')))).toBe('F3 A3 C4');
    expect(named(notes(over('[0,2,4]', 'invert(inverse(&s), 1)')))).toBe('A3 C4 F4');
    // (a mirror round a voicing mirrors the voiced stack: E G C mirrored round C)
    expect(named(notes(over('[0,2,4]', 'inverse(invert(&s, 1))')))).toBe('C3 F3 A3');
  });

  it('a voicing keeps the chord: its tones as pitch classes are the same', () => {
    const pcs = (ns: readonly number[]) => [...new Set(ns.map((n) => n % 12))].sort((a, b) => a - b);
    for (const v of ['invert(&s, 1)', 'invert(&s, -2)', 'drop(&s, 2)', 'drop(&s, 3)', 'spread(&s, 1)', 'spread(invert(&s, 1), 1)'])
      expect(pcs(notes(over('[0,2,4,6]', v, 'scale(dorian, D)'))), v).toEqual(pcs(notes(over('[0,2,4,6]', '&s', 'scale(dorian, D)'))));
  });

  it('a count left free, or filled by a cell, as a move is', () => {
    expect(notes(over('[0,2,4]', 'invert(&s, free(1, -3..3))'))).toEqual(notes(over('[0,2,4]', 'invert(&s, 1)')));
    expect(notes('&n 2\n' + over('[0,2,4,6]', 'drop(&s, &n)'))).toEqual(notes(over('[0,2,4,6]', 'drop(&s, 2)')));
  });

  it('says what it wants', () => {
    expect(errors(over('[0,2,4]', 'invert(&s)'))[0]).toMatch(/',' then how many times the stack turns/);
    expect(errors(over('[0,2,4]', 'drop(&s, -1)'))[0]).toMatch(/counts tones from the top, from 1/);
    expect(errors(over('[0,2,4]', 'spread(2)'))[0]).toMatch(/spread\(&cell, n\): a cell/);
    expect(errors(over('[0,2,4]', 'invert(&s, 1.5)'))[0]).toMatch(/invert\(&s, n\): a whole number/);
  });
});
