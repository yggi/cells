// Law L27 over every example (decision 130, #1102): each one with a played tempo or swing `free()`, set three times over
// 30 s on the live player (at 5, 15 and 25 s, to .2, .9 and .5 of its range, the free()s in turn), and its take written,
// played back: the take is the performance within −100 dB. A take a set can't be written for is named in `problems`
// (a delay written in note values under the tempo, #1120), and the examples that don't hold yet are listed with why.
// law L27
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { createPlayer } from './player';
import { freeList } from './held';
import { withTake, type TakeMove } from './take';
import { EXAMPLES } from './examples';
import { resolveSeed } from '../repository/library';

const RATE = 48000;
/** The examples whose take isn't the performance yet, each with why: a list a fix shortens, kept exact both ways. */
const KNOWN: Record<string, string> = {
  // a clock in seconds (a vibrato, an LFO, a fast arpeggio) the live set restarts at its piece's origin, #1118
  ...Object.fromEntries(['royal', 'pertonos', 'ricercar', 'korobeiniki', 'bossa', 'pachelbel', 'alpha', 'baustelle', 'spooky', 'electroswing'].map((k) => [k, '#1118'])),
  // three sets apart where two hold, #1119 (aksak's lead reads a vibrato as well)
  ...Object.fromEntries(['pop', 'in-c', 'aksak'].map((k) => [k, '#1119'])),
};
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
    const wrong: string[] = [];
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
      if (db > -100 !== key in KNOWN) wrong.push(`${key}: ${db.toFixed(1)} dB${key in KNOWN ? `, listed for ${KNOWN[key]}` : ''}`);
      if (db <= -100) held++;
    }
    expect(wrong).toEqual([]);
    expect(held).toBeGreaterThanOrEqual(40);
    expect(refused).toBeLessThanOrEqual(15);
  });
});
