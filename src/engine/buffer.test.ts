/**
 * The buffer a host fills ahead of play (#1007, #691 rung 3): `counting` is a law of its own (lap n plays n, n + 1,
 * n + 2, n + 3; a lap of two seconds, a cycle of 32), answered here by a stand-in worker that fills each ask at once,
 * or not at all.
 */
import { describe, expect, it } from 'vitest';
import { BUFFER, clockSeconds, LapBuffer, type LapAsk } from './buffer';
import { compileSource } from './compile';
import type { PluginFragment } from './fills';
import { codeShifts } from './program';
import { eventsBetween, plan, type Plan } from './realize';
import { resolveSeed } from '../repository/library';

const COUNTING = '&cycle from &clock\n&cycle [&notes * &level]\n&notes step=1 fill()\n&level map=amp step=1 fill()';
const resolve = (id: string) => (id === 'counting' ? COUNTING : null);
const LAW: PluginFragment = {
  id: 'counting',
  fragment: 'counting',
  fills: { notes: { lap: 4 }, level: { lap: 4 } },
  origin: 0,
  cycle: 64,
  stepSeconds: 0.5,
  fill: (name, lap) => (name === 'notes' ? [0, 1, 2, 3].map((k) => lap + k).join(' ') : '1 1 1 1'),
};
const PIECE = '&clock scan(1!4) loop=1min\n&cycle from counting &clock\n&v s=sine loop=C4\n&out map=sample [&cycle * &v]';
const planOf = (plugin: PluginFragment): Plan => {
  const r = compileSource(PIECE, undefined, { resolve, plugins: [plugin] });
  expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  return plan(r, codeShifts(r));
};
/** The stand-in worker: each ask answered at once by the law's own code. */
const answer = (b: LapBuffer, asks: readonly LapAsk[]) => {
  for (const a of asks) b.put(a.fill, a.lap, LAW.fill(a.fill, a.lap, {}));
};
const sorted = (events: ReturnType<typeof eventsBetween>) => [...events].sort((a, b) => a.at - b.at || a.freq - b.freq).map((e) => [e.at, Math.round(e.freq * 1000)]);

describe('the buffer (#1007, #691 rung 3)', () => {
  it('its numbers are the owner’s: 4 s ahead, chunks of 8 s, hung after 250 ms; 1024 answers kept behind play', () => {
    expect(BUFFER).toEqual({ ahead: 4, chunk: 8, hung: 250, kept: 1024 });
  });

  it('asks for the next 8 s of each stream fill when less than 4 s ahead are filled or asked for, and not again', () => {
    const b = new LapBuffer(LAW);
    const first = b.ask(0, 0);
    expect(first).toEqual(['notes', 'level'].flatMap((fill) => [0, 1, 2, 3].map((lap) => ({ fill, lap }))));
    // (asked: not asked again while they are on their way)
    expect(b.ask(0, 10)).toEqual([]);
    answer(b, first);
    // (8 s filled: at 3.9 s, 4.1 s are ahead; at 4.5 s, 3.5, so the next chunk, laps 4 to 7)
    expect(b.ask(3.9, 20)).toEqual([]);
    expect(b.ask(4.5, 30)).toEqual(['notes', 'level'].flatMap((fill) => [4, 5, 6, 7].map((lap) => ({ fill, lap }))));
  });

  it('round its cycle: the laps after the last are its first again', () => {
    const b = new LapBuffer(LAW);
    // (32 s a cycle: 30 s in, lap 15 and then laps 0 to 2)
    expect(
      b
        .ask(30, 0)
        .filter((a) => a.fill === 'notes')
        .map((a) => a.lap),
    ).toEqual([15, 0, 1, 2]);
  });

  it('played through it, its worker answering every ask at once, a stream plays exactly what it plays in-process', () => {
    const b = new LapBuffer(LAW);
    answer(b, b.ask(0, 0));
    const buffered = planOf(b.fragment);
    const played: ReturnType<typeof eventsBetween> = [];
    for (let t = 0; t < 40; t++) {
      answer(b, b.ask(t, t * 1000));
      played.push(...eventsBetween(buffered, t, t + 1));
    }
    expect(b.late).toEqual([]);
    expect(played.length).toBe(80);
    expect(sorted(played)).toEqual(sorted(eventsBetween(planOf(LAW), 0, 40)));
  });

  it('a lap not filled in time plays nothing and is named late; filled, it plays, as nothing kept it silent', () => {
    const b = new LapBuffer(LAW);
    // (only lap 0 filled: what a piece is compiled with)
    for (const fill of ['notes', 'level']) b.put(fill, 0, LAW.fill(fill, 0, {}));
    const p = planOf(b.fragment);
    expect(eventsBetween(p, 0, 2).length).toBe(4);
    expect(eventsBetween(p, 2, 4)).toEqual([]);
    expect(b.late).toEqual([
      { fill: 'notes', lap: 1 },
      { fill: 'level', lap: 1 },
    ]);
    for (const fill of ['notes', 'level']) b.put(fill, 1, LAW.fill(fill, 1, {}));
    expect(b.late).toEqual([]);
    expect(sorted(eventsBetween(p, 2, 4))).toEqual(sorted(eventsBetween(planOf(LAW), 2, 4)));
  });

  it('compiled before its first lap is filled, a piece says so on its from line', () => {
    const b = new LapBuffer(LAW);
    const r = compileSource(PIECE, undefined, { resolve, plugins: [b.fragment] });
    expect(r.diagnostics.filter((d) => d.severity === 'warning').map((d) => d.message)).toEqual([
      '"counting" is filling: notes\'s lap 0 isn\'t filled yet',
      '"counting" is filling: level\'s lap 0 isn\'t filled yet',
    ]);
  });

  it('a worker that leaves an ask unanswered for 250 ms is hung; dropped, its asks are asked again', () => {
    const b = new LapBuffer(LAW);
    const asks = b.ask(0, 1000);
    expect(b.hung(1249)).toBe(false);
    expect(b.hung(1250)).toBe(true);
    b.drop();
    expect(b.hung(5000)).toBe(false);
    expect(b.ask(0, 5000)).toEqual(asks);
    answer(b, asks);
    expect(b.hung(9000)).toBe(false);
  });

  it('keeps 1024 answers behind play at most, and drops none it is about to play', () => {
    // (a lap of a step, a cycle of four hours: far more laps than it keeps)
    const fine: PluginFragment = { ...LAW, fills: { notes: { lap: 1 } }, cycle: 28800 };
    const b = new LapBuffer(fine);
    let t = 0;
    for (; t < 1500; t += 2) answer(b, b.ask(t, t * 1000));
    expect(b.size).toBeLessThanOrEqual(BUFFER.kept + (BUFFER.ahead + BUFFER.chunk) / 0.5 + 1);
    expect(b.size).toBeGreaterThanOrEqual(BUFFER.kept);
    // (every lap from where play stands to 4 s past it still answers)
    for (let lap = t / 0.5; lap < (t + BUFFER.ahead) / 0.5; lap++) expect(typeof b.fragment.fill('notes', lap, {})).toBe('string');
  });

  it('a braid fill, filled once, is the plugin’s own to answer, not buffered', () => {
    const braid: PluginFragment = { ...LAW, fills: { ...LAW.fills, line: { fuel: 8 } }, fill: (name, lap) => (name === 'line' ? '0 2 4' : LAW.fill(name, lap, {})) };
    const b = new LapBuffer(braid);
    expect(b.ask(0, 0).some((a) => a.fill === 'line')).toBe(false);
    expect(b.fragment.fill('line', 0, {}, 8)).toBe('0 2 4');
  });

  it('where play stands on the plugin’s clock: its call site’s clock’s anchor= moves it, as realize places its laps', () => {
    const at = (anchor: string) => {
      const r = compileSource(`&day scan(1!24) loop=1d${anchor}\n&cycle from five_to_twelve &day\n&v s=sine loop=C4\n&out map=sample [&cycle * &v]`, undefined, {
        resolve: resolveSeed,
      });
      return clockSeconds(r, 'five_to_twelve', 3);
    };
    // (its lap 0 at 11:55: an anchor there, or none, is its start; ten minutes later, 600 s on)
    expect(at('')).toBe(3);
    expect(at(' anchor=11.55')).toBeCloseTo(3);
    expect(at(' anchor=12.05')).toBeCloseTo(603);
  });
});
