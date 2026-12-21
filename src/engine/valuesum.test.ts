/**
 * A sum of values (decision 079) with its two forms of #1257 and #1258: a term shifted, `&w[>>1]`, and a comparison,
 * `(&w >= .25)`, 1 where it holds and 0 where it doesn't. Read through what plays: a bar of sixteenths at the sum's
 * levels, a step with no level playing nothing.
 */
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { eventsBetween, plan } from './realize';

const BAR = '&bar meter("4/4") step=120bpm';
const W = '&w step=16n 1 .2 .4 .2 .6 .2 .4 .2 .8 .2 .4 .2 .6 .2 .4 .2';
const WEIGHTS = [1, 0.2, 0.4, 0.2, 0.6, 0.2, 0.4, 0.2, 0.8, 0.2, 0.4, 0.2, 0.6, 0.2, 0.4, 0.2];

/** Each sixteenth of the first bar: its level, or 0 where nothing plays. */
function levels(lines: string[]): number[] {
  const text = [BAR, ...lines, '&v s=sine loop=C5', '&h step=16n &v!16', '&out map=sample [&h * &x]'].join('\n');
  const r = compileSource(text);
  expect(r.diagnostics.filter((d) => d.severity === 'error').map((d) => d.message)).toEqual([]);
  const out = Array<number>(16).fill(0);
  for (const e of eventsBetween(
    plan(r, () => 0),
    0,
    2 - 1e-6,
  ) as unknown as { at: number; levels: { level: number }[] }[])
    out[Math.round(e.at / 0.125)] = +e.levels[0]!.level.toFixed(9);
  return out;
}
const errors = (lines: string[]) =>
  compileSource([BAR, ...lines].join('\n'))
    .diagnostics.filter((d) => d.severity === 'error')
    .map((d) => d.message);

describe('a term shifted (#1257)', () => {
  it('reads the next step, round the line’s end, for every shift from 1 to a lap and one', () => {
    for (let n = 1; n <= 17; n++) expect(levels([W, `&x [&w[>>${n}] + 0]`]), `>>${n}`).toEqual(WEIGHTS.map((_, i) => WEIGHTS[(i + n) % 16]!));
    for (let n = 1; n <= 17; n++) expect(levels([W, `&x [&w[<<${n}] + 0]`]), `<<${n}`).toEqual(WEIGHTS.map((_, i) => WEIGHTS[(i - (n % 16) + 16) % 16]!));
  });

  it('shifts a held line and a meter’s grades alike, and leaves the unshifted term as it was', () => {
    expect(levels(['&w step=4n 1 .5 .25 .75', '&x [&w[>>1] + 0]'])).toEqual([0.5, 0.5, 0.5, 0.5, 0.25, 0.25, 0.25, 0.25, 0.75, 0.75, 0.75, 0.75, 1, 1, 1, 1]);
    const grades = levels(['&g meter("4/4", 16n) step=16n', '&x [1 + &g * -.2]']);
    expect(levels(['&g meter("4/4", 16n) step=16n', '&x [1 + &g[>>1] * -.2]'])).toEqual(grades.map((_, i) => grades[(i + 1) % 16]!));
    expect(levels([W, '&x [&w * .5 + &w[>>1] * .5]'])).toEqual(WEIGHTS.map((x, i) => +(x * 0.5 + WEIGHTS[(i + 1) % 16]! * 0.5).toFixed(9)));
  });
});

describe('a comparison (#1258)', () => {
  const kept = (op: string, edge: number) => WEIGHTS.map((x) => ((op === '>=' ? x >= edge : op === '>' ? x > edge : op === '<=' ? x <= edge : x < edge) ? x : 0));

  it('is 1 where it holds and 0 where it doesn’t, each of its four, the edge itself included or not', () => {
    for (const op of ['>=', '>', '<=', '<']) for (const edge of [0.2, 0.4, 0.6]) expect(levels([W, `&x [&w * (&w ${op} ${edge})]`]), `${op} ${edge}`).toEqual(kept(op, edge));
  });

  it('reads the same with the number on the left, its comparison turned, and with a cell that is a number', () => {
    expect(levels([W, '&x [&w * (.4 <= &w)]'])).toEqual(kept('>=', 0.4));
    expect(levels([W, '&x [&w * (.4 > &w)]'])).toEqual(kept('<', 0.4));
    expect(levels([W, '&cut .4', '&x [&w * (&w >= &cut)]'])).toEqual(kept('>=', 0.4));
    expect(levels([W, '&d .6', '&cut [1 + &d * -1]', '&x [&w * (&w >= &cut)]'])).toEqual(kept('>=', 0.4));
  });

  it('stands alone as a term, 1 or 0, and gates a term that reads another line', () => {
    expect(levels([W, '&x [(&w >= .6) + 0]'])).toEqual(WEIGHTS.map((x) => (x >= 0.6 ? 1 : 0)));
    expect(levels([W, '&x [.5 * (&w > .4)]'])).toEqual(WEIGHTS.map((x) => (x > 0.4 ? 0.5 : 0)));
    expect(levels([W, '&x [&w[>>1] * (&w >= .6)]'])).toEqual(WEIGHTS.map((x, i) => (x >= 0.6 ? WEIGHTS[(i + 1) % 16]! : 0)));
  });

  it('is a value, never a sound: beside a voice it says so', () => {
    expect(errors([W, '&v s=sine loop=C5', '&out map=sample [&v * (&w >= .4)]']).join(' ')).toMatch(/A comparison gates a value, not a sound/);
  });
});
