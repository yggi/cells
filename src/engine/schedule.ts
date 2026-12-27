/**
 * What to play next: everything the sound needs for a window of the piece, as plain data — the notes that
 * start in it and, for sound tapes on a moving clock, their speed through it. Times are seconds at the
 * code's tempo; putting them on an audio clock is the player's business (audio/player.ts), and so is how
 * they sound (audio/voices.ts). Plain data on purpose: a window can be worked out anywhere — in this
 * thread, in a worker (audio/engine.worker.ts), offline (audio/render.ts) — and passed on by structured clone.
 */
import type { CompileResult, Ring } from './program';
import { clocking, tapeMotion } from './clocking';
import { eventsBetween, retimedParams, type Held, type Plan, type Played } from './realize';
import { joined, levelSeries, paramAt, paramTracks, product } from './series';
import { ticksBetween, type ClockTicks } from './midiclock';

/** A sound tape's speed (1 on tempo) at moments through a window: its delays follow it. */
export interface TapeSpeed {
  readonly tape: string;
  readonly points: readonly { readonly at: number; readonly speed: number }[];
}

/**
 * What cells move of a sound that has no notes to carry it, at each moment it changes in a window: a resonator's
 * fundamental in Hz (`param` `tune`, decision 130), a ring's level (`level`, its `ringId` the cell), or a parameter (`lpf`)
 * of its own line or of a mix only rings play through.
 */
export interface Motion {
  readonly cell: string;
  readonly param: string;
  readonly points: readonly { readonly at: number; readonly value: number; readonly ramp?: boolean }[];
}

/** A ring by what it is: its cell and what moves it. */
export const ringId = (r: Ring): string => [r.cell, ...r.levels.map((l) => l.cell)].join('*');

export interface Window {
  readonly from: number;
  readonly to: number;
  /** The notes that start in [from, to), in order, each naming its output (which mixes' wheels hear it). */
  readonly events: readonly Played[];
  /** Tapes whose speed moves (a moving clock, dropouts, wandering heads): sampled every SPEED_STEP. */
  readonly tapes: readonly TapeSpeed[];
  /** What moves of its rings and resonators: where each stands as the window starts and at each change in it. */
  readonly motions?: readonly Motion[];
  /** The MIDI clock's ticks that fall in it, on the main meter (midiclock.ts); none without one. */
  readonly clock?: ClockTicks | null;
}

/** How finely a tape's speed is sampled (seconds). */
const SPEED_STEP = 0.05;

/**
 * Each moving tape's speed from `from` to `to`, at every multiple of SPEED_STEP seconds from the one at or before `from` to
 * the one at or after `to`. Tapes that run steadily — on real time, without dropouts or wandering heads — need none and
 * are left out.
 */
export function tapeSpeeds(p: Plan, from: number, to: number): TapeSpeed[] {
  if (!p.result.tapes.length) return [];
  const clk = clocking(p.result, p.statics);
  const out: TapeSpeed[] = [];
  for (const tp of p.result.tapes) {
    const motion = tapeMotion(p.result, clk, tp.name);
    if (!motion.moving && !tp.dropout && !tp.heads.some((h) => h.wander > 0)) continue;
    const points: { at: number; speed: number }[] = [];
    // (on one grid whatever the window, from the point at or before its start to the one at or after its end: windows
    // laid one by one give the points the whole span gives, so a tape plays the same in chunks as whole)
    for (let k = Math.floor(from / SPEED_STEP + 1e-6); k <= Math.ceil(to / SPEED_STEP - 1e-6); k++) {
      const x = k * SPEED_STEP;
      points.push({ at: x, speed: motion.speed(x) });
    }
    out.push({ tape: tp.name, points });
  }
  return out;
}

/** What cells move of the piece's rings and resonators from `from` to `to`: each at `from`, and wherever it changes in between. */
export function motionsOf(p: Plan, from: number, to: number): Motion[] {
  const { cells, rings, outputs } = p.result;
  const out: Motion[] = [];
  const within = (at: number) => at === from || (at > from && at < to);
  for (const c of cells.values()) {
    const mv = c.tuneMoves;
    if (!mv || typeof c.params.body !== 'string') continue;
    const prm = p.movingOf(mv);
    const times = new Set([from]);
    for (const m of prm.series) for (const x of levelSeries(p, m, from, to)) if (within(x.at)) times.add(x.at);
    out.push({ cell: c.name, param: 'tune', points: [...times].sort((a, b) => a - b).map((at) => ({ at, value: paramAt(p, prm, at) })) });
  }
  for (const r of rings) {
    if (!r.levels.length || out.some((x) => x.cell === ringId(r))) continue;
    const series = r.levels.map((l) => levelSeries(p, p.seriesOf(l.cell, l.pick, l.shift), from, to));
    out.push({
      cell: ringId(r),
      param: 'level',
      points: joined(series, product, from),
    });
  }
  // (a head's own line, a resonator's nothing strikes, and a mix's only they play through: else each note lays it)
  const struck = new Set(outputs.flatMap((o) => [o.voice, ...o.through]));
  for (const name of new Set(rings.flatMap((r) => [r.cell, ...r.through])))
    if (!struck.has(name))
      for (const [param, t] of Object.entries(paramTracks(p, name, from, to - from) ?? {})) if (t.kind === 'points') out.push({ cell: name, param, points: t.points });
  return out;
}

/** A window's motions, where it has any (a window without leaves the field out). */
const motionsIn = (motions: Motion[]) => (motions.length ? { motions } : {});

/**
 * The window [from, from + length): its notes, and its moving tapes' speeds (sampled a hair past the end,
 * so the last point of one window meets the first of the next). `held`: where the run of windows began (a drone's
 * note starts there: decision 028) and where its listener stops.
 */
export function windowAt(p: Plan, from: number, length: number, held: Held = {}): Window {
  return {
    from,
    to: from + length,
    events: eventsBetween(p, from, from + length, true, held),
    tapes: tapeSpeeds(p, from, from + length + 1e-9),
    ...motionsIn(motionsOf(p, from, from + length)),
    clock: ticksBetween(p, from, from + length),
  };
}

/**
 * Pieces with physical clocks (a motor, a belt): a hand on one should be heard quickly, so the player
 * schedules them closer to now.
 */
export function isPhysical(result: CompileResult): boolean {
  for (const c of result.cells.values()) if (typeof c.params.motor === 'number' || typeof c.params.belt === 'number') return true;
  return false;
}

/**
 * A window's times put onto another clock, linearly: code second x sounds at `time + (x − from) × scale`
 * (a note's start, its bends, levels and moving parameters, a tape's speed points, a ring's motions), and lengths are
 * stretched by `scale`. The player's clock runs `scale` seconds per code second (the tempo control).
 */
export function retime(w: Window, time: number, scale: number): { events: Played[]; tapes: TapeSpeed[]; motions?: Motion[]; clock: ClockTicks | null } {
  const at = (x: number) => time + (x - w.from) * scale;
  return {
    events: w.events.map((e) => ({
      ...e,
      at: at(e.at),
      code: e.code ?? e.at,
      dur: e.dur * scale,
      bends: e.bends.map((b) => ({ at: at(b.at), cents: b.cents, ramp: b.ramp })),
      levels: e.levels.map((l) => ({ at: at(l.at), level: l.level, ramp: l.ramp })),
      ...retimedParams(e, at),
      // (a glide's run's notes, which MIDI out sends: on the same clock)
      ...(e.legato && {
        legato: {
          glide: e.legato.glide * scale,
          notes: e.legato.notes.map((n) => ({
            ...n,
            at: at(n.at),
            dur: n.dur * scale,
            ...(n.glide === undefined ? {} : { glide: n.glide * scale }),
            bends: n.bends.map((b) => ({ ...b, at: at(b.at) })),
          })),
        },
      }),
    })),
    tapes: w.tapes.map((t) => ({ tape: t.tape, points: t.points.map((p) => ({ at: at(p.at), speed: p.speed })) })),
    ...(w.motions ? { motions: w.motions.map((m) => ({ ...m, points: m.points.map((p) => ({ ...p, at: at(p.at) })) })) } : {}),
    clock: w.clock ? { first: w.clock.first, at: w.clock.at.map(at), before: at(w.clock.before) } : null,
  };
}
