// The Android latency page's report (tools/latency/report.js, #1091): what a run's numbers say on the issue.
import { describe, expect, it } from 'vitest';
import { formatReport, median, perMinute, summarize } from './latency/report.js';

const phase = (over: object = {}) => ({
  ring: 2048,
  ringMs: 42.67,
  screen: 'on' as const,
  seconds: 600,
  hiddenSeconds: 0,
  played: 48000 * 600,
  late: 6,
  samples: [
    { t: 0, late: 0, played: 0, hidden: false },
    { t: 30, late: 2, played: 0, hidden: false },
    { t: 70, late: 2, played: 0, hidden: false },
    { t: 190, late: 6, played: 0, hidden: false },
  ],
  worstMs: 9.1,
  meanMs: 0.81,
  setsMs: [44, 41, 50],
  fallback: null,
  output: 0.02,
  base: 0.005,
  ...over,
});

const run = (over: object = {}) => ({
  started: '2026-12-16T12:00:00.000Z',
  finished: '2026-12-16T12:41:00.000Z',
  page: 'https://example.test/tools/latency/',
  piece: 'electroswing',
  minutes: 10,
  device: { ua: 'ua', model: 'Pixel 8', platform: 'Android', platformVersion: '15.0.0', browser: 'Google Chrome 143.0' },
  context: { rate: 48000, base: 0.005, output: 0.02 },
  loopback: { ok: true, baselineMs: [60, 62, 58], rings: [{ ringMs: 42.67, clicksMs: [110, 108, 112] }] },
  phases: [phase(), phase({ screen: 'off', hiddenSeconds: 540, late: 0, samples: [], setsMs: [] })],
  notes: ['a note'],
  ...over,
});

describe('the Android latency report', () => {
  it('takes the median of an odd and an even count, and none of none', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([])).toBeNaN();
  });

  it('counts the late quanta of each minute as they were read, a reading that ends a minute in that minute', () => {
    expect(perMinute(phase().samples)).toEqual([2, 0, 0, 4]);
    expect(perMinute([{ t: 60, late: 5, played: 0, hidden: true }])).toEqual([0]);
    expect(perMinute([])).toEqual([]);
  });

  it('gives late quanta a minute over the time played, the worst minute, and the share hidden', () => {
    expect(summarize(phase())).toMatchObject({ latePerMinute: 0.6, worstMinute: 4, hiddenShare: 0 });
    expect(summarize(phase({ hiddenSeconds: 300 })).hiddenShare).toBe(0.5);
    expect(summarize(phase({ seconds: 0 })).latePerMinute).toBeNaN();
  });

  it('writes a row a phase, the minutes, the clicks with the shell less the context, the notes and the run as JSON', () => {
    const text = formatReport(run());
    expect(text).toContain('Pixel 8, Android 15.0.0, Google Chrome 143.0');
    expect(text).toContain('| 42.7 ms (2048 frames) | on | 10.0 min | 0 % | 6 of 225000 | 0.60 | 4 | 0.81 / 9.1 ms | 44.0 / 50.0 ms |');
    expect(text).toContain('| 42.7 ms (2048 frames) | off | 10.0 min | 90 % | 0 of 225000 | 0.00 | 0 | 0.81 / 9.1 ms | – |');
    expect(text).toContain('- 42.7 ms, screen on: 2 0 0 4');
    expect(text).toContain('median 60.0 ms');
    expect(text).toContain("the shell's own: 50.0 ms");
    expect(text).toContain('> a note');
    expect(JSON.parse(text.split('```json\n')[1]!.split('\n```')[0]!)).toEqual(run());
  });

  it('says why the microphone measured nothing, and which fallback played', () => {
    const text = formatReport(run({ loopback: { ok: false, why: 'no microphone', baselineMs: [], rings: [] }, phases: [phase({ fallback: 'no worklet' })] }));
    expect(text).toContain('not measured (no microphone)');
    expect(text).toContain('fallback (no worklet)');
    expect(text).not.toContain('a click started');
  });
});
