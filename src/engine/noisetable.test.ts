import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { parse } from './parser';
import { NOISE_MAX, noiseValues } from './parser/generators';
import { unitsOf } from './compiler/tables';
import { soundsIdentical } from './sameness';
import { structureOf } from './measure';

/** Lag-1 autocorrelation: about 0 for white, near 1 for a walk. */
const lag1 = (v: readonly number[]) => {
  const m = v.reduce((a, b) => a + b, 0) / v.length;
  let num = 0;
  let den = 0;
  v.forEach((x, i) => {
    den += (x - m) ** 2;
    if (i) num += (x - m) * (v[i - 1]! - m);
  });
  return num / den;
};

describe('a noise is a table (decision 109)', () => {
  it('the same seed and colour draw the same values; another seed or colour, others', () => {
    expect(noiseValues('white', 64, 3)).toEqual(noiseValues('white', 64, 3));
    expect(noiseValues('white', 64, 3)).not.toEqual(noiseValues('white', 64, 4));
    expect(noiseValues('white', 64, 3)).not.toEqual(noiseValues('brown', 64, 3));
  });
  it('−1 … 1, or laid within its range', () => {
    for (const c of ['white', 'pink', 'brown'] as const) {
      const v = noiseValues(c, 4096, 7);
      expect(Math.min(...v)).toBeGreaterThanOrEqual(-1);
      expect(Math.max(...v)).toBeLessThanOrEqual(1);
      const laid = noiseValues(c, 4096, 7, 0.06, [200, 300]);
      expect(Math.min(...laid)).toBeGreaterThanOrEqual(200);
      expect(Math.max(...laid)).toBeLessThanOrEqual(300);
    }
  });
  it('white has no memory, pink some, brown much', () => {
    expect(Math.abs(lag1(noiseValues('white', 4096, 3)))).toBeLessThan(0.05);
    expect(lag1(noiseValues('pink', 4096, 3))).toBeGreaterThan(0.5);
    expect(lag1(noiseValues('brown', 4096, 3))).toBeGreaterThan(0.95);
  });
  it('brown starts in the middle, moves at most a step and the drift over n, and its lap ends within two steps of its start', () => {
    for (let seed = 0; seed < 200; seed++) {
      const v = noiseValues('brown', 586, seed, 0.06, [0, 1]);
      expect(v[0]).toBe(0.5);
      for (let i = 1; i < v.length; i++) expect(Math.abs(v[i]! - v[i - 1]!)).toBeLessThanOrEqual(2 * 0.06 + 1e-6);
      expect(Math.abs(v.at(-1)! - v[0]!)).toBeLessThanOrEqual(2 * 0.06 + 1e-6);
    }
  });
  it('a cell plays its values, drawn from its seed= (0 where it writes none)', () => {
    const values = (text: string) => {
      const decls = new Map(parse(text).cells.map((d) => [d.name, d]));
      return unitsOf(decls, decls.get('n')!).map((u) => (u.atom.kind === 'note' ? u.atom.value : null));
    };
    expect(values('&n seed=3 brown(16, .1, 0..1)')).toEqual(noiseValues('brown', 16, 3, 0.1, [0, 1]));
    expect(values('&n pink(16)')).toEqual(noiseValues('pink', 16, 0));
  });
  it('S1 holds between a walk and its table written out (n = 586), and the walk is one leaf', () => {
    const piece = (braid: string) =>
      `&bar meter("4/4") step=120bpm\n&s map=lin step=16n seed=5 ${braid}\n&v s=saw loop=110 lpf=200..3000 * &s\n&t step=1m 0\n&out map=sample [&t * &v]`;
    const written = noiseValues('brown', 586, 5, 0.06, [0, 1]).join(' ');
    expect(soundsIdentical(piece('brown(586, .06, 0..1)'), piece(written))).toBe(true);
    const leaves = (text: string) => structureOf(text).leaves;
    expect(leaves(piece(written)) - leaves(piece('brown(586, .06, 0..1)'))).toBe(585);
  });
  it('says what it needs', () => {
    const msg = (s: string) =>
      compileSource(s)
        .diagnostics.map((d) => d.message)
        .join(' | ');
    expect(msg('&a white(1)')).toContain(`n values, 2 to ${NOISE_MAX.toLocaleString('en')}`);
    expect(msg('&a brown(8)')).toContain("a walk's step after its values");
    expect(msg('&a brown(8, 2)')).toContain('a step is a share of the range');
    expect(msg('&a pink(8, 0..)')).toContain('a range after the n');
  });
});

describe('a noise’s n and its step may be cells or sliders (#929)', () => {
  const units = (text: string) => {
    const r = compileSource(`&bar meter("4/4") step=120bpm\n&v s=saw loop=C3 lpf=0..1000 * &w\n&t step=1m 0\n&out map=sample [&t * &v]\n${text}`);
    expect(r.diagnostics.map((d) => d.message)).toEqual([]);
    return r.cells.get('w')!.units.map((u) => (u.atom.kind === 'note' ? u.atom.value : null));
  };
  const walk = noiseValues('brown', 64, 3, 0.06, [0, 1]);
  it('a step from a cell, or a slider, plays the walk the number plays', () => {
    expect(units('&k .06\n&w seed=3 step=1m/8 brown(64, &k, 0..1)')).toEqual(walk);
    expect(units('&w seed=3 step=1m/8 brown(64, free(.06, .01..0.3), 0..1)')).toEqual(walk);
  });
  it('n from a cell', () => {
    expect(units('&n 64\n&w seed=3 step=1m/8 white(&n, 0..1)')).toEqual(noiseValues('white', 64, 3, 0.06, [0, 1]));
  });
  it('a cell’s step out of its range is the step’s error, the call as filled', () => {
    expect(
      compileSource('&bar meter("4/4") step=120bpm\n&k 2\n&w seed=3 step=1m/8 brown(64, &k, 0..1)')
        .diagnostics.filter((d) => d.severity === 'error')
        .map((d) => d.message),
    ).toEqual([
      'brown(64, &k, 0..1), filled as brown(64, 2, 0..1): brown(n, step), brown(n, step, lo..hi) or brown(n, step, lo..hi, start): a step is a share of the range, more than 0 and at most 1 (brown(64, .06))',
    ]);
  });
});

describe('brown takes a start (#929, decision 109 amended)', () => {
  it('begins there, in the range’s units, stays in its range, and its bridged lap ends near it', () => {
    for (let seed = 0; seed < 50; seed++) {
      const v = noiseValues('brown', 586, seed, 0.03, [0, 1], 0.12);
      expect(v[0]).toBe(0.12);
      expect(Math.min(...v)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...v)).toBeLessThanOrEqual(1);
      expect(Math.abs(v.at(-1)! - 0.12)).toBeLessThanOrEqual(2 * 0.03 + 1e-6);
    }
    expect(noiseValues('brown', 64, 3, 0.03, [200, 3000], 400)[0]).toBe(400);
  });
  it('without one it begins at the middle, the same walk as before', () => {
    expect(noiseValues('brown', 64, 3, 0.03, [0, 1], undefined)).toEqual(noiseValues('brown', 64, 3, 0.03, [0, 1]));
    expect(noiseValues('brown', 64, 3, 0.03, [0, 1])[0]).toBe(0.5);
  });
  it('a start written, from a cell, or a slider, plays the same walk; one outside the range says so', () => {
    const bar = '&bar meter("4/4") step=120bpm\n';
    const units = (text: string) => {
      const r = compileSource(`${bar}&v s=saw loop=C3 lpf=0..1000 * &w\n&t step=1m 0\n&out map=sample [&t * &v]\n${text}`);
      expect(r.diagnostics.map((d) => d.message)).toEqual([]);
      return r.cells.get('w')!.units.map((u) => (u.atom.kind === 'note' ? u.atom.value : null));
    };
    const walk = noiseValues('brown', 64, 3, 0.03, [0, 1], 0.3);
    expect(units('&w seed=3 step=1m/8 brown(64, .03, 0..1, .3)')).toEqual(walk);
    expect(units('&k .3\n&w seed=3 step=1m/8 brown(64, .03, 0..1, &k)')).toEqual(walk);
    expect(units('&w seed=3 step=1m/8 brown(64, .03, 0..1, free(.3, 0..1))')).toEqual(walk);
    expect(
      compileSource(`${bar}&w seed=3 step=1m/8 brown(64, .03, 0..1, 1.5)`)
        .diagnostics.filter((d) => d.severity === 'error')
        .map((d) => d.message),
    ).toEqual(['brown(n, step), brown(n, step, lo..hi) or brown(n, step, lo..hi, start): a walk starts inside its range, 0 to 1 (brown(64, 0.03, 0..1, 0.5))']);
  });
});
