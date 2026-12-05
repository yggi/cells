import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { codeShifts } from './program';
import { eventsBetween, plan } from './realize';
import { waveform } from './wave';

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

describe('mirror (#1030)', () => {
  const notes = (line: string) => {
    const r = compileSource(['&bar meter("4/4") step=60bpm', line, '&v s=sine loop=C4', '&out [&m * &v]'].join('\n'));
    expect(r.diagnostics).toEqual([]);
    return eventsBetween(plan(r, codeShifts(r)), 0, 12).map((e) => Math.round(12 * Math.log2(e.freq / 261.63)) + 0);
  };
  it('held steps go there and back, each end twice: 0 1 2 is 0 1 2 2 1 0', () => {
    expect(notes('&m mirror step=4n 0 1 2')).toEqual([0, 1, 2, 2, 1, 0, 0, 1, 2, 2, 1, 0]);
  });
  it('ramped values are points, reflected at the last one and ramped round: 0 .5 1 rises and falls', () => {
    const r = compileSource(['&bar meter("4/4") step=60bpm', '&arc ramp mirror step=1 0 .5 1', '&t step=4n 0', '&v s=sine loop=C4', '&out [&t * &v * &arc]'].join('\n'));
    expect(r.diagnostics).toEqual([]);
    expect(eventsBetween(plan(r, codeShifts(r)), 0, 9).map((e) => +e.levels[0]!.level.toFixed(2))).toEqual([0, 0.5, 1, 0.5, 0, 0.5, 1, 0.5, 0]);
  });
  it('with edge, or on a generator, says why not', () => {
    const messages = (src: string) => compileSource(src).diagnostics.map((d) => d.message);
    expect(messages('&x ramp edge mirror step=1 0 1')).toContainEqual(expect.stringMatching(/mirror ramps back to where it began, so it has no edge/));
    expect(messages('&x mirror step=1 sin(8)')).toContainEqual(expect.stringMatching(/mirror reflects a list of steps/));
  });
});

describe('helix=span (decision 113): each lap a span higher', () => {
  const head = '&bar meter("4/4") step=60bpm\n&lead s=saw loop=C4\n&key scale(major)\n';
  const semis = (body: string, seconds: number, out = '[&x * &lead]') => {
    const r = compileSource(`${head}${body}\n&out map=sample ${out}`);
    expect(r.diagnostics.filter((d) => d.severity === 'error').map((d) => d.message)).toEqual([]);
    return (eventsBetween(plan(r, codeShifts(r), r.off), 0, seconds - 1e-6, true) as { freq: number }[]).map((e) => Math.round(12 * Math.log2(e.freq / 261.63)) + 0);
  };
  it('a sequence: a line over a key, a third a lap (helix=2 degrees), climbing for ever', () => {
    expect(semis('&x over=&key helix=2 step=8n 0 2 4', 4.5)).toEqual([0, 4, 7, 4, 7, 11, 7, 11, 14]);
  });
  it('a restart brings it back to its first lap: %1m, a bar of two laps of four quarters', () => {
    expect(semis('&x over=&key helix=1 step=8n%1m 0 2 4 2', 6)).toEqual([0, 4, 7, 4, 2, 5, 9, 5, 0, 4, 7, 4]);
  });
  it('a negative span descends', () => {
    expect(semis('&x helix=-1 step=4n 0 4', 4)).toEqual([0, 4, -1, 3]);
  });
  it('a held pitch term climbs as it is held, and a restart takes it back', () => {
    expect(semis('&y hold helix=12 step=2n 0 7\n&x step=4n 0', 8, '[(&x + &y) * &lead]')).toEqual([0, 0, 7, 7, 12, 12, 19, 19]);
    expect(semis('&y hold helix=12 step=2n%2m 0 7\n&x step=4n 0', 12, '[(&x + &y) * &lead]')).toEqual([0, 0, 7, 7, 12, 12, 19, 19, 0, 0, 7, 7]);
  });
  it('a ramp climbs on through its lap’s end: an endless glissando', () => {
    expect(semis('&y ramp helix=12 loop=.25 0\n&x step=4n 0', 9, '[(&x + &y) * &lead]')).toEqual([0, 3, 6, 9, 12, 15, 18, 21, 24]);
  });
  it('the saw: a wave ramped on a helix of 12 rises the whole cycle and falls at once', () => {
    const r = compileSource('&saw loop=C2 ramp helix=12\n&out map=sample [&saw]');
    const w = [...waveform(r, 'saw', codeShifts(r), 24)];
    expect(w[0]).toBeCloseTo(-1);
    expect(w[23]).toBeCloseTo(1);
    for (let i = 1; i < 24; i++) expect(w[i]!).toBeGreaterThan(w[i - 1]!);
  });
  it('says where it does nothing or contradicts: no clock, a table read through, with edge', () => {
    const msgs = (src: string) => compileSource(src).diagnostics.map((d) => d.message);
    expect(msgs('&k helix=2 0 2 4')).toContainEqual(expect.stringMatching(/helix=2 climbs each lap &k plays, and it has no clock/));
    expect(msgs('&k helix=2 step=1 0 2 4\n&x over=&k step=1 0')).toContainEqual(expect.stringMatching(/not as it is read through: a table read through turns with stride=/));
    expect(msgs('&g ramp edge helix=1 loop=1 0 1')).toContainEqual(expect.stringMatching(/edge holds the last value, and helix= climbs on from it/));
  });
});

describe('mirror on loop= (#1030): there and back is one lap, so a wave keeps its pitch', () => {
  it('a ramped wave mirrored is a triangle', () => {
    const r = compileSource('&tri loop=C2 ramp mirror 0 1 2\n&out map=sample [&tri]');
    expect(r.diagnostics).toEqual([]);
    const w = [...waveform(r, 'tri', codeShifts(r), 24)].map((x) => +x.toFixed(2));
    expect(Math.max(...w)).toBe(1);
    expect(w.indexOf(1)).toBe(12);
    expect(w[6]).toBeCloseTo(-w[18]! + 0, 1);
  });
});
