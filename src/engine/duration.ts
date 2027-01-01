/**
 * How long a piece is: if it ends (laps=), when; if it loops, its cycle — how long
 * until every layer (melodies, meters, what oscillates, what selects, what turns)
 * is back at its start together: the least common multiple of their periods. With
 * chance, the notes still differ every time round. Estimates, at the tempo as set.
 *
 * What oscillates counts where it moves on the piece's time: a modulation of a sound
 * (a pitch term on a line, a voice's moving parameter) whose clock is one a line plays
 * on, or a tap of the meter one does (`lpf=300..1200 * &sweep`, `&sweep step=1m …`). One
 * on a clock of its own, set in seconds or hertz (a vibrato, `pitch=&(ramp loop=5.5 …)`;
 * a tide of 19 s), is the sound's, not the form's: it doesn't set the piece's length (#376).
 */
import { lawIn, marksOf, streamClockOf } from './fills';
import { codeShifts, type CompileResult } from './program';
import type { FreeSpec } from './ast';
import { clocking, ownLength, selects, turnLap } from './clocking';
import { plan } from './realize';
import type { StepEvent } from './flatten';
import { isPlayed } from './helix';
import type { Series } from './series';

export interface PieceTime {
  /** It ends: after this many seconds (laps=). */
  readonly ends: number | null;
  /** It loops: every layer back together after this many seconds (Infinity: astronomically long). */
  readonly cycle: number | null;
  /** Chance plays a part: no two times round are the same. */
  readonly chance: boolean;
  /** The longest single layer's period, in seconds (null: nothing repeats). */
  readonly longest: number | null;
}

/** The span to move around in: the whole piece if it ends; its cycle, if that's half an hour at most; else its longest layer. */
export function mainLength(t: PieceTime): number | null {
  if (t.ends !== null) return t.ends;
  if (t.cycle !== null && Number.isFinite(t.cycle) && t.cycle <= 1800) return t.cycle;
  return t.longest;
}

/** x as a fraction n/d (continued fractions, d ≤ 10000). */
function fraction(x: number): [bigint, bigint] {
  let [h0, h1, k0, k1] = [0n, 1n, 1n, 0n];
  let v = x;
  for (let i = 0; i < 32; i++) {
    const a = BigInt(Math.floor(v));
    [h0, h1] = [h1, a * h1 + h0];
    [k0, k1] = [k1, a * k1 + k0];
    if (k1 > 10000n) return [h0, k0];
    const r = v - Math.floor(v);
    if (r < 1e-9 || Math.abs(Number(h1) / Number(k1) - x) < 1e-9 * Math.max(1, x)) break;
    v = 1 / r;
  }
  return [h1, k1];
}
const gcd = (a: bigint, b: bigint): bigint => (b === 0n ? a : gcd(b, a % b));

export function pieceTime(result: CompileResult, seen?: number[]): PieceTime {
  // a law's piece (law=fiveto12): exactly its cycle (a day), from its plugin-fragment (decision 085)
  const law = lawIn(result);
  if (law) {
    const day = law.cycle * law.stepSeconds;
    return { ends: day, cycle: day, chance: false, longest: day };
  }
  const statics = codeShifts(result);
  const p = plan(result, statics);
  const clk = clocking(result, statics);
  const secondsOf = (clock: string | null, steps: number) => {
    if (!clock) return null;
    const tm = clk.map(clock);
    // (a line's own swing keeps each pair of its steps: a part of one is its mean, decision 156)
    const pairs = result.clocks.get(clock)?.lean ? 2 : 1;
    const s = (tm.q(pairs * steps) - tm.q(0)) / pairs;
    return Number.isFinite(s) && s > 1e-6 ? s : null;
  };
  const periods: number[] = [];
  let chance = false;
  // (a clock and the meter it taps, or the driver a belt follows, are one time)
  const timeOf = (clock: string): string => {
    const info = result.clocks.get(clock);
    const under = info?.tap?.meter ?? info?.lean?.driver ?? info?.belt?.driver;
    return under && under !== clock ? timeOf(under) : clock;
  };
  const played = new Set(p.tracks.map((t) => timeOf(t.clock)));
  const onThePiece = (clock: string) => played.has(timeOf(clock));
  const thrown = (events: readonly StepEvent[]) => events.some((e) => e.chance !== undefined || e.options || e.chosen || e.ratchets?.some((r) => r.within?.picks.length));
  // (<a b>, x/n: its laps come round after as many as they alternate over)
  // (and a moving ratchet's content, as many times over as what it is in divides its laps)
  const round = (e: StepEvent) => [e.laps?.of ?? 1, ...(e.ratchets ?? []).map((r) => (r.within?.of ?? 1) * (r.lap ?? []).reduce((d, [, , div]) => d * div, 1))];
  const amounts = new Set<string>();
  const period = (m: Series): void => {
    const lap = secondsOf(m.clock, m.period / m.rate);
    const laps = m.events.flatMap(round).reduce((n, of) => Number((BigInt(n) * BigInt(of)) / gcd(BigInt(n), BigInt(of))), 1);
    if (lap) periods.push(lap * laps);
    if (thrown(m.events)) chance = true;
    for (const e of m.events) for (const n of [...(e.ratchets ?? []).map((r) => r.cell), ...(e.chanceReads ?? []).flatMap((c) => c.from)]) amounts.add(n);
    for (const t of m.sum?.terms ?? []) for (const f of [...t.factors, ...t.gates.map((g) => g.series)]) period(f);
  };
  for (const t of p.tracks) {
    period(t);
    for (const m of [...t.mods.filter((m) => m.clock && onThePiece(m.clock)), ...t.levels, ...t.selects.map((x) => x.series)]) period(m);
  }
  for (const params of p.voiceParams.values()) for (const prm of Object.values(params)) for (const m of prm.series) if (m.clock && onThePiece(m.clock)) period(m);
  // tables that turn (stride=, a restart): back where they began after length / gcd(length, stride) turns, or the restart
  // (only what something reads as a table turns, played too, #167: a selector steps, it doesn't)
  const read = new Set([...result.cells.values()].flatMap((c) => (c.over ? [c.over] : [])));
  // a line of chords read as it plays (its stacks spliced, led, built on another's notes: #1308) comes round as a line does (#1335)
  const lines = new Set([...read, ...[...result.cells.values()].flatMap((c) => (c.on ? [c.on] : []))].filter((n) => isPlayed(result, n)));
  // (and so do the amounts a step reads where it begins, `x*&r`, `chance=&p`)
  for (const n of [...lines, ...amounts]) period(p.seriesOf(n));
  for (const c of result.cells.values()) {
    if (!read.has(c.name) || lines.has(c.name) || !c.step || !c.clock || (c.loops && !c.held) || result.clocks.has(c.name) || !c.cycle) continue;
    const turn = secondsOf(c.clock, 1 / c.rate);
    if (!turn) continue;
    const stride = Math.max(1, Math.abs(Math.round(c.stride || 1)));
    // (where its turns wrap: one lap of its own number of steps, or its clock's restart — as shiftsAt turns it)
    const { per, laps } = turnLap(result, c);
    const wrap = Math.max(1, Math.round(laps * ownLength(result, c.name)));
    const turns = per ?? wrap / Number(gcd(BigInt(wrap), BigInt(stride)));
    periods.push(turn * turns);
  }
  seen?.push(...periods);
  // (the plan's end: laps=, or where a clock that runs down comes to rest)
  const ends = Number.isFinite(p.end) ? p.end : null;
  const longest = periods.length ? Math.max(...periods) : null;
  if (periods.length === 0) return { ends, cycle: null, chance, longest };
  // the least common multiple of the periods, as fractions: lcm(numerators) / gcd(denominators)
  let num = 1n;
  let den = 0n;
  for (const s of periods) {
    const [n, d] = fraction(s);
    if (n === 0n) continue;
    num = (num / gcd(num, n)) * n;
    den = den === 0n ? d : gcd(den, d);
  }
  const cycle = den === 0n ? null : num / den > 10n ** 18n ? Infinity : Number(num) / Number(den);
  return { ends, cycle, chance, longest };
}

/** A time on a clock face, as the transport shows it: m:ss, or h:mm:ss with `hours` (seconds rounded down). */
export function clockText(seconds: number, hours = false): string {
  const ss = String(Math.floor(seconds % 60)).padStart(2, '0');
  return hours ? `${Math.floor(seconds / 3600)}:${String(Math.floor((seconds % 3600) / 60)).padStart(2, '0')}:${ss}` : `${Math.floor(seconds / 60)}:${ss}`;
}

/** A duration in words: 0:13, 5:20, 3 h 12 min, 4 days, 2,300 years, 10^14 years. */
export function durationText(seconds: number): string {
  if (!Number.isFinite(seconds)) return 'longer than the universe has been around';
  const s = Math.round(seconds);
  if (s < 3600) return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`;
  const days = s / 86400;
  if (days < 365) return `${Math.round(days)} day${Math.round(days) === 1 ? '' : 's'}`;
  const years = days / 365.25;
  if (years < 1e6) return `${Math.round(years).toLocaleString('en')} years`;
  return `10^${Math.floor(Math.log10(years))} years`;
}

/**
 * The piece's sections, if an arrangement plays it (a selector: a cell reading a table of sections, `selects`):
 * where each begins (seconds, within one lap) and what it's called — from the selector's label,
 * split at ·, when the names match the sections; else numbered.
 */
export function sections(result: CompileResult): { at: number; label: string }[] | null {
  // a law's sections: its mark's laps (fiveto12's twelve blocks, each a mode and a moment of the day)
  const law = lawIn(result);
  if (law) return marksOf(law);
  const statics = codeShifts(result);
  const clk = clocking(result, statics);
  for (const c of result.cells.values()) {
    if (!selects(result, c.name) || !c.clock || !c.steps) continue;
    const tm = clk.map(c.clock);
    const t0 = tm.q(0);
    const names = (c.label ?? '')
      .split('·')
      .map((x) => x.trim().replace(/\{[^}]*\}/g, ''))
      .filter(Boolean);
    const out: { at: number; label: string }[] = [];
    for (let i = 0; i < c.steps; i++) out.push({ at: tm.q(i / c.rate) - t0, label: names.length === c.steps ? names[i] : String(i + 1) });
    return out;
  }
  return null;
}

/** The meter that drives the piece, and its free() tempo if it has one (the transport's tempo slider). */
export function mainTempo(result: CompileResult): { cell: string; free: FreeSpec } | null {
  const statics = codeShifts(result);
  const first = plan(result, statics).tracks[0];
  if (!first?.clock) return null;
  // the clock's own root: follow step drivers up to the meter that has a tempo
  // (a tap's clock, step=16n, is its meter's)
  for (let name: string | undefined = result.clocks.get(first.clock)?.cell ?? first.clock, guard = 0; name && guard < 8; guard++) {
    const c = result.cells.get(name);
    if (!c) break;
    const free = c.frees.find((f) => f.key === 'step');
    if (free) return { cell: name, free };
    name = c.step?.driver;
  }
  return null;
}

/** A piece anchored to the clock (anchor=11.55, hours.minutes): where the day stands in it at `now`, in seconds; null without an anchor. */
export function anchoredAt(result: CompileResult, now: Date): number | null {
  // (a clock's anchor: one left on a law is ignored there, with a warning, so it doesn't move the cursor either)
  // (an anchor= left on a law, its head or the old law= cell, is no clock's: #160, #792)
  const anchor = [...result.cells.values()].find((c) => typeof c.params.anchor === 'number' && c.params.law === undefined && streamClockOf(result.cells, c) === undefined)?.params
    .anchor as number | undefined;
  if (anchor === undefined) return null;
  const sec = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
  const at = Math.floor(anchor) * 3600 + Math.round((anchor % 1) * 100) * 60;
  return (((sec - at) % 86400) + 86400) % 86400;
}
