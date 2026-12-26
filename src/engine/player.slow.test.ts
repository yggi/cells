// The live player over every example (#1079): each piece laid a window at a time, rendered in chunks of 32, 128, 777 and
// 2048 frames, is the piece rendered whole, within −100 dB, and nothing is built while it plays.
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { codeShifts } from './program';
import { eventsBetween, plan } from './realize';
import { createRenderer } from './render';
import { createPlayer } from './player';
import { motionsOf, tapeSpeeds } from './schedule';
import { EXAMPLES } from './examples';
import { resolveSeed } from '../repository/library';

const RATE = 48000;
const SECONDS = 3;
const SIZES = [32, 128, 777, 2048];

describe('the live player over every example (#1079)', () => {
  it('lays each a window at a time, in chunks of any size, as it renders whole; building nothing while it plays', () => {
    const far: string[] = [];
    let played = 0;
    for (const [key, ex] of Object.entries(EXAMPLES as Record<string, { source: string }>)) {
      const r = compileSource(ex.source, undefined, { resolve: resolveSeed });
      if (!r.ok) continue;
      const rr = createRenderer(r, codeShifts(r));
      const p = plan(r, codeShifts(r), r.off);
      rr.add(eventsBetween(p, 0, SECONDS, true, {}));
      // (its tapes at their speeds, as the player lays them window by window)
      rr.speed(tapeSpeeds(p, 0, SECONDS));
      // (and what cells move of its rings and resonators, an echo's level)
      rr.move(motionsOf(p, 0, SECONDS));
      const whole = rr.render(SECONDS * RATE).mix;
      const player = createPlayer({ compile: { resolve: resolveSeed } });
      expect(player.load(ex.source, 0).ok, key).toBe(true);
      let worst = 0;
      let peak = 0;
      for (let at = 0, i = 0; at < SECONDS * RATE; i++) {
        const n = Math.min(SECONDS * RATE - at, SIZES[i % SIZES.length]!);
        const got = player.render(n).mix;
        for (const ch of [0, 1] as const)
          for (let k = 0; k < n; k++) {
            worst = Math.max(worst, Math.abs(got[ch][k]! - whole[ch][at + k]!));
            peak = Math.max(peak, Math.abs(whole[ch][at + k]!));
          }
        at += n;
      }
      if (worst > 0 && 20 * Math.log10(worst / (peak || 1)) > -100) far.push(`${key}: ${(20 * Math.log10(worst / (peak || 1))).toFixed(1)} dB`);
      expect(player.stats().builtWhilePlaying, key).toBe(0);
      played++;
    }
    expect(far).toEqual([]);
    expect(played).toBeGreaterThan(90);
  });
});
