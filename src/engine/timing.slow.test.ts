// The engine's wall-clock ceilings, out of the quick tier (#237, #242): a loaded machine moves the milliseconds, so the
// quick tests bound the work instead (the compiles Vary makes) or only that the work is done, and these ceilings run in
// `npm run test:all`, on a machine quiet enough to read them.
import { describe, expect, it } from 'vitest';
import e31 from '../../fixtures/jambot-e31.json';
import { FORM_OPERATORS, HARMONY_OPERATORS, variations, varied, type Variation } from './vary';
import { resolveSeed } from '../repository/library';
import { seedFragments } from '../repository/seed';
import { compileSource } from './compile';
import { plan } from './realize';
import { codeShifts } from './program';
import { levelSeries } from './series';

describe('what the engine costs', () => {
  // (as `vary/rhythm.test.ts` counts their compiles: all eight of E31's bars, their variations and a draw on each, five
  // times over)
  it('every variation of E31’s eight bars, and a draw on each, five times over, take under 10 s', () => {
    const options = { workbench: '&bar meter("4/4") step=120bpm', keep: ['&fill'], fewest: 3 };
    const bars = e31.witnesses.map((w) => w.text.split('\n').slice(1).join('\n'));
    const t0 = performance.now();
    for (let round = 0; round < 5; round++)
      for (const b of bars) {
        const all = variations(b, options);
        expect(varied(b, 0.5, options)).not.toBeNull();
        all.map((v: Variation) => v.apply(b));
      }
    expect(performance.now() - t0).toBeLessThan(10_000);
  });

  // (from `vary/harmony.test.ts` and `vary/form.test.ts`, out of the quick tier: the slot operators, swap and substitute,
  // nearly double a progression's variations, 419 to 789 over C, and CI's loaded quick run read 15.6 ms for the
  // twelve-bar's; the quick tests still count every variation and check each is given back by its `by`. #1229: a quiet
  // machine read 6.4 ms for the twelve-bar on 2026-12-20, so CI's runner, about 1.5 times slower, read near the old 10;
  // 20 is twice that, and still catches the cost doubled)
  it('Vary varies every seed progression in under 20 ms, its compile included, the median of 7 runs', () => {
    const options = { workbench: '&bar meter("4/4") step=120bpm\n&key scale(major, C)', operators: HARMONY_OPERATORS };
    for (const { id, text } of seedFragments('harmony')) {
      variations(text, options);
      expect(
        medianMs(() => variations(text, options)),
        id,
      ).toBeLessThan(20);
    }
  });

  // (on `vary/form.test.ts`'s benches: a form's holes filled by two motifs, a song plan on its song. #1229: CI's runner
  // read 17.2 ms for `rounded_binary`, where a quiet machine reads 11.3 and 12.2 for `ternary`, the most; 30 is twice
  // CI's, and still catches the cost doubled)
  it('Vary varies every seed form and song plan in under 30 ms, the median of 7 runs', () => {
    const benches = {
      forms: '&bar meter("4/4") step=120bpm\n&key scale(major, C)\n&a over=&key step=8n 0 2 4 2\n&call over=&key step=8n 7 5 3 1',
      songs: '&bar meter("4/4") step=120bpm\n&song .55',
    };
    for (const [facet, workbench] of Object.entries(benches))
      for (const { id, text } of seedFragments(facet)) {
        const options = { workbench, operators: FORM_OPERATORS, resolve: resolveSeed };
        variations(text, options);
        expect(
          medianMs(() => variations(text, options)),
          id,
        ).toBeLessThan(30);
      }
  });
});

/** The median of 7 runs of `run`, in milliseconds: a garbage collection or a loaded machine stalls one run, not the median. */
// (#929: a long table read by the step, a radio's station of 4,096 sections or a cell's most, 50,000: a second of it, as
// styleAt and a moving parameter read; by binary search over its events, where a read was a scan of every event)
describe('a long table is read by its step (#929)', () => {
  const reads = (n: number, map: string) => {
    const r = compileSource(
      `&bar meter("4/4") step=104bpm\n&s ${map}seed=3 step=1m/8 brown(${n}, .06, 0..1)\n&v s=saw loop=C3 lpf=0..1000 * &s\n&t step=1m 0\n&out map=sample [&t * &v]`,
    );
    const p = plan(r, codeShifts(r), r.off);
    const series = p.voiceParams.get('v')!.lpf!.series[0]!;
    const lap = n * 8 * (60 / 104) * 4;
    levelSeries(p, series, 0, 1);
    // (a hundred seconds across the lap, each read once)
    return (
      medianMs(() => {
        for (let i = 0; i < 100; i++) levelSeries(p, series, (i * 7919.37) % lap, ((i * 7919.37) % lap) + 1);
      }) / 100
    );
  };
  it('a second of a 4,096-value table in under 0.1 ms, a line and a ramp, the median of 7 runs of 100 reads', () => {
    expect(reads(4096, '')).toBeLessThan(0.1);
    expect(reads(4096, 'ramp ')).toBeLessThan(0.1);
  });
  it('and of 50,000 values, the most a cell holds, in under 0.2 ms', () => {
    expect(reads(50000, '')).toBeLessThan(0.2);
    expect(reads(50000, 'ramp ')).toBeLessThan(0.2);
  });
});

function medianMs(run: () => unknown): number {
  const times = Array.from({ length: 7 }, () => {
    const t0 = performance.now();
    run();
    return performance.now() - t0;
  }).sort((a, b) => a - b);
  return times[3]!;
}
