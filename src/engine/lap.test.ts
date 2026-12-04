import { describe, expect, it } from 'vitest';
import type { Beyond, Between, Tile } from './lap';
import { at, circle, inverse, moved, place, value } from './lap';

const lap = (braid: number[], between: Between, beyond: Beyond, from: number, to: number, by = 1) => {
  const out: (number | undefined)[] = [];
  for (let t = from; t < to - 1e-9; t += by) out.push(value(braid, t, between, beyond));
  return out.map((v) => (v === undefined ? v : Math.round(v * 1000) / 1000));
};

describe('the outer phase: beyond the braid', () => {
  const b = [0, 3, 7];
  it('a circle repeats; a helix climbs by its span (a scale table: index 3 is 12)', () => {
    expect([-1, 0, 3, 4].map((k) => at(b, k))).toEqual([7, 0, 0, 3]);
    const helix: Tile = { kind: 'tile', span: 12 };
    expect([-1, 0, 3, 4, 7].map((k) => at(b, k, helix))).toEqual([-5, 0, 12, 15, 27]);
  });
  it('edge holds the end values, rest gives the neutral value, error gives none', () => {
    expect([-2, 1, 5].map((k) => at(b, k, { kind: 'edge' }))).toEqual([0, 3, 7]);
    expect([-2, 1, 5].map((k) => at(b, k, { kind: 'rest', value: 0 }))).toEqual([0, 3, 0]);
    expect([-2, 1, 5].map((k) => at(b, k, { kind: 'error' }))).toEqual([undefined, 3, undefined]);
  });
  it('a mirror reflects time at the end of the extent: steps hold the end across it, posts turn on it', () => {
    const m: Tile = { kind: 'tile', mirror: true };
    expect([0, 1, 2, 3, 4, 5, 6].map((k) => at([0, 1, 2], k, m, 'steps'))).toEqual([0, 1, 2, 2, 1, 0, 0]);
    expect([0, 1, 2, 3, 4, 5, 6].map((k) => at([0, 1, 2], k, m, 'posts'))).toEqual([0, 1, 2, 1, 0, 1, 2]);
  });
  it('a lap map on the value: an inversion, a decay', () => {
    expect([0, 1, 2, 3, 4, 5].map((k) => at([0, 1, 2], k, { kind: 'tile', scale: -1 }))).toEqual([0, 1, 2, 0, -1, -2]);
    expect([0, 3, 6].map((k) => at([8, 1, 1], k, { kind: 'tile', scale: 0.5 }))).toEqual([8, 4, 2]);
  });
  it('a turn on the index: shift starts elsewhere, stride turns each lap, and an index past the end climbs', () => {
    const t: Tile = { kind: 'tile', shift: 1, stride: 1, span: 12 };
    expect([0, 1, 2, 3, 4, 5].map((k) => at(b, k, t))).toEqual([3, 7, 12, 19, 24, 27]);
  });
  it('a restart counts laps modulo every', () => {
    const t: Tile = { kind: 'tile', span: 12, every: 2 };
    expect([0, 3, 6, 9].map((k) => at(b, k, t))).toEqual([0, 12, 0, 12]);
  });
});

describe('the inner phase, and the seam that falls out of the two', () => {
  it('the waveforms from `0 1`: hold a square, ramp a triangle, smooth a sine; the saw is the phase', () => {
    expect(lap([0, 1], 'hold', circle, 0, 4, 0.5)).toEqual([0, 0, 1, 1, 0, 0, 1, 1]);
    expect(lap([0, 1], 'ramp', circle, 0, 4, 0.5)).toEqual([0, 0.5, 1, 0.5, 0, 0.5, 1, 0.5]);
    for (let t = 0; t < 4; t += 0.1) expect(value([0, 1], t, 'smooth')!).toBeCloseTo((1 - Math.cos(Math.PI * t)) / 2, 9);
    expect(lap([0], 'ramp', { kind: 'tile', span: 1, every: 1 }, 0, 2, 0.25)).toEqual([0, 0.25, 0.5, 0.75, 0, 0.25, 0.5, 0.75]);
  });
  it("the seam: a circle's last step ramps to the first (today's wrap), with nothing written twice", () => {
    expect(lap([0.2, 0.5, 1], 'ramp', circle, 2, 3, 0.5)).toEqual([1, 0.6]);
    expect(lap([0.2, 0.5, 1], 'ramp', { kind: 'edge' }, 2, 4, 0.5)).toEqual([1, 1, 1, 1]);
  });
  it('a mirror of posts out and back has no flat step at its ends', () => {
    expect(lap([0.2, 0.5, 1], 'ramp', { kind: 'tile', mirror: true }, 0, 5, 0.5)).toEqual([0.2, 0.35, 0.5, 0.75, 1, 0.75, 0.5, 0.35, 0.2, 0.35]);
  });
});

describe('the meter is the same lookup on time', () => {
  it('where 2.5 beats lands in the bar: 4/4 at 62.5 %, 7/8 grouped 3+2+2 at 6/7', () => {
    const bar = { kind: 'tile', span: 1 } as const;
    expect(value([0, 0.25, 0.5, 0.75], 2.5, 'ramp', bar)).toBeCloseTo(0.625, 12);
    expect(value([0, 3 / 7, 5 / 7], 2.5, 'ramp', bar)).toBeCloseTo(6 / 7, 12);
    expect(value([0, 3 / 7, 5 / 7], 5.5, 'ramp', bar)).toBeCloseTo(1 + 6 / 7, 12);
  });
  it('a tap is the inverse: from a time, the beat', () => {
    expect(inverse([0, 3 / 7, 5 / 7], 6 / 7, 1)).toBeCloseTo(2.5, 12);
    expect(() => inverse([0, 0.5, 0.25], 0.3, 1)).toThrow();
  });
});

describe('laws, over random braids', () => {
  const rnd = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const r = rnd(7);
  const braids = Array.from({ length: 50 }, () => Array.from({ length: 1 + Math.floor(r() * 6) }, () => Math.round(r() * 20) - 10));
  const tiles: Tile[] = [
    circle,
    { kind: 'tile', span: 5 },
    { kind: 'tile', mirror: true },
    { kind: 'tile', scale: -1, span: 2 },
    { kind: 'tile', shift: 2, stride: 1, span: 12 },
    { kind: 'tile', span: 3, every: 3 },
  ];
  it('sampling an interpolation gives the braid back: every reading agrees at whole positions', () => {
    for (const b of braids)
      for (const t of tiles)
        for (let k = -7; k < 14; k++) {
          const h = value(b, k, 'hold', t);
          expect(value(b, k, 'ramp', t)).toBe(at(b, k, t, 'posts'));
          expect(value(b, k, 'smooth', t)).toBe(at(b, k, t, 'posts'));
          expect(h).toBe(at(b, k, t, 'steps'));
        }
  });
  it('a lap map without a mirror is equivariant: one lap on, the value is moved once', () => {
    for (const b of braids)
      for (const t of tiles.filter((t) => !t.mirror && !t.every && !t.stride))
        for (let k = -7; k < 7; k++) expect(at(b, k + b.length, t)).toBeCloseTo(moved(at(b, k, t)!, 1, t.scale, t.span), 9);
  });
  it('a restart is periodic, a mirror is symmetric about its ends', () => {
    for (const b of braids) {
      const n = b.length;
      for (let k = -7; k < 7; k++) {
        expect(at(b, k + 3 * n, tiles[5])).toBe(at(b, k, tiles[5]));
        expect(at(b, 2 * n - 1 - k, tiles[2], 'steps')).toBe(at(b, k, tiles[2], 'steps'));
        if (n > 1) expect(at(b, 2 * (n - 1) - k, tiles[2], 'posts')).toBe(at(b, k, tiles[2], 'posts'));
      }
    }
  });
  it('a rising helix ramped is invertible: the tap undoes the lookup', () => {
    for (const b of braids) {
      const up = [...new Set(b)].sort((x, y) => x - y);
      const span = up[up.length - 1] - up[0] + 1;
      for (let t = -5; t < 10; t += 0.37) expect(inverse(up, value(up, t, 'ramp', { kind: 'tile', span })!, span)).toBeCloseTo(t, 9);
    }
  });
  it('place lands inside the braid', () => {
    for (const b of braids) for (const t of tiles) for (let k = -9; k < 9; k++) expect(place(b.length, k, t).index).toBeGreaterThanOrEqual(0);
  });
});
