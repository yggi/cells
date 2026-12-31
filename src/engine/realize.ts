/**
 * From a compiled program + shifts to sound: the plan (every output's braid
 * flattened, once) and the notes that start in a window (`eventsBetween`).
 * Times are seconds at the code's rates; the transport scales them (tempo
 * control). Pitches become frequencies: a voice steps at its own rate ×
 * 2^(semitones/12). When clocks step is in `clocking.ts`, the braids as
 * numbers in `flatten.ts`, streams of values over a note in `series.ts`.
 */
import type { Pick } from './ast';
import { anchorSteps, pluginIn, textOf, unitOf, type PluginFragment } from './fills';
import { parse } from './parser';
import { compile } from './compiler';
import { adsrOf, balance, codeShifts, CV_LAPS, DEFAULT_ENV, type CompileResult, type MovedBy, type Output, type Shifts } from './program';
import { tableChain } from './helix';
import { clocking, EPS, heldFrom, playedCells, readAmountsBy, strikeRatio, tapeMotion, turnLap, varispeedOf } from './clocking';
import { ExpansionLimit, flatten, stepsOf, type MovingChance, type StepEvent } from './flatten';
import { cellId } from './ids';
import { refsOf, stepsPerSecond } from './readers';
import { LIVE_KNOBS, PARAMS, VOICE_PARAMS } from './attributes';
import { drawSeedOf } from './drawkey';
import { placedLate } from './chordline';
import { leadTones } from './lead';
import {
  chordsOn,
  chordSizeAt,
  heldAt,
  knobNumber,
  levelSeries,
  lockedPitch,
  modulation,
  paramAt,
  paramTracks,
  pointsOver,
  pitchOf,
  joined,
  product,
  total,
  type ParamTrack,
  type Point,
  type Series,
  type VoiceParam,
} from './series';

import { warpOf } from './physics';
import { tapShare } from './meter';
import { mod } from '../theory/modes';
import { SILENT } from './silence';
import { MAX_REPS } from './parser/scanner';

export { SILENT } from './silence';
/** A note's levels reach above silence somewhere. */
const heardLevel = (levels: readonly { readonly level: number }[]): boolean => levels.some((l) => Math.abs(l.level) >= SILENT);

export interface Played {
  /** Absolute start in seconds at the code's rates. */
  readonly at: number;
  /** Its start in the code's seconds when `at` is on another clock (`retime` keeps it): what a note's own chance is keyed on, so a live play and a render agree. */
  readonly code?: number;
  readonly dur: number;
  /** Voice cell that sounds it, and at what frequency (modulation at the start included). */
  readonly voice: string;
  readonly freq: number;
  /** Pitch changes while it sounds, from modulating terms: cents relative to the start (ramp: glide there). */
  readonly bends: readonly { readonly at: number; readonly cents: number; readonly ramp?: boolean }[];
  /** Level per channel [left, right], from the mixes. */
  readonly gains: readonly [number, number];
  /** Volume over the note: its level at the start, then each change (volume streams, a gate). */
  readonly levels: readonly { readonly at: number; readonly level: number; readonly ramp?: boolean }[];
  /** The instrument (a mix used like a voice) it plays through, if any. */
  readonly instrument?: string;
  /** Its voice's moving parameters over the note (lpf=200..3000 * &fenv …). */
  readonly params?: Readonly<Record<string, ParamTrack>>;
  /**
   * The instruments it plays through that carry sound parameters of their own (decision 067), the innermost first,
   * each with its moving parameters over the note: a module after its voice, in series after the voice's own chain.
   */
  readonly through?: readonly { readonly instrument: string; readonly params?: Readonly<Record<string, ParamTrack>> }[];
  /** The value that started it (a resonator reads it as where it's struck). */
  readonly value?: number;
  /** Its envelope (map=adsr, seconds), or absent for the voice's own. */
  readonly env?: { readonly attack: number; readonly decay: number; readonly sustain: number; readonly release: number };
  /** Heard nowhere: its gains are 0 on every card that is on (a sound card's, or a MIDI card's entry: decision 064). The voices leave it out. */
  readonly unheard?: true;
  /** A note of a line stepped by a stepless one (`Clock.held`, #1234): let go where a piece takes over, and struck there by the one taking over (`lastingAt`). */
  readonly lasting?: true;
  /** A note of a line that ties (#1244): where the same note sounds up to its start, it holds on, not struck again. */
  readonly ties?: true;
  /** The MIDI cards' entries it goes out on (those switched on): MIDI out sends it there and nowhere else. */
  readonly midi?: Output['midi'];
  /** The output it comes from (`Output.id`), when asked for (`eventsBetween(…, true)`): which mixes' wheels hear it (Cell studio's audio wiring). */
  readonly output?: string;
  /** With `output`: its gains beside its output's (its voice's `gain=`, a kit member's place, a moving `pan=`): what it reaches each mix of the output's at, times its level there. */
  readonly own?: readonly [number, number];
  /**
   * A drone's note (a voice alone, decision 028): held from where play starts until play stops or the piece ends, so it
   * isn't articulated (no gate shortened under it); `dur` is to the piece's end, to where the asker stops listening, or
   * HELD at most (then it is struck again).
   */
  readonly held?: true;
  /**
   * A glide's run (`glide=`, its voice's): the notes it is made of, each as it would sound alone (its start, length,
   * frequency and its own bends), and the slide's time. The run plays as one note; MIDI out sends its notes, each
   * overlapping the next by the slide (#334: a synth hears a legato run, and Convert to cells reads it back).
   */
  readonly legato?: { readonly glide: number; readonly notes: readonly RunNote[] };
}

/** A note of a glide's run, as it would sound alone (`Played.legato`). */
interface RunNote {
  readonly at: number;
  readonly dur: number;
  readonly freq: number;
  readonly bends: Played['bends'];
  /** How long the slide into it takes, where a moving glide= says so. */
  readonly glide?: number;
}

/** How long a drone's note is held at a time, at most (s): ten minutes, then it is struck again. What moves in it (a vibrato, a level, a moving parameter) is worked out a note at a time, so this bounds that work. */
export const HELD = 600;

/** Where a run of windows began and where its listener stops: a drone's note starts at `begins` (0, the piece's start, by default) and is held to `until` at most. */
export interface Held {
  readonly begins?: number;
  readonly until?: number;
}

/** A drone: a voice alone, its own pitch held (its own pitch= and the levels in its product move it). */
interface DroneTrack {
  readonly output: Output;
  readonly mods: readonly Series[];
  readonly levels: readonly Series[];
}

interface PlanTrack extends Series {
  readonly output: Output;
  readonly clock: string;
  readonly mods: readonly Series[];
  /** A kit read held under the term that starts notes: its number picks the member (decision 029). */
  readonly picker?: Series;
  /** Volume streams (map=amp). */
  readonly levels: readonly Series[];
  /** The selectors it plays through, with the entry that picks it (and how many entries they read). */
  readonly selects: readonly { readonly series: Series; readonly entry: number; readonly entries: number }[];
  /** When it stops, in seconds (laps= on a cell that drives it); Infinity if it loops. */
  readonly end: number;
  /**
   * Its line's `legato=` (#94): the share of its written length (its steps) each note sounds, its end then placed by the
   * time map as its onset is (#120), a number (1: as written), or cells read at the note's onset (their product, scaled by
   * a range when one is written).
   */
  readonly share: number | (VoiceParam & { readonly own: number });
  /**
   * Its line's `pan=` (#739, as `legato=` is a line's): where the notes it plays sit, read at each onset, a balance after
   * its voice's own; null where the line writes none, or is the voice itself (a voice alone: its pan= is its voice's).
   */
  readonly place: number | VoiceParam | null;
}

/** A series of nothing: what an unknown cell reads as (silence, level 0). */
const NO_SERIES: Series = { sign: 1, lin: false, db: false, clock: null, rate: 0, period: 1, events: [] };

/** The static part of playback (braids flattened); pitches are resolved per moment. */
export interface Plan {
  readonly result: CompileResult;
  readonly statics: Shifts;
  readonly muted: ReadonlySet<string>;
  readonly tracks: readonly PlanTrack[];
  /** Drones (decision 028): voices alone, each one held note; they don't end the piece or give it a length. */
  readonly drones: readonly DroneTrack[];
  readonly played: ReadonlySet<string>;
  /** Each voice's moving parameters: their cells as series (an envelope among them, apart). */
  readonly voiceParams: ReadonlyMap<string, Readonly<Record<string, VoiceParam>>>;
  /** Each envelope's moving slots (`attack=.3..0.01 * &style[bite]`, #411): read at each note's start (`envelopeAt`). */
  readonly envParams: ReadonlyMap<string, Readonly<Record<string, VoiceParam>>>;
  /** When the piece ends, in seconds: the last track's end — Infinity if anything loops (or nothing plays). */
  readonly end: number;
  /** A cell's values as a series, read as a moving parameter reads it (`levelSeries`): `styleAt` reads a style's axes so. */
  readonly seriesOf: (cell: string, pick?: Pick | null, shift?: number) => Series;
  /** A number moved by cells, its cells as series: what `paramAt` reads, wherever the number is (decision 151). */
  readonly movingOf: (moved: MovedBy) => VoiceParam;
  /**
   * The harmonies struck anew at a second of the piece (#1222): a live host's line loaded with other notes (the keys held,
   * `withHeldNotes`), where the text alone can't say when. A figure over one counts its steps from there, so a chord
   * struck starts it again from its first note, as a score's chord does. Set by the player at a load (`struckAnew`).
   */
  readonly struck?: ReadonlyMap<string, number>;
  /**
   * The chord sounding where a live host's load took over, by output (#1243): its notes in semitones (MIDI's numbers),
   * and the second of this piece it took over at. A line under `lead` leads the step under way there from it, as it
   * leads any step from the one before. Set by the player at a load.
   */
  readonly led?: ReadonlyMap<string, { readonly at: number; readonly notes: readonly number[] }>;
  /**
   * A moving amount (decision 143, point 3): the value a stepped cell sounds at a second, null where it rests (a rest sets
   * nothing there). Read where a step begins by the steps whose ratchet or chance it gives (`x*&r`, `x?&p`, `chance=&p`).
   */
  readonly amountAt?: (cell: string, at: number) => number | null;
}

/** A moving amount's cells read where one step begins (`Plan.amountAt` at that second): null where a cell rests. */
type Read = (cell: string) => number | null;

/** A chance read from stepped cells (decision 143): the first that sounds at the step, from 0 to 1, else the line's chance=. */
function movingChance(c: MovingChance, read: Read | undefined): number {
  for (const name of c.from) {
    const v = read?.(name);
    if (v !== null && v !== undefined && Number.isFinite(v)) return Math.min(1, Math.max(0, v));
  }
  return c.otherwise;
}

/** A ratchet's count read from a stepped cell (decision 143): a whole count from 1, as `x*n` takes; a rest reads 1, the step as written. */
function ratchetCount(v: number | null): number {
  return v === null || !Number.isFinite(v) ? 1 : Math.min(MAX_REPS, Math.max(1, Math.round(v)));
}

/**
 * A step in the ratchets a stepped cell counts (`x*&r`, decision 143), as copies: each ratchet, outermost first, read where
 * its frame begins (`at(step, length)`, the second a step of the line falls on), copies its steps that many times within the
 * frame, as `x*n` would with that n. A step in none is itself. `s` is where it stands in the line, `e.step` in its lap.
 */
function ratcheted(e: StepEvent, s: number, at: (step: number, length: number) => number, read: (cell: string, at: number) => number | null): { s: number; e: StepEvent }[] {
  const [r, ...inner] = e.ratchets ?? [];
  if (!r) return [{ s, e }];
  const frame = e.duration / r.share;
  const start = s - r.offset * frame;
  const n = ratchetCount(read(r.cell, at(start, frame)));
  const out: { s: number; e: StepEvent }[] = [];
  for (let j = 0; j < n; j++) {
    const moved = start + ((j + r.offset) * frame) / n - s;
    const { ratchets: _all, ...rest } = e;
    const copy: StepEvent = { ...rest, step: e.step + moved, duration: e.duration / n, ...(inner.length ? { ratchets: inner } : {}) };
    out.push(...ratcheted(copy, s + moved, at, read));
  }
  return out;
}

/**
 * The plan with `cells` struck anew at `at`, a second of the piece (#1222), beside those it says already: for a host that
 * plans windows itself (a live MIDI out) and loads the keys held as a line, as the player does at each load.
 */
export function struckAnew(p: Plan, cells: Iterable<string>, at: number): Plan {
  const struck = new Map(p.struck ?? []);
  for (const c of cells) struck.set(c, at);
  return { ...p, struck };
}

/**
 * When an output stops: laps= on its cell, the chain of cells that step it, its
 * clock, or a selector it plays through — the earliest of those. Infinity: it loops.
 */
export function endOf(result: CompileResult, statics: Shifts, o: Output): number {
  const clk = clocking(result, statics);
  const seen = new Set<string>();
  const ends: number[] = [];
  const visit = (name: string | null | undefined) => {
    for (let guard = 0; name && !seen.has(name) && guard < 32; guard++) {
      seen.add(name);
      const c = result.cells.get(name);
      if (!c) return;
      if (c.laps && c.clock) ends.push(clk.map(c.clock).q((c.laps * Math.max(1, stepsOf(result, name, null))) / c.rate));
      if (c.clock && c.clock !== name) visit(c.clock);
      name = c.step?.driver;
    }
  };
  visit(o.cell);
  for (const x of o.select) visit(x.cell);
  visit(o.endsWith);
  return ends.length ? Math.min(...ends) : Infinity;
}

/** Where a drone stops (decision 028): where the rest of the piece ends (laps=), or never — a drone alone doesn't end it. */
export function droneEnd(result: CompileResult, statics: Shifts): number {
  const ends = result.outputs.filter((o) => !o.drone).map((o) => endOf(result, statics, o));
  return ends.length ? Math.max(...ends) : Infinity;
}

/** A number in [0, 1) from a text: the same text, the same number (cyrb53). */
export function chanceOf(text: string): number {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return ((h2 >>> 0) * 2 ** 21 + (h1 >>> 11)) / 2 ** 53;
}

/**
 * Chance, thrown: is this step dropped this time round (x?p: it sounds if the throw is under 1 − p), and which does it
 * choose ([a|b|c])? Reproducible — the same seed, cell (its content, not its name: `drawkey.ts`, #481), lap and
 * step always throw the same — and different each lap. Not the voice (decision 031): a pattern
 * moved onto another voice or a kit keeps its dice. A chord's notes share their
 * step, so they sound or rest together.
 */
function thrown(result: CompileResult, t: PlanTrack, e: StepEvent, lap: number, read?: Read): StepEvent | null {
  return thrownIn(result, t.output.cell, e, lap, read);
}

/**
 * A step of a cell's, thrown on a lap (`thrown`), keyed on that cell: a melody's on the track's, a level's on its own; on
 * a helix (`helix=span`, decision 113), its value span higher for each lap of the braid before it, counted from where its
 * clock last came round (`%n`: the braid's laps within the restart).
 */
function thrownIn(result: CompileResult, cell: string, e: StepEvent, lap: number, read?: Read): StepEvent | null {
  const d = drawnIn(result, cell, e, lap, read);
  const span = result.cells.get(cell)?.helix;
  if (!d || !span) return d;
  const c = result.cells.get(cell)!;
  const braid = Math.max(1, stepsOf(result, cell, null));
  const k = turnLap(result, c).per ? Math.floor((e.step + EPS) / braid) : lap;
  return k ? { ...d, value: d.value + span * k } : d;
}

/** A step drawn on its lap: `<a b>`, `x?`, `[a|b]` (decision 031), null where it doesn't play; `read`, its moving chance's cells at the step. */
function drawnIn(result: CompileResult, cell: string, e: StepEvent, lap: number, read?: Read): StepEvent | null {
  // <a b>, x/n: not its lap
  if (e.laps && mod(lap, e.laps.of) !== e.laps.is) return null;
  if (e.chance === undefined && !e.options && !e.chosen) return e;
  // (keyed on what the cell plays, not its name or its spelling: a text renamed or respelled draws as it did, #481)
  const seed = drawSeedOf(result)(cell);
  // [a b|c]: each choice it is in drawn once a lap of its own frame (keyed where that lap begins), as [a|b|c] is; its id
  // is where it stands in the braid, the flattened cell's name before it left out
  for (const c of e.chosen ?? []) if (Math.floor(chanceOf(`${seed}|${lap + c.lap}|${c.at.toFixed(6)}|${c.id.replace(/^[^:/]*:/, '')}|picks`) * c.of) !== c.is) return null;
  if (e.chance === undefined && !e.options) return e;
  const key = `${seed}|${lap}|${e.step.toFixed(6)}`;
  // (x?&p, chance=&p: read where the step begins, each a chance of its own beside those written, decision 143)
  const odds = e.chanceReads ? [...(e.chance ? [e.chance] : []), ...e.chanceReads.map((c) => movingChance(c, read))] : null;
  const chance = !odds ? e.chance : odds.length === 1 ? odds[0]! : 1 - odds.reduce((keep, c) => keep * (1 - c), 1);
  if (chance !== undefined && chanceOf(`${key}|sounds`) >= 1 - chance) return null;
  if (!e.options) return e;
  const o = e.options[Math.floor(chanceOf(`${key}|picks`) * e.options.length)];
  return { ...e, value: o.value, alter: o.alter };
}

/**
 * What switching a part on does to its time (decision 032): the policy its section's line states, else its selector's; with
 * several selectors on one track, the first that names one other than restart. A performer a band's selector switches runs
 * on unless one says (`free`: decision 061), as a player who sits out comes back in time; a section's own default
 * (restart) wins over a band's.
 */
function restartOf(result: CompileResult, select: Output['select']): 'restart' | 'resume' | 'free' {
  // (restart, said on a selector or its part, or a section's own default: a band's free gives way to it)
  let restart = false;
  for (const x of select) {
    const word = result.cells.get(x.part)?.params.restart ?? result.cells.get(x.cell)?.params.restart;
    if (word === 'resume' || word === 'free') return word;
    if (word === 'restart' || !x.performer) restart = true;
  }
  return restart ? 'restart' : 'free';
}

/** The entries a selector picks right now. */
export function picksNow(result: CompileResult, statics: Shifts, name: string, seconds: number): Set<number> {
  const c = result.cells.get(name);
  const entries = result.cells.get(c?.over ?? '')?.units.length ?? 0;
  if (!c?.clock || entries === 0) return new Set();
  const period = Math.max(1, stepsOf(result, name, null));
  const local = mod(clocking(result, statics).map(c.clock).stepAt(seconds) * c.rate, period);
  const out = new Set<number>();
  for (const e of flatten(result, name, statics, null)) if (local >= e.step - EPS && local < e.step + e.duration - EPS) out.add(mod(Math.round(e.value + e.alter), entries));
  return out;
}

/**
 * When a selector picks an entry, in [from, to): its windows, in seconds. Switching a
 * section restarts: each window is where the picked part starts again.
 */
function windowsOf(p: Plan, sel: PlanTrack['selects'][number], from: number, to: number): { a: number; b: number }[] {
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

export const chainMuted = (result: CompileResult, table: string, muted: ReadonlySet<string>) => tableChain(result, table).some((c) => muted.has(cellId(c)));

/** Is anything in a cell's chain of step= drivers switched off (&t steps by &swing, &swing by &bar …)? */
const driverMuted = (result: CompileResult, name: string, muted: ReadonlySet<string>) => {
  let c = result.cells.get(name);
  for (let guard = 0; c?.step && guard < 32; guard++) {
    if (muted.has(cellId(c.step.driver))) return true;
    c = result.cells.get(c.step.driver);
  }
  return false;
};

/** A voice's own gain (`gain=` on a voice: a number, 1 by default, signed: a negative one inverts its phase), times every gain it is played at. */
function voiceGain(result: CompileResult, voice: string): number {
  const c = result.cells.get(voice);
  const l = c?.voice ? c.params.gain : undefined;
  return typeof l === 'number' && Number.isFinite(l) ? l : 1;
}

/** A voice's gain= moved by cells, over a note [at, at + dur): a level as any in its product; none where it is a number. Its own, 1, where a cell rests. */
function gainOver(p: Plan, voice: string, at: number, dur: number): Point[][] {
  const moved = p.voiceParams.get(voice)?.gain;
  return moved ? [pointsOver(p, moved, at, at + dur).map((x) => (Number.isNaN(x.value) ? { ...x, value: 1 } : x))] : [];
}

/** How long a voice slides into a tied note starting at `at` (`glide=`), seconds; and whether it ever does. One given as a time is read where the run starts (`run`), which places it. */
function glideAt(p: Plan, voice: string, at: number, run = at): number {
  const moved = p.voiceParams.get(voice)?.glide;
  return moved ? paramAt(p, moved, moved.length ? run : at, true) || 0 : (p.result.cells.get(voice)?.glide ?? 0);
}
const canGlide = (p: Plan, voice: string): boolean => !!p.voiceParams.get(voice)?.glide || (p.result.cells.get(voice)?.glide ?? 0) > 0;

/**
 * Where a moving pan= stands at a note's start (#696, decision 085 §5): the balance of the voice's and of each instrument's
 * it plays through, read there and held for the note, as a fixed pan= is (that one is in the output's gains already);
 * [1, 1] when none moves.
 */
function movingPan(p: Plan, voices: readonly string[], at: number): [number, number] {
  let [l, r] = [1, 1];
  for (const v of voices) {
    const prm = p.voiceParams.get(v)?.pan;
    if (!prm) continue;
    // (a rest in a line moving it sets nothing: the voice in the middle, as with no pan=, decision 143, #1252)
    const share = paramAt(p, prm, at, true);
    if (Number.isNaN(share)) continue;
    const [a, b] = balance(share);
    [l, r] = [l * a, r * b];
  }
  return [l, r];
}

/** An output's level per channel, leaving out mixes (or sound cards) that are switched off. */
export function liveGains(o: Output, muted: ReadonlySet<string>): [number, number] {
  // a send (a mix played only into a resonator or a tape): its own gain, unless its mix is off
  // (a MIDI card it is also on takes nothing away from what it feeds)
  if (o.silent) return o.via.some((m) => muted.has(cellId(m)) && !o.midi?.some((d) => d.card === m)) ? [0, 0] : [o.gains[0], o.gains[1]];
  return partsGains(o.parts, muted);
}

/**
 * An output's level as heard (decision 064): on a sound card, its gains there (`liveGains`); on MIDI cards alone, the
 * loudest of its entries' gains there, in the middle (a MIDI card is heard as well as sent). A send is heard only in what
 * it feeds.
 */
export function heardGains(o: Output, muted: ReadonlySet<string>): [number, number] {
  const g = liveGains(o, muted);
  if (o.silent || audible(g)) return g;
  const gain = liveMidi(o, muted).reduce((m, d) => (Math.abs(d.gain) > Math.abs(m) ? d.gain : m), 0);
  return [gain, gain];
}

/** What a read head's return or a resonator ringing alone in a mix reaches the sound card at, with what is switched off. */
export function returnGains(x: { readonly parts: Output['parts']; readonly through: Output['through'] }, muted: ReadonlySet<string>): [number, number] {
  return x.through.some((t) => muted.has(cellId(t))) ? [0, 0] : partsGains(x.parts, muted);
}

/** Gains summed over the mixes and sound cards they go through that are on (an output's, a read head's return, a resonator ringing in a mix). */
function partsGains(parts: Output['parts'], muted: ReadonlySet<string>): [number, number] {
  const g: [number, number] = [0, 0];
  for (const p of parts)
    if (!muted.has(cellId(p.mix)) && !muted.has(cellId(p.sink))) {
      g[0] += p.gains[0];
      g[1] += p.gains[1];
    }
  return g;
}

/** Does a pair of channel gains sound? Any but 0 does: a negative one is an inverted voice (gains of opposite signs cancel). */
const audible = (g: readonly [number, number]): boolean => g[0] !== 0 || g[1] !== 0;

/** Is it heard: on, and reaching a card (a sound card, or a MIDI card: decision 064) through what is on (a send: into what it feeds)? */
export function outputSounds(result: CompileResult, o: Output, muted: ReadonlySet<string>): boolean {
  if (!outputOn(result, o, muted)) return false;
  return audible(heardGains(o, muted)) || outputRead(o, muted);
}

/** Does it play in a mix read by name (a tape's, a resonator's, a compressor's key), whatever the cards play it at? */
const outputRead = (o: Output, muted: ReadonlySet<string>): boolean => !!o.mixes?.some((m) => m.read && audible(m.gains) && !muted.has(cellId(m.mix)));

/** Does it play at all: heard (`outputSounds`), or sent on a MIDI card that is on (`outputSent`)? What the plan plays. */
export function outputPlays(result: CompileResult, o: Output, muted: ReadonlySet<string>): boolean {
  if (!outputOn(result, o, muted)) return false;
  const g = liveGains(o, muted);
  return audible(g) || outputRead(o, muted) || outputSent(o, muted);
}

/** Its MIDI cards' entries that are on (the card, and a mix named as the entry); none: it isn't sent. */
function liveMidi(o: Output, muted: ReadonlySet<string>): NonNullable<Output['midi']> {
  return (o.midi ?? []).filter((m) => !muted.has(cellId(m.card)) && !(m.mix && muted.has(cellId(m.mix))));
}
const outputSent = (o: Output, muted: ReadonlySet<string>) => liveMidi(o, muted).length > 0;

/** Its notes can play: nothing they need (its cells, clocks, instruments, envelope, selectors) is switched off. */
function outputOn(result: CompileResult, o: Output, muted: ReadonlySet<string>): boolean {
  if (muted.has(cellId(o.voice)) || muted.has(cellId(o.cell))) return false;
  // (a drone: nothing steps it, so no clock to need)
  if (o.drone) return !o.through.some((t) => muted.has(cellId(t))) && !(o.envelopeCell && muted.has(cellId(o.envelopeCell)));
  const c = result.cells.get(o.cell);
  if (!c?.clock || chainMuted(result, c.clock, muted) || driverMuted(result, o.cell, muted)) return false;
  // the instruments it plays through (and its envelope) must be on, and it has to reach a sound card through a mix that's on
  if (o.through.some((t) => muted.has(cellId(t))) || (o.envelopeCell && muted.has(cellId(o.envelopeCell)))) return false;
  // a selector, its table or the part switched off: silent
  if (o.select.some((x) => muted.has(cellId(x.cell)) || muted.has(cellId(x.part)) || muted.has(cellId(result.cells.get(x.cell)!.over!)))) return false;
  // … or the score it reads (what its steps are spliced from)
  if (o.select.some((x) => [...result.cells.get(x.cell)!.children.keys()].some((c) => muted.has(cellId(c))))) return false;
  return true;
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

/** What to play. A program with errors plays nothing: it may name cells it doesn't have. */
export function plan(result: CompileResult, statics: Shifts, muted: ReadonlySet<string> = new Set()): Plan {
  if (!result.ok)
    return {
      result,
      statics,
      muted,
      tracks: [],
      drones: [],
      played: new Set(),
      voiceParams: new Map(),
      envParams: new Map(),
      end: Infinity,
      seriesOf: () => NO_SERIES,
      movingOf: () => ({ range: null, series: [], env: null }),
    };
  const tracks: PlanTrack[] = [];
  const drones: DroneTrack[] = [];
  const voiceParams = new Map<string, Record<string, VoiceParam>>();
  // (where a line strikes, in the steps of a line that comes round on them, and its lap so counted: decision 121)
  const strikesOf = (name: string, line: NonNullable<ReturnType<typeof result.cells.get>>): { at: number[]; lap: number } | null => {
    const c = result.cells.get(name);
    const ratio = c ? strikeRatio(result.clocks, line, c) : null;
    if (!c || ratio === null) return null;
    const own = flatten(result, name, statics, null, (n) => muted.has(cellId(n)));
    const p = Math.max(1, stepsOf(result, name, null));
    const its = turnLap(result, c).per;
    const laid = its ? comeRound(own, p, its) : { period: p, events: own };
    const at = [...new Set(laid.events.map((e) => Math.round(e.step * ratio * 1e9) / 1e9))].sort((a, b) => a - b);
    return { at, lap: laid.period * ratio };
  };
  const series = (cell: string, pick: Pick | null, shift: number, sign: 1 | -1, climbs = true): Series => {
    const m = result.cells.get(cell)!;
    if (m.map?.kind === 'adsr') return { ...NO_SERIES, env: adsrOf(m)! };
    // (a sum of values, decision 079: its terms' series, read as their weighted sum by levelSeries)
    if (m.sum)
      return {
        sign,
        lin: false,
        db: false,
        clock: null,
        rate: 0,
        period: 1,
        events: [],
        sum: {
          terms: m.sum.terms.map((t) => ({
            factors: t.factors.map((f) => series(f.cell, f.pick ?? null, f.shift, 1, false)),
            weight: t.weight,
            gates: (t.gates ?? []).map((g) => ({ series: series(g.cell, null, g.shift, 1, false), op: g.op, edge: g.edge })),
          })),
          constant: m.sum.constant,
        },
      };
    const events = muted.has(cellId(cell))
      ? []
      : flatten(result, cell, statics, pick, (n) => muted.has(cellId(n)), shift, undefined, climbs).filter((e) => !chainMuted(result, e.table, muted));
    // (its steps drawn on each lap as a melody's are, where any is left to a lap, to chance or to a choice; a moving
    // chance read where its step begins, decision 143)
    const readAt = (e: StepEvent, lap: number): Read | undefined => {
      if (!e.chanceReads || !m.clock) return undefined;
      const at = clocking(result, statics)
        .map(m.clock)
        .q((lap * laid.period + e.step) / (m.rate || 1));
      return (name) => amountAt(name, at);
    };
    const drawn =
      m.helix || events.some((e) => e.laps || e.chance !== undefined || e.options || e.chosen)
        ? (e: StepEvent, lap: number) => thrownIn(result, cell, e, lap, readAt(e, lap))
        : undefined;
    const db = m.map?.kind === 'db';
    const period = Math.max(1, stepsOf(result, cell, pick));
    // (the sums of values its steps splice, each read while its step lasts: decision 097)
    const readNames = [...new Set(events.flatMap((e) => (e.reads ? [e.reads] : [])))];
    // (a tapped line with a restart comes round with its tap, every n bars, #116: decision 040)
    const lap = m.restartOn ? null : turnLap(result, m).per;
    // (or where another line strikes, %&chords: decision 121)
    const struck = m.restartOn ? strikesOf(m.restartOn, m) : null;
    const laid = struck ? strikeRound(events, period, struck.at, struck.lap) : lap ? comeRound(events, period, lap) : { period, events };
    return {
      sign,
      lin: m.map?.kind === 'lin',
      ...(m.rampEdge && m.map?.kind === 'lin' ? { edge: true } : {}),
      db,
      clock: m.clock,
      rate: m.rate,
      ...laid,
      ...(drawn ? { drawn } : {}),
      ...(readNames.length ? { reads: new Map(readNames.map((n) => [n, series(n, null, 0, 1)])) } : {}),
    };
  };
  // (a pitch term inside its output's scale locks says how deep, #1246)
  const deep = (m: Series, depth: number | undefined): Series => (depth ? { ...m, depth } : m);
  // (a pitch term whose words place its chords, held under the term that starts notes, #1308; a part picked out of it is notes)
  const worded = (m: Series, t: { readonly cell: string; readonly pick: Pick | null; readonly shift: number }): Series =>
    !t.pick && !m.lin && m.events.some((e) => e.words?.lead || e.words?.each || e.plus) ? { ...m, words: { line: t.cell, shift: t.shift } } : m;
  // a moving amount (decision 143): a stepped cell's value at a second, null where it rests; each cell's series once
  const amountSeries = new Map<string, VoiceParam>();
  const amountAt = (name: string, at: number): number | null => {
    if (!result.cells.has(name)) return null;
    let m = amountSeries.get(name);
    if (!m) amountSeries.set(name, (m = movingOf({ range: null, factors: [name] })));
    const v = paramAt(out, m, at, true);
    return Number.isNaN(v) ? null : v;
  };
  // (a CV turning faster than CV_LAPS laps a second is read turning at that: #427, the compiler's warning says so)
  const capped = (m: Series, cell: string): Series => {
    const laps = (stepsPerSecond(result, cell) ?? 0) / m.period;
    return laps > CV_LAPS ? { ...m, rate: (m.rate * CV_LAPS) / laps } : m;
  };
  // (every number moved by cells is read by this, whoever reads it, decision 151; under a range a sum is a share, 0 to 1)
  const movingOf = ({ range, factors, length }: MovedBy, signed = false): VoiceParam => {
    if (length) return { range, series: [], env: null, length };
    const env = factors.map((f) => result.cells.get(f)).find((c) => c?.map?.kind === 'adsr');
    return {
      range,
      ...(signed ? { signed: true as const } : {}),
      series: factors
        .filter((f) => f !== env?.name)
        .map((f) => {
          const m = capped(series(f, null, 0, 1), f);
          return range && m.sum ? { ...m, sum: { ...m.sum, share: true as const } } : m;
        }),
      env: env ? adsrOf(env) : null,
    };
  };
  // the envelopes' moving slots (attack=.3..0.01 * &style[bite], #411): their cells, as series, read at each note's start
  const envParams = new Map<string, Record<string, VoiceParam>>();
  for (const c of result.cells.values()) {
    if (c.map?.kind !== 'adsr' || !Object.keys(c.paramCells).length) continue;
    try {
      envParams.set(c.name, Object.fromEntries(Object.entries(c.paramCells).map(([k, pc]) => [k, movingOf(pc)])));
    } catch (e) {
      if (!(e instanceof ExpansionLimit)) throw e;
    }
  }
  // the voices' moving parameters (lpf=200..3000 * &fenv …): their cells, as series; and the instruments' they play through
  const readParams = (voices: readonly string[]) => {
    for (const voice of voices) {
      if (voiceParams.has(voice)) continue;
      const vc = result.cells.get(voice);
      const out: Record<string, VoiceParam> = {};
      for (const [key, pc] of Object.entries(vc?.paramCells ?? {})) {
        const factors = pc.factors.filter((f) => result.cells.get(f)?.map?.kind !== 'adsr');
        // (a knob written 0 on a parameter a renderer moves: its notes carry their track at 1 beside, #1096)
        const turnable = !!pc.range && LIVE_KNOBS.has(key);
        const zero = turnable ? factors.flatMap((f, i) => (knobNumber(result, f) === 0 ? [i] : [])) : [];
        out[key] = {
          ...movingOf(pc, !!PARAMS[key]?.signed),
          ...(zero.length ? { zero } : {}),
        };
      }
      voiceParams.set(voice, out);
    }
  };
  for (const r of result.rings) readParams([r.cell, ...r.through]);
  for (const o of result.outputs) {
    if (!outputPlays(result, o, muted)) continue;
    const c = result.cells.get(o.cell)!;
    try {
      readParams([...(o.kit ? refsOf(result.cells.get(o.voice)) : [o.voice]), ...o.through]);
      if (o.drone) {
        drones.push({
          output: o,
          mods: o.mods.map((t) => deep(series(t.cell, t.pick, t.shift, t.sign), t.depth)).filter((m) => m.events.length > 0 || m.sum),
          levels: o.levels.map((t) => series(t.cell, t.pick, t.shift, t.sign, false)),
        });
        continue;
      }
      const main = series(o.cell, o.pick, o.shift, o.sign);
      const mods = o.mods
        .filter((t) => !t.picks)
        .map((t) => worded(deep(series(t.cell, t.pick, t.shift, t.sign), t.depth), t))
        .filter((m) => m.events.length > 0 || m.sum);
      const picks = o.mods.find((t) => t.picks);
      const picker = picks ? series(picks.cell, picks.pick, picks.shift, 1) : undefined;
      const levels = o.levels.map((t) => series(t.cell, t.pick, t.shift, t.sign, false));
      const selects = o.select.map((x) => ({
        series: series(x.cell, null, 0, 1),
        entry: x.entry,
        entries: result.cells.get(result.cells.get(x.cell)!.over!)!.units.length,
      }));
      const lc = c.paramCells.legato;
      // (none of its own: a tap's meter's, for its level, #94)
      const tapped = c.step?.tap ? result.cells.get(c.step.driver)?.meter : null;
      const ratio = c.step?.chain.reduce((r, x) => (x.op === '×' ? r * x.n : r / x.n), 1) ?? 1;
      // (its own share, where a cell moving it rests: a tap's meter's, else whole, decision 143, #1252)
      const own = tapped ? tapShare(tapped, c.step!.tap!, ratio) : 1;
      const share = lc ? { ...movingOf(lc), own } : typeof c.params.legato === 'number' ? c.params.legato : own;
      // (the line's own pan=, #739: none where the line is its voice, whose pan= is in the output's gains)
      const pc = o.cell !== o.voice ? c.paramCells.pan : undefined;
      const place = pc ? movingOf(pc) : o.cell !== o.voice && typeof c.params.pan === 'number' ? c.params.pan : null;
      if (main.events.length)
        tracks.push({ ...main, output: o, clock: c.clock!, mods, ...(picker ? { picker } : {}), levels, selects, end: endOf(result, statics, o), share, place });
    } catch (e) {
      if (!(e instanceof ExpansionLimit)) throw e;
    }
  }
  const ends = tracks.map((t) => t.end);
  // a clock that runs down (wind=) ends the piece where it comes to rest
  let stops = -Infinity;
  for (const c of result.clocks.values()) {
    const at = warpOf(result, c.cell)?.stopsAt();
    if (at != null) stops = Math.max(stops, at);
  }
  const lapsEnd = ends.length ? Math.max(...ends) : Infinity;
  const out: Plan = {
    result,
    statics,
    muted,
    tracks,
    drones,
    played: playedCells(result),
    voiceParams,
    envParams,
    end: Math.min(lapsEnd, stops > -Infinity ? stops : Infinity),
    seriesOf: (cell, pick = null, shift = 0) => (result.cells.has(cell) ? series(cell, pick, shift, 1) : NO_SERIES),
    movingOf,
    amountAt,
  };
  // a swing whose share moves by cells (decision 081): its cells read as a moving parameter's, at each bar line the
  // clocks ask for; handed to them once the plan is whole (what was laid out before reads bar lines, which no share moves)
  // (and a bend's depth, at each line of its table's span)
  // (and a meter's rate, at each 64n: #1102)
  const amounts = { swing: new Map<string, VoiceParam>(), depth: new Map<string, VoiceParam>(), tempo: new Map<string, VoiceParam>() };
  // (and a line's own rate, at each of its steps, #1145: a line no meter reads as its tempo)
  const tempoCells = new Set([...result.cells.values()].flatMap((c) => (c.meter && c.step && !c.step.cycle ? [c.step.driver] : [])));
  for (const c of result.cells.values()) {
    const moving = [
      ['swing', c.meter ? c.swingMoves : undefined],
      ['depth', c.bend?.depth],
      ['tempo', c.meter || !tempoCells.has(c.name) ? c.tempoMoves : undefined],
    ] as const;
    for (const [amount, mv] of moving) {
      if (!mv) continue;
      try {
        amounts[amount].set(c.name, movingOf(mv));
      } catch (e) {
        if (!(e instanceof ExpansionLimit)) throw e;
      }
    }
  }
  if (amounts.swing.size || amounts.depth.size || amounts.tempo.size) {
    readAmountsBy(result, statics, (meter, amount, t) => {
      const prm = amounts[amount].get(meter);
      return prm ? paramAt(out, prm, t) : NaN;
    });
    // (a line's laps end where the clocks, moving now, put them: at the tempo as it moves, not as it is held, #1119)
    for (let k = 0; k < tracks.length; k++) tracks[k] = { ...tracks[k]!, end: endOf(result, statics, tracks[k]!.output) };
    const lapsAgain = tracks.length && ends.length ? Math.max(...tracks.map((t) => t.end)) : Infinity;
    (out as { end: number }).end = Math.min(lapsAgain, stops > -Infinity ? stops : Infinity);
  }
  return out;
}

/**
 * A meter's swing in a bar, as the plan plays it (decision 081): its levels, each bar's share where a cell moves it; null
 * where it doesn't swing. For a host that builds its performer's frames from a cells meter, one bar at a time.
 */
export function swingOfBar(p: Plan, meter: string, bar: number): readonly { readonly level: string; readonly share: number }[] | null {
  return (
    clocking(p.result, p.statics)
      .swingOf(meter, bar)
      ?.map((l) => ({ level: l.level, share: l.share })) ?? null
  );
}

/** An envelope as a note starting at `at` plays it: its moving slots read then (#411), the rest as written. */
function envelopeAt<E extends { readonly attack: number; readonly decay: number; readonly sustain: number; readonly release: number } | null>(
  p: Plan,
  cell: string | null | undefined,
  env: E,
  at: number,
): E {
  const slots = env && cell ? p.envParams.get(cell) : undefined;
  if (!slots) return env;
  const out = { ...env! } as { attack: number; decay: number; sustain: number; release: number };
  for (const [k, prm] of Object.entries(slots)) {
    const v = paramAt(p, prm, at);
    if (k === 'attack' || k === 'decay' || k === 'release') out[k] = Math.max(0, v);
    else if (k === 'sustain') out.sustain = Math.min(1, Math.max(0, v));
  }
  return out as E;
}

/**
 * The envelope a kit's member brings with it (its own env=&adsr). A voice played directly gets its env= folded
 * into the product it is in; a kit is a table of voices picked per note, so the picked member's own is read here.
 */
function memberEnvelope(result: CompileResult, voice: string) {
  const name = result.cells.get(voice)?.env;
  const cell = name ? result.cells.get(name) : undefined;
  return cell?.map?.kind === 'adsr' ? adsrOf(cell) : null;
}

/** Which voice a number plays on, and that voice's base frequency. */
export function voiceFor(result: CompileResult, o: Output, value: number): { voice: string; freq: number } | null {
  if (!o.kit) return { voice: o.voice, freq: result.cells.get(o.voice)!.freq };
  const kit = result.cells.get(o.voice)!;
  const u = kit.units[mod(Math.round(value), kit.units.length)];
  if (u?.atom.kind !== 'ref') return null;
  return { voice: u.atom.name, freq: result.cells.get(u.atom.name)!.freq };
}

/** The member a kit read held under a melody picks at a moment (decision 029); null: none, or the output has no such read. */
export function kitPickAt(p: Plan, o: Output, at: number): string | null {
  const t = p.tracks.find((x) => x.output === o);
  const e = t?.picker && heldAt(p, t.picker, at);
  return (e && voiceFor(p.result, o, e.value)?.voice) ?? null;
}

/**
 * A stream's steps ahead of play: where the clock its call site gave stands when play starts, against its origin (11:55
 * for fiveto12), the moment its cycle begins; 0 without a clock, or with one that starts there.
 */
function lawOffset(result: Plan['result'], clock: string | null, law: PluginFragment): number {
  return anchorSteps(law, clock ? result.cells.get(clock)?.params.anchor : undefined);
}

/** A note of a lap: its step in the lap, length in steps, pitch as a ratio to the voice's, level, and channel gains (its place). */
interface LapNote {
  readonly step: number;
  readonly dur: number;
  readonly ratio: number;
  readonly level: number;
  readonly gains: readonly [number, number];
}

/**
 * A stream an output plays (decision 085, #792): the plugin-fragment its line is a fill of, and the cells a lap of it
 * compiles: its line, its levels that are fills of the same fragment, and what they read (its key, its places), each a
 * cell of the piece's copy, as the `from` line wrote it (`CompileResult.codes`).
 */
interface Stream {
  readonly law: PluginFragment;
  readonly clock: string | null;
  readonly head: string;
  readonly levels: readonly string[];
  /** The cells a lap compiles, and each fill's name among them. */
  readonly cells: readonly { readonly name: string; readonly code: string; readonly fill: string | null }[];
  /** What its laps are kept by: its fragment and its cells' code. */
  readonly key: string;
}

const STREAMS = new WeakMap<Output, Stream | null>();
/** Each plugin's code its own number, so laps kept for one never answer for another of the same fragment id (a host's in a built-in's place). */
const CODE_IDS = new WeakMap<PluginFragment, number>();
const codeId = (law: PluginFragment): number => {
  if (!CODE_IDS.has(law)) CODE_IDS.set(law, CODE_IDS_NEXT.n++);
  return CODE_IDS.get(law)!;
};
const CODE_IDS_NEXT = { n: 0 };
/** The stream an output plays, or null: its line a stream fill of a plugin-fragment, the host's or a built-in (#792). */
function streamOf(result: Plan['result'], o: Output): Stream | null {
  if (STREAMS.has(o)) return STREAMS.get(o)!;
  const found = ((): Stream | null => {
    const f = result.cells.get(o.cell)?.fill;
    const law = f?.fragment ? pluginIn(result, f.fragment) : undefined;
    const codes = result.codes;
    if (!f || !law || !codes || law.fills[f.name ?? '']?.lap === undefined) return null;
    const levels = o.levels.map((t) => t.cell).filter((n) => result.cells.get(n)?.fill?.fragment === f.fragment);
    const MARKER = /(^|\s)fill\([^)]*\).*$/;
    // (what a cell's code reads, its fill's marker aside: the clock it names is the call site's, read by the offset)
    const reads = (n: string) => [...(codes.get(n) ?? '').replace(MARKER, '').matchAll(/&([A-Za-z_][A-Za-z0-9_]*)/g)].map((m) => m[1]!).filter((r) => r !== n && codes.has(r));
    const names: string[] = [];
    for (const queue = [o.cell, ...levels]; queue.length;) {
      const n = queue.shift()!;
      if (names.includes(n)) continue;
      names.push(n);
      queue.push(...reads(n));
    }
    const cells = names.map((name) => ({ name, code: codes.get(name)!, fill: result.cells.get(name)?.fill?.name ?? null }));
    return { law, clock: f.clock, head: o.cell, levels, cells, key: `${law.fragment}#${codeId(law)}\n${cells.map((c) => c.code).join('\n')}` };
  })();
  STREAMS.set(o, found);
  return found;
}

/** Laps a stream has rendered, by its cells and lap: they are pure (decision 085 §3), so any piece may share them. */
const LAPS = new Map<string, readonly LapNote[]>();
/** How many it keeps: about ten minutes of fiveto12's bars. */
const LAPS_KEPT = 96;

/**
 * One unit lap of a stream, read by the language (decision 085, #693, #792): its cells as the piece's copy wrote them,
 * each fill's answer for this lap in place of its first, compiled and played on a voice of its own, so its notes go
 * through its tables and its places through its line's `pan=` (#739), as any line's do.
 */
function lawLap(st: Stream, lap: number): readonly LapNote[] {
  const unit = unitOf(st.law);
  const laps = Math.round(st.law.cycle / unit);
  const k = ((lap % laps) + laps) % laps;
  const key = `${st.key}\n${k}`;
  const kept = LAPS.get(key);
  if (kept) return kept;
  // (a lap a host's buffer hasn't filled yet, any fill it reads, its key's as its notes', plays nothing and isn't kept:
  // once filled, it plays, #1007)
  let late = false;
  const lines = st.cells.map(({ code, fill }) => {
    const lapOf = fill === null ? undefined : st.law.fills[fill]?.lap;
    if (fill === null) return code;
    const given = st.law.fill(fill, lapOf ? Math.floor((k * unit) / lapOf) : 0, {});
    if (typeof given !== 'string' && given.late) late = true;
    const answer = textOf(given);
    // (a timed fill steps once a step of the law's own, its code's time, whatever rate its line writes: so no action
    // on the text, a tempo scaled, reaches it, as the wall clock it reads doesn't scale, decision 085's 1a)
    // (a line that steps steps at the law's own rate, step=1; one that doesn't, a mode or a tonic per key, stays so)
    const timed = code.replace(/(^|\s)step=\S+/, '$1step=1');
    return timed.replace(/(^|\s)fill\([^)]*\).*$/, `$1${answer}`);
  });
  if (late) return [];
  const product = [st.head, ...st.levels, 'lapVoice'].map((n) => `&${n}`).join(' * ');
  const text = `${lines.join('\n')}\n&lapVoice s=sine loop=C4\n&lapOut map=sample [${product}]`;
  const result = compile(parse(text), DEFAULT_ENV);
  if (!result.ok) throw new Error(`${st.law.fragment}, lap ${k}: ${result.diagnostics.map((d) => d.message).join('; ')}`);
  const shifts = codeShifts(result);
  const base = result.cells.get('lapVoice')!.freq;
  const notes = eventsBetween(plan(result, shifts), 0, unit)
    .map((e) => ({ step: e.at, dur: e.dur, ratio: e.freq / base, level: e.levels[0]?.level ?? 0, gains: e.gains }))
    .sort((a, b) => a.step - b.step || a.ratio - b.ratio);
  if (LAPS.size >= LAPS_KEPT) LAPS.delete(LAPS.keys().next().value!);
  LAPS.set(key, notes);
  return notes;
}

/** Every note of a stream starting in its steps [from, to): each unit lap it reaches, read by the language. */
function lawNotes(st: Stream, from: number, to: number): LapNote[] {
  const unit = unitOf(st.law);
  const out: LapNote[] = [];
  for (let lap = Math.floor(from / unit); lap * unit < to; lap++)
    for (const n of lawLap(st, lap)) {
      const step = lap * unit + n.step;
      if (step >= from && step < to) out.push({ ...n, step });
    }
  return out;
}

/** A glide's run's most notes: it starts again after this many (an endless tie, a loop with no rest, ends). */
const RUN = 256;

/**
 * Everything that starts in [from, to). The triggering term's pitch (tables as
 * they stand at that moment) plus every modulating term sets the voice's rate:
 * freq = voice rate × 2^(semitones / 12). A kit read takes its number as an index and adds no pitch (decision 029).
 * `outputs`: each note names the output it comes from (for the audio: which mixes' wheels hear it); left out,
 * a note is only what sounds.
 */
export function eventsBetween(p: Plan, from: number, to: number, outputs = false, held: Held = {}): Played[] {
  // (a law's cell plays only what its law computes — not its steps counted as values)
  // (a stream's line plays what its plugin-fragment's code writes lap by lap, not its first lap as written, #792)
  const lawful = (t: PlanTrack) => streamOf(p.result, t.output) !== null;
  const plain = p.tracks.filter((t) => !t.output.tape && !lawful(t));
  const taped = p.tracks.filter((t) => t.output.tape);
  const out = plainEvents({ ...p, tracks: plain }, from, to, outputs);
  if (p.drones.length) {
    out.push(...droneEvents(p, from, to, outputs, held));
    out.sort((a, b) => a.at - b.at);
  }
  // a law (law=fiveto12): a plugin-fragment built in, its fills filled and read by the language — any moment of its day at once
  for (const o of p.result.outputs) {
    const st = streamOf(p.result, o);
    if (!st) continue;
    const law = st.law;
    const g = heardGains(o, p.muted);
    // (on a MIDI card too: its notes are sent there, and heard on it as well: decision 064)
    const midi = o.midi ? liveMidi(o, p.muted) : [];
    const heard = audible(g);
    if (!heard && !midi.length) continue;
    const base = p.result.cells.get(o.voice)?.freq || 261.63;
    // (it reads the day it plays in, over=&day: where that day stands when play starts, against the law's own 11:55)
    const off = lawOffset(p.result, st.clock, law);
    const sps = law.stepSeconds;
    for (const n of lawNotes(st, Math.ceil(from / sps - 1e-9) + off, Math.ceil(to / sps - 1e-9) + off)) {
      const at = (n.step - off) * sps;
      out.push({
        at,
        dur: n.dur * sps,
        voice: o.voice,
        freq: base * n.ratio,
        bends: [],
        gains: [g[0] * n.gains[0] * voiceGain(p.result, o.voice), g[1] * n.gains[1] * voiceGain(p.result, o.voice)],
        levels: levelled(gainOver(p, o.voice, at, n.dur * sps), at, n.level),
        ...(heard ? {} : { unheard: true as const }),
        ...(midi.length ? { midi } : {}),
        ...(outputs ? { output: o.id, own: [n.gains[0] * voiceGain(p.result, o.voice), n.gains[1] * voiceGain(p.result, o.voice)] as const } : {}),
      });
    }
  }
  if (!taped.length) return out;
  // a tape: what its write head records passes a read head d tape-seconds on, when the tape has moved
  // that far — and on a loop of length L again every L, (1 − erase) as loud each pass under the write
  // head. The tape moves with its clock (a meter, a belt: physics and hands and all); pos(t), how far.
  const clk = clocking(p.result, p.statics);
  for (const t of taped) {
    const tp = t.output.tape!;
    const tc = p.result.cells.get(tp.tape);
    const { pos, real, speed, moving: m } = tapeMotion(p.result, clk, tp.tape);
    const vari = typeof tc?.params.varispeed === 'number' ? tc.params.varispeed : 0;
    const keep = 1 - tp.erase;
    const passes = tp.length > 0 ? Math.min(40, keep > 0 ? Math.ceil(Math.log(0.02) / Math.log(keep)) : 1) : 1;
    const source = { ...t, output: { ...t.output, tape: undefined } };
    for (let k = 0; k < passes; k++) {
      const shift = tp.at + k * tp.length;
      const g = Math.pow(keep, k);
      const s0 = real(pos(from) - shift);
      const s1 = real(pos(to) - shift);
      if (!(s1 > 0) || !Number.isFinite(s1)) continue;
      const through = (x: number) => real(pos(x) + shift);
      for (const e of plainEvents({ ...p, tracks: [source] }, Math.max(0, s0), s1, outputs)) {
        const at = through(e.at);
        if (!(at >= from && at < to) || !Number.isFinite(at)) continue;
        const end = through(e.at + e.dur);
        // (a tape at a standstill records nothing; and its pitch moves two octaves at most, either way)
        if (m && speed(e.at) < 0.05) continue;
        const ratio = vari ? Math.min(4, Math.max(0.25, Math.pow(speed(at) / speed(e.at), vari))) : 1;
        out.push({
          ...e,
          at,
          dur: Math.max(0.01, (Number.isFinite(end) ? end : at + e.dur) - at),
          freq: e.freq * ratio,
          bends: e.bends.map((b) => ({ ...b, at: through(b.at) })),
          levels: e.levels.map((l) => ({ ...l, at: through(l.at) })),
          gains: [e.gains[0] * g, e.gains[1] * g],
          ...retimedParams(e, through),
        });
      }
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

/** A note's moving parameters and its instruments' (decision 067), their points on another clock (`at`: a tape's time map, the player's). */
export const retimedParams = (e: Played, at: (x: number) => number): { params?: Played['params']; through?: Played['through'] } => ({
  ...(e.params ? { params: retimed(e.params, at) } : {}),
  ...(e.through ? { through: e.through.map((x) => (x.params ? { ...x, params: retimed(x.params, at) } : x)) } : {}),
});

const retimed = (params: Readonly<Record<string, ParamTrack>>, at: (x: number) => number): Record<string, ParamTrack> =>
  Object.fromEntries(Object.entries(params).map(([key, tr]) => [key, tr.kind === 'points' ? { ...tr, points: tr.points.map((x) => ({ ...x, at: at(x.at) })) } : tr]));

/** The instruments with sound parameters of their own a note plays through, the innermost first (decision 067). */
function stagesOf(p: Plan, o: Output, at: number, dur: number): { through?: Played['through'] } {
  const stages = [...o.through]
    .reverse()
    .filter((n) => {
      const c = p.result.cells.get(n);
      return !!c && [...Object.keys(c.params), ...Object.keys(c.paramCells), ...Object.keys(c.paramClocks)].some((k) => VOICE_PARAMS.has(k));
    })
    .map((instrument) => {
      const params = paramTracks(p, instrument, at, dur);
      return { instrument, ...(params ? { params } : {}) };
    });
  return stages.length ? { through: stages } : {};
}

/** A fraction near x (its denominator at most 10,000), as [numerator, denominator]. */
function fraction(x: number): [number, number] {
  let [h0, h1, k0, k1] = [0, 1, 1, 0];
  let y = x;
  for (let i = 0; i < 32; i++) {
    const a = Math.floor(y + 1e-12);
    [h0, h1] = [h1, a * h1 + h0];
    [k0, k1] = [k1, a * k1 + k0];
    if (k1 > 10000) return [h0, k0];
    if (Math.abs(x - h1 / k1) < 1e-9) break;
    y = 1 / (y - a);
  }
  return [h1, k1];
}
const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

/**
 * The division a note at step s, held `duration` steps, is a point of, in steps (#15): one step for a step's own note,
 * however long it is held (`0@3`), a third for a triplet's (`[0 0 0]`, `[0@2 0]`), a sixth in `[0 [0 0 0]]`. A swing
 * places it as a tap of that division plays.
 */
function divisionOf(s: number, duration: number): number {
  const [a, b] = fraction(s - Math.floor(s));
  const [c, d] = fraction(Math.max(0, duration - Math.floor(duration)));
  const den = (b * d) / gcd(b, d);
  return gcd(gcd(a * (den / b), c * (den / d)), den) / den;
}

// (how far a part of a step may be swung from where the clock's inverse puts it: #1079)
const SLACK = 2;

/** A frequency as MIDI's semitones (A4 69). */
const semitoneOf = (freq: number) => 69 + 12 * Math.log2(freq / 440);

/**
 * Each track's chords as led (#1243), by its base, lap and step: a step's voicing depends on the one before, so a long
 * play walks back once and keeps them. Kept per track and per what a plan carries that moves them.
 */
const LEAD_MEMO = new WeakMap<PlanTrack, { readonly led: unknown; readonly struck: unknown; readonly map: Map<string, readonly number[]> }>();
function leadMemo(t: PlanTrack, p: Plan): Map<string, readonly number[]> {
  const was = LEAD_MEMO.get(t);
  if (was && was.led === p.led && was.struck === p.struck) return was.map;
  const map = new Map<string, readonly number[]>();
  LEAD_MEMO.set(t, { led: p.led, struck: p.struck, map });
  return map;
}

function plainEvents(p: Plan, from: number, to: number, outputs: boolean): Played[] {
  const out: Played[] = [];
  /** A track read a step at a time (tie, lead, each) under selectors: a step emitted by this, at its first event's step. */
  const stepwiseSelects = new Map<PlanTrack, (lap: number, step: number, base: number, minLap: number, bound: number, notBefore: number) => void>();
  const { result, statics } = p;
  const clk = clocking(result, statics);
  for (const t of p.tracks) {
    const tm = clk.map(t.clock);
    const lasting = !!result.clocks.get(t.clock)?.held;
    // (a tie or a glide runs RUN steps at most; a lasting line's step already lasts HELD_STEP, so a run there is that one
    // step, its note struck again each HELD_STEP as a drone's is: #1274, where 256 of them took half a second to lay)
    const runs = lasting ? 1 : RUN;
    const until = Math.min(to, t.end); // laps=: nothing after its end
    if (until <= from) continue;
    const c0 = tm.stepAt(Math.max(0, from)) * t.rate;
    const c1 = tm.stepAt(Math.max(0, until)) * t.rate;
    if (!Number.isFinite(c0) || !Number.isFinite(c1) || c1 <= c0) continue; // (a clock gone wild: nothing from it)
    // a note is this window's when it starts in it (#1079): a part of a step is placed by its division's swing, which the
    // clock's inverse doesn't know, so the steps are read SLACK seconds wider on each side and each kept by its time; a
    // window cut anywhere then holds each note once, as the whole does
    const wide0 = from - SLACK > 0 ? tm.stepAt(from - SLACK) * t.rate : 0;
    const wide1 = tm.stepAt(until + SLACK) * t.rate;
    const w0 = Number.isFinite(wide0) ? Math.min(c0, wide0) : c0;
    const w1 = Number.isFinite(wide1) ? Math.max(c1, wide1) : c1;
    const starts = (s: number, e: StepEvent): boolean => {
      const at = tm.q(s / t.rate, divisionOf(s, e.duration) / t.rate);
      return at >= from - EPS && at < until - EPS;
    };
    // legato= (#94): the share of its written length a note starting at step s sounds, read at its onset
    const shareAt = (s: number, at: number): number => {
      const l = t.share;
      if (typeof l === 'number') return l;
      // (a rest sets nothing: the line's own share, decision 143, #1252)
      const v = paramAt(p, l, at, true);
      return Number.isNaN(v) ? l.own : v;
    };
    // pan= on the line (#739): where a note starting at `at` sits, a balance after its voice's, read at its onset as a
    // moving parameter is
    const placeAt = (at: number): [number, number] => {
      const l = t.place;
      if (l === null) return [1, 1];
      // (a rest in a line moving it sets nothing: the note where its voice puts it, decision 143, #1252)
      const v = typeof l === 'number' ? l : paramAt(p, l, at, true);
      return Number.isNaN(v) ? [1, 1] : balance(v);
    };
    // a note at step s, held until step `upto` as written, sounding its share of those steps (legato=, #120: Strudel's
    // reading, the share taken before the swing), its end then placed by the time map as its onset is: past the bar line,
    // into the next note, wherever it reaches; only a selector's window (`bound`, a step) and the line's end cut it
    // a chord held in a pitch sum voices the note once an entry, each held chord's entries crossed (#978); picks[k] is
    // the entry of the k-th held term (none: the note as one)
    const voicings = (s: number, e: StepEvent): (readonly number[] | undefined)[] => {
      if (!t.mods.length) return [undefined];
      const at = tm.q(s / t.rate, divisionOf(s, e.duration) / t.rate);
      if (!Number.isFinite(at)) return [undefined];
      const sizes = t.mods.map((m) => chordSizeAt(p, m, at));
      if (sizes.every((n) => n <= 1)) return [undefined];
      let picks: number[][] = [[]];
      for (const n of sizes) picks = picks.flatMap((pk) => Array.from({ length: n }, (_, i) => [...pk, i]));
      return picks;
    };
    const make = (s: number, e: StepEvent, upto: number, bound = Infinity, picks?: readonly number[], nth = 0): Played | null => {
      // (a part of a step is a division of its length: a swing places it where a tap of that division plays)
      const grid = divisionOf(s, e.duration) / t.rate;
      const at = tm.q(s / t.rate, grid);
      if (!Number.isFinite(at)) return null; // (a clock run down: this step never comes)
      if (at >= t.end - EPS) return null;
      // (all of a note at the tempo in force where it starts, a tempo moved by cells held from there: its end, what it reads
      // over its length, as a live set's piece places it, #1102)
      return heldFrom(at, () => made(s, e, upto, bound, picks, at, nth));
    };
    const made = (s: number, e: StepEvent, upto: number, bound: number, picks: readonly number[] | undefined, at: number, nth: number): Played | null => {
      const grid = divisionOf(s, e.duration) / t.rate;
      // (a note whose clock stops beneath it never reaches its end: it rings 8 s at most)
      const share = shareAt(s, at);
      const ends = Math.min(tm.q((share === 1 ? upto : s + share * (upto - s)) / t.rate, grid), bound < Infinity ? tm.q(bound / t.rate) : Infinity, t.end);
      // (a kit read held under a melody picks the member by its number then; the melody's step starts the note)
      const by = t.picker ? heldAt(p, t.picker, at) : e;
      const v = by && voiceFor(result, t.output, by.value);
      if (!v || p.muted.has(cellId(v.voice))) return null;
      // (a oneshot voice: a hit, as long as its envelope's attack and decay, whatever its step)
      const envCell = t.output.envelope ? t.output.envelopeCell : t.output.kit ? result.cells.get(v.voice)?.env : null;
      const envelope = envelopeAt(p, envCell, t.output.envelope ?? (t.output.kit ? memberEnvelope(result, v.voice) : null), at);
      const hit = result.cells.get(v.voice)?.oneshot ? (envelope ?? memberEnvelope(result, v.voice)) : null;
      const dur = hit ? hit.attack + hit.decay : Number.isFinite(ends) ? ends - at : 8;
      // a gate starts notes at pitch 0, at its own level; a kit read only selects, adding no pitch (decision 029): the
      // member picked plays at its own, moved by the rest of the product as any voice is
      const selects = t.output.kit && !t.picker;
      let semis = selects || t.output.gate ? t.output.offset : t.sign * pitchOf(p, e, at, nth) + t.output.offset;
      // modulation: the sum at the start sets the pitch; later changes become bends
      const bends: { at: number; cents: number; ramp?: boolean }[] = [];
      if (t.output.locks || t.mods.length) {
        const lead = semis - t.output.offset;
        const series = t.mods.map((m, k) => modulation(p, m, at, at + dur, picks?.[k]));
        // (through scale locks, #1246: each term placed inside the locks it is in, the pitch at each time moved onto them)
        const pitches = joined(
          series,
          (xs, time) =>
            t.output.locks
              ? lockedPitch(p, t.output, [{ depth: t.output.depth ?? 0, semis: lead }, ...xs.map((x, k) => ({ depth: t.mods[k]!.depth ?? 0, semis: x }))], time)
              : total(xs),
          at,
        );
        const start = pitches[0]!.value;
        semis = t.output.locks ? start : semis + start;
        for (const x of pitches.slice(1)) bends.push({ at: x.at, cents: 100 * (x.value - start), ...(x.ramp ? { ramp: true } : {}) });
      }
      // varispeed: on a physical clock that asks for it, pitch follows its speed — as tape does
      const vs = varispeedOf(result, t.clock);
      if (vs && tm.speed && !t.output.gate) {
        const sp = (x: number) => Math.max(1e-3, tm.speed!(x));
        const s0 = sp(at);
        if (s0 < 0.05) return null; // (tape at a standstill: nothing sounds)
        semis += 12 * vs * Math.log2(s0);
        if (!bends.length)
          for (let x = at + 0.04, n = 0; x < at + dur && n < 400; x += 0.04, n++) {
            const cents = 1200 * vs * Math.log2(sp(x) / s0);
            if (Math.abs(cents) > 1) bends.push({ at: x, cents, ramp: true });
          }
      }
      // volume: the product of the streams (and a gate's own value), over the note
      const own = t.db ? Math.pow(10, (e.value + e.alter) / 20) : Math.max(0, e.value + e.alter);
      // (&x:0:g: the hit's own gain)
      const base = (t.output.gate ? own : 1) * (e.level ?? 1);
      // (each read at the note's written time, before a swung meter's swing: #287)
      const written = clk.written(t.clock).q(s / t.rate);
      const level = levelled([...t.levels.map((m) => levelSeries(p, m, at, at + dur, written)), ...gainOver(p, v.voice, at, dur)], at, base);
      const freq = v.freq * Math.pow(2, semis / 12);
      const params = paramTracks(p, v.voice, at, dur);
      const env = envelope;
      // a kit's member placed by its own pan= (a voice's own is in its output's gains already); every voice at its own
      // gain= (a kit member's balance)
      const memberPan = (g: [number, number]): [number, number] => {
        const k = voiceGain(result, v.voice);
        if (!t.output.kit) return [g[0] * k, g[1] * k];
        const [l, r] = balance(result.cells.get(v.voice)?.params.pan);
        return [g[0] * l * k, g[1] * r * k];
      };
      const [ml, mr] = movingPan(p, [v.voice, ...t.output.through], at);
      const [pl, pr] = placeAt(at);
      const heard = memberPan(heardGains(t.output, p.muted));
      const gains: [number, number] = [heard[0] * ml * pl, heard[1] * mr * pr];
      const midi = t.output.midi ? liveMidi(t.output, p.muted) : [];
      if (!(freq > 0 && freq < 20000 && heardLevel(level))) return null;
      // (a tempo moved by cells: its noise keyed where a text holding the tempo read here places it, as a live set's piece does)
      const code = clk.code(t.clock, at);
      return {
        at,
        ...(code !== at ? { code } : {}),
        dur,
        voice: v.voice,
        freq,
        bends,
        value: e.value + e.alter,
        gains,
        levels: level,
        // (its cards switched off, or at a gain of 0 on each: heard nowhere)
        ...(!t.output.silent && !audible(gains) && !outputRead(t.output, p.muted) ? { unheard: true as const } : {}),
        ...(midi.length ? { midi } : {}),
        ...(env ? { env } : {}),
        ...(t.output.through.length ? { instrument: t.output.through[0] } : {}),
        ...(params ? { params } : {}),
        ...stagesOf(p, t.output, at, dur),
        ...(outputs ? { output: t.output.id, own: memberPan([ml * pl, mr * pr]) } : {}),
        ...(lasting ? { lasting: true as const } : {}),
      };
    };
    // a moving amount (decision 143): a step's chance read where it begins, a ratchet's count where its frame does
    const amount = p.amountAt ?? (() => null);
    const secondOf = (s: number, duration: number) => tm.q(s / t.rate, divisionOf(s, duration) / t.rate);
    const readFor = (s: number, e: StepEvent): Read | undefined => {
      if (!e.chanceReads) return undefined;
      const at = secondOf(s, e.duration);
      return (name) => amount(name, at);
    };
    // (a step as it plays: itself, or the copies its moving ratchets make, each where it stands in the line)
    const copies = (s: number, e: StepEvent): { s: number; e: StepEvent }[] => (e.ratchets ? ratcheted(e, s, secondOf, amount) : [{ s, e }]);
    // ---- tie, lead and each (#1244, #1243, #1245): the line read a step at a time, the notes that start together as one ----
    // chord: each built on every note its on= holds (each), placed an octave at a time nearest the chord before (lead), a
    // tone the step before sounds up to its start held on, not struck again (tie: by default on a line stepped by the keys
    // held, the stepless line of a live host's load, #1235)
    // (the line the track plays, whether its notes are written there or spliced by reference, #1272)
    const line = result.cells.get(t.output.cell);
    const ties = !t.output.kit && !t.output.gate && (line?.tie ?? (lasting || (t.events.length > 0 && t.events.every((e) => e.words?.tie))));
    // (its own words, else those of the line a step is spliced from, #1308)
    const leads = !!line?.lead || t.events.some((e) => e.words?.lead);
    const eachOn = !!line?.each || t.events.some((e) => e.words?.each || e.plus);
    const glides = !t.output.kit && !t.output.gate && canGlide(p, t.output.voice);
    if ((ties || leads || eachOn) && !glides) {
      // (its steps: the events that start together, in order)
      const steps = [...new Set(t.events.map((e) => e.step))].sort((a, b) => a - b).filter((x, i, all) => i === 0 || x - all[i - 1]! >= EPS);
      const groups = steps.map((x) => [...t.events.keys()].filter((i) => Math.abs(t.events[i]!.step - x) < EPS));
      const G = groups.length;
      const stepOf = (g: number) => t.events[groups[g]![0]!]!.step;
      const before = (lap: number, g: number): [number, number] => (g > 0 ? [lap, g - 1] : [lap - 1, G - 1]);
      const after = (lap: number, g: number): [number, number] => (g < G - 1 ? [lap, g + 1] : [lap + 1, 0]);
      // (a step's notes as written: each event, each entry of a chord held in a pitch sum, under each one chord on each
      // note held, a tone two chords share once)
      const written = (lap: number, g: number, base: number, bound: number): Played[] => {
        const notes: Played[] = [];
        const struck: { e: StepEvent; semis: number }[] = [];
        const seen = new Set<string>();
        for (const i of groups[g]!)
          for (const { s, e } of copies(base + lap * t.period + t.events[i]!.step, t.events[i]!)) {
            const r = thrown(result, t, e, lap, readFor(s, e));
            if (!r) continue;
            const at = tm.q(s / t.rate, divisionOf(s, e.duration) / t.rate);
            const k = eachOn && Number.isFinite(at) ? chordsOn(p, r, at) : 1;
            for (const picks of voicings(s, r))
              for (let nth = 0; nth < k; nth++) {
                const one = make(s, r, s + e.duration, bound, picks, nth);
                if (!one) continue;
                const key = `${one.voice}|${Math.round(100 * semitoneOf(one.freq))}`;
                if ((line?.each || r.words?.each) && seen.has(key)) continue;
                seen.add(key);
                notes.push(one);
                struck.push({ e: r, semis: semitoneOf(one.freq) });
              }
          }
        const late = placedLate(struck);
        late.at.forEach((i, j) => (notes[i] = { ...notes[i]!, freq: notes[i]!.freq * 2 ** ((late.to[j]! - struck[i]!.semis) / 12) }));
        return notes;
      };
      // lead (#1243): each tone at the octave nearest a tone of the chord before, within the line's range (an octave either
      // side of the chord as written, unless it says one), a tie going down; the first chord as written
      const led = leads ? p.led?.get(t.output.id) : undefined;
      const memo = leadMemo(t, p);
      const voiced = (notes: readonly Played[], prev: readonly number[] | null, g: number): Played[] => {
        const leads = line?.lead ?? t.events[groups[g]![0]!]!.words?.lead;
        if (!leads || !prev?.length || !notes.length) return [...notes];
        const as = notes.map((n) => semitoneOf(n.freq));
        const range: [number, number] = leads.range ? [leads.range[0] + 60, leads.range[1] + 60] : [Math.min(...as) - 12, Math.max(...as) + 12];
        const to = leadTones(as, prev, range);
        return notes.map((n, i) => (Math.abs(to[i]! - as[i]!) > EPS ? { ...n, freq: n.freq * 2 ** ((to[i]! - as[i]!) / 12) } : n));
      };
      const startOf = (lap: number, g: number, base: number) => tm.q((base + lap * t.period + stepOf(g)) / t.rate);
      // (the chord before a step, as led: walked back to the first step, or to the one under way where a load took over,
      // which leads from the chord it took over from; each step's voicing kept for the next)
      const ledBefore = (lap: number, g: number, base: number, minLap: number): readonly number[] | null => {
        if (led && startOf(lap, g, base) <= led.at + EPS && led.at < startOf(...after(lap, g), base) - EPS) return led.notes;
        const chain: [number, number][] = [];
        let prev: readonly number[] | null = null;
        let [l, h] = before(lap, g);
        for (;;) {
          if (l < minLap || base + l * t.period + stepOf(h) < -EPS) break;
          const hit = memo.get(`${base}|${l}|${h}`);
          if (hit) {
            prev = hit;
            break;
          }
          chain.push([l, h]);
          if (led && startOf(l, h, base) <= led.at + EPS) {
            prev = led.notes;
            break;
          }
          [l, h] = before(l, h);
        }
        for (const [cl, ch] of chain.reverse()) {
          const notes = voiced(written(cl, ch, base, Infinity), prev, ch);
          if (notes.length) prev = notes.map((n) => semitoneOf(n.freq));
          memo.set(`${base}|${cl}|${ch}`, prev ?? []);
        }
        return prev?.length ? prev : null;
      };
      const notesAt = (lap: number, g: number, base: number, bound: number, minLap: number): Played[] =>
        voiced(written(lap, g, base, bound), leads ? ledBefore(lap, g, base, minLap) : null, g);
      const same = (a: Played, b: Played) => a.voice === b.voice && Math.abs(semitoneOf(a.freq) - semitoneOf(b.freq)) < 0.01;
      // (a tie starts again every RUN steps along the track, the same wherever a window cuts it: an endless tie ends)
      const tiedFrom = (n: Played, lap: number, g: number, base: number, bound: number, minLap: number, notBefore: number): boolean => {
        if (!ties || mod(lap * G + g, runs) === 0) return false;
        const [l, h] = before(lap, g);
        const s = base + l * t.period + stepOf(h);
        if (l < minLap || s < -EPS || s < notBefore - EPS) return false;
        return notesAt(l, h, base, bound, minLap).some((q) => same(q, n) && Math.abs(q.at + q.dur - n.at) < EPS);
      };
      const emitStep = (lap: number, g: number, base = 0, minLap = 0, bound = Infinity, notBefore = -Infinity) => {
        for (const n of notesAt(lap, g, base, bound, minLap)) {
          if (tiedFrom(n, lap, g, base, bound, minLap, notBefore)) continue;
          let note = n;
          let [l, h] = [lap, g];
          for (let guard = 0; ties && guard < runs; guard++) {
            [l, h] = after(l, h);
            if (mod(l * G + h, runs) === 0 || base + l * t.period + stepOf(h) >= bound - EPS) break;
            const next = notesAt(l, h, base, bound, minLap).find((q) => same(q, note) && Math.abs(note.at + note.dur - q.at) < EPS);
            if (!next) break;
            note = { ...note, dur: next.at + next.dur - note.at };
          }
          out.push(ties ? { ...note, ties: true } : note);
        }
      };
      if (t.selects.length === 0) {
        for (let lap = Math.floor(w0 / t.period) - 1; lap * t.period < w1; lap++)
          for (let g = 0; g < G; g++) {
            const e = t.events[groups[g]![0]!]!;
            const s = lap * t.period + e.step;
            if (s < w0 - EPS || s >= w1 - EPS || !starts(s, e)) continue;
            emitStep(lap, g);
          }
        continue;
      }
      stepwiseSelects.set(t, (lap, step, base, minLap, bound, notBefore) =>
        emitStep(
          lap,
          groups.findIndex((is) => Math.abs(t.events[is[0]!]!.step - step) < EPS),
          base,
          minLap,
          bound,
          notBefore,
        ),
      );
    }
    // glide (a voice's `glide=`, dough's): a run of single notes, each starting as the one before ends, is one note:
    // its envelope once, each later note a slide there over the glide's time. Each run is played from its first note,
    // whatever window it falls in (looked ahead along the track's own steps), and a note tied to the one before plays
    // nothing of its own.
    const tie = glides;
    const n = t.events.length;
    // (a step with one note on it: a chord isn't tied)
    const single = (i: number) => (i === 0 || t.events[i - 1].step !== t.events[i].step) && (i === n - 1 || t.events[i + 1].step !== t.events[i].step);
    // (the note before event i of lap `lap`, its lap, and whether it ends where i starts)
    const before = (i: number, lap: number): [number, number] => (i > 0 ? [i - 1, lap] : [n - 1, lap - 1]);
    // (`minLap`: in a selector's window, from its start, no note before lap 0 plays)
    // (a run starts again every RUN notes along the track, the same wherever a window cuts it: an endless tie ends)
    // (and as sounded: a share under 1, legato=, leaves a gap, so the note before isn't tied)
    const tied = (i: number, lap: number, minLap: number, base: number, notBefore: number): boolean => {
      if (!tie || !single(i) || mod(lap * n + i, runs) === 0) return false;
      if (!(glideAt(p, t.output.voice, tm.q((base + lap * t.period + t.events[i].step) / t.rate)) > 0)) return false;
      const [k, kl] = before(i, lap);
      const end = kl * t.period + t.events[k].step + t.events[k].duration;
      const start = lap * t.period + t.events[i].step;
      return (
        single(k) &&
        kl >= minLap &&
        base + kl * t.period + t.events[k].step >= notBefore - EPS &&
        Math.abs(end - start) < EPS &&
        shareAt(
          base + kl * t.period + t.events[k].step,
          tm.q((base + kl * t.period + t.events[k].step) / t.rate, divisionOf(base + kl * t.period + t.events[k].step, t.events[k].duration) / t.rate),
        ) >=
          1 - EPS &&
        !t.events[k].ratchets &&
        !!thrown(result, t, t.events[k], kl, readFor(base + kl * t.period + t.events[k].step, t.events[k]))
      );
    };
    // emit: a note, or (glide) the run it starts, up to `bound` (its window's end; `base` the window's first step)
    const emit = (s: number, e: StepEvent, upto: number, i = -1, lap = 0, base = 0, minLap = 0, bound = Infinity, notBefore = -Infinity) => {
      if (i >= 0 && tied(i, lap, minLap, base, notBefore)) return;
      const voiced = voicings(s, e);
      if (voiced.length > 1) {
        // (a chord held under it: each entry its note, none tied into a run)
        for (const picks of voiced) {
          const one = make(s, e, upto, bound, picks);
          if (one) out.push(one);
        }
        return;
      }
      const first = make(s, e, upto, bound);
      if (!first) return;
      if (i < 0 || !tie || !single(i)) return void out.push(first);
      let run: Played = first;
      const moving = !!p.voiceParams.get(t.output.voice)?.glide;
      const notes: RunNote[] = [{ at: first.at, dur: first.dur, freq: first.freq, bends: first.bends }];
      let [j, jl] = [i, lap];
      for (let guard = 0; guard < runs; guard++) {
        [j, jl] = j < n - 1 ? [j + 1, jl] : [0, jl + 1];
        const sj = base + jl * t.period + t.events[j].step;
        if (sj >= bound - EPS || !tied(j, jl, minLap, base, notBefore)) break;
        const r = thrown(result, t, t.events[j], jl, readFor(sj, t.events[j]));
        // (a run is one note: placed whole at the tempo its first note starts in, as a live set's piece placed it, #1118)
        const next = r && voicings(sj, r).length === 1 && heldFrom(first.at, () => make(sj, r, sj + t.events[j].duration, bound));
        if (!next) break;
        const cents = 1200 * Math.log2(next.freq / run.freq);
        // (from where it was, held to the next note, then a slide there, at most the note's length)
        const was = run.bends.length ? run.bends[run.bends.length - 1].cents : 0;
        const glide = glideAt(p, t.output.voice, next.at, first.at);
        const slide = Math.min(glide, next.dur);
        run = {
          ...run,
          dur: next.at + next.dur - run.at,
          bends: [
            ...run.bends,
            { at: next.at, cents: was },
            { at: next.at + slide, cents, ramp: true },
            ...next.bends.map((b) => ({ ...b, at: Math.max(b.at, next.at + slide), cents: b.cents + cents })),
          ],
          levels: [...run.levels, ...next.levels.filter((l) => l.at >= next.at)],
        };
        notes.push({ at: next.at, dur: next.dur, freq: next.freq, bends: next.bends, ...(moving ? { glide } : {}) });
      }
      out.push(notes.length > 1 ? { ...run, legato: { glide: notes[1]!.glide ?? glideAt(p, t.output.voice, first.at), notes } } : run);
    };
    if (t.selects.length === 0) {
      for (let lap = Math.floor(w0 / t.period) - 1; lap * t.period < w1; lap++)
        for (const [i, written] of t.events.entries())
          for (const { s, e } of copies(lap * t.period + written.step, written)) {
            if (s < w0 - EPS || s >= w1 - EPS || !starts(s, e)) continue;
            const r = thrown(result, t, e, lap, readFor(s, e));
            if (r) emit(s, r, s + e.duration, e === written ? i : -1, lap);
          }
      continue;
    }
    // picked by selectors: where they all pick it (reading a table splices). What switching on does to its time is
    // restart= (decision 032): from its beginning each time (restart), from where it stopped (resume), or on the clock
    // it was never stopped on (free); `base` is the step its lap 0 begins at, in the window
    const policy = restartOf(result, t.output.select);
    // (windows that meet, one window: a part named again by the next step stays on)
    const join = (ws: { a: number; b: number }[]) =>
      ws.reduce<{ a: number; b: number }[]>((all, w) => {
        const last = all[all.length - 1];
        if (last && Math.abs(w.a - last.b) < EPS) all[all.length - 1] = { a: last.a, b: w.b };
        else all.push(w);
        return all;
      }, []);
    // (a band's selector naming a performer at consecutive steps keeps it on, unless restart= is said there: decision 061)
    const of = (i: number, a: number) => {
      const x = t.output.select[i]!;
      const ws = windowsOf(p, t.selects[i]!, a, until);
      const said = result.cells.get(x.part)?.params.restart ?? result.cells.get(x.cell)?.params.restart;
      return x.performer && said !== 'restart' ? join(ws) : ws;
    };
    const windowsFrom = (a: number): { a: number; b: number }[] => {
      let ws = of(0, a);
      for (const i of t.selects.keys()) {
        if (i === 0) continue;
        const other = of(i, a);
        ws = ws.flatMap((w) => other.flatMap((x) => (Math.max(w.a, x.a) < Math.min(w.b, x.b) ? [{ a: Math.max(w.a, x.a), b: Math.min(w.b, x.b) }] : [])));
      }
      // (resume and free: a part named again by the selector's next step stays on, so a note held across the step
      // isn't cut there; restart starts it again, from its top, at each step that names it)
      return policy === 'restart' ? ws : join(ws);
    };
    // (resume: the time it spent on before each window, so from the start of play)
    const windows = windowsFrom(policy === 'resume' ? 0 : from);
    let held = 0;
    for (const w of windows) {
      const sA = tm.stepAt(w.a) * t.rate;
      const sB = tm.stepAt(w.b) * t.rate;
      const base = policy === 'free' ? 0 : policy === 'resume' ? sA - held : sA;
      held += sB - sA;
      const lo = Math.max(w0, sA);
      const hi = Math.min(w1, sB);
      if (hi <= lo) continue;
      for (let lap = Math.floor((lo - base) / t.period) - 1; base + lap * t.period < hi; lap++)
        for (const [i, written] of t.events.entries()) {
          // (read a step at a time, tie, lead and each: once, at its first event)
          const stepped = stepwiseSelects.get(t);
          if (stepped) {
            const s = base + lap * t.period + written.step;
            if (lap >= 0 && s >= lo - EPS && s < hi - EPS && starts(s, written) && t.events.findIndex((x) => Math.abs(x.step - written.step) < EPS) === i)
              stepped(lap, written.step, base, 0, sB, sA);
            continue;
          }
          for (const { s, e } of copies(base + lap * t.period + written.step, written)) {
            if (lap < 0 || s < lo - EPS || s >= hi - EPS || !starts(s, e)) continue;
            const r = thrown(result, t, e, lap, readFor(s, e));
            if (r) emit(s, r, s + e.duration, e === written ? i : -1, lap, base, 0, sB, sA);
          }
        }
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

/** A note's level over its length: the streams multiplied, times `by`. */
const levelled = (series: readonly (readonly Point[])[], from: number, by = 1): Played['levels'] =>
  joined(series, (xs) => by * product(xs), from).map((x) => ({ at: x.at, level: x.value, ...(x.ramp ? { ramp: true } : {}) }));

/**
 * The drones' notes in [from, to) (decision 028): each voice alone sounds one note at its own pitch from where play
 * began (`held.begins`), struck again every HELD seconds, until the piece ends (laps=) or the listener stops
 * (`held.until`): at the voice's own frequency, moved by the numbers in its product; its own pitch= bends it, the levels
 * in its product move its volume, and its envelope attacks once and holds.
 */
function droneEvents(p: Plan, from: number, to: number, outputs: boolean, held: Held): Played[] {
  const begins = Math.max(0, held.begins ?? 0);
  const ends = Math.min(p.end, held.until ?? Infinity);
  const out: Played[] = [];
  for (let k = Math.max(0, Math.floor((from - begins) / HELD)); begins + k * HELD < Math.min(to, ends); k++) {
    const at = begins + k * HELD;
    if (at < from - EPS) continue;
    const dur = Math.min(HELD, ends - at);
    if (!(dur > 0)) continue;
    for (const d of p.drones) {
      const o = d.output;
      const voice = p.result.cells.get(o.voice);
      if (!voice) continue;
      // (as any note's: the sum at the start sets its pitch, later changes are bends; through scale locks, #1246, placed
      // inside them, the output's constant semitones with it)
      const pitches = joined(
        d.mods.map((m) => modulation(p, m, at, at + dur)),
        (xs, time) =>
          o.locks
            ? lockedPitch(
                p,
                o,
                xs.map((x, k) => ({ depth: d.mods[k]!.depth ?? 0, semis: x })),
                time,
              ) - o.offset
            : total(xs),
        at,
      );
      const start = pitches[0]!.value;
      const bends = pitches.slice(1).map((x) => ({ at: x.at, cents: 100 * (x.value - start), ...(x.ramp ? { ramp: true } : {}) }));
      const levels = levelled([...d.levels.map((m) => levelSeries(p, m, at, at + dur)), ...gainOver(p, o.voice, at, dur)], at);
      const freq = voice.freq * Math.pow(2, (o.offset + start) / 12);
      if (!(freq > 0 && freq < 20000) || !heardLevel(levels)) continue;
      const [ml, mr] = movingPan(p, [o.voice, ...o.through], at).map((x) => x * voiceGain(p.result, o.voice)) as [number, number];
      const heard = heardGains(o, p.muted);
      const gains: [number, number] = [heard[0] * ml, heard[1] * mr];
      const midi = o.midi ? liveMidi(o, p.muted) : [];
      const params = paramTracks(p, o.voice, at, dur);
      out.push({
        at,
        dur,
        voice: o.voice,
        freq,
        bends,
        gains,
        levels,
        held: true,
        ...(!o.silent && !audible(gains) && !outputRead(o, p.muted) ? { unheard: true as const } : {}),
        ...(midi.length ? { midi } : {}),
        ...(o.envelope ? { env: envelopeAt(p, o.envelopeCell, o.envelope, at) } : {}),
        ...(o.through.length ? { instrument: o.through[0] } : {}),
        ...(params ? { params } : {}),
        ...stagesOf(p, o, at, dur),
        ...(outputs ? { output: o.id, own: [ml, mr] as const } : {}),
      });
    }
  }
  return out;
}

/** What a key pressed into an instrument asks (decision 129): its cell, its key, how hard, from when. */
export interface Press {
  /** The voice it sounds: a voice cell of the piece, a kit's member among them, by name. */
  readonly voice: string;
  /** Semitones from C4, in concert pitch (a MIDI key less 60); absent: the voice's own 0, its reference, as written. */
  readonly key?: number;
  /** How hard, 0 to 1 (a MIDI velocity over 127): the note's level is its square, as MIDI out sends a level back. */
  readonly velocity: number;
  /** Seconds, on the piece's clock. */
  readonly at: number;
}

/** C4 in concert pitch: a key's 0. */
const C4 = 440 * Math.pow(2, -9 / 12);

/**
 * A key pressed into an instrument (decision 129): the note a line playing its voice would start there, held open
 * (`dur` HELD, `held`, so its gate isn't shortened) until a release closes it. It sounds as the first output that plays
 * the voice sounds it (the line's gain in the mix, the instruments it plays through, its envelope, the MIDI entries it
 * goes out on), or, where no output plays it, as the voice alone would; at its own key, in concert pitch, not the
 * line's. A string: why it can't be pressed.
 */
export function pressedNote(p: Plan, press: Press): Played | string {
  const { result } = p;
  const c = result.cells.get(press.voice);
  if (!c?.voice) return `&${press.voice} is no voice of this piece`;
  if (p.muted.has(cellId(press.voice))) return `&${press.voice} is switched off`;
  if (!(press.velocity >= 0 && press.velocity <= 1)) return `a velocity is 0 to 1, not ${press.velocity}`;
  if (press.key !== undefined && !Number.isFinite(press.key)) return `a key is a number of semitones from C4, not ${press.key}`;
  const at = press.at;
  const plays = (o: Output) => !o.gate && (o.kit ? result.cells.get(o.voice)?.children.has(press.voice) : o.voice === press.voice);
  const o = result.outputs.find((x) => plays(x) && !x.silent && outputOn(result, x, p.muted)) ?? null;
  const freq = press.key === undefined ? c.freq : C4 * Math.pow(2, press.key / 12);
  if (!(freq > 0 && freq < 20000)) return `key ${press.key} is out of hearing`;
  const envCell = o ? (o.envelope ? o.envelopeCell : o.kit ? c.env : null) : c.env;
  const envelope = envelopeAt(p, envCell, o?.envelope ?? (!o || o.kit ? memberEnvelope(result, press.voice) : null), at);
  const hit = c.oneshot ? (envelope ?? memberEnvelope(result, press.voice)) : null;
  const dur = hit ? hit.attack + hit.decay : HELD;
  const k = voiceGain(result, press.voice);
  const [bl, br] = o && !o.kit ? [1, 1] : balance(c.params.pan);
  const heard = o ? heardGains(o, p.muted) : ([1, 1] as const);
  const [ml, mr] = movingPan(p, [press.voice, ...(o?.through ?? [])], at);
  const gains: [number, number] = [heard[0] * bl * k * ml, heard[1] * br * k * mr];
  const midi = o?.midi ? liveMidi(o, p.muted) : [];
  const params = paramTracks(p, press.voice, at, dur);
  return {
    at,
    dur,
    voice: press.voice,
    freq,
    bends: [],
    value: press.key ?? 0,
    gains,
    levels: levelled(gainOver(p, press.voice, at, dur), at, press.velocity * press.velocity),
    ...(o && !o.silent && !audible(gains) && !outputRead(o, p.muted) ? { unheard: true as const } : {}),
    ...(midi.length ? { midi } : {}),
    ...(envelope ? { env: envelope } : {}),
    ...(o?.through.length ? { instrument: o.through[0] } : {}),
    ...(params ? { params } : {}),
    ...(o ? stagesOf(p, o, at, dur) : {}),
    ...(hit ? {} : { held: true as const }),
    ...(o ? { output: o.id, own: [bl * k * ml, br * k * mr] as const } : {}),
  };
}
