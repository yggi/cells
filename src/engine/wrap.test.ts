import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { codeShifts } from './program';
import { eventsBetween, plan } from './realize';

// A ramp comes round (#931, the default since #1030): its last step ramps to the next lap's first; `edge` holds it.
const piece = (w: string) =>
  ['&bar meter("4/4") step=120bpm', `&w ramp ${w}step=1m/8 seed=3 [0|.25|.5|.75|1]`, '&t step=1m 0', '&v s=sine loop=C4', '&out [&t * &v * &w]'].join('\n');

const perBar = (w: string) => {
  const r = compileSource(piece(w));
  expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  return eventsBetween(plan(r, codeShifts(r)), 0, 128).map((e) => e.levels[0]!.level);
};

const largestStep = (xs: readonly number[]) => Math.max(...xs.slice(1).map((x, i) => Math.abs(x - xs[i]!)));

describe('a ramp comes round; edge holds (#931, #1030)', () => {
  it('a one-step chance cell wanders continuously: no bar moves more than (range / bars a step) × 1.1', () => {
    const levels = perBar('');
    expect(levels.length).toBeGreaterThan(32);
    expect(largestStep(levels)).toBeLessThanOrEqual((1 / 8) * 1.1);
  });

  it('with edge the last step holds, and jumps at the lap', () => {
    expect(largestStep(perBar('edge '))).toBeGreaterThan(0.2);
  });

  it('a triangle of two steps ramps both ways', () => {
    const r = compileSource(['&bar meter("4/4") step=120bpm', '&tri ramp step=1m/2 0 1', '&t step=4n 0', '&v s=sine loop=C4', '&out [&t * &v * &tri]'].join('\n'));
    const levels = eventsBetween(plan(r, codeShifts(r)), 0, 9).map((e) => e.levels[0]!.level);
    // a step is two bars (8 beats, 4 s): up 0 → 1 over the first, down 1 → 0 over the second; every other beat
    expect(
      levels
        .filter((_, i) => i % 2 === 0)
        .slice(0, 9)
        .map((x) => +x.toFixed(2)),
    ).toEqual([0, 0.25, 0.5, 0.75, 1, 0.75, 0.5, 0.25, 0]);
  });

  it('wrap is gone: an error that says a ramp comes round now; edge warns where there is no ramp, and fails given twice', () => {
    const said = (src: string) => compileSource(src).diagnostics.map((d) => d.message);
    expect(said('&w ramp wrap step=4n 0 1')).toContainEqual(expect.stringMatching(/^wrap is gone: a ramp comes round now/));
    expect(said('&w edge step=4n 0 1')).toContainEqual(expect.stringContaining("edge is a ramp's"));
    expect(said('&w ramp edge edge step=4n 0 1')).toContainEqual(expect.stringContaining('edge is given twice'));
  });
});
