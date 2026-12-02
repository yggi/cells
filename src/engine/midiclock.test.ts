import { describe, expect, it } from 'vitest';
import { EXAMPLES } from './examples';
import { compileSource } from './compile';
import { resolveSeed } from '../repository/library';
import { codeShifts } from './program';
import { plan, type Plan } from './realize';
import { clocking } from './clocking';
import { windowAt } from './schedule';
import { mainMeter, PPQN, ticksBetween } from './midiclock';

const VOICE = '&v s=sine loop=C4 env=&(map=adsr 0 .1 0 .1)\n&out map=sample [&tune * &v]';
const piece = (meter: string, tune = '&tune step=pulse 0 2 4 5'): Plan => {
  const r = compileSource(`${meter}\n${tune}\n${VOICE}`);
  if (!r.ok) throw new Error('does not compile');
  return plan(r, codeShifts(r));
};
/** Every tick in [from, to), window by window as the player asks for them (0.25 s), with its index. */
const windowed = (p: Plan, from: number, to: number, length = 0.25) => {
  const out: { k: number; at: number }[] = [];
  for (let x = from; x < to - 1e-9; x += length) {
    const c = windowAt(p, x, length).clock;
    c?.at.forEach((at, i) => out.push({ k: c.first + i, at }));
  }
  return out;
};

describe('the main meter', () => {
  it("is the first played cell's clock, followed up its step= chain; its beat as beat= or meter(…) says", () => {
    expect(mainMeter(piece('&bar scan(1 1 1 1) step=120bpm').result)).toEqual({ cell: 'bar', beat: 1 });
    expect(mainMeter(piece('&bar scan(1 1 1 1) step=120bpm\n&sw scan(2 1) step=pulse', '&tune step=&sw:pulse 0 2').result)).toEqual({ cell: 'bar', beat: 1 });
    expect(mainMeter(piece('&bar meter("4/4", 2) step=100bpm').result)).toEqual({ cell: 'bar', beat: 2 });
    expect(mainMeter(piece('&bar meter("4/4", 2) step=100bpm swing=8n:.67').result)).toEqual({ cell: 'bar', beat: 2 });
  });

  it('is none for a piece with no meter: a lone cell stepping at a rate', () => {
    expect(mainMeter(piece('', '&tune step=4 0 2 4').result)).toBeNull();
    expect(ticksBetween(piece('', '&tune step=4 0 2 4'), 0, 10)).toBeNull();
  });

  it('is found for the examples that have one, and none for those stepping at a bare rate', () => {
    const none: string[] = [];
    for (const [key, { source }] of Object.entries(EXAMPLES).sort(([a], [b]) => (a < b ? -1 : 1))) {
      const r = compileSource(source, undefined, { resolve: resolveSeed });
      if (r.ok && !mainMeter(r)) none.push(key);
    }
    expect(none).toEqual(['cellscape2', 'daytime', 'dtmf', 'fiveto12', 'oscillator', 'rests', 'semitones', 'steps', 'telegraph', 'tone', 'twovoices']);
  });
});

describe('a meter stepped by a rate alone (#290, #196)', () => {
  // (`&bar … step=&tempo` with `&tempo step=92bpm`, as every seed meter and Normalise write a meter: the meter, its beat
  // and its uneven beats are the ones followed, as with the rate written on it)
  const tune = '&high over=scale(major) step=8n 0 2 4 2\n&v s=sine loop=C4\n&out map=sample [&high * &v]';
  const both = (meter: string) => [`&bar ${meter} step=92bpm\n${tune}`, `&bar ${meter} step=&tempo\n&tempo step=92bpm\n${tune}`].map((t) => compileSource(t));
  it.each(['scan(27 23 26 24)', 'meter("6/8")', 'meter("2/2", 2)'])('%s: the same main meter and the same ticks, the rate written or a cell', (meter) => {
    const [written, held] = both(meter);
    expect(mainMeter(held!)).toEqual(mainMeter(written!));
    const ticks = (r: ReturnType<typeof compileSource>) => ticksBetween(plan(r, codeShifts(r)), 0, 4)!.at.map((t) => t.toFixed(9));
    expect(ticks(held!)).toEqual(ticks(written!));
  });

  it('is shown firing: an uneven scan’s ticks, followed up to the rate, would be even', () => {
    const [written] = both('scan(27 23 26 24)');
    const beats = ticksBetween(plan(written!, codeShifts(written!)), 0, 4)!.at.filter((_, i) => i % PPQN === 0);
    const lengths = beats.slice(1).map((t, i) => (t - beats[i]!).toFixed(3));
    expect(new Set(lengths).size).toBeGreaterThan(1);
  });
});

describe('the ticks', () => {
  it('are 96 to a 4/4 bar at a steady tempo, 24 a beat, each where its index puts it', () => {
    const p = piece('&bar scan(1 1 1 1) step=120bpm');
    const one = ticksBetween(p, 0, 2)!;
    expect(one.first).toBe(0);
    expect(one.at).toHaveLength(96);
    one.at.forEach((t, k) => expect(t).toBeCloseTo((k * 0.5) / PPQN, 12));
    expect(ticksBetween(p, 2, 4)!.first).toBe(96);
  });

  it('meet exactly from window to window: none lost, none doubled, the same times as in one piece, over a long run', () => {
    const p = piece('&bar scan(1 1 1 1) step=97bpm');
    const w = windowed(p, 0, 120);
    const one = ticksBetween(p, 0, 120)!;
    expect(w.map((x) => x.k)).toEqual(one.at.map((_, i) => i));
    expect(w.map((x) => x.at)).toEqual(one.at);
    // (from the index, not added up: the last of some 4,600 ticks is where its index puts it, to a picosecond)
    expect(Math.abs(w.at(-1)!.at - ((w.length - 1) * 60) / 97 / PPQN)).toBeLessThan(1e-12);
  });

  it('count steps a beat: meter("4/4", 2) has 12 ticks a step, 96 to its bar', () => {
    const p = piece('&bar meter("4/4", 2) step=120bpm');
    expect(ticksBetween(p, 0, 2)!.at).toHaveLength(96);
  });

  it('swing: the ticks inside a pair move, every beat stays where it was, and a bar still has 96', () => {
    const straight = ticksBetween(piece('&bar meter("4/4", 2) step=120bpm'), 0, 2)!.at;
    const swung = ticksBetween(piece('&bar meter("4/4", 2) step=120bpm swing=8n:.67'), 0, 2)!.at;
    expect(swung).toHaveLength(96);
    for (let k = 0; k < 96; k += PPQN) expect(swung[k]).toBeCloseTo(straight[k], 12);
    // (the second step of a beat, tick 12, comes two thirds of the way through it)
    expect(swung[12]).toBeCloseTo(0.67 * 0.5, 12);
    expect(straight[12]).toBeCloseTo(0.5 * 0.5, 12);
    expect(swung.some((t, k) => Math.abs(t - straight[k]) > 0.01)).toBe(true);
  });

  it('a bent scan: each beat where the scan places it, the ticks between spread evenly', () => {
    const at = ticksBetween(piece('&bar scan(27 23 26 24) step=60bpm'), 0, 4)!.at;
    expect(at).toHaveLength(96);
    // (a bar of 4 s: beats at 0, 27, 50 and 76 hundredths of it)
    expect([at[0], at[24], at[48], at[72]].map((t) => +t.toFixed(9))).toEqual([0, 1.08, 2, 3.04]);
    expect(at[12]).toBeCloseTo(0.54, 9);
  });

  it('a motor: they spread out while it spins up and close in as it reaches the tempo, as fast as it turns', () => {
    const p = piece('&bar scan(1 1 1 1) step=120bpm motor=1.4 mass=1 friction=.3');
    const at = ticksBetween(p, 0, 12)!.at;
    const map = clocking(p.result, p.statics).map('bar');
    const gaps = at.slice(1).map((t, i) => t - at[i]);
    expect(gaps[0]).toBeGreaterThan(gaps.at(-1)! * 3);
    // (each gap is a 24th of a beat at the speed the motor turns there: a beat is 0.5 s on tempo)
    for (let i = 10; i < gaps.length; i += 37) expect(gaps[i] * map.speed!(at[i] + gaps[i] / 2)).toBeCloseTo(0.5 / PPQN, 3);
  });

  it('a motor that runs down: none after it comes to rest', () => {
    const p = piece('&bar scan(1 1 1) step=96bpm motor=6 mass=1.2 friction=.4 wind=8');
    expect(Number.isFinite(p.end)).toBe(true);
    const w = windowed(p, 0, p.end + 5);
    expect(w.length).toBeGreaterThan(100);
    expect(w.every((x) => x.at < p.end)).toBe(true);
    expect(ticksBetween(p, p.end, p.end + 5)).toBeNull();
  });

  it('a tempo moved (a held free()): each window on its own grid, its times from its index', () => {
    const slow = piece('&bar scan(1 1 1 1) step=free(112bpm, 90..140)');
    const fast = piece('&bar scan(1 1 1 1) step=free(120bpm, 90..140)');
    const before = ticksBetween(slow, 9.75, 10)!;
    const after = ticksBetween(fast, 10, 10.25)!;
    expect(before.at.every((t, i) => Math.abs(t - (60 / 112 / PPQN) * (before.first + i)) < 1e-9)).toBe(true);
    expect(after.at.every((t, i) => Math.abs(t - (60 / 120 / PPQN) * (after.first + i)) < 1e-9)).toBe(true);
    // (the tick before the window, on the same grid: how far apart they are where it starts)
    expect(after.at[0] - after.before).toBeCloseTo(60 / 120 / PPQN, 12);
  });

  it('a swing moved by a cell (decision 081): each bar’s ticks lean by its share, every bar line where it was', () => {
    const p = piece('&bar meter("4/4") step=120bpm swing=8n:&lean\n&lean step=1m .5 .75');
    const at = ticksBetween(p, 0, 4)!.at;
    const quarter = 0.5;
    // (bar 0 straight: its first eighth's tick, the 12th, half a quarter in; bar 1 at .75: three quarters of one in)
    expect(at[12]).toBeCloseTo(quarter / 2, 9);
    expect(at[96 + 12]! - 2).toBeCloseTo(0.75 * quarter, 9);
    expect(at[96]).toBeCloseTo(2, 9);
    expect(at).toHaveLength(192);
  });

  it('every example: window by window as one piece, eight seconds, none lost or doubled', () => {
    for (const [f, { source }] of Object.entries(EXAMPLES)) {
      const r = compileSource(source, undefined, { resolve: resolveSeed });
      if (!r.ok || !mainMeter(r)) continue;
      const p = plan(r, codeShifts(r));
      const w = windowed(p, 0, 8);
      const one = ticksBetween(p, 0, 8);
      expect(
        w.map((x) => x.at),
        f,
      ).toEqual(one?.at ?? []);
      expect(
        w.every((x, i) => x.k === i),
        f,
      ).toBe(true);
    }
  });
});

// #15, rung 1: one placement for a swung bar's readers. A meter that swings finer than its own steps sends its ticks as
// its swing plays them, as the same meter written at that subdivision does: the ticks are its taps' placement, not its
// own steps' straight line.
describe('the ticks under a swing at two subdivisions', () => {
  const ticks = (bar: string) => ticksBetween(piece(bar, '&tune step=8n 0 2 4 5'), 0, 8)!.at;
  it.each([
    ['&bar meter("4/4") step=120bpm swing=8n:2/3', '&bar meter("4/4", 2) step=120bpm swing=8n:2/3'],
    ['&bar meter("4/4") step=100bpm swing=16n:.6', '&bar meter("4/4", 4) step=100bpm swing=16n:.6'],
    ['&bar meter("6/8") step=60bpm swing=16n:.6', '&bar meter("6/8", 2) step=60bpm swing=16n:.6'],
    ['&bar meter("4/4") step=120bpm swing=8n:3/5,16n:11/20', '&bar meter("4/4", 4) step=120bpm swing=8n:3/5,16n:11/20'],
  ])('%s sends the ticks %s sends, within 1e-9 s over 4 bars', (a, b) => {
    const [x, y] = [ticks(a), ticks(b)];
    expect(x).toHaveLength(y.length);
    expect(Math.max(...x.map((t, i) => Math.abs(t - y[i]!)))).toBeLessThan(1e-9);
  });
  it('the swung eighth’s tick falls where the swing puts the eighth: a beat’s tick 12 at two thirds of it', () => {
    const x = ticks('&bar meter("4/4") step=120bpm swing=8n:2/3');
    // (a beat is half a second at 120 bpm, 24 ticks; its eighth, tick 12, at 2/3 of it)
    expect([x[12]!, x[24]!].map((t) => +t.toFixed(9))).toEqual([+(1 / 3).toFixed(9), 0.5]);
  });
});
