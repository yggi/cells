// A take written (decision 126, #1078): a control's moves kept in the text as the line law L27 names. Played back, the
// text with its take written is the performance (−100 dB) where the moves fall on its grid; a 4-bar sweep at 30 Hz is
// kept with at most 64 values a bar, within 1 % of its range.
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { clocking } from './clocking';
import { codeShifts, type CompileOptions, type CompileResult } from './program';
import { eventsBetween, plan } from './realize';
import { createRenderer } from './render';
import { createPlayer } from './player';
import { TAKE_GRID, withTake, type TakeMove } from './take';

const RATE = 48000;
const SYNTH = ['&synth from (&cutoff, &res)', '&synth s=saw loop=C3 lpf=70..4800 * &cutoff lpq=1..12 * &res env=&(map=adsr .005 .15 .5 .05)', '&cutoff .5', '&res .3'].join('\n');
const options: CompileOptions = { resolve: (id) => (id === 'synth' ? SYNTH : null) };
const compiled = (text: string) => {
  const r = compileSource(text, undefined, options);
  expect(r.diagnostics.filter((d) => d.severity === 'error').map((d) => d.message)).toEqual([]);
  return r;
};

/** A text played for `seconds`, its moves made as they come (sets or knob turns), in blocks of 128. */
function played(r: CompileResult, seconds: number, moves: { readonly free?: number; readonly knob?: string; readonly at: number; readonly value: number }[] = []) {
  const rr = createRenderer(r, codeShifts(r));
  rr.add(eventsBetween(plan(r, codeShifts(r), r.off), 0, seconds, true, { until: seconds }));
  const out = new Float32Array(Math.round(seconds * RATE));
  const due = [...moves].sort((a, b) => a.at - b.at);
  let next = 0;
  for (let at = 0; at < out.length; at += 128) {
    while (next < due.length && due[next]!.at * RATE < at + 128) {
      const m = due[next++]!;
      expect(m.knob !== undefined ? rr.knob(m.knob, m.value, m.at) : rr.set(m.free!, m.value, m.at)).toBe(true);
    }
    out.set(rr.render(Math.min(128, out.length - at)).mix[0], at);
  }
  return out;
}
const apart = (a: Float32Array, b: Float32Array) => {
  let worst = 0;
  let peak = 0;
  for (let i = 0; i < a.length; i++) ((worst = Math.max(worst, Math.abs(a[i]! - b[i]!))), (peak = Math.max(peak, Math.abs(a[i]!), Math.abs(b[i]!))));
  expect(peak).toBeGreaterThan(0.01);
  return worst === 0 ? -Infinity : 20 * Math.log10(worst / peak);
};
/** The second each step of a piece's take grid starts at: a probe line on it, as `withTake` reads it. */
const grid = (text: string) => {
  const r = compileSource(`${text}\n&probe hold step=${TAKE_GRID}n 0`, undefined, options);
  const map = clocking(r, codeShifts(r)).map(r.cells.get('probe')!.clock!);
  return (k: number) => map.q(k);
};

const FREE = (head: string) => `${head}\n&v s=saw loop=A2 lpf=free(800, 200..5000) lpq=4\n&n step=8n 0 3 5 7\n&out map=sample postgain=1 [&n * &v]`;
const KNOB = '&bar meter("4/4") step=120bpm\n&bass loop=C2 from synth(cutoff=.42)\n&n step=8n 0 3 5 7\n&out map=sample postgain=1 [&n * &bass]';

describe('a take written (decision 126)', () => {
  for (const head of ['&bar meter("4/4") step=120bpm', '&bar meter("4/4") step=96bpm swing=8n:.67'])
    it(`a free()'s moves on the grid, written, are the performance (${head.slice(18)})`, () => {
      const text = FREE(head);
      const q = grid(text);
      const moves: TakeMove[] = [3, 17, 40, 41, 64, 90, 101, 128].map((k, i) => ({ at: q(k), value: [2400, 300, 4600, 1200, 600, 3000, 5000, 900][i]! }));
      const r = compiled(text);
      const w = withTake(text, r, { frees: new Map([[0, moves]]) }, { seconds: 3, compile: options });
      expect(w.problems).toEqual([]);
      expect(w.text.split('\n').slice(1, 3)).toEqual([
        '&v s=saw loop=A2 lpf=200..5000 * &vLpfTake lpq=4',
        expect.stringMatching(/^&vLpfTake hold step=64n 0\.125@3 0\.458333@14 /),
      ]);
      const seconds = q(140);
      expect(
        apart(
          played(compiled(w.text), seconds),
          played(
            r,
            seconds,
            moves.map((m) => ({ free: 0, ...m })),
          ),
        ),
      ).toBeLessThan(-100);
    });

  it("a knob's moves are given by reference, the line in its own numbers, and are the performance", () => {
    const q = grid(KNOB);
    const moves: TakeMove[] = [8, 30, 64, 96].map((k, i) => ({ at: q(k), value: [0.05, 0.9, 0.2, 0.6][i]! }));
    const r = compiled(KNOB);
    const w = withTake(KNOB, r, { knobs: new Map([['bass_cutoff', moves]]) }, { compile: options });
    expect(w.problems).toEqual([]);
    expect(w.text.split('\n').slice(1, 3)).toEqual(['&bass loop=C2 from synth(cutoff=&bassCutoffTake)', '&bassCutoffTake hold step=64n 0.42@8 0.05@22 0.9@34 0.2@32 0.6@32']);
    const seconds = q(128);
    expect(
      apart(
        played(compiled(w.text), seconds),
        played(
          r,
          seconds,
          moves.map((m) => ({ knob: 'bass_cutoff', ...m })),
        ),
      ),
    ).toBeLessThan(-100);
  });

  it('keeps a 4-bar sweep made at 30 Hz with at most 64 values a bar, within 1 % of its range', () => {
    const text = FREE('&bar meter("4/4") step=120bpm');
    const bar = 2;
    // (up the range over two bars and down over two: what a hand sweeping a filter does)
    const sweep = (t: number) => 200 + 4800 * (1 - Math.abs(t / (2 * bar) - 1));
    const moves: TakeMove[] = Array.from({ length: 4 * bar * 30 }, (_, i) => ({ at: i / 30, value: sweep(i / 30) }));
    const w = withTake(text, compiled(text), { frees: new Map([[0, moves]]) }, { seconds: 4 * bar, compile: options });
    const line = w.lines.get('vLpfTake')!;
    expect(line.step).toBe('64n');
    expect(line.values.length / Math.ceil(line.values.length / TAKE_GRID)).toBeLessThanOrEqual(64);
    // the line held against the moves held, every millisecond
    const q = grid(text);
    let worst = 0;
    for (let t = 0; t < 4 * bar; t += 0.001) {
      let k = 0;
      while (q(k + 1) <= t + 1e-9) k++;
      const kept = 200 + 4800 * line.values[k]!;
      const moved = moves.filter((m) => m.at <= t + 1e-9).at(-1)!.value;
      worst = Math.max(worst, Math.abs(kept - moved) / 4800);
    }
    expect(worst).toBeLessThan(0.01);
  });

  it("says what it can't write: a rate on a line no meter reads, a parameter a cell can't move", () => {
    const text = '&bar meter("4/4") step=120bpm\n&v s=saw loop=A2\n&n step=free(4, 2..8) 0 3\n&out [&n * &v]';
    const w = withTake(text, compiled(text), { frees: new Map([[0, [{ at: 0.5, value: 6 }]]]), knobs: new Map([['nothing', []]]) }, { compile: options });
    expect(w.text).toBe(text);
    expect(w.problems).toEqual([
      "free() #0 (line 3): its take isn't written: a cell can't move it there (step= is a rate here, and a cell there is a clock, another meaning; a rate moved by cells is a meter's (decision 130)) (decisions 078, 127)",
      'nothing: no knob of the piece is held there',
    ]);
  });
});

// A tempo's and a swing's moves, sets on the live player, written as a take on the 64n the moves place; played back,
// the take is the performance (decision 130, #1102).
// law L27
describe('a take of note-start free()s (decision 130)', () => {
  const BAR = `&bar meter("4/4") step=free(120bpm, 60..180) swing=8n:free(.55, 1/2..2/3)\n&v s=saw loop=A2 lpf=900\n&n step=8n 0 3 5 7 [5 3] 0\n&out map=sample [&n * &v]`;
  const SECONDS = 6;
  /** The first window's second at or after `x`: where the player hears a set. */
  const window = (x: number) => (Math.ceil((x * RATE) / 2048) * 2048) / RATE;
  const perform = (code: string, sets: readonly [number, number, number][]) => {
    const p = createPlayer();
    expect(p.load(code, 0).ok).toBe(true);
    const out = new Float32Array(SECONDS * RATE);
    let at = 0;
    for (const [t, free, value] of sets) {
      const frame = Math.round(t * RATE);
      out.set(p.render(frame - at).mix[0], at);
      at = frame;
      expect(p.set(free, value, t)).toBe(true);
    }
    out.set(p.render(out.length - at).mix[0], at);
    return out;
  };

  it('a tempo and a swing set as it plays, written, are the performance (−100 dB), the tempo a range times a line', () => {
    const sets: [number, number, number][] = [
      [window(0.71), 0, 150],
      [window(1.93), 1, 0.6],
      [window(3.37), 0, 75],
    ];
    const moves = new Map<number, TakeMove[]>();
    for (const [at, free, value] of sets) moves.set(free, [...(moves.get(free) ?? []), { at, value }]);
    const w = withTake(BAR, compiled(BAR), { frees: moves }, { seconds: SECONDS });
    expect(w.problems).toEqual([]);
    expect(w.text.split('\n').slice(0, 3)).toEqual([
      '&bar meter("4/4") step=60..180bpm * &barStepTake swing=8n:0.5..0.6666666666666666 * &barSwingTake',
      '&barSwingTake hold step=64n 0.3000000000000003@72 0.6@120',
      '&barStepTake hold step=64n 0.5@23 0.75@106 0.125@63',
    ]);
    const performed = perform(BAR, sets);
    expect(apart(perform(w.text, []), performed)).toBeLessThan(-100);
    // (and the sets moved it)
    expect(apart(perform(BAR, []), performed)).toBeGreaterThan(-20);
  });

  it('a clock in seconds runs on through a tempo set, and a glide’s run is placed at the tempo it starts in (#1118)', () => {
    // (a vibrato at 5 Hz, which no meter leads, and a glide whose runs cross the sets; the live set's piece keeps the
    // vibrato's phase, as the take does)
    const TEXT = `&bar meter("4/4") step=free(120bpm, 60..180)\n&vib ramp loop=5 0 .3 0 -.3 0\n&v s=saw loop=A2 lpf=900 glide=.05 pitch=&vib\n&n step=8n 0 3 5 7 5 3 0 ~\n&out map=sample [&n * &v]`;
    const sets: [number, number, number][] = [
      [window(1.07), 0, 150],
      [window(3.41), 0, 80],
    ];
    const w = withTake(TEXT, compiled(TEXT), { frees: new Map([[0, sets.map(([at, , value]) => ({ at, value }))]]) }, { seconds: SECONDS });
    expect(w.problems).toEqual([]);
    expect(apart(perform(w.text, []), perform(TEXT, sets))).toBeLessThan(-100);
  });

  it('a gain in a mix set as it plays is written as a line of levels that steps where the notes it moves start (decision 127)', () => {
    // (the sets fall between the notes' starts: a line that stepped there would cut the note under way in two)
    const MIX = `&bar meter("4/4") step=120bpm\n&v s=saw loop=A2 lpf=900\n&n step=8n 0 3 5 7 [5 3] 0\n&out map=sample [&n * &v * free(.8, 0..1)]`;
    const sets: [number, number, number][] = [
      [window(0.71), 0, 0.3],
      [window(2.37), 0, 1],
    ];
    const w = withTake(MIX, compiled(MIX), { frees: new Map([[0, sets.map(([at, , value]) => ({ at, value }))]]) }, { seconds: SECONDS });
    expect(w.problems).toEqual([]);
    expect(w.text.split('\n').slice(3)).toEqual(['&out map=sample [&n * &v * &outGainTake]', '&outGainTake map=amp hold step=64n 0.8@24 0.3@56 1@176']);
    const performed = perform(MIX, sets);
    expect(apart(perform(w.text, []), performed)).toBeLessThan(-100);
    expect(apart(perform(MIX, []), performed)).toBeGreaterThan(-20);
  });
});
