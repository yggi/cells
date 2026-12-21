/**
 * A takeover of the keys held (#1234, #1243, #1244), for a host that plans its own windows (#1273), as the live player
 * makes it where a load takes over: the heard piece's lasting notes under way there are let go, the new piece's are struck
 * there, a tone both sound that the new one ties is held on, struck once, and a line under `lead` leads from the chord the
 * heard piece sounds. The live player takes over through these, so a host that calls them strikes, keeps and lets go
 * what it does.
 */
import { HELD_STEP } from './compiler/clocks';
import { eventsBetween, type Plan, type Played } from './realize';
import { struckAt } from './render';

/** The notes of the lines a stepless line steps (`Clock.held`, #1234) under way at `at`, struck there (`struckAt`). */
export function lastingAt(p: Plan, at: number): Played[] {
  const clocks = p.result.clocks;
  const tracks = p.tracks.filter((t) => clocks.get(t.clock)?.held);
  if (!tracks.length || !(at > 0)) return [];
  return struckAt(eventsBetween({ ...p, tracks, drones: [] }, Math.max(0, at - HELD_STEP), at, true, { begins: at }), at).filter((e) => e.lasting);
}

/** What a piece taking over from the one heard does with the lasting notes of both (`takeover`). */
export interface Takeover {
  /** The new piece, its lines under `lead` led from the chord the heard one sounds (`Plan.led`): the plan to lay. */
  readonly plan: Plan;
  /** Its lasting notes under way where it takes over that the heard piece doesn't sound: struck there, on its seconds. */
  readonly strike: readonly Played[];
  /** The heard piece's lasting notes it ties: held on, not struck again and not let go. */
  readonly keep: readonly Played[];
  /** The heard piece's lasting notes it doesn't: let go there. */
  readonly release: readonly Played[];
}

/**
 * `next` taking over from `heard` (#1273): at `at`, `heard`'s second, which is `from` in `next`'s own (the same second
 * unless the host keeps a beat). A tone `next` ties (a line stepped by the keys held does by default, #1235) is kept where
 * `heard` sounds it on the same voice within a cent.
 */
export function takeover(heard: Plan, next: Plan, at: number, from = at): Takeover {
  const was = lastingAt(heard, at);
  let plan = next;
  if (was.length) {
    const by = new Map<string, number[]>();
    for (const w of was) if (w.output) by.set(w.output, [...(by.get(w.output) ?? []), 69 + 12 * Math.log2(w.freq / 440)]);
    plan = { ...next, led: new Map([...by].map(([o, notes]) => [o, { at: from, notes }])) };
  }
  const keep: Played[] = [];
  const strike = lastingAt(plan, from).filter((n) => {
    const on = n.ties ? was.find((w) => w.voice === n.voice && Math.abs(1200 * Math.log2(w.freq / n.freq)) < 1) : undefined;
    if (on && !keep.includes(on)) keep.push(on);
    return !on;
  });
  return { plan, strike, keep, release: was.filter((w) => !keep.includes(w)) };
}
