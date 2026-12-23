import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { planOf } from './host';
import { eventsBetween } from './realize';
import { codeShifts } from './program';
import { harmonics, waveform } from './wave';
import { parse } from './parser';
import { waveValues } from './parser/generators';

const wave = (src: string, name = 'v') => {
  const r = compileSource(src + `\n&m step=1\n&t step=&m 0\nout(&${name}, &t)`);
  return waveform(r, name, codeShifts(r), 240);
};
const mags = (x: Float32Array, n = 6) => {
  const { real, imag } = harmonics(x, n);
  return Array.from({ length: n }, (_, i) => Math.hypot(real[i + 1], imag[i + 1]));
};

describe('waveforms from braids', () => {
  it('0 1 held and lerped to −1…1 is a square: odd harmonics only, 4/(πk)', () => {
    const x = wave('&v loop=440 0 1');
    expect([x[0], x[119], x[120], x[239]]).toEqual([-1, -1, 1, 1]);
    const m = mags(x);
    expect(m[0]).toBeCloseTo(4 / Math.PI, 2);
    expect(m[1]).toBeLessThan(1e-6);
    expect(m[2]).toBeCloseTo(4 / (3 * Math.PI), 2);
  });

  it('no braid: the identity of the 12 grid, a 12-step saw (harmonics fall like 1/k)', () => {
    const x = wave('&v loop=440');
    expect(x[0]).toBe(-1);
    expect(x[239]).toBe(1);
    const m = mags(x);
    for (let k = 1; k < 5; k++) expect(m[k] / m[0]).toBeCloseTo(1 / (k + 1), 1);
  });

  it('sin(12): a 12-step sine, nearly all fundamental', () => {
    const m = mags(wave('&v loop=440 sin(12)'));
    expect(m[0]).toBeGreaterThan(0.95);
    for (let k = 1; k < 6; k++) expect(m[k]).toBeLessThan(0.02);
  });

  it("saw(n), tri(n), square(n) beside sin(n): one cycle in n steps, −1…1, as Strudel's bipolar signals at each step", () => {
    expect(waveValues('sin', 4)).toEqual([0, 1, 0, -1]);
    expect(waveValues('saw', 4)).toEqual([-1, -0.5, 0, 0.5]);
    expect(waveValues('tri', 4)).toEqual([-1, 0, 1, 0]);
    expect(waveValues('square', 4)).toEqual([-1, -1, 1, 1]);
    expect(waveValues('square', 3)).toEqual([-1, -1, 1]);
    // (sin(n) as it was: the sine at each step, to six places)
    expect(waveValues('sin', 12)).toEqual(Array.from({ length: 12 }, (_, i) => +Math.sin((2 * Math.PI * i) / 12).toFixed(6)));
    // as voices: square(2) is the braid 0 1; saw(12) the default braid's 12-step saw
    expect(Array.from(wave('&v loop=440 square(2)'))).toEqual(Array.from(wave('&v loop=440 0 1')));
    expect(Array.from(wave('&v loop=440 saw(12)'))).toEqual(Array.from(wave('&v loop=440')).map((x) => expect.closeTo(x, 5)));
    // a triangle's harmonics are odd, falling like 1/k²
    const m = mags(wave('&v loop=440 ramp tri(2)'));
    expect(m[1]).toBeLessThan(1e-6);
    expect(m[2] / m[0]).toBeCloseTo(1 / 9, 2);
    expect(parse('&v saw(1)').diagnostics[0]?.message).toMatch(/^saw\(n\) or saw\(n, lo\.\.hi\): one cycle of a saw in n steps, n ≥ 2/);
    expect(parse('&v saw(4, 1)').diagnostics[0]?.message).toMatch(/a range after the steps, as in saw\(4, 0\.\.1\)/);
  });

  it('a range after the steps lays the wave within it: sin(n, lo..hi) is Strudel’s sine.range(lo, hi) (#884)', () => {
    expect(waveValues('sin', 4, [0, 1])).toEqual([0.5, 1, 0.5, 0]);
    expect(waveValues('saw', 4, [0, 1])).toEqual([0, 0.25, 0.5, 0.75]);
    expect(waveValues('tri', 4, [-1, 1])).toEqual(waveValues('tri', 4));
    expect(waveValues('square', 2, [0.2, 0.8])).toEqual([0.2, 0.8]);
    expect(parse('&v sin(4, 0..1)').diagnostics).toEqual([]);
    expect(parse('&v tri(8, -.5..0.5)').diagnostics).toEqual([]);
  });

  it('rests are silence; chords average; map=&table looks values up first', () => {
    const x = wave('&v loop=440 0 ~ 2');
    expect([x[0], x[100], x[200]]).toEqual([-1, 0, 1]);
    const y = wave('&curve 0 5 1\n&v loop=440 map=&curve 0 1 2'); // 0→0, 1→5, 2→1: middle is the peak
    expect([y[0], y[100], y[200]]).toEqual([-1, 1, expect.closeTo(-0.6, 5)]);
  });

  it('shifting a voice rotates its braid; wrapped values climb a lap (it is a helix)', () => {
    const r = compileSource('&v loop=440 0 3 1 2\n&m step=1\n&t step=&m 0\n&mix_ [&t * &v]\n&out_ loop=44k map=sample &mix_');
    const at = (k: number) => waveform(r, 'v', (n) => (n === 'v' ? k : 0), 240);
    // a full turn lifts every value by 12: lerped away, the same wave
    expect(Array.from(at(4))).toEqual(Array.from(at(0)));
    // one step: 3 1 2 12 — a different wave
    expect(Array.from(at(1))).not.toEqual(Array.from(at(0)));
  });
});

describe('ramp: values ramp', () => {
  it('0 1 ramped is a triangle: odd harmonics falling like 1/k²', () => {
    const x = wave('&v loop=440 ramp 0 1');
    expect(x[0]).toBeCloseTo(-1);
    expect(x[120]).toBeCloseTo(1); // half way round: the top
    const m = mags(x);
    expect(m[1]).toBeLessThan(1e-3); // no even harmonics
    expect(m[2] / m[0]).toBeCloseTo(1 / 9, 1);
  });
  it('the default braid ramped is a saw: up through 0…11, then straight back down', () => {
    const x = wave('&v loop=440 ramp');
    // rises almost the whole way, falls in the last twelfth
    expect(x[200]).toBeGreaterThan(x[100]);
    expect(x[239]).toBeLessThan(x[219]);
    const m = mags(x);
    expect(m[1] / m[0]).toBeGreaterThan(0.4); // a saw's 1/k-ish series, not a triangle's
  });
});

describe('a wave starts no notes, whichever way its rate is written (#1044)', () => {
  const played = (rate: string) => {
    const p = planOf(`&t step=4 0 2\n&v s=sine loop=C4\n&sq ${rate} 0 1\n&out map=sample [(&t + &sq) * &v]`);
    expect(p.result.diagnostics).toEqual([]);
    return eventsBetween(p, 0, 1);
  };

  it('step=1046.5 on two steps bends the melody as loop=523.25 does: 4 notes a second, the same', () => {
    expect(played('loop=523.25')).toHaveLength(4);
    expect(played('step=1046.5')).toEqual(played('loop=523.25'));
  });

  it('counts a turn by its steps, a splice as long as what it takes, a repeat and a weight counted; a figure has no turn', () => {
    const on = (n: string) => {
      const p = planOf(`&p 0 1 2 3 4 5 6 7\n&h step=1 [0,4,7]\n&n ${n}\n&v s=sine loop=C4\n&out map=sample [&n * &v]`);
      return p.result.ok ? eventsBetween(p, 0, 1).length : p.result.diagnostics.map((d) => d.message).join();
    };
    expect(['step=256 0!16', 'step=32 &p', 'step=32 &p[0:4]', 'step=32 0@2', 'over=&h step=32 up(1)'].map(on)).toEqual([256, 32, 32, 16, 32]);
    // (a fast line that alone would start notes is a wave, and the error says so)
    for (const n of ['step=256 0', 'step=40 0 1', 'step=32 &p[0]']) expect(on(n), n).toMatch(/^Nothing starts notes on &v: &n turns 20 times a second or faster, so it is a wave/);
  });

  it('below an audio rate a step= line starts its notes, as before', () => {
    // (19 turns a second: 38 steps)
    expect(played('step=38').length).toBeGreaterThan(30);
  });
});
