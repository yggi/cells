import { describe, expect, it } from 'vitest';
import type { Beyond, Between, Tile, Tower } from './lap';
import { at, circle, digits, inverse, moved, place, position, retime, uniform, value, valueAcross } from './lap';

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

describe("restarts on a pad: today's `ramp loop=`", () => {
  it('each lap ramps through its values and holds the last, then starts again: an edge restarted every lap', () => {
    const today: Beyond = { kind: 'edge', every: 1 };
    expect(lap([1, 0.4, 0], 'ramp', today, 0, 6, 0.5)).toEqual([1, 0.7, 0.4, 0.2, 0, 0, 1, 0.7, 0.4, 0.2, 0, 0]);
  });
  it('with its first value written again last, it is the circle: the seam is flat, so nothing moves', () => {
    const b = [0, 0.3, 0, -0.3, 0];
    for (let t = 0; t < 15; t += 0.1) expect(value(b, t, 'ramp', { kind: 'edge', every: 1 })).toBeCloseTo(value(b, t, 'ramp', circle)!, 12);
  });
});

describe('the tower: a position as a mixed-radix number', () => {
  it('a bar of 7/8 grouped 3+2+2: bar, beat, pulse, and how far into it', () => {
    const bar = [
      [1, 1, 1],
      [1, 1],
      [1, 1],
    ];
    expect(digits(bar, 5.5)).toEqual({ lap: 0, path: [2, 0], frac: 0.5 });
    expect(digits(bar, 9)).toEqual({ lap: 1, path: [0, 2], frac: 0 });
  });
  it('a day in seconds: 11.55 is hour 11, minute 55', () => {
    expect(digits(uniform(24, 60, 60), 11 * 3600 + 55 * 60 + 30.5)).toEqual({ lap: 0, path: [11, 55, 30], frac: 0.5 });
  });
  it('a pitch through the major scale: octave, degree, and the alteration as a fraction of the degree', () => {
    const major = [2, 2, 1, 2, 2, 2, 1];
    expect(digits(major, 19)).toEqual({ lap: 1, path: [4], frac: 0 }); // G, an octave up
    expect(digits(major, 18)).toEqual({ lap: 1, path: [3], frac: 0.5 }); // F#: degree 3, half its width
    expect(position(major, { lap: 0, path: [7 + 2], frac: 0 })).toBe(16); // the 9th degree carries an octave: E
  });
  it('a flat tower is the inverse lookup of its prefix sums', () => {
    const w = [3, 2, 2];
    const starts = [0, 3, 5];
    for (let x = -10; x < 20; x += 0.25) {
      const d = digits(w, x);
      expect(d.lap * 3 + d.path[0] + d.frac).toBeCloseTo(inverse(starts, x, 7), 12);
    }
  });
  it('digits and position are inverse, over random towers', () => {
    const r = (() => {
      let s = 11;
      return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
    })();
    const grow = (depth: number): Tower => (depth === 0 ? 1 + Math.floor(r() * 3) : Array.from({ length: 1 + Math.floor(r() * 4) }, () => grow(depth - 1)));
    for (let i = 0; i < 40; i++) {
      const t = grow(1 + Math.floor(r() * 3));
      for (let x = -9; x < 30; x += 0.7) expect(position(t, digits(t, x))).toBeCloseTo(x, 9);
    }
  });
});

describe('re-timing and a braid that changes lap to lap', () => {
  const written = [0, 1, 2, 3];
  const swung = [0, 1.34, 2, 3.34];
  it('a place swung and back is the place; through the same braid it is unmoved', () => {
    for (let y = -5; y < 12; y += 0.3) {
      expect(retime(swung, written, retime(written, swung, y, 4), 4)).toBeCloseTo(y, 9);
      expect(retime(written, written, y, 4)).toBeCloseTo(y, 9);
    }
    expect(retime(written, swung, 1, 4)).toBeCloseTo(1.34, 12);
    expect(retime(written, swung, 5.5, 4)).toBeCloseTo(4 + 1.34 + 0.5 * 0.66, 12);
  });
  it('with the same braid every lap, valueAcross is value ramped under a helix', () => {
    const b = [0, 0.3, 0.55, 0.8];
    for (let t = -3; t < 9; t += 0.17) expect(valueAcross((_, i) => b[i], 4, t, 1)).toBeCloseTo(value(b, t, 'ramp', { kind: 'tile', span: 1 })!, 12);
  });
});
