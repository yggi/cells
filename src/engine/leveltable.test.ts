// A level read through a table of levels (#1261, decision 143's first-hit accent): a map=amp line over=&table reads the
// table's entry at its index, held at the table's edge past either end. With a lane's `.hit` it accents the first hit
// of each lap, wherever it falls.
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { eventsBetween, plan } from './realize';
import { codeShifts } from './program';

const lines = (...xs: string[]) => xs.join('\n');
/** Each note's level over two laps (a lap of 8 eighths at 120 bpm: 2 s). */
const levels = (...defs: string[]) => {
  const r = compileSource(lines('&bar meter("4/4") step=120bpm', '&lead loop=C4', ...defs));
  expect(r.diagnostics.filter((d) => d.severity === 'error').map((d) => d.message)).toEqual([]);
  return eventsBetween(plan(r, codeShifts(r)), 0, 4).map((e) => +(e.levels?.[0]?.level ?? 1).toFixed(3));
};

describe('a level line over a table of levels reads its entries (#1261)', () => {
  it('every index of a table of four, and past either end held at its edge', () => {
    const table = [1, 0.8, 0.6, 0.4];
    for (let i = -2; i <= 6; i++) {
      const got = levels('&hit step=2n 0 0', `&acc map=amp ${table.join(' ')}`, `&lv map=amp over=&acc hold step=2n ${i} ${i}`, '&o map=midi [&hit * &lead * &lv]');
      expect(got, `index ${i}`).toEqual(Array(got.length).fill(table[Math.min(3, Math.max(0, i))]));
    }
  });
  it('a line with no table reads its values as written', () => {
    expect(levels('&hit step=2n 0 0', '&lv map=amp hold step=2n .3 .7', '&o map=midi [&hit * &lead * &lv]')).toEqual([0.3, 0.7, 0.3, 0.7]);
  });
});

describe('the first-hit accent: a table read by a lane’s .hit', () => {
  const accent = (hits: string, ...more: string[]) =>
    levels(...more, `&hits step=8n ${hits}`, '&acc map=amp 1 .6', '&o map=midi [&hits * &lead * &(map=amp over=&acc hold step=&hits &hits.hit)]');
  it('every euclid(k, 8, r): the lap’s first hit at 1, the others at .6', () => {
    for (let k = 1; k <= 8; k++)
      for (let r = 0; r < 8; r++) expect(accent(`euclid(${k}, 8, ${r})`), `euclid(${k}, 8, ${r})`).toEqual([0, 1].flatMap(() => [1, ...Array(k - 1).fill(0.6)]));
  });
  it('a pattern moving at its lap accents each lap’s own first hit', () => {
    expect(accent('euclid(&k, 8, 1)', '&k step=cycle(&hits) 3 5')).toEqual([1, 0.6, 0.6, 1, 0.6, 0.6, 0.6, 0.6]);
  });
});
