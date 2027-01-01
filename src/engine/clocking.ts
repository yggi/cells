/**
 * Time: when each clock steps. A clock's time map (`timeMap`: swing, positions in
 * a bar, a motor or a belt bending it), all of a program's clocks at a moment
 * (`clocking`), and what that does to shifts (`shiftsAt`: a table turns as its
 * step= chain steps). Nothing loops by itself: every stepped cell's shift is a
 * function of time.
 */
import type { CompileResult, Clock, ResolvedCell, Shifts } from './program';
import { isPicked, isRelativePick, period, shiftedUnits, tableUnits } from './helix';
import { footOf, leaves, slots, type Laps } from './subseq';
import { beltWarp, onReset, warpOf, type Warp } from './physics';
import { even, mod } from '../theory/modes';
import { sectionTime } from './sectiontime';
import { inverse, value, valueAcross } from './lap';
import { bentSteps, stepsPerPulse, swingAt, swungKnots, swungPlace, swungSteps, writtenPlace, type Meter, type SwingLevel } from './meter';

export const EPS = 1e-9;

export interface TimeMap {
  /** Entries (steps) per bar; 1 for a clock without positions. */
  readonly beats: number;
  /** A physical clock: how fast it runs at real second t (1 on tempo); absent for an ideal one. */
  speed?(t: number): number;
  /**
   * Seconds at step s (fractional), relative to step 0. A note's onset or end that is a part of a step (a subsequence's
   * step, a Euclid's stroke) passes the note's length in steps as `grid`: under a swing it is a point of a division the
   * swing places as such (`swingAt`).
   */
  q(step: number, grid?: number): number;
  /** Inverse of q for t ≥ 0. */
  stepAt(t: number): number;
}

/**
 * A clock steps `perSecond` times a second on average. If its entries are
 * positions in a bar (a lap of its grid), they place the steps: an agogic
 * bar keeps its length but bends where the beats fall. Fractional steps
 * interpolate.
 */
export function timeMap(result: CompileResult, clock: Clock, shifts: Shifts): TimeMap {
  // (a tap reads its meter unswung: its own positions carry the swing, #18)
  if (clock.tap) return tapMap(clock.tap, plainMap(result, result.clocks.get(clock.tap.meter)!, shifts), swungMeter(result, clock.tap.meter));
  const plain = plainMap(result, clock, shifts);
  return clock.swung ? swungMap(clock.swung, plain) : plain;
}

/**
 * A meter's own steps under its swing (#18): step i of each bar where `swung` puts it, in its steps, laid through the
 * meter's map as it would be unswung; fractional steps interpolate between them.
 */
function swungMap(swung: readonly number[], inner: TimeMap, ofBar?: (bar: number) => readonly number[]): TimeMap {
  const k = Math.max(1, swung.length);
  // (a swing moved by cells, decision 081: each bar its own steps, the bar's share read at its line)
  // (a bar's swung steps are a helix by the bar, ramped: lap.ts's value, and back its inverse)
  const steps = (b: number) => (ofBar ? ofBar(b) : swung);
  const S = (s: number) => value(steps(Math.floor(Math.floor(s) / k)), s, 'ramp', { kind: 'tile', span: k })!;
  const back = (x: number) => inverse(steps(Math.floor(x / k)), x, k);
  return { beats: inner.beats, q: (s) => inner.q(S(s)), stepAt: (t) => back(inner.stepAt(t)), ...(inner.speed ? { speed: inner.speed } : {}) };
}

/** Pairs of steps leaned: a pair keeps its length, its second step starting `share` of the way through; `to` where a step is played, in steps, `from` its inverse. */
function leaning(share: number): { to: (s: number) => number; from: (x: number) => number } {
  const sw = Math.min(0.95, Math.max(0.05, share));
  return {
    to: (s) => {
      const pair = Math.floor(s / 2);
      const f = s / 2 - pair; // 0…1 through the pair
      return 2 * pair + 2 * (f < 0.5 ? (f / 0.5) * sw : sw + ((f - 0.5) / 0.5) * (1 - sw));
    },
    from: (x) => {
      const pair = Math.floor(x / 2);
      const f = x / 2 - pair;
      return 2 * (pair + (f < sw ? (f / sw) * 0.5 : 0.5 + ((f - sw) / (1 - sw)) * 0.5));
    },
  };
}

/** A clock's time map before a meter's swing: a rate, pairs of a list's steps swung, or a scan's positions. */
function plainMap(
  result: CompileResult,
  clock: Clock,
  shifts: Shifts,
  spans?: (span: number, nominal: number) => { readonly positions: readonly number[]; readonly lap: number },
): TimeMap {
  if (!clock.positional && clock.swing !== undefined) {
    const ps = clock.perSecond;
    const pairs = leaning(clock.swing);
    return { beats: 1, q: (s) => pairs.to(s) / ps, stepAt: (t) => pairs.from(t * ps) };
  }
  if (!clock.positional) return { beats: 1, q: (s) => s / clock.perSecond, stepAt: (t) => t * clock.perSecond };
  const name = clock.cell;
  // (a meter bent, decision 080: its steps where its bend puts them, over the bars its table spans; a scan's, its entries)
  const bend = result.cells.get(name)?.bend;
  const values = bend ? [...bend.positions] : shiftedUnits(result, name, shifts(name)).flatMap((u) => (u.atom.kind === 'note' ? [u.atom.value + u.atom.alter] : []));
  const k = Math.max(1, values.length);
  const lap = bend ? bend.lap : period(result, name);
  const barSeconds = k / clock.perSecond;
  if (bend && spans) {
    // (a bend whose depth moves, decision 081: each span of the table its own positions, the span's line where it is)
    // (each bar its own braid, a helix by the bar, ramped: lap.ts's valueAcross)
    // (read each time: a span's depth is a cell's, not settled when the map is made)
    const entry = (L: number, i: number) => {
      const sp = spans(L, L * barSeconds);
      return sp.positions[i]! / sp.lap;
    };
    const qm = (s: number) => valueAcross(entry, k, s, 1) * barSeconds;
    const stepAtM = (t: number) => {
      let j = Math.floor(t / barSeconds) * k;
      while (qm(j + 1) <= t) j++;
      while (j > 0 && qm(j) > t) j--;
      const a = qm(j);
      const b = qm(j + 1);
      return j + (b > a ? (t - a) / (b - a) : 0);
    };
    return { beats: k, q: qm, stepAt: stepAtM };
  }
  // (a meter's steps are a helix by the bar, ramped between: lap.ts's value)
  const raw = (s: number) => (value(values, s, 'ramp', { kind: 'tile', span: lap })! / lap) * barSeconds;
  const origin = raw(0);
  const q = (s: number) => raw(s) - origin;
  const stepAt = (t: number) => {
    let j = Math.floor(t / barSeconds) * k;
    while (q(j + 1) <= t) j++;
    while (j > 0 && q(j) > t) j--;
    const a = q(j);
    const b = q(j + 1);
    return j + (b > a ? (t - a) / (b - a) : 0);
  };
  return { beats: k, q, stepAt };
}

/**
 * A tap's time map (decision 040): its step j at the position the tap gives it in its lap (the bar, or a restart's bars, `%2m`), in
 * the meter's steps, and that laid through the meter's own map — so it swings, bends with a scan and runs with a motor
 * as the meter does, and comes round at the bar. Fractional steps interpolate within the meter's steps.
 */
function tapMap(tap: NonNullable<Clock['tap']>, meter: TimeMap, swung: Swung | null = null): TimeMap {
  const placed = swung ? swungTapMap(tap, meter, swung) : null;
  if (placed) return placed;
  const { positions, lap } = tap;
  const k = Math.max(1, positions.length);
  // even steps (16n in 4/4, pulse, 8t): a rate on the meter, worked out as one — the same floats as step=&bar*4 had
  if (positions.every((p, i) => Math.abs(p - (i * lap) / k) < 1e-9))
    return { beats: k, q: (j) => meter.q((j * lap) / k), stepAt: (t) => (meter.stepAt(t) * k) / lap, ...(meter.speed ? { speed: meter.speed } : {}) };
  // (a tap's steps are a helix by its lap, ramped: lap.ts's value, and stepAt its inverse)
  const meterStep = (j: number) => value(positions, j, 'ramp', { kind: 'tile', span: lap })!;
  const stepAt = (t: number) => inverse(positions, meter.stepAt(t), lap);
  return { beats: k, q: (j) => meter.q(meterStep(j)), stepAt, ...(meter.speed ? { speed: meter.speed } : {}) };
}

/**
 * A meter that swings, as a tap reads it: where a written place is played, in the meter's steps. `S` is continuous, even
 * between the points of the finest level it leans (`swungKnots`): a note's end. `at` places a part of a step, a division
 * of `grid` steps, as `swingAt` does: where a tap of that division plays.
 */
interface Swung {
  readonly S: (w: number) => number;
  /** S's inverse: the written place of a played one. */
  readonly W: (s: number) => number;
  readonly at: (w: number, grid: number) => number;
  /** The finest division the swing leans, in the meter's steps (an eighth of `meter("4/4")`: 0.5). */
  readonly grain: number;
}
function swungMeter(result: CompileResult, meter: string, ofBar?: (bar: number) => Meter): Swung | null {
  const m: Meter | undefined = result.cells.get(meter)?.meter ?? undefined;
  const knots = m ? swungKnots(m) : null;
  if (!m || !knots) return null;
  const per = stepsPerPulse(m);
  // (a swing moved by cells, decision 081: a place through its own bar's meter, the bar lines where they are)
  const K = Math.max(1, m.levels.length);
  const at$ = (x: number) => (ofBar ? ofBar(Math.floor(x / K + 1e-9)) : m);
  // (the meter's own continuous placement, in its steps: meter.ts's `swungPlace` and its inverse)
  const S = (w: number) => swungPlace(at$(w), w / per) * per;
  const W = (s: number) => writtenPlace(at$(s), s / per) * per;
  // (a division the tree holds, the finest level that leans halved or doubled, is placed continuously: a quarter's end
  //  under swung eighths where #120 puts it; any other, as a tap of it: a triplet's thirds even in the beat)
  const finest = Math.min(...m.swing!.map((l) => l.whole * m.unit));
  const held = (grid: number) => {
    const k = Math.log2(grid / per / finest);
    return Math.abs(k - Math.round(k)) < 1e-9;
  };
  return { S, W, at: (w, grid) => (held(grid) ? S(w) : swingAt(at$(w), w / per, grid / per) * per), grain: finest * per };
}

/**
 * A tap of a meter whose swing moves by cells (decision 081): as `swungTapMap`, each lap's steps placed through the meters
 * of the bars they fall in (`pAt`, a lap's step, from where it is written and its division, as compile placed a held one),
 * every place read whole, over the laps (`S`). Its bar lines are where they are, whatever each bar's share.
 */
function movingTapMap(tap: NonNullable<Clock['tap']>, meter: TimeMap, { S, at }: Swung, place: (w: number, grid: number) => number): TimeMap {
  const { positions, lap } = tap;
  const written = tap.written ?? positions;
  const grids = tap.grids ?? [];
  const k = Math.max(1, positions.length);
  const wAt = (i: number) => (i < k ? written[i]! : lap);
  const pAt = (b: number, i: number) => (i < k ? place(b * lap + wAt(i), grids[i] ?? 0) - b * lap : lap);
  const meterStep = (j: number, grid?: number) => {
    const n = Math.floor(j);
    const b = Math.floor(n / k);
    const i = n - b * k;
    if (j === n) return b * lap + pAt(b, i);
    const w = b * lap + wAt(i) + (j - n) * (wAt(i + 1) - wAt(i));
    return grid !== undefined && grid > 0 ? at(w, grid * (wAt(i + 1) - wAt(i))) : S(w);
  };
  const stepAt = (t: number) => {
    const x = meter.stepAt(t);
    const b = Math.floor(x / lap);
    const r = x - b * lap;
    let i = 0;
    while (i + 1 < k && pAt(b, i + 1) <= r) i++;
    const w0 = b * lap + wAt(i);
    const w1 = b * lap + wAt(i + 1);
    if (w1 <= w0 || r <= pAt(b, i)) return b * k + i;
    let lo = 0;
    let hi = 1;
    for (let it = 0; it < 52; it++) {
      const mid = (lo + hi) / 2;
      if (S(w0 + mid * (w1 - w0)) - b * lap <= r) lo = mid;
      else hi = mid;
    }
    return b * k + i + lo;
  };
  return { beats: k, q: (j, grid) => meter.q(meterStep(j, grid)), stepAt, ...(meter.speed ? { speed: meter.speed } : {}) };
}

/**
 * A reader of a time map's amount at a time (decision 081): a meter's swing's share, or its bend's depth; a plan's
 * (`realize.ts`), its cells read as a moving parameter's are; NaN where it reads nothing. With none, a clock holds the
 * amount the meter was compiled with.
 */
export type AmountReader = (meter: string, amount: 'swing' | 'depth' | 'tempo', seconds: number) => number;
const readers = new WeakMap<CompileResult, WeakMap<Shifts, AmountReader>>();
/** Each moving meter's bars, read once: the meter each bar plays (its share in it), by program and shifts. */
const barMeters = new WeakMap<CompileResult, WeakMap<Shifts, Map<string, Map<number, Meter>>>>();
/** Each bent meter's spans, read once: the positions each span of its table plays at its depth, by program and shifts. */
const spanSteps = new WeakMap<CompileResult, WeakMap<Shifts, Map<string, Map<number, { positions: number[]; lap: number }>>>>();
/** A moving meter at each share it plays (its knots built once each). */
const sharedMeters = new WeakMap<Meter, Map<number, Meter>>();
// (while one bar's amount is read, any other a reading reaches holds its compiled one: exact at the bar's line, decision 081 §3)
let readingAmount = false;

/** Each program's moving tempos (#1102), by the maps they lead. */
const movingTempos = new WeakMap<Map<string, TimeMap>, Map<string, unknown>>();

/** A meter's 64ths to a whole note: where a tempo moved by cells is read (#1102), the grid a take is written on. */
export const TEMPO_GRID = 64;
/** The most nodes a moving tempo lays out: past them it holds its last rate (a day's piece at 240 bpm is 1.4e7). */
const MAX_NODES = 1e8;
// (a note's end placed at the tempo in force where it starts, `heldFrom`: the real second it starts at, while it is placed)
let holding: number | null = null;

/**
 * `f` with every moving tempo held from `seconds` on (#1102): a note's end placed at the tempo in force where the note
 * starts, as any note-start control is read (decision 127). A clock whose tempo doesn't move is as it is.
 */
export function heldFrom<T>(seconds: number, f: () => T): T {
  const was = holding;
  // (nested, the earliest held: a glide's run is placed from its first note's tempo, each later note in it too)
  holding = was === null ? seconds : Math.min(was, seconds);
  try {
    return f();
  } finally {
    holding = was;
  }
}

/** What is worked out of a program's clocks, kept as long as their maps are: forgotten with them, and made with no tempo held. */
const beside = new WeakMap<Map<string, TimeMap>, Map<string, unknown>>();
export function keptWithClocks<T>(result: CompileResult, statics: Shifts, key: string, make: (had: T | undefined) => T): T {
  clocking(result, statics);
  const maps = built.get(result)!.get(statics)!;
  let kept = beside.get(maps);
  if (!kept) beside.set(maps, (kept = new Map()));
  const was = holding;
  holding = null;
  try {
    const made = make(kept.get(key) as T | undefined);
    kept.set(key, made);
    return made;
  } finally {
    holding = was;
  }
}

const origins = new WeakMap<CompileResult, WeakMap<Shifts, ReadonlyMap<string, number>>>();

/**
 * Clocks that run on from a piece before (#1118): each one's seconds this far behind the piece's own, so a set that
 * leaves its rate alone leaves its phase alone (a vibrato in seconds, under a tempo moved). The player hands them a
 * piece a set placed; the maps built before are forgotten.
 */
export function clocksBehind(result: CompileResult, statics: Shifts, behind: ReadonlyMap<string, number>): void {
  let byShifts = origins.get(result);
  if (!byShifts) origins.set(result, (byShifts = new WeakMap()));
  byShifts.set(statics, behind);
  built.get(result)?.delete(statics);
  barMeters.get(result)?.delete(statics);
  spanSteps.get(result)?.delete(statics);
}

/** A plan hands the clocks its reader of moving time maps (decision 081); the maps built before it are forgotten. */
export function readAmountsBy(result: CompileResult, statics: Shifts, read: AmountReader): void {
  let byShifts = readers.get(result);
  if (!byShifts) readers.set(result, (byShifts = new WeakMap()));
  byShifts.set(statics, read);
  built.get(result)?.delete(statics);
  barMeters.get(result)?.delete(statics);
  spanSteps.get(result)?.delete(statics);
}

/**
 * A tap of a swung meter (#121): its steps where the swing puts them, as any tap's, and the parts of a step from where
 * they are written through the swing. A part that starts a note (a Euclid's stroke, a subsequence's step) is a division
 * of its length, placed where a tap of that division plays (`swingAt`): `&rim(7,16,0)` on `1m` lands where `step=16n`
 * does, `step=4n [0 0]` where `step=8n` does, and `step=4n [0 0 0]` where `step=8t` does, its thirds even in the beat.
 * A note's end under legato= is placed continuously, even between the points of the finest level the swing leans
 * (`swungKnots`). A tap whose own steps the swing doesn't place so (`8t` under swung eighths, straight within its beat)
 * keeps its parts even between its steps.
 */
function swungTapMap(tap: NonNullable<Clock['tap']>, meter: TimeMap, { S, at }: Swung): TimeMap | null {
  const { positions, lap } = tap;
  const written = tap.written ?? positions;
  const k = Math.max(1, positions.length);
  if (!positions.every((p, i) => Math.abs(S(written[i]) - p) < 1e-9)) return null;
  const wAt = (i: number) => (i < k ? written[i] : lap);
  const pAt = (i: number) => (i < k ? positions[i] : lap);
  const meterStep = (j: number, grid?: number) => {
    const n = Math.floor(j);
    const b = Math.floor(n / k);
    const i = n - b * k;
    // (a step itself on the same floats as before)
    if (j === n) return b * lap + pAt(i);
    const w = wAt(i) + (j - n) * (wAt(i + 1) - wAt(i));
    return b * lap + (grid !== undefined && grid > 0 ? at(w, grid * (wAt(i + 1) - wAt(i))) : S(w));
  };
  const stepAt = (t: number) => {
    const x = meter.stepAt(t);
    const b = Math.floor(x / lap);
    const r = x - b * lap;
    let i = 0;
    while (i + 1 < k && pAt(i + 1) <= r) i++;
    const w0 = wAt(i);
    const w1 = wAt(i + 1);
    if (w1 <= w0 || r <= pAt(i)) return b * k + i;
    // (S is monotone: the written place it puts at r, by bisection within the step)
    let lo = 0;
    let hi = 1;
    for (let it = 0; it < 52; it++) {
      const mid = (lo + hi) / 2;
      if (S(w0 + mid * (w1 - w0)) <= r) lo = mid;
      else hi = mid;
    }
    return b * k + i + lo;
  };
  return { beats: k, q: (j, grid) => meter.q(meterStep(j, grid)), stepAt, ...(meter.speed ? { speed: meter.speed } : {}) };
}

/**
 * Cells whose braid is played — the terms of every out (triggers and
 * modulators) and everything they splice: their own notes read their moving
 * shift as a playhead, not a turn of a table (`playing`).
 */
export function playedCells(result: CompileResult): ReadonlySet<string> {
  let out = playedCache.get(result);
  if (out) return out;
  playedCache.set(result, (out = new Set<string>()));
  const walk = (n: string) => {
    if (out.has(n)) return;
    out.add(n);
    const c = result.cells.get(n);
    for (const k of c?.children.keys() ?? []) {
      // (a cell only picked from, &k[0] &k[$0], isn't played: it is a table, turning under its picks)
      const refs = c!.units.flatMap((u) => (u.atom.kind === 'ref' && u.atom.name === k ? [u.atom] : []));
      if (!refs.length || !refs.every((r) => isPicked(result, k, r.pick))) walk(k);
    }
  };
  // (a mix plays a cell on its own clock, picked or not)
  // (a drone's cell is its voice: a waveform, not a braid played)
  for (const o of result.outputs) for (const t of [...(o.drone ? [] : [o]), ...o.mods, ...o.levels]) walk(t.cell);
  return out;
}

const playedCache = new WeakMap<CompileResult, Set<string>>();
const readCache = new WeakMap<CompileResult, Set<string>>();

/**
 * Cells a line reads through (#203): every over= (and the table a cell without one is shown through), every grid, and
 * every cell a relative pick reads (`&k[0]`, a fixed reader following it as it turns). A played cell turns in
 * `shiftsAt` only when it is one of these: its own notes read their shift as a playhead (`playing`).
 */
export function readThrough(result: CompileResult): ReadonlySet<string> {
  let out = readCache.get(result);
  if (out) return out;
  readCache.set(result, (out = new Set<string>()));
  for (const c of result.cells.values()) {
    if (c.root) out.add(c.name);
    if (c.over) out.add(c.over);
    if (!c.root) out.add(c.context);
    for (const u of c.units) if (u.atom.kind === 'ref' && isRelativePick(result, u.atom.name, u.atom.pick)) out.add(u.atom.name);
  }
  return out;
}

export interface Clocking {
  /** Fractional step count of a clock at `seconds`. */
  stepOf(clock: string): number;
  map(clock: string): TimeMap;
  /** A clock's time map as written: a swung meter's taps without its swing (#287), else its map. */
  written(clock: string): TimeMap;
  /**
   * A meter's steps as its swing plays them at every point, as a tap of that point plays (#15, rung 1): `meter("4/4")
   * swing=8n:2/3` puts its step 0.5 where `meter("4/4", 2)` puts its step 1, its own map leaving it straight (the swing
   * is its taps'). With `grain`, the finest division its swing leans, in its steps. Read by the MIDI clock and the MIDI
   * export; a clock that doesn't swing is its map.
   */
  played(clock: string): TimeMap & { readonly grain?: number };
  /**
   * A note's time on `clock` at `seconds` where a tempo moved by cells leads it (#1102): its seconds in a text holding the
   * tempo read at its node from its start, what its noise is keyed on, as a live set's piece keys it; else `seconds`.
   */
  code(clock: string, seconds: number): number;
  /** How long a second at the tempo written lasts on `clock` at `seconds`, where cells move its tempo (decision 154); 1 where none do. */
  pace(clock: string, seconds: number): number;
  /** Where that changes in (from, to). */
  turns(clock: string, from: number, to: number): number[];
  /** A meter's swing in a bar (decision 081): its levels, each bar's share where a cell moves it; null where it doesn't swing. */
  swingOf(meter: string, bar: number): readonly SwingLevel[] | null;
}

const belts = new WeakMap<CompileResult, Map<string, Warp>>();
// (a program's time maps, built once per shifts: a map reads its clock's braid, and the plan, shiftsAt and
// the views ask for one per note and per frame; a reset of the physics forgets them with the warps they read)
const built = new WeakMap<CompileResult, WeakMap<Shifts, Map<string, TimeMap>>>();
onReset((r) => {
  belts.delete(r);
  built.delete(r);
  barMeters.delete(r);
});

/**
 * The physics of a physical cell (a meter with a motor, or a belted cell): to put a hand on it, and
 * to read a belt's state. Null for a cell that turns ideally.
 */
export function physicsOf(result: CompileResult, statics: Shifts, cell: string): Warp | null {
  const c = result.cells.get(cell);
  if (!c) return null;
  if (typeof c.params.motor === 'number') return warpOf(result, cell);
  if (typeof c.params.belt === 'number' && result.clocks.get(cell)?.belt) {
    clocking(result, statics).map(cell); // (builds the belt if it isn't yet)
    return belts.get(result)?.get(cell) ?? null;
  }
  return null;
}

/** varispeed= on a clock (the meter, or a belted cell): how fully pitch follows its speed (0 not at all). */
export function varispeedOf(result: CompileResult, clock: string): number {
  const v = result.cells.get(result.clocks.get(clock)?.cell ?? '')?.params.varispeed;
  return typeof v === 'number' ? v : 0;
}

/** A program's clocks read at `seconds`: each clock's time map, and how many steps it has taken. */
export function clocking(result: CompileResult, statics: Shifts, seconds = 0): Clocking {
  let byShifts = built.get(result);
  if (!byShifts) built.set(result, (byShifts = new WeakMap()));
  const maps = byShifts.get(statics) ?? new Map<string, TimeMap>();
  byShifts.set(statics, maps);
  const reader = readers.get(result)?.get(statics);
  const behind = origins.get(result)?.get(statics);
  // a bent meter whose depth moves by cells (decision 081): each span of its table at the depth read at its line
  const spansOf = (meter: string, real: (nominal: number) => number): ((span: number, nominal: number) => { positions: number[]; lap: number }) | undefined => {
    const bend = result.cells.get(meter)?.bend;
    const dm = bend?.depth;
    if (!bend || !dm || !reader) return undefined;
    let byShifts = spanSteps.get(result);
    if (!byShifts) spanSteps.set(result, (byShifts = new WeakMap()));
    let byMeter = byShifts.get(statics);
    if (!byMeter) byShifts.set(statics, (byMeter = new Map()));
    let spans = byMeter.get(meter);
    if (!spans) byMeter.set(meter, (spans = new Map()));
    const known = spans;
    const held = { positions: [...bend.positions], lap: bend.lap };
    const byDepth = new Map<number, { positions: number[]; lap: number }>();
    return (span, nominal) => {
      const got = known.get(span);
      if (got) return got;
      if (span < 0 || readingAmount) return held;
      readingAmount = true;
      let read: number;
      try {
        read = reader(meter, 'depth', real(nominal));
      } finally {
        readingAmount = false;
      }
      const depth = Number.isFinite(read) ? Math.round(read * 1e9) / 1e9 : null;
      let laid = depth === null ? held : byDepth.get(depth);
      if (!laid) byDepth.set(depth!, (laid = bentSteps(dm.table, dm.per, dm.nodes, bend.bars, depth!)));
      known.set(span, laid);
      return laid;
    };
  };
  // a meter whose swing moves by cells (decision 081): the meter each bar plays, its share read at the bar's line
  const ofBar = (meter: string): ((bar: number) => Meter) | undefined => {
    const c = result.cells.get(meter);
    const mv = c?.swingMoves;
    const m = c?.meter;
    if (!mv || !m?.swing || !reader) return undefined;
    let byShifts = barMeters.get(result);
    if (!byShifts) barMeters.set(result, (byShifts = new WeakMap()));
    let byMeter = byShifts.get(statics);
    if (!byMeter) byShifts.set(statics, (byMeter = new Map()));
    let bars = byMeter.get(meter);
    if (!bars) byMeter.set(meter, (bars = new Map()));
    const known = bars;
    // (one meter for each share, so its knots are built once: meter.ts keeps them by meter)
    let byShare = sharedMeters.get(m);
    if (!byShare) sharedMeters.set(m, (byShare = new Map()));
    const shares = byShare;
    const K = Math.max(1, m.levels.length);
    return (bar) => {
      const got = known.get(bar);
      if (got) return got;
      if (bar < 0 || readingAmount) return m;
      // (the bar's line first, through a bend at its own depth: then its share)
      const line = base(meter).q(bar * K);
      readingAmount = true;
      let read: number;
      try {
        read = reader(meter, 'swing', line);
      } finally {
        readingAmount = false;
      }
      // (within the bounds every share is held to, as a list's swing is: .05 to .95; as read, as a swing written is, so a
      // take of a share set plays where the set does, #1102)
      const share = Number.isFinite(read) ? Math.min(0.95, Math.max(0.05, read)) : null;
      let mb = share === null ? m : shares.get(share);
      if (!mb) shares.set(share!, (mb = { ...m, swing: m.swing!.map((l) => (l.level === mv.level ? { ...l, share: share! } : l)) }));
      known.set(bar, mb);
      return mb;
    };
  };
  /**
   * A meter whose rate moves by cells (#1102): the rate read at each 64n of its bar as it plays (through its swing, a
   * share moved by cells included), held to the next. Its nominal seconds (at the rate held, the range's first end) are
   * laid node by node at each node's rate; a node's line is where the one before it ends, so each reading is exact at
   * it, as a swing's at the bar line (decision 081 §3).
   */
  const movingTempo = (meter: string) => {
    const c = result.cells.get(meter);
    const mv = c?.tempoMoves;
    const m = c?.meter;
    const info = result.clocks.get(meter);
    // (a line's own rate, #1145: read at each of its own steps, a node a step; a tempo cell a meter reads is led by it)
    const own = !m && !!c && ![...result.cells.values()].some((x) => x.meter && x.step?.driver === meter && !x.step.cycle);
    if (!mv || !(m || own) || !reader || !info) return null;
    const K = m ? Math.max(1, m.levels.length) : 1;
    const nodes = m ? Math.max(1, Math.round((TEMPO_GRID * m.pulses) / m.unit)) : 1;
    const sigma = K / nodes;
    const r0 = info.perSecond;
    // (each node's line in the meter's steps as it plays them, unswung where its swing doesn't lean: a bar line never moves)
    let sw: Swung | null | undefined;
    const swung = () => (sw === undefined ? (sw = m ? swungMeter(result, meter, ofBar(meter)) : null) : sw);
    const bnd = (n: number) => (n % nodes === 0 ? n * sigma : (swung()?.S(n * sigma) ?? n * sigma));
    const nodeOf = (p: number) => {
      const b = Math.floor(p / K + EPS);
      if (Math.abs(p - b * K) < EPS) return b * nodes;
      const w = swung()?.W(p) ?? p;
      return Math.floor(w / sigma + EPS);
    };
    // T: each node's line in real seconds; S: each node's real seconds a nominal one (the rate held over the node's)
    // (the map at the held rate, handed over once it is made: a bend's spans read their lines through this before it is)
    let ideal: TimeMap | null = null;
    const nominalAt = (st: number) => ideal!.q(st);
    const T: number[] = [0];
    const S: number[] = [];
    // (each node's run: the first node of the rate it holds; a line within a run is laid from the run's, so a tempo held
    // for many nodes places its lines as a plain rate does, its rounding not summed node by node)
    const R: number[] = [];
    const grow = (n: number) => {
      while (S.length <= n && S.length < MAX_NODES && !readingAmount) {
        const j = S.length;
        readingAmount = true;
        // (a line past the note being placed is where the tempo puts it, not where the note holds it)
        const placing = holding;
        holding = null;
        let read: number;
        try {
          // (a hair past the line: a step of the line that moves it, laid on the line, read as there whatever its last bits say)
          read = reader(meter, 'tempo', T[j]! + 1e-9);
        } finally {
          readingAmount = false;
          holding = placing;
        }
        const rate = Number.isFinite(read) && read > 0 ? read * c!.beat : r0;
        S.push(r0 / rate);
        const run = j > 0 && S[j - 1] === S[j] ? R[j - 1]! : j;
        R.push(run);
        T.push(T[run]! + (nominalAt(bnd(j + 1)) - nominalAt(bnd(run))) * S[j]!);
      }
    };
    // (while a reading is made, a node not yet laid holds the last rate laid: what the reading reaches is before it)
    const slope = (n: number) => {
      grow(n);
      return S[Math.min(n, S.length - 1)] ?? 1;
    };
    const lineOf = (n: number) => {
      grow(n - 1);
      if (n < T.length) return T[n]!;
      const last = T.length - 1;
      return T[last]! + (nominalAt(bnd(n)) - nominalAt(bnd(last))) * slope(last);
    };
    const nodeAt = (t: number) => {
      while (T[T.length - 1]! <= t && S.length < MAX_NODES && !readingAmount && Number.isFinite(t)) grow(S.length);
      let lo = 0;
      let hi = T.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (T[mid]! <= t) lo = mid;
        else hi = mid - 1;
      }
      return lo;
    };
    // (a node past the one a note starts in, while it is placed: the node it starts in, #1102)
    const held = (n: number) => (holding === null ? n : Math.min(n, nodeAt(holding + 1e-9)));
    const real = (nominal: number, step: number) => {
      const n = held(nodeOf(step));
      const k = slope(n) === S[n] ? R[n]! : n;
      return lineOf(k) + (nominal - nominalAt(bnd(k))) * slope(n);
    };
    return {
      /** A nominal second (at the held rate) in real ones: a bend's span line; as it is until the map is made. */
      real: (nominal: number) => (ideal ? real(nominal, ideal.stepAt(nominal)) : nominal),
      /** A real second in nominal ones: real's inverse. */
      nominal: (t: number) => {
        if (!ideal || !(t > 0)) return t;
        const n = held(nodeAt(t));
        const k = slope(n) === S[n] ? R[n]! : n;
        return nominalAt(bnd(k)) + (t - lineOf(k)) / slope(n);
      },
      /**
       * A real second in the seconds a text holding the rate read there from its start places it at: a note's time to key
       * what it draws on (its noise), as a live set's piece keys it (a node's line its own, a hair of slack past it).
       */
      code: (t: number) => {
        if (!ideal || !(t > 0)) return t;
        const n = nodeAt(t + 1e-9);
        const k = slope(n) === S[n] ? R[n]! : n;
        return (nominalAt(bnd(k)) + (t - lineOf(k)) / slope(n)) * slope(n);
      },
      /** How many real seconds a second at the held rate lasts at `t`. */
      pace: (t: number) => (ideal ? slope(nodeAt(Math.max(0, t) + 1e-9)) : 1),
      /** Where the pace changes in (from, to). */
      turns: (from: number, to: number) => {
        const out: number[] = [];
        for (let n = nodeAt(from + 1e-9) + 1; n < MAX_NODES && lineOf(n) < to - EPS; n++) if (slope(n) !== slope(n - 1)) out.push(lineOf(n));
        return out;
      },
      over: (plain: TimeMap): TimeMap => {
        ideal = plain;
        return {
          beats: plain.beats,
          q: (st) => real(plain.q(st), st),
          stepAt: (t) => {
            if (!(t > 0)) return plain.stepAt(Math.max(0, t));
            const n = held(nodeAt(t));
            const k = slope(n) === S[n] ? R[n]! : n;
            return plain.stepAt(nominalAt(bnd(k)) + (t - lineOf(k)) / slope(n));
          },
        };
      },
    };
  };

  // (kept with the maps they lead: a map built by an earlier reading of the clocks holds its tempo here)
  let tempos = movingTempos.get(maps) as Map<string, NonNullable<ReturnType<typeof movingTempo>>> | undefined;
  if (!tempos) movingTempos.set(maps, (tempos = new Map()));
  /** The moving tempo of the meter a clock is driven by, through a chain of drivers (a tap of it too; no cycle): null where none. */
  const ledBy = (cell: string) => {
    let c = result.cells.get(cell);
    for (let depth = 0; depth < 16 && c?.step && !c.step.cycle; depth++) {
      const d = result.cells.get(c.step.driver);
      if (!d) return null;
      if (d.tempoMoves && d.meter && reader) {
        base(d.name);
        return tempos!.get(d.name) ?? null;
      }
      // (a tempo cell a meter reads, `&clave step=&tempo*2`: its seconds go as that meter's, which its moves lead)
      const by = !d.meter && reader ? [...result.cells.values()].find((m) => m.meter && m.tempoMoves && m.step?.driver === d.name) : undefined;
      if (by) {
        base(by.name);
        return tempos!.get(by.name) ?? null;
      }
      c = d;
    }
    return null;
  };

  const map = (clock: string): TimeMap => {
    let m = maps.get(clock);
    if (!m) {
      const info = result.clocks.get(clock)!;
      const moving = ofBar(info.tap?.meter ?? clock);
      if (info.lean) {
        // a line's own swing (decision 156): its driver's time before the meter's swing, its own pairs leaned on it
        const { driver, rate, share } = info.lean;
        const on = written(driver);
        const pairs = leaning(share);
        m = { beats: 1, q: (s) => on.q(pairs.to(s) / rate), stepAt: (t) => pairs.from(on.stepAt(t) * rate), ...(on.speed ? { speed: on.speed } : {}) };
      } else if (info.tap && moving) {
        // a tap of a meter whose swing moves (decision 081): each bar's steps placed through that bar's meter
        const meter = result.cells.get(info.tap.meter)!.meter!;
        const per = stepsPerPulse(meter);
        const K = Math.max(1, meter.levels.length);
        const place = (w: number, grid: number) => swingAt(moving(Math.floor(w / K + 1e-9)), w / per, grid) * per;
        const sw = swungMeter(result, info.tap.meter, moving);
        m = sw ? movingTapMap(info.tap, base(info.tap.meter), sw, place) : tapMap(info.tap, base(info.tap.meter), null);
      }
      // a tap: through its meter's map as the meter moves (physics and all), unswung: its positions carry the swing (#18)
      else if (info.tap) m = tapMap(info.tap, base(info.tap.meter), swungMeter(result, info.tap.meter));
      else if (moving) {
        const meter = result.cells.get(clock)!.meter!;
        const straight = meter.levels.map((_, i) => i);
        m = swungMap(straight, base(clock), (b) => swungSteps(moving(b)) ?? straight);
      } else m = info.swung ? swungMap(info.swung, base(clock)) : base(clock);
      maps.set(clock, m);
    }
    return m;
  };
  // (a clock's map before a meter's swing, kept beside it: what a tap reads; no cell's name holds a NUL)
  const base = (clock: string): TimeMap => {
    let m = maps.get(`${clock}\0plain`);
    if (!m) {
      const info = result.clocks.get(clock)!;
      if (info.belt) {
        // a belt: where its driver would put it (the driver's own map, physics and all), through a spring
        const drv = result.clocks.get(info.belt.driver)!;
        const idealD = timeMap(result, drv, statics);
        const moving = map(info.belt.driver);
        const cell = result.cells.get(info.cell)!;
        const num = (key: string, dflt: number) => (typeof cell.params[key] === 'number' ? (cell.params[key] as number) : dflt);
        const k = Math.max(1e-3, num('belt', 200));
        const mass = Math.max(1e-3, num('mass', 1));
        const c = num('damping', 0.6 * Math.sqrt(k * mass)); // (a little bounce: ζ ≈ 0.3)
        // (one belt per program and clock: every time map of this program shares its simulation)
        let byClock = belts.get(result);
        if (!byClock) belts.set(result, (byClock = new Map()));
        let bw = byClock.get(clock);
        if (!bw) byClock.set(clock, (bw = beltWarp(result, k, mass, c, num('slip', Infinity), (t) => idealD.q(moving.stepAt(t)))));
        const belt = bw;
        // (rate: its steps per step of its driver — so its step st is its driver's st / rate)
        const rate = info.belt.rate;
        m = { beats: 1, q: (st) => belt.real(idealD.q(st / rate)), stepAt: (t) => idealD.stepAt(belt.nominal(t)) * rate, speed: (t) => belt.speed(t) };
      } else {
        // (a bend whose depth moves, decision 081: each span of its table laid out at the depth read at its line, in real time)
        const w0 = warpOf(result, info.cell);
        const tempo = movingTempo(info.cell);
        if (tempo) tempos!.set(info.cell, tempo);
        const ideal = plainMap(
          result,
          info,
          statics,
          spansOf(info.cell, (nominal) => (w0 ? w0.real(nominal) : tempo ? tempo.real(nominal) : nominal)),
        );
        // a clock with a motor turns physically: its time warped (spin-up, sag under load, running down)
        const w = warpOf(result, info.cell);
        // (a clock a meter whose tempo moves drives, `step=&bar*4`, `loop=&bar/16`: its seconds go as the meter's, #1102)
        const led = w || tempo ? null : ledBy(info.cell);
        m = w
          ? { beats: ideal.beats, q: (st) => w.real(ideal.q(st)), stepAt: (t) => ideal.stepAt(w.nominal(t)), speed: (t) => w.speed(t) }
          : tempo
            ? tempo.over(ideal)
            : led
              ? { beats: ideal.beats, q: (st) => led.real(ideal.q(st)), stepAt: (t) => ideal.stepAt(led.nominal(t)) }
              : ideal;
      }
      // (a clock a set left alone runs on from the piece before, its seconds behind the piece's own: #1118)
      const by = behind?.get(clock);
      if (by) {
        const was = m;
        m = { beats: was.beats, q: (st) => was.q(st) + by, stepAt: (t) => was.stepAt(t - by), ...(was.speed ? { speed: (t: number) => was.speed!(t - by) } : {}) };
      }
      maps.set(`${clock}\0plain`, m);
    }
    return m;
  };
  const written = (clock: string): TimeMap => {
    const lean = result.clocks.get(clock)?.lean;
    let m = maps.get(`${clock}\0written`);
    if (lean) {
      if (!m) {
        const on = written(lean.driver);
        maps.set(`${clock}\0written`, (m = { beats: 1, q: (s) => on.q(s / lean.rate), stepAt: (t) => on.stepAt(t) * lean.rate }));
      }
      return m;
    }
    const tap = result.clocks.get(clock)?.tap;
    if (!tap?.written) return map(clock);
    if (!m) maps.set(`${clock}\0written`, (m = tapMap({ ...tap, positions: tap.written }, base(tap.meter))));
    return m;
  };
  const played = (clock: string): TimeMap & { readonly grain?: number } => {
    const sw = result.clocks.get(clock)?.tap ? null : swungMeter(result, clock, ofBar(clock));
    if (!sw) return map(clock);
    let m = maps.get(`${clock}\0played`);
    if (!m) {
      const inner = base(clock);
      m = { beats: inner.beats, q: (w) => inner.q(sw.S(w)), stepAt: (t) => sw.W(inner.stepAt(t)), ...(inner.speed ? { speed: inner.speed } : {}) };
      maps.set(`${clock}\0played`, m);
    }
    return { ...m, q: m.q, stepAt: m.stepAt, grain: sw.grain };
  };
  const swingOf = (meter: string, bar: number) => {
    const moving = ofBar(meter);
    return (moving ? moving(bar) : result.cells.get(meter)?.meter)?.swing ?? null;
  };
  const code = (clock: string, t: number): number => {
    if (!reader) return t - (behind?.get(meterUnder(result.clocks, clock)) ?? 0);
    const meter = meterUnder(result.clocks, clock);
    map(clock);
    const tempo = tempos!.get(meter) ?? ledBy(meter);
    return tempo ? tempo.code(t) : t - (behind?.get(meter) ?? 0);
  };
  const leading = (clock: string) => {
    if (!reader) return null;
    const meter = meterUnder(result.clocks, clock);
    map(clock);
    // (a tempo cell a meter reads keeps that meter's time)
    const by = [...result.cells.values()].find((m) => m.meter && m.tempoMoves && m.step?.driver === meter && !m.step.cycle);
    if (by) base(by.name);
    return tempos!.get(meter) ?? (by && tempos!.get(by.name)) ?? ledBy(meter);
  };
  const pace = (clock: string, t: number) => leading(clock)?.pace(t) ?? 1;
  const turns = (clock: string, from: number, to: number) => leading(clock)?.turns(from, to) ?? [];
  return { map, written, played, swingOf, code, pace, turns, stepOf: (clock) => map(clock).stepAt(Math.max(0, seconds)) };
}

/**
 * Shifts at a moment, as a line reading through them sees them: the static shift, plus — for stepped cells a line
 * reads through (`readThrough`), played or not — the turns their step= chain has made, times their stride. A table that also plays turns
 * for what reads through it, so a reader sees the entry sounding (#167). A table turns by its braid's own steps (#122):
 * an entry held `@n` (or `_`) or repeated `!n` stays in force n steps, and a subsequence's steps turn within its step.
 * They come round after the braid's own length, or where their clock's restart says (`%12`: more laps climb on the way). A played cell's own
 * notes read their own shift as it stands (`playing`), so a played cell nothing reads through doesn't turn (#203).
 */
export function shiftsAt(result: CompileResult, statics: Shifts, seconds: number): Shifts {
  const clk = clocking(result, statics, seconds);
  const played = playedCells(result);
  const read = readThrough(result);
  const steps = new Map<string, number>();
  // a key whose phase steps (#531, decision 093 §5): the scale turned to the mode in force at the bar line, its key turned
  // back by as many semitones, so the tonic stays (every mode of a necklace is another turned)
  const phased = phasedKeys(result);
  const shiftOf: Shifts = (name) => {
    const c = result.cells.get(name);
    const scale = c?.phase ? c : phased.get(name);
    if (!scale?.phase) return turned(name);
    const turn = phaseTurn(result, statics, scale, seconds, clk, turned);
    return turned(name) + (scale === c ? turn.degrees : -turn.semitones);
  };
  const turned: Shifts = (name) => {
    const base = statics(name);
    const c = result.cells.get(name);
    // a key whose tonic steps (#301, `&tonic step=1m/8 D F`): its turn is the tonic's note in force, its pitch class, where its
    // static shift is the first note's
    const tonic = c?.tonic ? result.cells.get(c.tonic) : undefined;
    if (c && tonic?.step && tonic.clock) {
      const now = shiftedUnits(result, tonic.name, shiftOf(tonic.name))[0]?.atom;
      return now?.kind === 'note' ? base - c.shift + mod(now.value + now.alter, 12) : base;
    }
    // a meter (a clock of its own) places time: read as a table, it doesn't turn;
    // a selector sequences its parts: it steps, it doesn't turn either
    // … and what loops (loop=) oscillates: it doesn't turn either, unless it is held (`hold`): chord changes under a melody
    // … and a played cell nothing reads through is a braid played, not a table turning (#203)
    if (!c || !c.step || !c.clock || result.clocks.has(name) || selects(result, name) || (c.loops && !c.held) || (played.has(name) && !read.has(name))) return base;
    // (stepped by a section: its steps since the section was switched on, #1321)
    const section = sectionTime(result, statics, name, Math.max(0, seconds));
    let s = section ? clk.map(c.clock).stepAt(section.at) - section.base : steps.get(c.clock);
    if (s === undefined) steps.set(c.clock, (s = clk.stepOf(c.clock)));
    // a turning table comes round after its own length (a key of 12 after 12, a scale after 7, a braid of chords after
    // its chords); a restart on its clock says where else (decision 113): step=cycle(&theme)%12 after twelve of its
    // steps, climbing until then; a tapped one, step=1m%4m, where its tap comes round, after four bars
    const { per, laps } = turnLap(result, c);
    const step = per ? mod(Math.floor(c.rate * s + EPS), per) : Math.floor(c.rate * s + EPS);
    const turns = step * c.stride;
    const own = ownSteps(result, name);
    if (!own) {
      const wrap = laps * ownLength(result, name);
      return base + (wrap > 0 ? mod(turns, wrap) : turns);
    }
    // (a subsequence turns within its step: how far through it)
    const at = turns + Math.min(1 - EPS, Math.max(0, c.rate * s - Math.floor(c.rate * s + EPS)));
    const wrap = laps * own.length;
    const b = wrap > 0 ? mod(at, wrap) : at;
    const lap = Math.floor(b / own.length);
    return base + lap * own.entries + own.inForce(b - lap * own.length, Math.floor(at / own.length));
  };
  return shiftOf;
}

/** Each key a stepped phase turns (#531), to the scale that reads through it. */
const phasedKeysOf = new WeakMap<CompileResult, Map<string, ResolvedCell>>();
function phasedKeys(result: CompileResult): Map<string, ResolvedCell> {
  let m = phasedKeysOf.get(result);
  if (!m) {
    m = new Map();
    for (const c of result.cells.values()) if (c.phase) m.set(c.phase.key, c);
    phasedKeysOf.set(result, m);
  }
  return m;
}

/**
 * How far a scale whose phase steps is turned at `seconds` (#531, decision 093 §5): the phase in force at the line of the
 * main meter's bar it falls in, held through the bar (081's rule), as `degrees` the scale turns and `semitones` its key
 * turns back. Phase p of even(k, 12) is the first phase's mode turned by the degree r where it starts, less that degree's
 * place: `scale(major) shift=1` over a key turned −2 is dorian on the same tonic.
 */
function phaseTurn(result: CompileResult, statics: Shifts, scale: ResolvedCell, seconds: number, clk: Clocking, now: Shifts): { degrees: number; semitones: number } {
  const { cell, k, n } = scale.phase!;
  const none = { degrees: 0, semitones: 0 };
  const steps = scale.scan?.steps ?? [];
  if (steps.length !== k) return none;
  // (the bar's line: its first step through the main meter, where the piece has one)
  const main = result.mainMeter;
  const per = main ? Math.max(1, result.cells.get(main)?.meter?.levels.length ?? 0) : 0;
  let line = seconds;
  if (main && per) {
    const map = clk.map(main);
    line = map.q(Math.floor(map.stepAt(seconds) / per + EPS) * per);
  }
  const shift = Math.abs(line - seconds) < EPS ? now(cell) : shiftsAt(result, statics, line)(cell);
  const atom = shiftedUnits(result, cell, shift)[0]?.atom;
  if (atom?.kind !== 'note' || !Number.isInteger(atom.value) || atom.value < 0 || atom.value >= k) return none;
  const first: number[] = [0];
  for (const x of steps.slice(0, -1)) first.push(first[first.length - 1]! + x);
  const want = even(k, n, atom.value);
  for (let r = 0; r < k; r++) if (want.every((p, d) => mod(first[(d + r) % k]! - first[r]!, n) === p)) return { degrees: r, semitones: first[r]! };
  return none;
}

/**
 * Shifts as a played cell's own notes read them (#167): its moving shift is its playhead, the steps its braid has
 * played, so its own shift is the static one (a played grid's notes, a relative pick's entry as a mix plays it); every
 * table it reads through turns as `shiftsAt` turns it, played or not.
 */
export const playing =
  (now: Shifts, statics: Shifts, cell: string): Shifts =>
  (name) =>
    name === cell ? statics(name) : now(name);

/**
 * How a turning table comes round (decision 113): `per`, the steps it takes before its turns begin again (its clock's
 * restart: `%12` twelve of its steps, a tap's `%4m` its tap's lap of four bars; else none), and `laps`, how many laps of
 * its own length its turns climb before they come round (one with no restart; 0 with one: they climb until it).
 */
export function turnLap(result: CompileResult, c: ResolvedCell): { per: number | null; laps: number } {
  if (c.restart === null) return { per: null, laps: 1 };
  const own = c.clock ? result.clocks.get(c.clock) : undefined;
  const tap = c.step?.tap ? (own?.lean ? result.clocks.get(own.lean.driver) : own)?.tap : undefined;
  if (tap && own?.lean) return { per: Math.max(1, Math.round(tap.positions.length * own.lean.rate)), laps: 0 };
  if (tap) return { per: Math.max(1, Math.round(tap.positions.length * c.rate)), laps: 0 };
  return { per: c.restart, laps: 0 };
}

/**
 * How many of a line's steps one step of `on` lasts, where the line comes round on its strikes (`%&on`, decision 121):
 * on one clock their rates', on two taps of one meter their steps' within its steps; null where the two keep times
 * that aren't one (two meters, a cycle(…)'s steps), said as an error.
 */
export function strikeRatio(clocks: ReadonlyMap<string, Clock>, line: ResolvedCell, on: ResolvedCell): number | null {
  if (!line.clock || !on.clock || !(line.rate > 0) || !(on.rate > 0)) return null;
  if (line.clock === on.clock) return line.rate / on.rate;
  // (a line's own swing leans its steps and keeps their count: its driver's clock, decision 156)
  const under = (clock: string, rate: number) => {
    let info = clocks.get(clock);
    while (info?.lean) {
      rate *= info.lean.rate;
      info = clocks.get((clock = info.lean.driver));
    }
    return { clock, rate, tap: info?.tap };
  };
  const a = under(line.clock, line.rate);
  const b = under(on.clock, on.rate);
  if (a.clock === b.clock) return a.rate / b.rate;
  if (!a.tap || !b.tap || a.tap.meter !== b.tap.meter || !(a.tap.lap > 0) || !(b.tap.lap > 0) || !b.tap.positions.length) return null;
  return ((a.tap.positions.length / a.tap.lap) * a.rate) / ((b.tap.positions.length / b.tap.lap) * b.rate);
}

/** The clock that keeps a clock's time: the meter a tap reads, through any lines that lean it (decision 156); else itself. */
export function meterUnder(clocks: ReadonlyMap<string, Clock>, clock: string): string {
  let info = clocks.get(clock);
  while (info?.lean) info = clocks.get((clock = info.lean.driver));
  return info?.tap?.meter ?? clock;
}

/** Where a turning table comes round by itself: its braid's own length in steps (a key of 12 after 12, `[0,2,4]@3 [5,7,9]` after 4). */
export const ownLength = (result: CompileResult, name: string) => {
  const c = result.cells.get(name)!;
  return ownSteps(result, name)?.length ?? (c.units.length || c.cycle);
};

/** A turn of a table's braid: from `at` (in its steps, within a lap) entry `index` is in force, on the laps `laps` says. */
interface Turn {
  readonly at: number;
  readonly index: number;
  readonly laps?: Laps;
}

/** How a table turns by its own steps: its braid's length in steps, its entries, and the entry in force at a step of a lap. */
interface OwnSteps {
  readonly length: number;
  readonly entries: number;
  inForce(at: number, lap: number): number;
}

const ownCache = new WeakMap<CompileResult, Map<string, OwnSteps | null>>();

/**
 * A table whose steps aren't one entry each (`@n`, `_`, `!n`, a subsequence): which entry is in force when, as its braid
 * would play (subseq.ts `slots`: `<a b>` by lap, a choice its first option). Null when every step is one entry, where
 * the step count is the entry.
 */
function ownSteps(result: CompileResult, name: string): OwnSteps | null {
  let cache = ownCache.get(result);
  if (!cache) ownCache.set(result, (cache = new Map()));
  if (cache.has(name)) return cache.get(name)!;
  const units = result.cells.get(name)!.units;
  let own: OwnSteps | null = null;
  if (units.some((u) => u.repeat !== 1 || u.elongate !== 1 || u.atom.kind === 'seq')) {
    const first: number[] = [];
    let n = 0;
    for (const u of units) {
      first.push(n);
      n += u.atom.kind === 'seq' ? leaves(u.atom).length : 1;
    }
    const turns: Turn[] = slots(units, () => 1)
      .filter((sl) => !sl.chosen || sl.chosen.every((p) => p.is === 0))
      .map((sl) => {
        const u = units[sl.top];
        const index = first[sl.top] + (u.atom.kind === 'seq' ? leaves(u.atom).indexOf(sl.atom) : 0);
        return { at: sl.at, index, ...(sl.laps ? { laps: sl.laps } : {}) };
      })
      .sort((x, y) => x.at - y.at);
    const length = units.reduce((t, u) => t + footOf(u.atom, () => 1) * u.elongate * u.repeat, 0);
    const sounds = (t: Turn, lap: number) => !t.laps || mod(lap, t.laps.of) === t.laps.is;
    const entries = tableUnits(result, name).length;
    own = {
      length,
      entries,
      inForce(at, lap) {
        // the last turn begun on this lap, the first written of those begun together (none yet: the last of the lap
        // before, a lap down)
        let found: Turn | undefined;
        for (const t of turns) if (t.at <= at + EPS && sounds(t, lap) && (!found || t.at > found.at + EPS)) found = t;
        if (found) return found.index;
        for (const t of turns) if (sounds(t, lap - 1) && (!found || t.at > found.at + EPS)) found = t;
        return found ? found.index - entries : 0;
      },
    };
  }
  cache.set(name, own);
  return own;
}

/** Is it a selector (a cell reading a table of sections: decision 016)? */
export function selects(result: CompileResult, name: string): boolean {
  const table = result.cells.get(name)?.over ?? '';
  const t = result.cells.get(table);
  return !!t && t.units.length > 0 && t.units.every((u) => u.atom.kind === 'ref' && result.sections?.get(u.atom.name) === table);
}

/**
 * A tape's motion: how far it has moved (tape-seconds) at real second x, when it has moved u, and how
 * fast it runs (1 on tempo). It runs at its clock's own time — a meter, a belt; none: real time.
 */
export function tapeMotion(result: CompileResult, clk: Clocking, tape: string) {
  const tc = result.cells.get(tape);
  const info = tc?.clock ? result.clocks.get(tc.clock) : undefined;
  const moving = tc?.clock && info ? clk.map(tc.clock) : null;
  const per = info ? info.perSecond : 1;
  const pos = (x: number) => (moving ? moving.stepAt(Math.max(0, x)) / per : x);
  const real = (u: number) => (u <= 0 ? 0 : moving ? moving.q(u * per) : u);
  const speed = (x: number) => Math.max(1e-3, (pos(x + 0.01) - pos(Math.max(0, x - 0.01))) / (x + 0.01 - Math.max(0, x - 0.01)));
  return { pos, real, speed, moving };
}
