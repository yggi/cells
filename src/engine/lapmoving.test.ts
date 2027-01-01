// A generator's argument moving at its lap (decision 143, point 3; #51 frames 3 and 6): a cell stepped once each time
// the line comes round, `&k step=cycle(&hit) 3 5`, read by `euclid(&k, 8)`. Law L31 at the lap: each lap plays as the
// call with that lap's value written in. And the lane's digits by name, `.step` and `.hit`, count each lap's own.
// law L31
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { eventsBetween, plan } from './realize';
import { codeShifts } from './program';
import { bjorklund } from './parser/generators';

const lines = (...xs: string[]) => xs.join('\n');
// (a lap is 8 eighths at 120 bpm: 2 s)
const piece = (...defs: string[]) => lines('&bar meter("4/4") step=120bpm', '&v s=saw loop=C4', ...defs, '&out map=sample [&hit * &v]');
const LAP = 2;
const errors = (text: string) =>
  compileSource(text)
    .diagnostics.filter((d) => d.severity === 'error')
    .map((d) => d.message);
/** What a text plays from `from` to `to` seconds, each note's start (from `from`), length and pitch. */
const notes = (text: string, from: number, to: number) => {
  const r = compileSource(text);
  expect(r.diagnostics.filter((d) => d.severity === 'error').map((d) => d.message)).toEqual([]);
  return eventsBetween(plan(r, codeShifts(r)), from, to).map((e) => `${(e.at - from).toFixed(4)}+${e.dur.toFixed(4)}:${Math.round(e.freq)}`);
};
/** Lap `lap` of a piece. */
const lap = (text: string, n: number) => notes(text, n * LAP, (n + 1) * LAP);

describe('a generator’s argument moves at its lap (L31: each lap as the call with its value written in)', () => {
  it('every pair of euclid’s k over 8, lap by lap', () => {
    for (let a = 0; a <= 8; a++)
      for (let b = 0; b <= 8; b++) {
        const moving = piece(`&k step=cycle(&hit) ${a} ${b}`, '&hit step=8n euclid(&k, 8)');
        expect([lap(moving, 0), lap(moving, 1), lap(moving, 2)]).toEqual([
          lap(piece(`&hit step=8n euclid(${a}, 8)`), 0),
          lap(piece(`&hit step=8n euclid(${b}, 8)`), 1),
          lap(piece(`&hit step=8n euclid(${a}, 8)`), 2),
        ]);
      }
  });
  it('every shift of euclid(3, 8), and two arguments moving, the laps their lengths’ least common multiple', () => {
    for (let r = 0; r < 8; r++) {
      const moving = piece(`&r step=cycle(&hit) 0 ${r}`, '&hit step=8n euclid(3, 8, &r)');
      expect(lap(moving, 1)).toEqual(lap(piece(`&hit step=8n euclid(3, 8, ${r})`), 1));
    }
    const both = piece('&k step=cycle(&hit) 3 5', '&r step=cycle(&hit) 0 1 2', '&hit step=8n euclid(&k, 8, &r)');
    for (let n = 0; n < 6; n++) expect(lap(both, n)).toEqual(lap(piece(`&hit step=8n euclid(${[3, 5][n % 2]}, 8, ${n % 3})`), n));
  });
  it('a repeat and a long step are laps (3!2 5 is 3 3 5)', () => {
    const moving = piece('&k step=cycle(&hit) 3!2 5@2', '&hit step=8n euclid(&k, 8)');
    expect([0, 1, 2, 3].map((n) => lap(moving, n))).toEqual([3, 3, 5, 5].map((k, n) => lap(piece(`&hit step=8n euclid(${k}, 8)`), n)));
  });
  it('a drawn cell moves it as its values, rounded, keyed on its seed: mutation at the lap', () => {
    const text = piece('&k step=cycle(&hit) seed=4 brown(8, .3, 1..7)', '&hit step=8n euclid(&k, 8)');
    const hits = [0, 1, 2, 3, 4, 5, 6, 7].map((n) => lap(text, n).length);
    expect(new Set(hits).size).toBeGreaterThan(1);
    expect(hits.every((h) => h >= 1 && h <= 7)).toBe(true);
    // (the same seed draws the same laps; another seed others)
    expect(lap(text, 5)).toEqual(lap(text.replace('seed=4', 'seed=4'), 5));
    const other = piece('&k step=cycle(&hit) seed=5 brown(8, .3, 1..7)', '&hit step=8n euclid(&k, 8)');
    expect([0, 1, 2, 3, 4, 5, 6, 7].map((n) => lap(other, n).length)).not.toEqual(hits);
  });
  it('a cell not stepped at the line’s lap says so; one that moves the length is a lap of its own length (decision 156, moving.test.ts)', () => {
    expect(errors(piece('&n step=cycle(&hit) 8 6', '&hit step=8n euclid(3, &n)'))).toEqual([]);
    expect(errors(piece('&k step=1m 3 5', '&hit step=8n euclid(&k, 8)')).join(' ')).toMatch(/a step each time &hit comes round \(&k step=cycle\(&hit\) 3 5\)/);
    expect(errors(piece('&k step=cycle(&hit)/2 3 5', '&hit step=8n euclid(&k, 8)')).join(' ')).toMatch(/a step each time &hit comes round/);
    expect(errors(piece('&k step=cycle(&hit) 3 [5 2]', '&hit step=8n euclid(&k, 8)')).join(' ')).toMatch(/each entry one number, a lap each/);
  });
});

describe('a lane’s digits by name: .hit counts its hits in the lap, as .step its entries', () => {
  // (a digit added to the pitch: the note's semitones above C4 are its count)
  const counted = (digit: string, ...defs: string[]) =>
    notes(lines('&bar meter("4/4") step=120bpm', '&v s=saw loop=C4', ...defs, `&out map=sample [(&hit + &hit.${digit}) * &v]`), 0, 3 * LAP).map((n) =>
      Math.round(12 * Math.log2(Number(n.split(':')[1]) / 261.63)),
    );
  it('every euclid(k, 8): the hits count 0 … k − 1, each lap again', () => {
    for (let k = 1; k <= 8; k++) expect(counted('hit', `&hit step=8n euclid(${k}, 8)`)).toEqual([0, 1, 2].flatMap(() => Array.from({ length: k }, (_, i) => i)));
  });
  it('at a rate and at a line’s, by step= and by loop=, as on a tap', () => {
    for (const step of ['step=8n', 'step=4', 'step=&clk', 'loop=1', 'loop=2n'])
      expect(counted('hit', '&clk step=4 0', `&hit ${step} 0 ~ 0 0`), step).toEqual([0, 1, 2, 0, 1, 2, 0, 1, 2, 0, 1, 2, 0, 1, 2, 0, 1, 2]);
  });
  it('rests count nothing: the first hit is 0 wherever it falls', () => {
    expect(counted('hit', '&hit step=8n ~ ~ 0 ~ 0 0 ~ 0')).toEqual([0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3]);
    expect(counted('step', '&hit step=8n ~ ~ 0 ~ 0 0 ~ 0')).toEqual([2, 4, 5, 7, 2, 4, 5, 7, 2, 4, 5, 7]);
  });
  it('a generator moving at its lap: each lap counts its own hits', () => {
    const k = [3, 5, 2];
    expect(counted('hit', '&k step=cycle(&hit) 3 5 2', '&hit step=8n euclid(&k, 8)')).toEqual(k.flatMap((n) => Array.from({ length: n }, (_, i) => i)));
    // (.step: the entries where each lap's hits fall)
    const where = (n: number) => bjorklund(n, 8).flatMap((h, i) => (h ? [i] : []));
    expect(counted('step', '&k step=cycle(&hit) 3 5 2', '&hit step=8n euclid(&k, 8)')).toEqual(k.flatMap(where));
  });
  it('a line with no list of steps has no .hit, and says so', () => {
    expect(errors(lines('&bar meter("4/4") step=120bpm', '&v s=saw loop=C4', '&w loop=1 sin(8)', '&out map=sample [(&w.hit) * &v]')).join(' ')).toMatch(
      /\.hit numbers a stepped line's hits/,
    );
  });
});

describe('a held term that alternates is one value a lap, not a chord (beside decision 143: a digit over moving laps)', () => {
  const played = (...defs: string[]) =>
    notes(lines('&bar meter("4/4") step=120bpm', '&v s=saw loop=C4', '&hit step=8n 0 0 0 0', ...defs, '&out map=sample [(&hit + &d) * &v]'), 0, 2).map((n) => n.split(':')[1]);
  it('<0 4> plays 0, then 4, as <[0] [4]>; [0, <2 4>] is 0 with 2, then 0 with 4', () => {
    expect(played('&d hold step=8n <0 4>')).toEqual(played('&d hold step=8n 0 4'));
    expect(played('&d hold step=4n [0, <2 4>]')).toEqual(played('&d hold step=4n [0,2] [0,4]'));
    expect(played('&d hold step=8n <[0,4] [2,5]>')).toEqual(played('&d hold step=8n [0,4] [2,5]'));
  });
});
