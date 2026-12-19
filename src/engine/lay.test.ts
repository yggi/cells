// Notes laid from outside on the live player (decision 140, #1208): a fed text sounds the windows laid into it as it
// plays its own, sample for sample; stretched, they start where `scale` puts them; laid while paused they sound (a
// turntable turned by hand); one laid too late is heard from the frame playing and counted; a fed text lays none of its own.
import { describe, expect, it } from 'vitest';
import { createPlayer } from './player';
import { compileSource } from './compile';
import { codeShifts } from './program';
import { plan as planOf } from './realize';
import { windowAt } from './schedule';
import { resolveSeed } from '../repository/library';

const RATE = 48000;
const VOICE = '&v s=saw loop=C4 lpf=1200 env=&(map=adsr .005 .1 .6 .1)';
const A = `&bar meter("4/4") step=120bpm\n${VOICE}\n&n step=8n 0 4 7 4 2 5 9 5\n&out map=sample postgain=1 [&n * &v * .5]`;
const B = `&bar meter("4/4") step=120bpm\n${VOICE}\n&n step=8n 7 9 11 12\n&out map=sample postgain=1 [&n * &v * .5]`;
const STEP = 0.5;

const planned = (code: string) => {
  const r = compileSource(code, undefined, { resolve: resolveSeed });
  expect(r.ok).toBe(true);
  return planOf(r, codeShifts(r), r.off);
};
const apart = (a: Float32Array, b: Float32Array) => {
  let worst = 0;
  let peak = 0;
  for (let i = 0; i < a.length; i++) {
    worst = Math.max(worst, Math.abs(a[i]! - b[i]!));
    peak = Math.max(peak, Math.abs(a[i]!), Math.abs(b[i]!));
  }
  return worst === 0 ? -Infinity : 20 * Math.log10(worst / peak);
};
const rms = (a: Float32Array, from = 0, to = a.length) => {
  let s = 0;
  for (let i = from; i < to; i++) s += a[i]! * a[i]!;
  return Math.sqrt(s / Math.max(1, to - from));
};
/** `seconds` of a player in chunks of `size`, `before(t)` called before each chunk with its start (seconds). */
const run = (p: ReturnType<typeof createPlayer>, seconds: number, size: number, before: (t: number) => void = () => {}) => {
  const total = Math.round(seconds * RATE);
  const out = new Float32Array(total);
  for (let at = 0; at < total; at += size) {
    before(at / RATE);
    out.set(p.render(Math.min(size, total - at)).mix[0], at);
  }
  return out;
};

describe('notes laid from outside (decision 140)', () => {
  it('a fed text sounds the windows laid into it as it plays its own notes, within −100 dB, in chunks of any size', () => {
    const own = createPlayer({ sampleRate: RATE, compile: { resolve: resolveSeed } });
    expect(own.load(A, 0).ok).toBe(true);
    const played = run(own, 4, 2048);
    const p = planned(A);
    for (const size of [128, 2048, 3000]) {
      const fed = createPlayer({ sampleRate: RATE, compile: { resolve: resolveSeed } });
      expect(fed.load(A, 0, { fed: true }).ok).toBe(true);
      // (each half second laid when the chunk before its start is rendered: ahead, as a feed lays)
      let next = 0;
      const laid = run(fed, 4, size, (t) => {
        while (next < t + STEP + size / RATE) {
          expect(fed.lay(windowAt(p, next, STEP, { begins: 0 }), next).ok).toBe(true);
          next += STEP;
        }
      });
      expect(apart(played, laid)).toBeLessThan(-100);
      expect(fed.stats().laidLate).toBe(0);
    }
  });

  it('a fed text lays none of its own notes: silent until something is laid', () => {
    const fed = createPlayer({ sampleRate: RATE, compile: { resolve: resolveSeed } });
    expect(fed.load(A, 0, { fed: true }).ok).toBe(true);
    expect(rms(run(fed, 1, 2048))).toBe(0);
  });

  it('stretched by scale: each note starts at `at` plus its time in the window times scale, to the frame', () => {
    const fed = createPlayer({ sampleRate: RATE, probe: true, compile: { resolve: resolveSeed } });
    expect(fed.load(A, 0, { fed: true }).ok).toBe(true);
    const w = windowAt(planned(A), 0, 1, { begins: 0 });
    expect(fed.lay(w, 0.25, 1.5).ok).toBe(true);
    run(fed, 2, 2048);
    const starts = fed.onsets().map((o) => o.frame);
    expect(starts).toEqual(w.events.map((e) => Math.ceil((0.25 + e.at * 1.5) * RATE - 1e-6)));
  });

  it('laid while paused, the notes sound: the piece stands, what is laid plays (a turntable turned by hand)', () => {
    const p = createPlayer({ sampleRate: RATE, compile: { resolve: resolveSeed } });
    expect(p.load(A, 0, { paused: true }).ok).toBe(true);
    run(p, 0.5, 2048);
    expect(p.lay(windowAt(planned(A), 1, 0.5, { begins: 0 }), 0.5, 0.2).ok).toBe(true);
    const out = run(p, 1, 2048);
    expect(rms(out, 0, RATE / 10)).toBeGreaterThan(1e-3);
    // (and nothing of its own: past the notes laid, it stands silent once they ring out)
    expect(rms(out, Math.round(0.8 * RATE))).toBeLessThan(1e-4);
  });

  it('a note laid after its frame has passed is heard from the frame playing, and counted', () => {
    const fed = createPlayer({ sampleRate: RATE, compile: { resolve: resolveSeed } });
    expect(fed.load(A, 0, { fed: true }).ok).toBe(true);
    run(fed, 1, 2048);
    const w = windowAt(planned(A), 0, 0.5, { begins: 0 });
    expect(fed.lay(w, 0.9).ok).toBe(true);
    expect(rms(run(fed, 0.1, 2048))).toBeGreaterThan(1e-3);
    expect(fed.stats().laidLate).toBeGreaterThan(0);
  });

  it('from one fed text to the next at a switch: the windows laid after it sound in the text that took over, with no gap', () => {
    const fed = createPlayer({ sampleRate: RATE, compile: { resolve: resolveSeed } });
    expect(fed.load(A, 0, { fed: true }).ok).toBe(true);
    const [a, b] = [planned(A), planned(B)];
    let next = 0;
    const out = run(fed, 4, 2048, (t) => {
      while (next < t + STEP + 2048 / RATE) {
        if (next === 2) expect(fed.load(B, 2, { fed: true }).at).toBe(2);
        expect(fed.lay(next < 2 ? windowAt(a, next, STEP, { begins: 0 }) : windowAt(b, next - 2, STEP, { begins: 0 }), next).ok).toBe(true);
        next += STEP;
      }
    });
    // (every 8n of it sounds: each 50 ms from the switch on has sound)
    for (let i = 0; i < 40; i++) expect(rms(out, Math.round((2 + i * 0.05) * RATE), Math.round((2.05 + i * 0.05) * RATE)), `at ${2 + i * 0.05} s`).toBeGreaterThan(1e-3);
  });

  it('refuses a stretch that is no stretch, and a lay before anything is loaded', () => {
    const p = createPlayer({ sampleRate: RATE, compile: { resolve: resolveSeed } });
    const w = windowAt(planned(A), 0, 0.5, { begins: 0 });
    expect(p.lay(w, 0).ok).toBe(false);
    expect(p.load(A, 0, { fed: true }).ok).toBe(true);
    expect(p.lay(w, 0, 0).ok).toBe(false);
    expect(p.lay(w, Number.NaN).ok).toBe(false);
  });
});
