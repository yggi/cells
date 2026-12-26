// Law L27 over every example (decisions 127, 130, #1102): each one with a played tempo or swing `free()`, set three times over
// 30 s on the live player (at 5, 15 and 25 s, to .2, .9 and .5 of its range, the free()s in turn), and its take written,
// played back: the take is the performance within −100 dB. A take a set can't be written for is named in `problems`
// (a delay written in note values under the tempo, #1120). Every other played note-start `free()` (a gain in a mix, a
// style's axis, a gate's accents, a line's own rate, a body's tuning), one at a time, the same: its take the
// performance, or named where it can't be written (#1145).
// law L27
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { createPlayer } from './player';
import { freeList } from './held';
import { withTake, type TakeMove } from './take';
import { EXAMPLES } from './examples';
import { resolveSeed } from '../repository/library';

const RATE = 48000;
const SECONDS = 30;
const compile = { resolve: resolveSeed };
/** The first window's second at or after `x`: where the player hears a set, and where a take records it. */
const window = (x: number) => (Math.ceil((x * RATE) / 2048) * 2048) / RATE;

/** A text played with sets on the live player; null where it refuses one (a meter whose shape is a free(), metronome). */
function perform(code: string, sets: readonly (readonly [number, number, number])[]): Float32Array | null {
  const p = createPlayer({ compile });
  expect(p.load(code, 0).ok).toBe(true);
  const out = new Float32Array(SECONDS * RATE);
  let at = 0;
  for (const [t, free, value] of sets) {
    const frame = Math.round(t * RATE);
    out.set(p.render(frame - at).mix[0], at);
    at = frame;
    if (!p.set(free, value, t)) return null;
  }
  out.set(p.render(out.length - at).mix[0], at);
  return out;
}

describe('a take of note-start free()s over every example (decision 130)', () => {
  it('a tempo’s or a swing’s sets, written, are the performance', () => {
    const far: string[] = [];
    let held = 0;
    let refused = 0;
    for (const [key, ex] of Object.entries(EXAMPLES as Record<string, { source: string }>)) {
      const r = compileSource(ex.source, undefined, compile);
      if (!r.ok) continue;
      const frees = freeList(r)
        .map((f, i) => ({ f, i }))
        .filter(({ f }) => f.played && ((f.key === 'step' && f.unit === 'bpm') || f.param === 'swing'));
      if (!frees.length) continue;
      const sets = [5, 15, 25].map((t, k) => {
        const { f, i } = frees[k % frees.length]!;
        return [window(t), i, f.lo + (f.hi - f.lo) * [0.2, 0.9, 0.5][k]!] as const;
      });
      const moves = new Map<number, TakeMove[]>();
      for (const [at, free, value] of sets) moves.set(free, [...(moves.get(free) ?? []), { at, value }]);
      const take = withTake(ex.source, r, { frees: moves }, { seconds: SECONDS, compile });
      if (take.problems.length) {
        // (a set that moves a delay written in note values as well: not written, and said so, #1120)
        expect(
          take.problems.every((x) => / moves (delaytime= on &\S+(, )?)+ too/.test(x)),
          `${key}: ${take.problems.join('; ')}`,
        ).toBe(true);
        refused++;
        continue;
      }
      const a = perform(ex.source, sets);
      if (!a) continue;
      const b = perform(take.text, [])!;
      let worst = 0;
      let peak = 0;
      for (let i = 0; i < a.length; i++) {
        worst = Math.max(worst, Math.abs(a[i]! - b[i]!));
        peak = Math.max(peak, Math.abs(a[i]!), Math.abs(b[i]!));
      }
      const db = worst === 0 ? -Infinity : 20 * Math.log10(worst / (peak || 1));
      if (db > -100) far.push(`${key}: ${db.toFixed(1)} dB`);
      else held++;
    }
    expect(far).toEqual([]);
    expect(held).toBeGreaterThanOrEqual(50);
    expect(refused).toBeLessThanOrEqual(15);
  });

  it('every other note-start free()’s sets (a gain, an axis, accents, a line’s rate, a tuning), written, are the performance; the rest are named', () => {
    // (each one alone, at 5, 15 and 25 s; a set the player makes a load, or one a cell can't move in the text, is named
    // in `problems`: a bend's depth, whose set is a load; a gate's accents, a line's own rate and a body's tuning are
    // written since #1145)
    const far: string[] = [];
    const named: string[] = [];
    let held = 0;
    let heard = 0;
    for (const [key, ex] of Object.entries(EXAMPLES as Record<string, { source: string }>)) {
      const r = compileSource(ex.source, undefined, compile);
      if (!r.ok) continue;
      freeList(r).forEach((f, i) => {
        if (!f.played || (f.key === 'step' && f.unit === 'bpm') || f.param === 'swing') return;
        const sets = [5, 15, 25].map((t, k) => [window(t), i, f.lo + (f.hi - f.lo) * [0.2, 0.9, 0.5][k]!] as const);
        const take = withTake(ex.source, r, { frees: new Map([[i, sets.map(([at, , value]) => ({ at, value }))]]) }, { seconds: SECONDS, compile });
        if (take.problems.length) {
          expect(
            take.problems.every((x) => /a set on it is a load|a cell can't move it there|a fragment's own/.test(x)),
            `${key}: ${take.problems.join('; ')}`,
          ).toBe(true);
          named.push(`${key} ${f.param ?? f.key}`);
          return;
        }
        const a = perform(ex.source, sets)!;
        const b = perform(take.text, [])!;
        const still = perform(ex.source, [])!;
        let worst = 0;
        let peak = 0;
        let moved = 0;
        for (let j = 0; j < a.length; j++) {
          worst = Math.max(worst, Math.abs(a[j]! - b[j]!));
          moved = Math.max(moved, Math.abs(a[j]! - still[j]!));
          peak = Math.max(peak, Math.abs(a[j]!), Math.abs(b[j]!));
        }
        const db = worst === 0 ? -Infinity : 20 * Math.log10(worst / (peak || 1));
        if (db > -100) far.push(`${key} ${f.param ?? f.key}: ${db.toFixed(1)} dB`);
        else held++;
        if (moved > 1e-3 * (peak || 1)) heard++;
      });
    }
    expect(far).toEqual([]);
    expect(held).toBeGreaterThanOrEqual(4);
    // (the sets moved what is heard in some of them: a take that holds over a set that moves nothing proves nothing)
    expect(heard).toBeGreaterThanOrEqual(2);
    // (Pipes' are its processors' own, on no line of the piece)
    expect(named.sort()).toEqual(['advanced-meter depth', 'pipes erase', ...Array<string>(6).fill('pipes value'), 'twelve depth']);
  });
});
