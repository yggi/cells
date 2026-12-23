import { describe, expect, it } from 'vitest';
import { EXAMPLES } from './examples';
import { createHost, planOf as planAlone } from './host';
import { resolveSeed } from '../repository/library';
import { eventsBetween } from './realize';
import { motionsOf, retime, tapeSpeeds, windowAt, type Window } from './schedule';
/** As Cell studio compiles an example: its `use` lines read the seed library (#196); a text with none compiles as it would without. */
const planOf: typeof planAlone = (code, env, options) => planAlone(code, env, { resolve: resolveSeed, ...options });

/** A window's events retimed once (to retime them again: `code` must survive). */
const r0 = (w: Window) => retime(w, 10, 0.5).events;

describe('schedule: what to play next, as plain data', () => {
  it('a window holds the notes eventsBetween gives for it, each naming its output', () => {
    for (const key of ['bwv847', 'echotape', 'soundtape', 'hypercell'] as const) {
      const p = planOf(EXAMPLES[key].source);
      const w = windowAt(p, 2, 0.25);
      expect(w.events).toEqual(eventsBetween(p, 2, 2.25, true));
      expect(w.events.map(({ output, own, ...e }) => (expect(output && own).toBeTruthy(), e))).toEqual(eventsBetween(p, 2, 2.25));
      expect([w.from, w.to]).toEqual([2, 2.25]);
    }
  });

  it('every window of every example survives a structured clone unchanged (it can cross to and from a worker)', () => {
    for (const [key, example] of Object.entries(EXAMPLES)) {
      const p = planOf(example.source);
      for (let from = 0; from < 4; from += 0.25) {
        const w = windowAt(p, from, 0.25);
        expect(structuredClone(w), `${key} at ${from}`).toEqual(w);
      }
    }
  });

  it('moving tapes get their speed every 0.05 s through the window, on one grid, its ends included; steady ones none', () => {
    const p = planOf(EXAMPLES.soundtape.source);
    const [t] = tapeSpeeds(p, 1, 1.25 + 1e-9);
    expect(t.tape).toBe('tape');
    expect(t.points.map((x) => +x.at.toFixed(6))).toEqual([1, 1.05, 1.1, 1.15, 1.2, 1.25]);
    expect(t.points.every((x) => x.speed > 0)).toBe(true);
    // (on one grid whatever the window: windows laid one by one give the whole span's points, a window's start sampled
    // at the point at or before it)
    const whole = tapeSpeeds(p, 0, 3)[0]!.points;
    const laid = new Map<number, number>();
    for (let from = 0; from < 3; from += 2048 / 48000) for (const x of tapeSpeeds(p, from, Math.min(3, from + 2048 / 48000))[0]!.points) laid.set(x.at, x.speed);
    expect([...laid].sort((a, b) => a[0] - b[0])).toEqual(whole.map((x) => [x.at, x.speed]));
    expect(tapeSpeeds(p, 1.01, 1.02)[0]!.points.map((x) => +x.at.toFixed(6))).toEqual([1, 1.05]);
    // (no tapes at all: nothing to say)
    expect(tapeSpeeds(planOf(EXAMPLES.twinkle.source), 0, 1)).toEqual([]);
  });

  it('a body tuned by cells gets its tuning where the window starts and at each change in it, retimed with it; others none', () => {
    const p = planOf('&k hold step=1 0 1 .5\n&hit step=1 0\n&fork body=fork loop=434..446hz * &k 0\n&out map=sample [&hit * &fork]');
    expect(motionsOf(p, 0.5, 2.5)).toEqual([
      {
        cell: 'fork',
        param: 'tune',
        points: [
          { at: 0.5, value: 434 },
          { at: 1, value: 446 },
          { at: 2, value: 440 },
        ],
      },
    ]);
    const w = windowAt(p, 0.5, 2);
    expect(w.motions).toEqual(motionsOf(p, 0.5, 2.5));
    expect(retime(w, 10, 2).motions).toEqual([
      {
        cell: 'fork',
        param: 'tune',
        points: [
          { at: 10, value: 434 },
          { at: 11, value: 446 },
          { at: 13, value: 440 },
        ],
      },
    ]);
    expect(windowAt(planOf(EXAMPLES.forks.source), 0, 1).motions).toBeUndefined();
  });

  it('retime puts a window onto the audio clock: starts, bends, levels, parameters and tape points moved, lengths scaled', () => {
    const w: Window = {
      from: 4,
      to: 4.25,
      events: [
        {
          at: 4.1,
          dur: 0.2,
          voice: 'v',
          freq: 440,
          bends: [{ at: 4.15, cents: 100, ramp: true }],
          gains: [1, 1],
          levels: [{ at: 4.1, level: 0.5 }],
          params: { lpf: { kind: 'points', points: [{ at: 4.2, value: 300 }] } },
          through: [{ instrument: 'vcf', params: { lpf: { kind: 'points', points: [{ at: 4.2, value: 900 }] } } }, { instrument: 'amp' }],
        },
      ],
      tapes: [{ tape: 't', points: [{ at: 4, speed: 1 }] }],
    };
    const r = retime(w, 10, 0.5);
    const e = r.events[0];
    expect(e.at).toBeCloseTo(10.05, 12);
    // (its start in the code's seconds stays: what a noise note's start is keyed on, the same live and rendered)
    expect(e.code).toBe(4.1);
    expect(retime({ ...w, events: r0(w) }, 20, 2).events[0].code).toBe(4.1);
    expect(e.dur).toBeCloseTo(0.1, 12);
    expect(e.bends[0].at).toBeCloseTo(10.075, 12);
    expect(e.levels[0].at).toBeCloseTo(10.05, 12);
    expect(e.params!.lpf).toEqual({ kind: 'points', points: [{ at: expect.closeTo(10.1, 12), value: 300 }] });
    // (an instrument's moving parameters on the same clock as its note's, #1114)
    expect(e.through).toEqual([{ instrument: 'vcf', params: { lpf: { kind: 'points', points: [{ at: expect.closeTo(10.1, 12), value: 900 }] } } }, { instrument: 'amp' }]);
    expect(r.tapes).toEqual([{ tape: 't', points: [{ at: 10, speed: 1 }] }]);
  });
});

describe('host: the engine behind messages (what runs in the worker)', () => {
  it('answers a window exactly as the plan here would, in the order asked', () => {
    const host = createHost(undefined, { resolve: resolveSeed });
    const src = EXAMPLES.prelude.source;
    expect(host({ type: 'load', code: src })).toMatchObject({ type: 'loaded', ok: true });
    const here = planOf(src);
    for (let i = 0; i < 8; i++) {
      const reply = host({ type: 'window', id: i, from: i * 0.25, length: 0.25 });
      expect(reply).toMatchObject({ type: 'window', id: i });
      expect(reply!.type === 'window' && reply!.window).toEqual(windowAt(here, i * 0.25, 0.25));
    }
  });

  it('a piece with use loads through the resolver the host was made with, its windows those of planOf with it (#241)', () => {
    const src = '* from gm_kit\n&bar meter("4/4") step=100bpm\n&beat step=8n &bd ~ &hh ~ &sd ~ &hh [&bd,&hh]\n&out map=sample [&beat]\n';
    expect(createHost()({ type: 'load', code: src })).toMatchObject({ type: 'loaded', ok: false });
    const host = createHost(undefined, { resolve: resolveSeed });
    expect(host({ type: 'load', code: src, locked: [] })).toMatchObject({ type: 'loaded', ok: true });
    const here = planOf(src, undefined, { resolve: resolveSeed });
    for (let i = 0; i < 8; i++) {
      const reply = host({ type: 'window', id: i, from: i * 0.25, length: 0.25 });
      expect(reply!.type === 'window' && reply!.window).toEqual(windowAt(here, i * 0.25, 0.25));
    }
    expect(windowAt(here, 0, 2).events.length).toBeGreaterThan(0);
  });

  it('mirrors hands: a grab sent to it changes its windows as the same grab changes them here', async () => {
    const { grabIn } = await import('./host');
    const src = EXAMPLES.musicbox.source;
    const host = createHost();
    host({ type: 'load', code: src });
    const here = planOf(src);
    // a hand holds the music box's barrel still from second 2, lets go at 3
    for (const [t, speed] of [
      [2, 0],
      [2.3, 0],
      [2.6, 0],
      [3, null],
    ] as const) {
      host({ type: 'grab', cell: 'bar', t, speed });
      grabIn(here, 'bar', t, speed);
    }
    const there = (from: number) => {
      const r = host({ type: 'window', id: 0, from, length: 1 });
      return r && r.type === 'window' ? r.window : null;
    };
    for (const from of [1, 2, 3, 4, 6]) expect(there(from)).toEqual(windowAt(here, from, 1));
    // … and the hand made a difference (else this test proves nothing)
    expect(windowAt(planOf(src), 2, 4)).not.toEqual(windowAt(here, 2, 4));
    // Reset: the hand forgotten on both sides
    host({ type: 'reset' });
    expect(there(2)).toEqual(windowAt(planOf(src), 2, 1));
  });

  it('before any piece is loaded, a window is empty (not an error)', () => {
    const r = createHost()({ type: 'window', id: 7, from: 1, length: 0.25 });
    expect(r).toMatchObject({ type: 'window', id: 7, window: { from: 1, to: 1.25, events: [], tapes: [] } });
  });
});
