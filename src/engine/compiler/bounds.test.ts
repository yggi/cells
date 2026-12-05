// A lap end (decision 113): `%` on a clock, where it comes round, and on a lookup, how far a read past a table's end climbs.
import { describe, expect, it } from 'vitest';
import { compileSource } from '../compile';
import { codeShifts } from '../program';
import { eventsBetween, plan } from '../realize';
import { boundCell } from './bounds';

const head = '&bar meter("4/4") step=60bpm\n&lead s=saw loop=C4\n';
/** The semitones above C4 that `line` (called &x) plays over its first `seconds`. */
const semis = (body: string, seconds = 4) => {
  const r = compileSource(`${head}${body}\n&out map=sample [&x * &lead]`);
  expect(r.diagnostics.filter((d) => d.severity === 'error').map((d) => d.message)).toEqual([]);
  return (eventsBetween(plan(r, codeShifts(r), r.off), 0, seconds - 1e-6, true) as { freq: number }[]).map((e) => Math.round(12 * Math.log2(e.freq / 261.63)) + 0);
};
const errors = (src: string) =>
  compileSource(src)
    .diagnostics.filter((d) => d.severity === 'error')
    .map((d) => d.message);

describe('over=&t%n: the reader bounds a read past the table’s end', () => {
  const table = '&k 0 4 7';
  it('with none it climbs the helix for ever', () => {
    expect(semis(`${table}\n&x over=&k step=4n 0 3 6 9`)).toEqual([0, 12, 24, 36]);
  });
  it('%1 wraps at one lap, the circle; %2 climbs two laps, then comes round', () => {
    expect(semis(`${table}\n&x over=&k%1 step=4n 0 3 6 9`)).toEqual([0, 0, 0, 0]);
    expect(semis(`${table}\n&x over=&k%2 step=4n 0 3 6 9`)).toEqual([0, 12, 0, 12]);
  });
  it('%0 reads the first entry, whatever the index', () => {
    expect(semis(`${table}\n&x over=&k%0 step=4n 0 1 2 5`)).toEqual([0, 0, 0, 0]);
  });
  it('is the reader’s: two readers of one table bound it each their own way', () => {
    const r = compileSource(`${head}${table}\n&x over=&k%1 step=4n 3\n&y over=&k step=4n 3\n&out map=sample [&x * &lead, &y * &lead]`);
    expect(r.cells.get(boundCell('k', 1))).toMatchObject({ bound: 1, over: null });
    expect(r.cells.get('k')).toMatchObject({ bound: null });
    expect(r.cells.get('x')).toMatchObject({ over: boundCell('k', 1) });
    expect(r.cells.get('y')).toMatchObject({ over: 'k' });
  });
  it('a grid has no end: a bound on one is an error', () => {
    expect(errors(`&g map=edo(19)\n&x over=&g%1 step=2 0`)).toEqual([expect.stringMatching(/&g is a grid: it has no end/)]);
  });
});

describe('%n on a clock: where it comes round', () => {
  it('a turning table comes round after n of its own steps, climbing until then: %3, a fifth a step', () => {
    const src = (r: string) => `&t step=4n 0\n&k step=cycle(&t)${r} stride=7\n&x over=&k step=4n 0`;
    expect(semis(src(''), 5)).toEqual([0, 7, 2, 9, 4]);
    expect(semis(src('%3'), 5)).toEqual([0, 7, 14, 0, 7]);
  });
  it('a tap comes round after n bars: step=16n%2m; step=1m%2 says the same as step=1m%2m', () => {
    expect(semis('&x step=1m%2 0 1 2', 16)).toEqual([0, 1, 0, 1]);
    expect(semis('&x step=1m%2m 0 1 2', 16)).toEqual([0, 1, 0, 1]);
    expect(semis('&x step=1m 0 1 2', 16)).toEqual([0, 1, 2, 0]);
  });
  it('says what is wrong: a tap needs bars, a count is 1 or more, loop= comes round by itself, bars are a tap’s', () => {
    expect(errors('&x step=4n%2 0')).toEqual([expect.stringMatching(/a tap comes round on a bar line: %2m/)]);
    expect(errors('&x step=16n%0m 0')).toEqual([expect.stringMatching(/1 or more/)]);
    expect(errors('&x loop=2%2 0')).toEqual([expect.stringMatching(/loop= comes round by itself/)]);
    expect(errors('&x step=2%2m 0')).toEqual([expect.stringMatching(/only a tap has them/)]);
  });
  it('warns where a restart that is no tap’s has nothing to turn: a played line comes round on a tap', () => {
    const w = compileSource('&t step=2%8 0 0').diagnostics.filter((d) => d.severity === 'warning');
    expect(w.map((d) => d.message)).toContainEqual(expect.stringMatching(/%8 begins a turning table's turns again, and nothing reads through &t/));
  });
});

describe('cycle= is retired (decision 113)', () => {
  it('is an error that names what says it now', () => {
    for (const src of ['&k step=cycle(&t) stride=2 cycle=2', '&harm step=1m cycle=4 0', '&g cycle=19'])
      expect(errors(src)).toEqual([expect.stringMatching(/^cycle= is retired \(decision 113\)/)]);
  });
});
