// #943: an event whose level stays below silence (decision 070's −100 dB) is no event, whatever wrote the level: a level
// line at 0 dropped its events already; a sum that comes to a hair above 0 (`.9 + &bar * -.3`, 1e-16) sent a note,
// struck at velocity 1 on a MIDI card. A note whose level rises from 0 is kept.
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { codeShifts } from './program';
import { eventsBetween, plan, SILENT } from './realize';
import { HEARD } from './sameness';
import { resolveSeed } from '../repository/library';

const lines = (...xs: string[]) => xs.join('\n');
const BAR = '&bar meter("4/4") step=120bpm';
const eventsOf = (src: string, seconds = 2) => {
  const r = compileSource(src, undefined, { resolve: resolveSeed });
  expect(r.diagnostics.filter((d) => d.severity === 'error').map((d) => d.message)).toEqual([]);
  return eventsBetween(plan(r, codeShifts(r), r.off), 0, seconds, true);
};

describe('a silent event is none (#943)', () => {
  it('is silence as S1 hears it: one threshold, −100 dB', () => {
    expect(SILENT).toBe(HEARD.silent);
    expect(20 * Math.log10(SILENT)).toBeCloseTo(-100, 9);
  });

  it('a level just below silence plays nothing; just above, a note', () => {
    for (const [level, n] of [
      ['0', 0],
      ['.000009', 0],
      ['.00001', 4],
      ['.5', 4],
    ] as const) {
      const played = eventsOf(lines(BAR, '&t step=4n 0 0 0 0', '&v s=sine loop=C4', `&at map=amp step=1m ${level}`, '&out [&t * &v * &at]'));
      expect(played.length, level).toBe(n);
    }
  });

  it('a sum that comes to a hair above zero is silent: the 7/8 eighths under the click’s accent, on a MIDI card too', () => {
    for (const out of ['&out map=sample [&hat * &accent]', '&out map=midi(10) [&hat * &accent]']) {
      const played = eventsOf(lines('&bar meter("7/8") step=120bpm', '&hh note=42 s=white hpf=8000', '&accent [.9 + &bar * -.3]', '&hat step=pulse &hh', out), 1.76);
      // (a bar of 7/8 and the next one's downbeat: nothing between its beats)
      expect(
        played.map((e) => +e.levels[0]!.level.toFixed(6)),
        out,
      ).toEqual([0.9, 0.6, 0.6, 0.9]);
    }
  });

  it('a note whose level rises from 0 is kept: its loudest point is read', () => {
    const played = eventsOf(lines(BAR, '&t step=2n 0 ~', '&v s=sine loop=C4', '&swell map=lin step=2n 0 1', '&out [&t * &v * &swell]'));
    expect(played).toHaveLength(1);
    expect(played[0]!.levels[0]!.level).toBe(0);
    expect(Math.max(...played[0]!.levels.map((l) => l.level))).toBeGreaterThan(0.5);
  });
});
