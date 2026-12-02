import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { codeShifts } from './program';
import { eventsBetween, plan } from './realize';
import { resolveSeed } from '../repository/library';

/** What the voice `v` plays in [0, to): each note's start, length (seconds) and semitones above C4. */
const played = (text: string, to = 4) => {
  const r = compileSource(text, undefined, { resolve: resolveSeed });
  expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  return eventsBetween(plan(r, codeShifts(r), r.off), 0, to)
    .filter((e) => e.voice === 'v')
    .map((e) => [+e.at.toFixed(3), +e.dur.toFixed(3), Math.round(12 * Math.log2(e.freq / 261.6256)) + 0]);
};

describe('spell(…) through a table: what each kind of entry plays (#968)', () => {
  // (a step is an eighth at 60 bpm, 0.5 s; a character is its entry, then a rest)
  const piece = (table: string, extra = '') => `&bar meter("4/4") step=60bpm\n&v s=tri loop=C4\n${extra}&k ${table}\n&s step=8n spell("AB", &k, "A B")\n&out map=sample [&s * &v]`;
  it('a number plays its note; a chord, whole', () => {
    expect(played(piece('0 4'), 2)).toEqual([
      [0, 0.5, 0],
      [1, 0.5, 4],
    ]);
    expect(played(piece('[0,4] [4,7]'), 2)).toEqual([
      [0, 0.5, 0],
      [0, 0.5, 4],
      [1, 0.5, 4],
      [1, 0.5, 7],
    ]);
  });
  it('a subsequence, whole and divided within its one step (Strudel’s meaning, decision 027)', () => {
    expect(played(piece('[0 0] [4 ~ 4]'), 2)).toEqual([
      [0, 0.25, 0],
      [0.25, 0.25, 0],
      [1, 0.167, 4],
      [1.333, 0.167, 4],
    ]);
  });
  it('a cell, spliced at its own length, each of its steps one of the spelling line’s (decision 097)', () => {
    const steps = played(piece('&a &b', '&a 0 0\n&b 4 4 4\n'), 3.5);
    expect(steps).toEqual([
      [0, 0.5, 0],
      [0.5, 0.5, 0],
      [1.5, 0.5, 4],
      [2, 0.5, 4],
      [2.5, 0.5, 4],
    ]);
  });
});

describe('the morse fragment keys a text at the ITU’s timing (#968)', () => {
  const ITU: Readonly<Record<string, string>> = {
    A: '.-',
    B: '-...',
    C: '-.-.',
    D: '-..',
    E: '.',
    F: '..-.',
    G: '--.',
    H: '....',
    I: '..',
    J: '.---',
    K: '-.-',
    L: '.-..',
    M: '--',
    N: '-.',
    O: '---',
    P: '.--.',
    Q: '--.-',
    R: '.-.',
    S: '...',
    T: '-',
    U: '..-',
    V: '...-',
    W: '.--',
    X: '-..-',
    Y: '-.--',
    Z: '--..',
    1: '.----',
    2: '..---',
    3: '...--',
    4: '....-',
    5: '.....',
    6: '-....',
    7: '--...',
    8: '---..',
    9: '----.',
    0: '-----',
  };
  it('every character, keyed and read back: a dit 1 unit, a dah 3, gaps of 1, 3 and 7', () => {
    const text = 'ABCDEFGHIJKLM/NOPQRSTUVWXYZ/1234567890/';
    // (a unit is a step: step=4 is a quarter of a second)
    const notes = played(`&morse, &morseNames from morse\n&v s=tri loop=C4\n&s step=4 spell("${text}", &morse, &morseNames)\n&out map=sample [&s * &v]`, 200);
    const units = (x: number) => Math.round(x * 4);
    expect(new Set(notes.map(([, dur]) => units(dur!)))).toEqual(new Set([1, 3]));
    let code = '';
    notes.forEach(([at, dur], i) => {
      if (i) {
        const [pa, pd] = notes[i - 1]!;
        const gap = units(at! - (pa! + pd!));
        expect([1, 3, 7]).toContain(gap);
        code += gap === 3 ? ' ' : gap === 7 ? ' / ' : '';
      }
      code += units(dur!) === 1 ? '.' : '-';
    });
    const decode = Object.fromEntries(Object.entries(ITU).map(([k, v]) => [v, k]));
    const read = code.split(' / ').map((word) =>
      word
        .split(' ')
        .map((c) => decode[c] ?? '?')
        .join(''),
    );
    // (one lap is the text's three words; the window runs on into the next lap)
    expect(read.slice(0, 3).join('/')).toBe(text.slice(0, -1));
  });
});

describe('a spliced cell steps as the line that splices it (#973)', () => {
  const msgs = (lines: string) =>
    compileSource(`&bar meter("4/4") step=60bpm\n&v s=tri loop=C4\n${lines}\n&out map=sample [&s * &v]`, undefined, { resolve: resolveSeed })
      .diagnostics.filter((d) => d.severity === 'error')
      .map((d) => d.message);
  it('a cell with a step= of its own that differs is an error that says what to write', () => {
    expect(msgs('&a step=16n 0 0\n&s step=8n &a')).toEqual([
      '&a step=16n: spliced into &s, which steps at 8n, it would play at that step: write step=8n on &a, or no step= (#973)',
    ]);
    expect(msgs('&a step=1m 0 2\n&s step=8n &a[0]')).toHaveLength(1);
  });
  it('none, the line’s, or the same step spelled otherwise, is no error', () => {
    expect(msgs('&a 0 0\n&s step=8n &a')).toEqual([]);
    expect(msgs('&a step=8n 0 0\n&s step=8n &a')).toEqual([]);
    expect(msgs('&a step=&s 0 0\n&s step=8n &a')).toEqual([]);
    expect(msgs('&a step=.25 0 0\n&s step=.25 &a')).toEqual([]);
  });
});
