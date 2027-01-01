/**
 * The chord a line plays, as whoever reads the line hears it (#1308): the notes of its step in force, wherever they are
 * written (spliced, turned, voiced), built on what the line's `on=` held as the step was struck (`each` on every note of
 * it), and led from the chord before (`lead`). A table read through (`over=`), a figure, `on=` and a chord held in a sum
 * all ask here, so a line means the same to each of them as it does played.
 *
 * A braid of plain stacks with none of that is read by `helix.ts`, by its numbers: the same notes, for less.
 */
import { clocking, EPS } from './clocking';
import { voicedTones, type StepEvent } from './flatten';
import { sectionTime } from './sectiontime';
import { semitones, type Resolved } from './helix';
import { leadTones } from './lead';
import type { Plan } from './realize';
import { chordsOn, ownNote, pitchOf, placeOf, type Series } from './series';

/** A note of a chord: the step that plays it, on which of the notes `on=` holds or a sum adds, and where it sounds (semitones). */
interface Tone {
  readonly e: StepEvent;
  readonly nth: number;
  readonly semis: number;
}

/** A line's step struck: which it is, counted from the line's start, when, and its notes in the order written. */
export interface Struck {
  readonly turn: number;
  readonly at: number;
  readonly tones: readonly Tone[];
}

/** A line laid out in its strikes, and what has been worked out of it: each step's notes by its turn. */
interface Strikes {
  readonly m: Series;
  readonly steps: readonly number[];
  readonly lasts: readonly number[];
  readonly struck: Map<number, Struck>;
}

/** How many of a line's chords are kept: a piece's harmony many times over; past it the oldest goes. */
const KEPT = 4096;
/** How many lines are kept laid out, one a section switches on again once for each time; past it the oldest goes. */
const KEPT_LINES = 256;

/** Where a line's written rests start: its silences in order, each cut as its rests are written (`~ ~` two, `~@2` one). */
function restSteps(p: Plan, line: string, m: Series): number[] {
  const rests: number[] = [];
  const read = (name: string, seen: readonly string[]): void => {
    for (const { atom: a, elongate, repeat } of p.result.cells.get(name)?.units ?? [])
      for (let i = 0; i < repeat; i++)
        if (a.kind === 'rest') rests.push(elongate);
        else if (a.kind === 'ref' && !seen.includes(a.name)) read(a.name, [...seen, a.name]);
  };
  read(line, [line]);
  if (!rests.length) return [];
  const out: number[] = [];
  let end = 0;
  for (const next of [...m.events.map((e) => ({ at: e.step, to: e.step + e.duration })), { at: m.period, to: m.period }].sort((a, b) => a.at - b.at)) {
    for (let t = end; t < next.at - EPS; t += rests.shift() ?? Infinity) out.push(t);
    end = Math.max(end, next.to);
  }
  return out;
}

const linesOf = new WeakMap<Plan, Map<string, Strikes>>();
/** A line laid out in its strikes, as the section that steps it, if one does, started it by `when`; and the second to read it at (#1321). */
function strikesOf(p: Plan, line: string, when: number, shift = 0): { s: Strikes; at: number } {
  const section = sectionTime(p.result, p.statics, line, when);
  let lines = linesOf.get(p);
  if (!lines) linesOf.set(p, (lines = new Map()));
  const key = `${line}|${shift}|${section?.base ?? ''}`;
  let s = lines.get(key);
  if (!s) {
    const own = p.seriesOf(line, null, shift);
    const m = section ? { ...own, section: undefined, base: section.base * own.rate } : own;
    // (its steps, a rest written in it one too, as a table's turn counts them: `over=&c[>>1]` before a rest is the chord still)
    const starts = m.events.length ? [...m.events.map((e) => e.step), ...restSteps(p, line, m)] : [];
    const steps = starts.sort((a, b) => a - b).filter((x, i, all) => i === 0 || x - all[i - 1]! >= EPS);
    const lasts = steps.map((x) => Math.max(0, ...m.events.filter((e) => Math.abs(e.step - x) < EPS).map((e) => e.duration)));
    if (lines.size >= KEPT_LINES) lines.delete(lines.keys().next().value!);
    lines.set(key, (s = { m, steps, lasts, struck: new Map() }));
  }
  return { s, at: section?.at ?? when };
}

/** The turn of a line's step in force at `at`, and whether the line rests there. */
function turnAt(p: Plan, { m, steps, lasts }: Strikes, at: number): { turn: number; rests: boolean } {
  if (!steps.length) return { turn: 0, rests: true };
  if (!m.clock) return { turn: 0, rests: false };
  const c = clocking(p.result, p.statics).map(m.clock).stepAt(Math.max(0, at)) * m.rate - (m.base ?? 0);
  if (!Number.isFinite(c)) return { turn: 0, rests: false };
  const lap = Math.floor((c + EPS) / m.period);
  const local = c - lap * m.period;
  let g = steps.length - 1;
  while (g >= 0 && steps[g]! > local + EPS) g--;
  // (before the lap's first strike: the last of the lap before, held or resting)
  const since = g < 0 ? local + m.period - steps.at(-1)! : local - steps[g]!;
  return { turn: lap * steps.length + g, rests: since >= lasts[g < 0 ? lasts.length - 1 : g]! - EPS };
}

/** The notes of a line's step at `turn`, before any leading: none where chance or its lap leaves it out. */
function written(p: Plan, { m, steps }: Strikes, turn: number): Struck {
  const lap = Math.floor(turn / steps.length);
  const step = steps[turn - lap * steps.length]!;
  const at = m.clock
    ? clocking(p.result, p.statics)
        .map(m.clock)
        .q(Math.max(0, (m.base ?? 0) + lap * m.period + step) / (m.rate || 1))
    : 0;
  const tones: Tone[] = [];
  for (const x of m.events) {
    if (Math.abs(x.step - step) >= EPS) continue;
    const e = m.drawn ? m.drawn(x, lap, m.base) : x;
    if (!e || !Number.isFinite(at)) continue;
    const k = chordsOn(p, e, at);
    for (let nth = 0; nth < k; nth++) {
      const semis = pitchOf(p, e, at, nth);
      if (!Number.isFinite(semis) || (e.words?.each && tones.some((t) => Math.abs(t.semis - semis) < 0.01))) continue;
      tones.push({ e, nth, semis });
    }
  }
  const { at: of, to } = placedLate(tones);
  of.forEach((i, j) => (tones[i] = { ...tones[i]!, semis: to[j]! }));
  return { turn, at, tones };
}

/** The tones of a strike whose chord a voicing places as it is struck (`StepEvent.voiced`): which they are, and where they go. */
export function placedLate(tones: readonly { readonly e: StepEvent; readonly semis: number }[]): { at: number[]; to: number[] } {
  const at = tones.flatMap((t, i) => (t.e.voiced ? [i] : []));
  return {
    at,
    to: at.length
      ? voicedTones(
          at.map((i) => tones[i]!.semis),
          tones[at[0]!]!.e.voiced!,
        )
      : [],
  };
}

/** A line's step at `turn` as it plays: led, where its words say so, from each step before it in turn. */
function struckAt(p: Plan, line: string, s: Strikes, turn: number): Struck {
  const c = p.result.cells.get(line)!;
  const keep = (x: Struck) => {
    if (s.struck.size >= KEPT) s.struck.delete(s.struck.keys().next().value!);
    s.struck.set(x.turn, x);
    return x;
  };
  const wordsOf = (x: Struck) => ({ lead: c.lead ?? x.tones[0]?.e.words?.lead });
  const chain: Struck[] = [];
  let before: Struck | undefined;
  // (back to the last step worked out, or the line's first; a step with no notes leads nowhere, and is passed over)
  for (let t = turn; t >= Math.min(turn, 0); t--) {
    before = s.struck.get(t);
    if (before?.tones.length || (before && t === turn)) break;
    before = undefined;
    const one = written(p, s, t);
    chain.push(one);
    if (one.tones.length && !wordsOf(one).lead) break;
  }
  for (const one of chain.reverse()) {
    const range = wordsOf(one).lead?.range;
    let led = one;
    if (wordsOf(one).lead && before?.tones.length && one.tones.length) {
      const as = one.tones.map((t) => t.semis);
      // (as it plays: within the range named, else an octave either side of the chord as written, #1243)
      const to = leadTones(
        as,
        before.tones.map((t) => t.semis),
        range ?? [Math.min(...as) - 12, Math.max(...as) + 12],
      );
      led = { ...one, tones: one.tones.map((t, i) => ({ ...t, semis: to[i]! })) };
    }
    keep(led);
    if (led.tones.length || led.turn === turn) before = led;
  }
  return before ?? { turn, at: 0, tones: [] };
}

/** The chord a line holds at `at`, `turns` chords on: the last struck where it rests (#1052), and whether it does. */
export function chordAt(p: Plan, line: string, at: number, turns = 0, shift = 0): Struck & { readonly rests: boolean } {
  const { s, at: when } = strikesOf(p, line, at, shift);
  const now = turnAt(p, s, when);
  let struck: Struck = { turn: now.turn, at: 0, tones: [] };
  // (a step left out, by chance or its lap, holds the chord before)
  for (let back = 0; s.steps.length && back <= s.steps.length && !struck.tones.length; back++) struck = struckAt(p, line, s, now.turn + turns - back);
  return { ...struck, rests: now.rests };
}

/** When a line's chords change over (from, to): each strike's second. */
export function strikesIn(p: Plan, line: string, from: number, to: number, shift = 0): number[] {
  const out: number[] = [];
  // (window by window where a section steps it: each starts it again, and it strikes nothing while the section is off)
  for (let t = from; ;) {
    const section = sectionTime(p.result, p.statics, line, t);
    const end = Math.min(to, section?.until ?? Infinity);
    const { s } = strikesOf(p, line, t, shift);
    if (!s.m.clock || !s.steps.length) return out;
    if (!section || section.on) {
      const tm = clocking(p.result, p.statics).map(s.m.clock);
      if (t > from + EPS) out.push(t);
      for (let turn = turnAt(p, s, t).turn + 1; ; turn++) {
        const lap = Math.floor(turn / s.steps.length);
        const at = tm.q(((s.m.base ?? 0) + lap * s.m.period + s.steps[turn - lap * s.steps.length]!) / s.m.rate);
        if (!(at < end - EPS)) break;
        if (at > t + EPS) out.push(at);
      }
    }
    if (end >= to - EPS || end <= t) return out;
    t = end;
  }
}

/** Entry x of the chord a line holds at `at` (`ChordEntry`): past its last tone the chord a lap up, below its first a lap down. */
export function chordEntry(p: Plan, line: string, at: number, x: number, turns: number, alter: number): Pick<Resolved, 'root' | 'position'> {
  const { tones, at: struck, turn } = chordAt(p, line, at, turns);
  if (!tones.length) return { root: line, position: NaN };
  const i = Math.floor(x);
  // (a turn past the braid's end is a lap up, as a table's is)
  const { s, at: when } = strikesOf(p, line, at);
  const n = s.steps.length;
  const now = turnAt(p, s, when).turn;
  const first = Math.floor(now / n) * n;
  const c = p.result.cells.get(line)!;
  const walked = Math.floor(i / tones.length);
  const lap =
    (c.bound === null ? walked : c.bound === 0 ? 0 : walked - Math.floor(walked / c.bound) * c.bound) +
    (now - first + turns >= 0 ? Math.max(0, Math.floor((turn - first) / n)) : Math.floor((turn - first) / n));
  const { e, nth, semis } = tones[c.bound === 0 ? 0 : i - walked * tones.length]!;
  const up = lap * (p.result.cells.get(e.table)?.cycle ?? 12) + alter;
  const own = ownNote(p, e, struck, nth);
  const plain = placeOf(p, e, struck, own);
  const r = placeOf(p, up ? { ...e, value: e.value + up, ...(e.via ? { via: { ...e.via, add: e.via.add + up } } : {}) } : e, struck, own);
  if (!plain || !r) return { root: line, position: NaN };
  // (led by octaves, or added to by a sum: as many semitones, in the grid's own steps)
  const step = semitones(p.result, r.root, 1) - semitones(p.result, r.root, 0);
  return { root: r.root, position: r.position + (semis - semitones(p.result, plain.root, plain.position)) / step };
}
