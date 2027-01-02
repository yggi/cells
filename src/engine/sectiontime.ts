/**
 * A section's own time (decisions 016 and 032): when its selectors have it on, and the steps of what it steps, counted
 * from where the switch put them. Its notes are laid window by window (realize.ts); whatever else its lines are read for (a level, a
 * parameter, a pitch added, a chord, a turning table) asks here which window a moment is in, so that all it steps starts
 * again together (#1321).
 */
import { clocking, EPS, keptWithClocks, strikeRatio, turnLap } from './clocking';
import { flatten, stepsOf, type StepEvent } from './flatten';
import { cellId } from './ids';
import { selectsOf } from './compiler/sections';
import { mod } from '../theory/modes';
import type { Plan } from './realize';
import type { CompileResult, Output, ResolvedCell, Shifts } from './program';
import type { Series } from './series';

/** A selector as it is read: its steps laid out, and the entry of its table asked about. */
export interface Selecting {
  readonly series: Pick<Series, 'clock' | 'rate' | 'period' | 'events'>;
  readonly entry: number;
  readonly entries: number;
}

/**
 * What switching a part on does to its time (decision 032): the policy its section's line states, else its selector's; with
 * several selectors on one track, the first that names one other than restart. A performer a band's selector switches runs
 * on unless one says (`free`: decision 061), as a player who sits out comes back in time; a section's own default
 * (restart) wins over a band's.
 */
export function restartOf(result: CompileResult, select: Output['select']): 'restart' | 'resume' | 'free' {
  // (restart, said on a selector or its part, or a section's own default: a band's free gives way to it)
  let restart = false;
  for (const x of select) {
    const word = result.cells.get(x.part)?.params.restart ?? result.cells.get(x.cell)?.params.restart;
    if (word === 'resume' || word === 'free') return word;
    if (word === 'restart' || !x.performer) restart = true;
  }
  return restart ? 'restart' : 'free';
}

/**
 * When a selector picks an entry, in [from, to): its windows, in seconds. Switching a
 * section restarts: each window is where the picked part starts again.
 */
export function windowsOf(p: Pick<Plan, 'result' | 'statics'>, sel: Selecting, from: number, to: number): { a: number; b: number }[] {
  const m = sel.series;
  if (!m.clock || m.events.length === 0) return [];
  const tm = clocking(p.result, p.statics).map(m.clock);
  let c0 = tm.stepAt(Math.max(0, from)) * m.rate;
  let c1 = tm.stepAt(Math.max(0, to)) * m.rate;
  // (a clock gone wild: hold where it was — the series keeps its first value)
  if (!Number.isFinite(c0)) c0 = 0;
  if (!Number.isFinite(c1)) c1 = c0;
  const out: { a: number; b: number }[] = [];
  for (let lap = Math.floor(c0 / m.period) - 1; lap * m.period < c1; lap++)
    for (const e of m.events) {
      if (mod(Math.round(e.value + e.alter), sel.entries) !== sel.entry) continue;
      const s0 = lap * m.period + e.step;
      const s1 = s0 + e.duration;
      if (s1 <= c0 + EPS || s0 >= c1 - EPS) continue;
      out.push({ a: tm.q(s0 / m.rate), b: tm.q(s1 / m.rate) });
    }
  return out.sort((x, y) => x.a - y.a);
}

/**
 * The same windows where a part named again by the next step stays on (`resume`, `free`): each joined to the one it
 * meets, and the last followed past `to` to where the part is switched off, so a note that starts before `to` is as long
 * however little is asked for (#1349); one on all through the plan is never switched off, and its window has no end.
 */
export function windowsOn(p: Pick<Plan, 'result' | 'statics'>, sel: Selecting, from: number, to: number): { a: number; b: number }[] {
  const ws = joinedUp(windowsOf(p, sel, from, to));
  const last = ws.at(-1);
  const m = sel.series;
  if (!last || last.b < to || !m.clock) return ws;
  const tm = clocking(p.result, p.statics).map(m.clock);
  const on = m.events.filter((e) => mod(Math.round(e.value + e.alter), sel.entries) === sel.entry);
  const start = tm.stepAt(last.b) * m.rate;
  if (!Number.isFinite(start)) return ws;
  let c = start;
  while (c < start + m.period - EPS) {
    const into = (e: StepEvent) => mod(c - e.step + EPS, m.period) - EPS;
    const next = on.find((e) => into(e) < e.duration - EPS);
    if (!next) return c > start ? [...ws.slice(0, -1), { a: last.a, b: tm.q(c / m.rate) }] : ws;
    c += next.duration - into(next);
  }
  return [...ws.slice(0, -1), { a: last.a, b: Infinity }];
}

/**
 * A line's events laid on a lap of `lap` steps, which it comes round at (#116, decision 040: a restart, `%nm`, on a tapped line
 * runs it n bars before it comes round): its braid begins again at each lap, a step past the lap is dropped (a note
 * that crosses it cut there), and a braid shorter than the lap repeats up to its end. Without one a tapped line walks
 * its own braid across the bar line, as a melody does.
 */
export function comeRound(events: readonly StepEvent[], period: number, lap: number): { period: number; events: StepEvent[] } {
  if (Math.abs(period - lap) < EPS) return { period, events: [...events] };
  const out: StepEvent[] = [];
  for (let k = 0; k * period < lap - EPS; k++)
    for (const e of events) {
      const step = e.step + k * period;
      if (step >= lap - EPS) continue;
      out.push({ ...e, step, duration: Math.min(e.duration, lap - step) });
    }
  return { period: lap, events: out };
}

/**
 * A line's events where it comes round on another's strikes (`step=16n%&chords`, decision 121): its braid begins again at
 * each strike and lasts until the next, cut there (a note that crosses it cut too), repeating up to it where it is
 * shorter; the lap is the other's, in the line's steps. A strike after the lap's first is wrapped round its end, so
 * what plays before the first strike is the last one's.
 */
export function strikeRound(events: readonly StepEvent[], period: number, strikes: readonly number[], lap: number): { period: number; events: StepEvent[] } {
  if (!strikes.length || !(lap > EPS) || !(period > EPS)) return { period, events: [...events] };
  const out: StepEvent[] = [];
  strikes.forEach((from, i) => {
    const to = i + 1 < strikes.length ? strikes[i + 1]! : strikes[0]! + lap;
    for (let k = 0; from + k * period < to - EPS; k++)
      for (const e of events) {
        const at = from + e.step + k * period;
        if (at >= to - EPS) continue;
        out.push({ ...e, step: at >= lap - EPS ? at - lap : at, duration: Math.min(e.duration, to - at) });
      }
  });
  return { period: lap, events: out.sort((a, b) => a.step - b.step) };
}

/** Where a line strikes, in the steps of a line that comes round on them, and its lap so counted (decision 121). */
function strikesOf(result: CompileResult, statics: Shifts, name: string, line: ResolvedCell, muted: ReadonlySet<string>): { at: number[]; lap: number } | null {
  const c = result.cells.get(name);
  const ratio = c ? strikeRatio(result.clocks, line, c) : null;
  if (!c || ratio === null) return null;
  const own = flatten(result, name, statics, null, (n) => muted.has(cellId(n)));
  const p = Math.max(1, stepsOf(result, name, null));
  const its = turnLap(result, c).per;
  const laid = its ? comeRound(own, p, its) : { period: p, events: own };
  const at = [...new Set(laid.events.map((e) => Math.round(e.step * ratio * 1e9) / 1e9))].sort((a, b) => a - b);
  return { at, lap: laid.period * ratio };
}

/** A line's events on the lap it comes round at: its own braid's, its clock's restart, or another line's strikes. */
export function laidRound(
  result: CompileResult,
  statics: Shifts,
  m: ResolvedCell,
  events: readonly StepEvent[],
  period: number,
  muted: ReadonlySet<string> = new Set(),
): { period: number; events: readonly StepEvent[] } {
  // (a tapped line with a restart comes round with its tap, every n bars, #116: decision 040)
  const lap = m.restartOn ? null : turnLap(result, m).per;
  // (or where another line strikes, %&chords: decision 121)
  const struck = m.restartOn ? strikesOf(result, statics, m.restartOn, m, muted) : null;
  return struck ? strikeRound(events, period, struck.at, struck.lap) : lap ? comeRound(events, period, lap) : { period, events };
}

/** The selectors that switch a cell's time on, where a section steps it and doesn't leave its time running (`restart=free`). */
interface Switched {
  readonly select: Output['select'];
  readonly restarts: boolean;
}
const switchedOf = new WeakMap<CompileResult, Map<string, Switched | null>>();
function switchedBy(result: CompileResult, name: string): Switched | null {
  if (!result.sections?.size) return null;
  let known = switchedOf.get(result);
  if (!known) switchedOf.set(result, (known = new Map()));
  let s = known.get(name);
  if (s === undefined) {
    const select = selectsOf(name, result.cells, result.sections)?.select ?? [];
    const policy = select.length ? restartOf(result, select) : 'free';
    known.set(name, (s = policy === 'free' ? null : { select, restarts: policy === 'restart' }));
  }
  return s;
}

/** Is it stepped through a section that starts or stops its time? */
export const inSection = (result: CompileResult, name: string): boolean => switchedBy(result, name) !== null;

/** A window a section is on for, in seconds, and the step of its line's clock its own steps count from. */
interface Window {
  readonly a: number;
  readonly b: number;
  readonly base: number;
}
/** How far ahead windows are found at first, in seconds; past it, twice as far as asked. */
const AHEAD = 64;
/** How long before its end a window is read where its line stands still after it, in seconds. */
const STILL = 1e-6;

/** The windows a cell's section is on for, from the start of play to past `to`. */
function windowsTo(result: CompileResult, statics: Shifts, cell: ResolvedCell, { select, restarts }: Switched, to: number): readonly Window[] {
  return keptWithClocks(
    result,
    statics,
    `${select.map((x) => `${x.cell}:${x.entry}`).join(' ')}|${restarts}|${cell.clock}`,
    (had: { until: number; windows: readonly Window[] } | undefined) => {
      if (had && had.until > to) return had;
      const until = Math.max(AHEAD, 2 * to);
      const each = select.map((x) => {
        const m = result.cells.get(x.cell)!;
        const laid = laidRound(result, statics, m, flatten(result, x.cell, statics, null), Math.max(1, stepsOf(result, x.cell, null)));
        const entries = result.cells.get(m.over!)!.units.length;
        return windowsOf({ result, statics }, { series: { clock: m.clock, rate: m.rate, ...laid }, entry: x.entry, entries }, 0, until);
      });
      const on = both(each);
      const tm = clocking(result, statics).map(cell.clock!);
      let held = 0;
      const windows = (restarts ? on : joinedUp(on)).map(({ a, b }) => {
        const [from, upto] = [tm.stepAt(a), tm.stepAt(b)];
        const base = restarts ? from : from - held;
        held += upto - from;
        return { a, b, base };
      });
      return { until, windows };
    },
  ).windows;
}

/** Where every one of several lists of windows is on. */
export const both = (lists: readonly (readonly { a: number; b: number }[])[]): { a: number; b: number }[] =>
  lists
    .slice(1)
    .reduce<{ a: number; b: number }[]>(
      (ws, other) => ws.flatMap((w) => other.flatMap((x) => (Math.max(w.a, x.a) < Math.min(w.b, x.b) ? [{ a: Math.max(w.a, x.a), b: Math.min(w.b, x.b) }] : []))),
      [...(lists[0] ?? [])],
    );

/** Windows that meet, one window: a part named again by the next step stays on. */
export const joinedUp = (ws: readonly { a: number; b: number }[]): { a: number; b: number }[] =>
  ws.reduce<{ a: number; b: number }[]>((all, w) => {
    const last = all[all.length - 1];
    if (last && Math.abs(w.a - last.b) < EPS) all[all.length - 1] = { a: last.a, b: w.b };
    else all.push({ a: w.a, b: w.b });
    return all;
  }, []);

/**
 * Where a moment is in the time of the section that steps a cell; null where none does, or its time runs on (`restart=free`).
 * While the section is off its lines stand still, where they stopped, or at their top before it first comes on.
 */
export interface SectionTime {
  /** The step of the cell's clock its own steps count from. */
  readonly base: number;
  /** The second its line is read at: the moment itself, or, switched off, where it stands. */
  readonly at: number;
  /** Is the section on? */
  readonly on: boolean;
  /** How long this holds, in seconds: to where the section is switched next. */
  readonly until: number;
  /** When it last started from its top; −∞ where it doesn't (`restart=resume`). */
  readonly since: number;
}
export function sectionTime(result: CompileResult, statics: Shifts, name: string, seconds: number): SectionTime | null {
  const s = switchedBy(result, name);
  const cell = s && result.cells.get(name);
  if (!s || !cell?.clock || !Number.isFinite(seconds)) return null;
  const ws = windowsTo(result, statics, cell, s, seconds);
  if (!ws.length) return null;
  // (the last window begun by then)
  let lo = 0;
  let hi = ws.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (ws[mid]!.a <= seconds + EPS) lo = mid + 1;
    else hi = mid;
  }
  const w = ws[lo - 1];
  if (!w) return { base: ws[0]!.base, at: ws[0]!.a, on: false, until: ws[0]!.a, since: -Infinity };
  const since = s.restarts ? w.a : -Infinity;
  const next = ws[lo]?.a ?? Infinity;
  if (seconds < w.b - EPS) return { base: w.base, at: seconds, on: true, until: Math.min(w.b, next), since };
  return { base: w.base, at: Math.max(w.a, w.b - STILL), on: false, until: next, since };
}
