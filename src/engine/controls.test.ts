// Controls (decision 122): a played free() is a cell the host holds, moved without compiling again. Which free()s are
// played (their place's `moves`), which the renderer moves live, a set heard within a block, a sweep in chunks the sweep
// whole, and law L27: a performance is its take written.
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { codeShifts, type CompileResult } from './program';
import { eventsBetween, plan } from './realize';
import { createRenderer, type Renderer } from './render';
import { freeList, withHeld } from './held';

let compiles = 0;
const compiled = (text: string) => {
  compiles++;
  const r = compileSource(text);
  expect(r.ok, r.diagnostics.map((d) => d.message).join('; ')).toBe(true);
  return r;
};
const bits = (c: Float32Array) => [...new Uint32Array(c.buffer, c.byteOffset, c.length)].join(',');
const RATE = 48000;

/** A renderer for a text, its first `seconds` of notes added. */
function renderer(r: CompileResult, seconds: number): Renderer {
  const rr = createRenderer(r, codeShifts(r));
  rr.add(eventsBetween(plan(r, codeShifts(r)), 0, seconds, true, { until: seconds }));
  return rr;
}

/** `seconds` rendered in chunks of the sizes given (cycling), each set made just before the chunk it falls in. */
function performed(r: CompileResult, seconds: number, sets: readonly (readonly [number, number, number])[], sizes: readonly number[]): Float32Array {
  const rr = renderer(r, seconds);
  const total = Math.round(seconds * RATE);
  const out = new Float32Array(total);
  const due = [...sets].sort((a, b) => a[2] - b[2]);
  let next = 0;
  for (let at = 0, i = 0; at < total; i++) {
    const n = Math.min(total - at, sizes[i % sizes.length]!);
    while (next < due.length && due[next]![2] * RATE < at + n) {
      const [free, value, when] = due[next++]!;
      expect(rr.set(free, value, when)).toBe(true);
    }
    out.set(rr.render(n).mix[0], at);
    at += n;
  }
  return out;
}

const SAW = (lpf: string) => `&v s=saw loop=A2 lpf=${lpf} lpq=4\n&n step=4 0 3 5 7\n&out map=sample postgain=1 [&n * &v]`;

describe('played free()s (decision 122)', () => {
  it('a free() is played where its place is read while the piece plays, and built where the piece is built', () => {
    const r = compiled('&v s=saw loop=A2 lpf=free(800, 200..5000) postgain=free(.5, 0..1)\n&n step=4 0!free(2, 1..4) 3\n&out map=sample [&n * &v * free(.8, 0..1)]');
    const fs = freeList(r).map((f) => [f.param ?? f.key, !!f.played]);
    expect(fs).toEqual([
      ['lpf', true],
      ['postgain', true],
      ['repeat', false],
      ['gain', true],
    ]);
  });

  it('the renderer moves live a voice’s and an instrument’s filters and sends; any other free() is false, and nothing is set', () => {
    const r = compiled(
      '&v s=saw loop=A2 lpf=free(800, 200..5000) lpq=free(2, 0..20) delay=free(.2, 0..1) postgain=free(.5, 0..1) crush=free(8, 1..16)\n' +
        '&box hpf=free(100, 20..2000) room=free(.1, 0..1) [&v]\n&n step=4 0 3\n&out map=sample [&n * &box * free(.8, 0..1)]',
    );
    const rr = renderer(r, 1);
    const names = freeList(r).map((f) => f.param ?? f.key);
    expect(rr.live.map((i) => names[i])).toEqual(['lpf', 'lpq', 'delay', 'hpf', 'room']);
    expect(rr.set(names.indexOf('postgain'), 0.1, 0)).toBe(false);
    expect(rr.set(names.indexOf('crush'), 4, 0)).toBe(false);
    expect(rr.set(names.indexOf('gain'), 0.1, 0)).toBe(false);
    expect(rr.set(99, 1, 0)).toBe(false);
    expect(rr.held().size).toBe(0);
  });

  it('a set is heard within one block of its time, on a note that rings: nothing before it moves', () => {
    const r = compiled('&v s=saw loop=A2 lpf=free(5000, 200..5000) lpq=4\n&n step=1 0\n&out map=sample postgain=1 [&n * &v]');
    const at = 0.5 + 7 / RATE;
    const dry = performed(r, 1, [], [128]);
    const moved = performed(r, 1, [[0, 200, at]], [128]);
    const first = moved.findIndex((x, i) => x !== dry[i]);
    expect(first).toBeGreaterThanOrEqual(Math.ceil(at * RATE));
    expect(first).toBeLessThanOrEqual(Math.ceil(at * RATE) + 32);
  });

  it('a sweep of lpf from 200 to 5000 Hz over 4 s, a set every 10 ms, in chunks of any size is the sweep whole, to the bit', () => {
    const r = compiled(SAW('free(200, 200..5000)'));
    const sweep = Array.from({ length: 400 }, (_, i) => [0, 200 + (4800 * i) / 399, i / 100] as const);
    const whole = performed(r, 4, sweep, [4 * RATE]);
    for (const sizes of [[32], [1, 31, 128, 777, 5000], [2048]]) expect(bits(performed(r, 4, sweep, sizes))).toBe(bits(whole));
    // (and it moves: the swept render isn't the unswept one)
    expect(bits(whole)).not.toBe(bits(performed(r, 4, [], [4 * RATE])));
  });

  it('sets are ordered by their time, not by when they are made', () => {
    const r = compiled(SAW('free(800, 200..5000)'));
    const sets = [[0, 300, 0.5] as const, [0, 4000, 1.25] as const, [0, 900, 1.5] as const];
    const one = renderer(r, 2);
    const other = renderer(r, 2);
    for (const [f, v, at] of sets) one.set(f, v, at);
    for (const [f, v, at] of [...sets].reverse()) other.set(f, v, at);
    expect(bits(one.render(2 * RATE).mix[0])).toBe(bits(other.render(2 * RATE).mix[0]));
    expect(one.held()).toEqual(new Map([[0, 900]]));
  });

  it('a set is kept within its range, and Keep writes the value held last into the text', () => {
    const text = SAW('free(800, 200..5000)');
    const r = compiled(text);
    const rr = renderer(r, 1);
    rr.set(0, 9000, 0.25);
    rr.set(0, 50, 0.1);
    expect(rr.held()).toEqual(new Map([[0, 5000]]));
    expect(withHeld(text, r, rr.held())).toBe(SAW('free(5000, 200..5000)'));
  });

  it('1000 sets, no compile: the renderer has no compiler, the text is compiled once', () => {
    compiles = 0;
    const r = compiled(SAW('free(800, 200..5000)'));
    const rr = renderer(r, 2);
    for (let i = 0; i < 1000; i++) expect(rr.set(0, 200 + ((i * 37) % 4800), i * 0.002)).toBe(true);
    rr.render(2 * RATE);
    expect(compiles).toBe(1);
  });
});

// law L27
describe('law L27: a performance is its take written', () => {
  // The take of a set list on a grid is a held line on that grid: lpf=lo..hi * &take, its values the sets' shares of the
  // range. Played with its sets, the text sounds as the text with its take written does (S1; here within −100 dB of the peak).
  const take = (values: readonly number[], lo: number, hi: number) => values.map((v) => +((v - lo) / (hi - lo)).toFixed(12)).join(' ');
  const cases: readonly { name: string; step: number; notes: string; values: number[] }[] = [
    { name: 'a set at each note', step: 4, notes: 'step=4 0 3 5 7', values: [800, 2400, 300, 4600, 1200, 600, 3000, 5000] },
    {
      name: 'sets inside a note that rings (the take finer than the notes)',
      step: 16,
      notes: 'step=2 0 5',
      values: [800, 900, 1200, 1800, 2600, 3600, 4400, 5000, 4000, 2500, 1400, 700, 400, 300, 250, 200],
    },
  ];
  for (const c of cases)
    it(`${c.name}: the sets played are the take written, within −100 dB`, () => {
      const [lo, hi] = [200, 5000];
      const seconds = c.values.length / c.step;
      const free = compiled(`&v s=saw loop=A2 lpf=free(${c.values[0]}, ${lo}..${hi}) lpq=4\n&n ${c.notes}\n&out map=sample postgain=1 [&n * &v]`);
      const sets = c.values.map((v, i) => [0, v, i / c.step] as const);
      const played = performed(free, seconds, sets, [128]);
      const written = compiled(
        `&take hold step=${c.step} ${take(c.values, lo, hi)}\n&v s=saw loop=A2 lpf=${lo}..${hi} * &take lpq=4\n&n ${c.notes}\n&out map=sample postgain=1 [&n * &v]`,
      );
      const heard = performed(written, seconds, [], [128]);
      let worst = 0;
      for (let i = 0; i < played.length; i++) worst = Math.max(worst, Math.abs(played[i]! - heard[i]!));
      const peak = played.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
      expect(peak).toBeGreaterThan(0.01);
      // within −100 dB of the peak
      expect(20 * Math.log10(worst / peak + 1e-30)).toBeLessThan(-100);
    });
});
