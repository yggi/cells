/**
 * Series: a cell read as a stream of values over time (a modulating term, a
 * volume stream, a voice's moving parameter), and how a stream is sampled over
 * one note. Tables are looked up as they stand at each moment (`pitchOf`).
 */
import { chordAt, chordEntry, strikesIn } from './chordline';
import { entries, isPlayed, isStacks, resolveIn, resolvePitch, restsAt, semitones, struckTurn, type Resolved } from './helix';
import { clocking, EPS, playing, shiftsAt } from './clocking';
import { sectionTime } from './sectiontime';
import { tapped, type StepEvent } from './flatten';
import { soundsOnce } from './subseq';
import type { Plan } from './realize';
import type { CompileResult, Output, Pace } from './program';
import type { Comparison, PlusTerms } from './ast';
import { holdsGate } from './valuesum';
import { SENT_PARAMS } from './attributes';
import { along, curveOf } from './knobs';

export interface Series {
  readonly sign: 1 | -1;
  /** How many of its output's scale locks it is inside, as a pitch term (`Output.locks`, #1246); absent: none. */
  readonly depth?: number;
  /** ramp: values ramp from step to step instead of holding. */
  readonly lin: boolean;
  /**
   * A ramp's end (#1030): its last step ramps to the next lap's first, as that lap draws it (the default, the circle), or,
   * with `edge`, holds to the end of the lap, the next starting as a step.
   */
  readonly edge?: boolean;
  /** map=db: values are decibels (0 full, −6 about half). */
  readonly db: boolean;
  /** null: a static term (no clock) — it holds its first value. */
  readonly clock: string | null;
  readonly rate: number;
  /** The cell's length in its own steps. */
  readonly period: number;
  readonly events: readonly StepEvent[];
  /** The line it is, where its words place its chords (`lead`, `each`): held under another it plays as it does alone (#1308). */
  readonly words?: { readonly line: string; readonly shift: number };
  /**
   * A step as it is drawn on a lap (`<a b>`, `x?`, `[a|b]`: decision 031, keyed on the seed, the cell, the lap and the step,
   * as a melody's are), or null where it doesn't play; absent, each step as written.
   */
  readonly drawn?: (e: StepEvent, lap: number, base?: number) => StepEvent | null;
  /**
   * Its steps on a lap with each ratchet a stepped cell counts (`[1 .5]*&r`) opened into its copies, as a melody's are
   * (#1330); absent where it has none.
   */
  readonly ratcheted?: (lap: number, base?: number) => readonly StepEvent[];
  /** The cell it is, where a section steps it: read in the section's own time (`sectiontime.ts`, #1321). */
  readonly section?: string | undefined;
  /** Read in a section's time: the step of its own its laps count from; absent, 0. */
  readonly base?: number;
  /**
   * A sum of values (decision 079): its terms, each its factors' series multiplied by its weight, and a constant; read as
   * their sum. `share`: a range reads it, so it is held to 0…1 (decision 151).
   */
  readonly sum?: {
    readonly terms: readonly {
      readonly factors: readonly Series[];
      readonly weight: number;
      /** Comparisons the term is multiplied by, 1 where each holds and 0 where it doesn't (#1258). */
      readonly gates: readonly { readonly series: Series; readonly op: Comparison; readonly edge: number }[];
    }[];
    readonly constant: number;
    readonly share?: true;
  };
  /** An envelope, in a sum of values a note reads (decision 151): 0 to 1 and back over the note it is read for. */
  readonly env?: Envelope;
  /** With `env`: its cell, whose slots may move (`attack=0..2 * &a`), each read where the note starts. */
  readonly envCell?: string;
  /** `map=&curve` on a value (decision 156): the table it goes through, a share from 0 to 1 across its entries. */
  readonly curve?: string;
  /** The sums of values its steps splice, each by name (decision 097): a step that reads one is its value while it lasts. */
  readonly reads?: ReadonlyMap<string, Series>;
}

export interface Envelope {
  readonly attack: number;
  readonly decay: number;
  readonly sustain: number;
  readonly release: number;
}

/** A stream's value from a time on: held to the next point, or, where that one is `ramp`, on its way to it. */
export interface Point {
  readonly at: number;
  readonly value: number;
  readonly ramp?: boolean;
}

/**
 * A series whose ratchets a stepped cell counts, laid out over the laps [from, to) touches, one before and one after: each
 * lap's steps as they play there, copied and drawn, in one long lap (#1330). Any other series is itself.
 */
function unrolled(p: Pick<Plan, 'result' | 'statics'>, m: Series, from: number, to: number): Series {
  if (!m.ratcheted || !m.clock) return m;
  const lapAt = (at: number) => {
    const c = stepIn(p, m, at);
    return Number.isFinite(c) ? Math.floor(c / m.period) : 0;
  };
  const first = lapAt(from) - 1;
  const laps = Math.max(first + 1, lapAt(to)) - first + 2;
  const events: StepEvent[] = [];
  for (let k = 0; k < laps; k++)
    for (const e of m.ratcheted(first + k, m.base)) {
      const d = drawnOf(m, e, first + k);
      if (!d) continue;
      const { laps: _laps, chosen: _chosen, chance: _chance, chanceReads: _reads, options: _options, ...rest } = d;
      events.push({ ...rest, step: k * m.period + d.step });
    }
  const { ratcheted: _, drawn: _drawn, ...rest } = m;
  return { ...rest, events: events.sort((a, b) => a.step - b.step), period: laps * m.period, base: (m.base ?? 0) + first * m.period };
}

/** A series' step on a lap, as drawn (a step that doesn't play: null). */
const drawnOf = (m: Series, e: StepEvent, lap: number): StepEvent | null => (m.drawn ? m.drawn(e, lap, m.base) : e);

/** A series at a moment in its section's time, and the second to read it at there; itself, then, where no section steps it. */
function inTime(p: Pick<Plan, 'result' | 'statics'>, m: Series, at: number): { m: Series; at: number } {
  const s = m.section ? sectionTime(p.result, p.statics, m.section, at) : null;
  return s ? { m: { ...m, section: undefined, base: s.base * m.rate }, at: s.at } : { m, at };
}

/** A series at a moment as it plays there: in its section's time, its moving ratchets opened. */
function playingAt(p: Pick<Plan, 'result' | 'statics'>, of: Series, when: number): { m: Series; at: number } {
  const { m, at } = inTime(p, of, when);
  return { m: unrolled(p, m, at, at), at };
}

/** A series over [from, to) in its section's time: read anew in each window the section is on for, standing still between them. */
function overSections(p: Plan, m: Series, from: number, to: number, read: (m: Series, from: number, to: number, still: boolean) => Point[]): Point[] {
  const out: Point[] = [];
  for (let t = from; ;) {
    const s = sectionTime(p.result, p.statics, m.section!, t);
    const own = { ...m, section: undefined, base: (s?.base ?? 0) * m.rate };
    const end = Math.min(to, s?.until ?? Infinity);
    out.push(
      ...(s && !s.on
        ? read(own, s.at, s.at, true)
            .slice(0, 1)
            .map((x) => ({ at: t, value: x.value }))
        : read(own, t, end, false)),
    );
    if (end >= to - EPS || end <= t) return out;
    t = end;
  }
}

/** The step a series is at, its own counted from where its section started it. */
const stepIn = (p: Pick<Plan, 'result' | 'statics'>, m: Series, at: number): number => clocking(p.result, p.statics).map(m.clock!).stepAt(Math.max(0, at)) * m.rate - (m.base ?? 0);

export interface VoiceParam {
  readonly range: readonly [number, number] | null;
  readonly series: readonly Series[];
  /** It takes values below 0 (a compressor's dB): any other holds them at 0. */
  readonly signed?: boolean;
  /** Which of `series` are knobs written 0 that a renderer turns (decision 123, #1096): a note's track has a `unit` beside it. */
  readonly zero?: readonly number[];
  readonly env: Envelope | null;
  /** With `env`: its cell, as a series'. */
  readonly envCell?: string;
  /** A length that follows a tempo (decision 154), and no series. */
  readonly length?: Pace;
}

/**
 * A parameter over one note: points (held, or ramp: glide there), or an
 * envelope from `from` up to `peak` and down to its sustain, released after the note.
 */
/**
 * A voice's moving parameter over one note. A point whose value is NaN is not set there (decision 143, #1252: a rest in a
 * line the parameter reads): the voice's own value, as if the parameter weren't written; each reader says what that is.
 */
export type ParamTrack = (
  | {
      readonly kind: 'points';
      readonly points: readonly Point[];
      /** With an envelope in it, the shortest it holds (attack and decay): its release follows the note's end, a key's when it is let go. */
      readonly holds?: number;
    }
  | { readonly kind: 'env'; readonly from: number; readonly peak: number; readonly attack: number; readonly decay: number; readonly sustain: number; readonly release: number }
) & {
  /**
   * The track with each knob written 0 at 1 (decision 123, #1096): what a renderer scales when the knob is turned, so a
   * knob at 0 stays live. The track itself is what plays: at its range's bottom while the knob holds 0.
   */
  readonly unit?: ParamTrack;
};

/** A knob's written number (decision 123): the value of a cell of one number on no clock (`&cutoff .5`), or null. */
export function knobNumber(result: CompileResult, cell: string): number | null {
  const c = result.cells.get(cell);
  if (!c || c.voice || c.rate !== 0 || c.units?.length !== 1) return null;
  const a = c.units[0]!.atom as { kind: string; value?: number; alter?: number };
  return a.kind === 'note' && typeof a.value === 'number' && Number.isFinite(a.value) && !a.alter ? a.value : null;
}

/** The longest attack and decay of the envelopes in a sum, or −1 where it has none. */
const envelopeIn = (p: Plan, m: Series, at: number): number => {
  const inner = (x: Series) => envelopeIn(p, x, at);
  if (!m.env) return Math.max(-1, ...(m.sum?.terms ?? []).flatMap((t) => t.factors.map(inner)), ...[...(m.reads?.values() ?? [])].map(inner));
  const { attack, decay } = envelopeAt(p, m.envCell, m.env, at);
  return attack + decay;
};

/** An envelope as a note starting at `at` plays it: its moving slots read then (#411), the rest as written. */
export function envelopeAt<E extends { readonly attack: number; readonly decay: number; readonly sustain: number; readonly release: number } | null>(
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

/** An envelope over a note [from, to), 0 to 1 and back: with no attack it starts at its peak; its release after the note. */
function shaped({ attack, decay, sustain, release }: Envelope, from: number, to: number): Point[] {
  const held = Math.max(to, from + attack + decay + 0.003);
  return [
    { at: from, value: attack > 0 ? 0 : 1 },
    ...(attack > 0 ? [{ at: from + attack, value: 1, ramp: true }] : []),
    { at: from + Math.max(0.002, attack + decay), value: sustain, ramp: true },
    { at: held, value: sustain },
    { at: held + Math.max(0.005, release), value: 0, ramp: true },
  ];
}

/** A length given as a time, at the tempo in force at `at` (decision 154), to the microsecond as compile writes one. */
const lengthAt = (p: Plan, { clock, seconds }: Pace, at: number) => +(seconds * clocking(p.result, p.statics).pace(clock, at)).toFixed(6);
/** The same over [from, to): a point wherever the tempo changes. */
const lengthOver = (p: Plan, of: Pace, from: number, to: number): Point[] =>
  [from, ...clocking(p.result, p.statics).turns(of.clock, from, to)].map((at) => ({ at, value: lengthAt(p, of, at) }));

/** A moving value at one moment: its factors multiplied there, laid on its range (an envelope's slot at a note's start, #411). */
export function paramAt(p: Plan, prm: VoiceParam, at: number, unset = false): number {
  if (prm.length) return lengthAt(p, prm.length, at);
  // (read over a span past it, as a note's are: a span of EPS ends on a point that may already be the next lap's; `unset`:
  // an attribute's, a rest NaN, not set there, decision 143)
  return laidOn(
    prm,
    prm.series.reduce((a, m) => a * valueThen(levelSeries(p, m, at, at + 1, undefined, !!prm.signed, unset), at), 1),
  );
}

/** What a moving value holds over [from, to): its factors multiplied, laid on its range, an envelope among them from `from`; not set (NaN) where a factor rests. */
export function pointsOver(p: Plan, prm: VoiceParam, from: number, to: number): Point[] {
  if (prm.length) return lengthOver(p, prm.length, from, to);
  const series = prm.series.map((m) => levelSeries(p, m, from, to, undefined, !!prm.signed, true));
  return joined(prm.env ? [...series, shaped(envelopeAt(p, prm.envCell, prm.env, from), from, to)] : series, (xs) => laidOn(prm, product(xs)), from);
}

const laidOn = ({ range }: VoiceParam, x: number) => (range ? range[0] + (range[1] - range[0]) * x : x);

/** A voice's moving parameters over one note [at, at + dur). */
export function paramTracks(p: Plan, voice: string, at: number, dur: number, sent = false): Record<string, ParamTrack> | undefined {
  const vp = p.voiceParams.get(voice);
  if (!vp || Object.keys(vp).length === 0) return undefined;
  const out: Record<string, ParamTrack> = {};
  for (const [key, prm] of Object.entries(vp)) {
    // (what the note itself is made with isn't laid over it: a moving pan=, read at its start into its channel gains, as a
    // fixed one is, realize's `movingPan`, #696; a moving gain=, in its levels; a glide=, in its bends)
    if (key === 'pan' || key === 'gain' || key === 'glide') continue;
    // (what MIDI sends of a voice, its controllers, isn't the note's sound: laid by `midiControls`, decision 125, which
    // asks for those alone, `sent`)
    if (SENT_PARAMS.has(key) !== sent) continue;
    if (prm.length) {
      out[key] = { kind: 'points', points: lengthOver(p, prm.length, at, at + dur) };
      continue;
    }
    // (a rest in a factor's line sets nothing there: the point's value NaN, the voice's own, decision 143, #1252)
    const series = prm.series.map((m) => levelSeries(p, m, at, at + dur, undefined, !!prm.signed, true));
    // the factors, multiplied, at a time (those in `ones` read as 1: a knob written 0, for its `unit`)
    const track = (ones: ReadonlySet<number>): ParamTrack => {
      const of = (xs: readonly number[]) =>
        laidOn(
          prm,
          xs.reduce((a, x, i) => (ones.has(i) ? a : a * x), 1),
        );
      // an envelope per note: from the bottom of the range to its top scaled by the other factors (an accent, a knob) at the start
      if (prm.env && prm.range) return { kind: 'env', from: prm.range[0], peak: of(series.map((s) => valueThen(s, at))), ...envelopeAt(p, prm.envCell, prm.env, at) };
      const holds = Math.max(-1, ...prm.series.map((m) => envelopeIn(p, m, at)));
      return { kind: 'points', points: joined(series, of, at), ...(holds >= 0 ? { holds } : {}) };
    };
    out[key] = prm.zero?.length ? { ...track(new Set()), unit: track(new Set(prm.zero)) } : track(new Set());
  }
  return Object.keys(out).length ? out : undefined;
}

/**
 * Pitch of a step event, in semitones, looking tables up as they stand at `at`. `nth`: under `each` (#1245), the chord
 * built on the nth lowest note its `on=` holds, not the lowest.
 */
export function pitchOf(p: Plan, e: StepEvent, at: number, nth = 0): number {
  // (a sum of notes, decision 153: a note for each note of its own chord, and of each chord it adds; `nth` counts through them)
  const r = placeOf(p, e, at, ownNote(p, e, at, nth));
  if (!r) return NaN;
  const semis = semitones(p.result, r.root, r.position);
  return e.plus ? semis + addedTo(p, e, at, e.words?.each ? Math.floor(nth / eachOf(p, e, at)) : nth) : semis;
}

/** Which of its own chords the `nth` note of a step is on (`each`), the rest of `nth` counting what a sum adds (decision 153). */
export const ownNote = (p: Plan, e: StepEvent, at: number, nth: number): number => (!e.plus ? nth : e.words?.each ? nth % eachOf(p, e, at) : 0);

/** The notes a term of a sum holds at `at`, in semitones: a line's chord as it plays, a ramp's or a sum of values' value there. */
function heldBy(p: Plan, t: PlusTerms['terms'][number], at: number): number[] {
  const m = p.seriesOf(t.cell, null, t.shift);
  const held =
    m.lin || m.sum || p.result.cells.get(t.cell)?.loops
      ? modulation(p, m, at, at)
          .slice(0, 1)
          .map((x) => x.value)
      : chordAt(p, t.cell, at, 0, t.shift).tones.map((x) => x.semis);
  return held.length ? held.map((x) => t.sign * x) : [0];
}

/** What the sums a note is in add to it (decision 153), taking the `nth` choice of a note from each chord added. */
function addedTo(p: Plan, e: StepEvent, at: number, nth: number): number {
  let semis = 0;
  for (const { terms, constant } of e.plus ?? []) {
    semis += constant;
    for (const t of terms) {
      const held = heldBy(p, t, at);
      semis += held[nth % held.length]!;
      nth = Math.floor(nth / held.length);
    }
  }
  return semis;
}

/** Where a step event is on its grid at `at` (`pitchOf`, in the grid's own steps); null where it plays nothing. */
export function placeOf(p: Plan, e: StepEvent, at: number, nth = 0): Resolved | null {
  // (the tables it reads through as they stand, turning whether they also play or not: #167; its own cell, if played, as written)
  const now = shiftsAt(p.result, p.statics, at + EPS);
  const own = p.played.has(e.cell) ? playing(now, p.statics, e.cell) : now;
  const reader = p.result.cells.get(e.cell);
  // (a reader of a harmony that rests where it rests, or plays a figure over the chord in force: decision 120)
  if (reader?.gaps && (isPlayed(p.result, e.table) ? !e.tableShift && chordAt(p, e.table, at).rests : restsAt(p.result, e.table, own(e.table) + e.tableShift))) return null;
  const read = reader?.figure ? { value: figureIndex(p, e, reader, own, at), alter: 0 } : tapped(p.result, e, own);
  if (!Number.isFinite(read.value)) return null;
  // (on=&in: its degrees count from the table's degree nearest the lowest note &in holds in force, #1221; none held, a rest)
  const on = onOf(p, e);
  const from = on ? degreeOn(p, e, on, own, nth, at) : 0;
  if (!Number.isFinite(from)) return null;
  const t = from ? { ...read, value: read.value + from } : read;
  const found = resolveIn(p.result, e.table, e.tableShift, t.value, t.alter, own, (line, x, turns, alter) => chordEntry(p, line, at, x, turns, alter));
  return e.transpose ? { ...found, position: found.position + e.transpose } : found; // ^$n: grid steps up
}

/**
 * A note's pitch through its output's scale locks (`snap=`, #1246): each lock, the innermost first, moves the pitch of
 * what is inside it onto its table as the table stands at `at`, and what is outside a lock is added after it. `parts` are
 * the terms' semitones, each with how many locks it is inside; the output's constant semitones are placed by its locks.
 */
export function lockedPitch(p: Plan, o: Output, parts: readonly { readonly depth: number; readonly semis: number }[], at: number): number {
  const locks = o.locks ?? [];
  const by = new Array<number>(locks.length + 1).fill(0);
  for (const x of parts) by[Math.min(x.depth, locks.length)]! += x.semis;
  let v = 0;
  for (let d = locks.length; d >= 1; d--) v = snapTo(p, locks[d - 1]!, v + by[d]! + locks[d - 1]!.offset, at);
  return v + by[0]! + o.offset - locks.reduce((a, l) => a + l.offset, 0);
}

/**
 * A pitch `x` (semitones from the voice) moved onto a lock's table as it stands at `at` (#1246): to the nearest degree, a
 * tie going down (`snap` 0), the degree at or below it (1), at or above it (2), or left as it is (3). The table's degrees
 * are walked from its degree 0, as far as they rise: no reach is set, and a table that stops rising stops the walk.
 */
export function snapTo(p: Plan, lock: NonNullable<Output['locks']>[number], x: number, at: number): number {
  // (a choice read from a stepped cell where it acts, decision 143: a rest sets none, so the lock is off there, and so is
  // any number but 0, 1 and 2)
  const read = lock.snapFrom ? p.amountAt?.(lock.snapFrom, at) : lock.snap;
  const snap = read === null || read === undefined ? 3 : Math.round(read);
  if (!(snap === 0 || snap === 1 || snap === 2) || !Number.isFinite(x)) return x;
  const now = shiftsAt(p.result, p.statics, at + EPS);
  const pitch = (d: number) => {
    const r = resolveIn(p.result, lock.table, lock.tableShift, d, 0, now);
    return semitones(p.result, r.root, r.position);
  };
  let d = 0;
  let lo = pitch(0);
  if (!Number.isFinite(lo)) return x;
  // (down to a degree at or below it, then up to the last one at or below it)
  while (lo > x + EPS) {
    const q = pitch(d - 1);
    if (!(q < lo)) break;
    d--;
    lo = q;
  }
  for (;;) {
    const q = pitch(d + 1);
    if (!(q > lo) || q > x + EPS) break;
    d++;
    lo = q;
  }
  // (on the table, or below a table that falls no further: its lowest degree)
  if (Math.abs(x - lo) <= EPS || lo > x) return lo;
  const hi = pitch(d + 1);
  if (!(hi > lo)) return lo;
  return snap === 1 ? lo : snap === 2 ? hi : x - lo <= hi - x + EPS ? lo : hi;
}

/** How far each way `on=` looks for the table's degree nearest the note held (#1221): ten octaves of a heptatonic scale. */
const ON_REACH = 70;

/** The notes `on` holds in force at `at`, in semitones, low to high, each once (#1221, #1245); none where it rests. */
function heldOn(p: Plan, on: string, own: (name: string) => number, at: number): number[] {
  // (a line that steps holds the notes it plays, a melody's one at a time, #1308; a plain stack, or keys held, the numbers written)
  const c = p.result.cells.get(on);
  if (isPlayed(p.result, on) || (c?.clock && c.step && !isStacks(p.result, on))) {
    const now = chordAt(p, on, at);
    return now.rests ? [] : [...new Set(now.tones.map((t) => t.semis))].sort((a, b) => a - b);
  }
  // (where the line rests, none is held: a rest, unlatched, as gaps= is)
  if (restsAt(p.result, on, own(on))) return [];
  const pitch = (r: { root: string; position: number }) => semitones(p.result, r.root, r.position);
  const held = entries(p.result, on, own(on), true).map((x) => pitch(resolvePitch(p.result, on, x.value, x.alter, own)));
  // (a note that can't be placed places none: a rest, as before #1245)
  if (held.some((x) => !Number.isFinite(x))) return [];
  return [...new Set(held)].sort((a, b) => a - b);
}

/** The line `e` counts its degrees from under `on=` (#1221): its own cell's, else the nearest that splices it (#1272). */
const onOf = (p: Plan, e: StepEvent): string | undefined => p.result.cells.get(e.cell)?.on ?? e.on;

/**
 * How many chords a line under `each` builds where `e` starts, at `at` (#1245): one on each note its `on=` holds, at least
 * one. The caller asks it of a line under `each` alone.
 */
export function chordsOn(p: Plan, e: StepEvent, at: number): number {
  const added = (e.plus ?? []).flatMap((x) => x.terms).reduce((n, t) => n * heldBy(p, t, at).length, 1);
  return added * (e.words?.each ? eachOf(p, e, at) : 1);
}

/** The notes `on=` holds under a line with `each`, at least one. */
function eachOf(p: Plan, e: StepEvent, at: number): number {
  const on = onOf(p, e);
  if (!on) return 1;
  const now = shiftsAt(p.result, p.statics, at + EPS);
  const own = p.played.has(e.cell) ? playing(now, p.statics, e.cell) : now;
  return Math.max(1, heldOn(p, on, own, at).length);
}

/**
 * The degree of the table `e` reads nearest the nth lowest note `on` holds in force (#1221; the lowest but under `each`,
 * #1245), the nearer below on a tie: the degree a chord on the key held is built from. NaN where `on` holds none.
 */
function degreeOn(p: Plan, e: StepEvent, on: string, own: (name: string) => number, nth: number, at: number): number {
  const held = heldOn(p, on, own, at);
  if (!held.length) return NaN;
  const pitch = (r: { root: string; position: number }) => semitones(p.result, r.root, r.position);
  const lowest = held[Math.min(nth, held.length - 1)]!;
  // (the same note over the same tables, each turned as it is now: the same degree, asked for at every note of a line)
  const key = `${lowest}|${e.tableShift}${turnsUnder(p.result, e.table, own)}`;
  let cache = degreeCache.get(p.result);
  if (!cache) degreeCache.set(p.result, (cache = new Map()));
  const kept = cache.get(key);
  if (kept !== undefined) return kept;
  let best = 0;
  let gap = Infinity;
  for (let d = -ON_REACH; d <= ON_REACH; d++) {
    const g = Math.abs(pitch(resolveIn(p.result, e.table, e.tableShift, d, 0, own)) - lowest);
    if (g < gap - EPS) {
      best = d;
      gap = g;
    }
  }
  if (cache.size >= DEGREE_CACHE) cache.delete(cache.keys().next().value!); // (the oldest)
  cache.set(key, best);
  return best;
}

/** The degrees `degreeOn` found, by the note and the tables' turns, for each compiled program: a few hundred at most. */
const DEGREE_CACHE = 512;
const degreeCache = new WeakMap<Plan['result'], Map<string, number>>();

/** A table and each it is read through, down to the grid, with how far each is turned: all a degree's pitch depends on (`resolveIn`'s walk). */
function turnsUnder(result: Plan['result'], table: string, own: (name: string) => number): string {
  let out = '';
  let at = table;
  for (let guard = 0; guard < 64; guard++) {
    const c = result.cells.get(at);
    out += `|${at}:${c ? own(at) : ''}`;
    if (!c || c.root) break;
    at = c.over ?? c.context;
  }
  return out;
}

/**
 * A figure counts this many of its steps back one at a time to find where the chord in force was struck (decision 120); past
 * them, over a braid of stacks, it gallops and bisects (#1071); over any other table it walks on, to FIGURE_REACH.
 */
const FIGURE_WALK = 64;
const FIGURE_REACH = 4096;

/**
 * Which entry of the chord in force a figure's step reads (decision 120), as an index its table looks up (past the chord's
 * last tone a lap up): the steps counted since the chord was struck, on the reader's own clock, so a new chord starts
 * the figure again; `up` low to high over n laps of however many tones the chord has, `down` high to low, `updown` there
 * and back without repeating its ends, `played` as the chord is written (the order struck, decision 119), `pick` one of
 * them drawn from the reader's seed at each step. NaN where the table has no chord.
 */
function figureIndex(p: Plan, e: StepEvent, reader: NonNullable<ReturnType<Plan['result']['cells']['get']>>, own: (name: string) => number, at: number): number {
  const fig = reader.figure!;
  const table = e.table;
  const shift = own(table) + e.tableShift;
  // (the chord's tones, low to high by `v`, and which strike it is: as the line plays them, or by its numbers, #1308)
  const played = isPlayed(p.result, table);
  const chord = played ? chordAt(p, table, at, e.tableShift) : null;
  const es = chord ? chord.tones.map((t) => t.semis) : entries(p.result, table, shift, true).map((x) => x.value + x.alter);
  const k = es.length;
  if (k === 0) return NaN;
  const turnThen = (then: number) =>
    played ? chordAt(p, table, then, e.tableShift).turn : struckTurn(p.result, table, shiftsAt(p.result, p.statics, then + EPS)(table) + e.tableShift);
  const turn = chord ? chord.turn : struckTurn(p.result, table, shift);
  // (the steps since the chord was struck, on the reader's clock: how far back the same chord is in force. Through a braid
  // of stacks a turn is the absolute step it was struck on, and the braid only turns forward in time, so once a step back
  // is out of the chord, every step before it is too: the first FIGURE_WALK steps one at a time, then doubling and halving,
  // so a chord held for hours costs a few dozen reads a note and the figure never stops moving, #1071. Any other table's
  // turn can come back, a key whose tonic steps D F D, so it walks one step at a time, to FIGURE_REACH)
  let count = 0;
  let step = 0;
  if (reader.clock) {
    const tm = clocking(p.result, p.statics).map(reader.clock);
    const rate = reader.rate || 1;
    step = Math.floor(tm.stepAt(Math.max(0, at)) * rate + EPS);
    // (a harmony struck anew at a load, the keys held: none of its steps before then counts, #1222)
    // (nor one before the section that steps it started it again, #1321)
    const since = Math.max(p.struck?.get(table) ?? -Infinity, sectionTime(p.result, p.statics, table, at)?.since ?? -Infinity);
    const inChord = (back: number) => {
      if (step - back < 0) return false;
      const then = tm.q((step - back) / rate);
      if (!Number.isFinite(then) || then < 0 || then < since - EPS) return false;
      return turnThen(then) === turn;
    };
    const stacks = isStacks(p.result, table);
    const walk = stacks ? FIGURE_WALK : FIGURE_REACH;
    while (count < walk && inChord(count + 1)) count++;
    if (stacks && count === FIGURE_WALK) {
      // (count is in the chord; find the first step back that isn't, by doubling, then the edge between, by halving)
      let out = count * 2;
      while (inChord(out)) {
        count = out;
        out *= 2;
      }
      while (out - count > 1) {
        const mid = Math.floor((count + out) / 2);
        if (inChord(mid)) count = mid;
        else out = mid;
      }
    }
  }
  const total = fig.laps * k;
  let at_: number;
  if (fig.kind === 'up' || fig.kind === 'played') at_ = count % total;
  else if (fig.kind === 'down') at_ = total - 1 - (count % total);
  else if (fig.kind === 'updown') {
    const len = Math.max(1, 2 * total - 2);
    const r = count % len;
    at_ = r < total ? r : len - r;
  } else at_ = Math.floor(draw(reader.seed, step) * total);
  const lap = Math.floor(at_ / k);
  const i = at_ - lap * k;
  // (low to high, a tie by where it is written; `played` as written)
  const order =
    fig.kind === 'played'
      ? es.map((_, j) => j)
      : es
          .map((v, j) => ({ v, j }))
          .sort((a, b) => a.v - b.v || a.j - b.j)
          .map((x) => x.j);
  return order[i]! + lap * k;
}

/** A draw in [0, 1) keyed on a seed and a step: the same every time (a figure's `pick`). */
function draw(seed: number, step: number): number {
  let h = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(step | 0, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * A modulating term over [from, to): its value at `from`, then each change
 * (hold between steps). Rests hold the previous value; a static term holds
 * its first.
 */
export function modulation(p: Plan, m: Series, from: number, to: number, pick?: number): Point[] {
  // (a sum of values: semitones, as it says, decision 151)
  if (m.sum) return levelSeries(p, m, from, to, undefined, true).map((x) => ({ ...x, value: m.sign * x.value }));
  if (m.events.length === 0) return [{ at: from, value: 0 }];
  // (a line whose words place its chords, held under another: each as it plays them, #1308)
  if (m.words) {
    const { line, shift } = m.words;
    return [from, ...strikesIn(p, line, from, to, shift)].map((at) => {
      const { tones } = chordAt(p, line, at, 0, shift);
      return { at, value: tones.length ? m.sign * tones[(pick ?? 0) % tones.length]!.semis : 0 };
    });
  }
  if (!m.clock) return [{ at: from, value: m.sign * pitchOf(p, entryOf(m, m.events[0], pick), from) }];
  if (m.section) return overSections(p, m, from, to, (x, a, b) => modulation(p, x, a, b, pick));
  if (m.ratcheted) return modulation(p, unrolled(p, m, from, to), from, to, pick);
  if (m.lin) return rampedSeries(p, m, from, to, (e, at) => m.sign * pitchOf(p, e, at));
  if (pick !== undefined) {
    // (one entry of each chord, the pick-th, wrapping where a chord has fewer: #978)
    // (each step kept where it is that entry of its chord on the laps it plays: <[0,4] [2,5]> picks within each lap's)
    return modulation(p, { ...m, events: m.events.filter((e) => entryOf(m, e, pick) === e) }, from, to);
  }
  const tm = clocking(p.result, p.statics).map(m.clock);
  let c0 = stepIn(p, m, from);
  let c1 = stepIn(p, m, to);
  // (a clock gone wild: hold where it was — the series keeps its first value)
  if (!Number.isFinite(c0)) c0 = 0;
  if (!Number.isFinite(c1)) c1 = c0;
  const out: Point[] = [];
  const lap0 = Math.floor(c0 / m.period);
  const last = inForce(m, c0);
  out.push({ at: from, value: last ? m.sign * pitchOf(p, last, from) : 0 });
  for (let lap = lap0; lap * m.period < c1; lap++) {
    for (const e of m.events) {
      const s = lap * m.period + e.step;
      if (s <= c0 + EPS || s >= c1 - EPS) continue;
      // (as drawn on its lap: a helix's span, decision 113; a step that doesn't play holds the one before)
      const d = drawnOf(m, e, lap);
      if (!d) continue;
      const at = tm.q((s + (m.base ?? 0)) / m.rate);
      // (a reader that rests with its harmony, decision 120: a held note keeps its pitch through the rest)
      const value = m.sign * pitchOf(p, d, at);
      if (Number.isFinite(value)) out.push({ at, value });
    }
  }
  return out;
}

/**
 * The lap step c of a series falls in, a hair (EPS) early: a step computed from seconds lands a float's width either
 * side of a lap's start, and one just before it is that lap's start, not the end of the lap before. Every reader of a
 * lap takes it here: a level (#341), a ramped line (`ramp`) and the step in force (#459).
 */
function lapOf(c: number, period: number): number {
  return Math.floor((c + EPS) / period);
}

/** The step in force at step c of a series, as drawn on its lap: the last one starting at or before it (this lap or the one before). */
function inForce(m: Series, c: number): StepEvent | null {
  const lap0 = lapOf(c, m.period);
  for (const lap of [lap0, lap0 - 1]) {
    let last: StepEvent | null = null;
    for (const e of m.events) if (lap * m.period + e.step <= c + EPS) last = drawnOf(m, e, lap) ?? last;
    if (last) return last;
  }
  return null;
}

/**
 * The entries of the chord a step belongs to (a step alone: itself), in the order written: those at its step that play
 * on its laps (`<0 4>` is no chord, each a lap's; `[0, <2 4>]` is 0 with 2, then 0 with 4).
 */
const chordOf = (m: Series, e: StepEvent): StepEvent[] =>
  m.events.filter(
    (x) =>
      Math.abs(x.step - e.step) < EPS && (!x.laps || !e.laps || (x.laps.of === e.laps.of && x.laps.is === e.laps.is)) && JSON.stringify(x.ratchets) === JSON.stringify(e.ratchets),
  );

/** A chord's pick-th entry, wrapping (no pick: the step itself). */
const entryOf = (m: Series, e: StepEvent, pick?: number): StepEvent => {
  if (pick === undefined) return e;
  const chord = chordOf(m, e);
  return chord[pick % chord.length];
};

/**
 * How many entries the chord a held pitch term holds at a time has (#978): a chord held under the term that starts notes
 * voices each note once an entry, as Strudel's `add` does (`n("[0,4,7]").add("<0 12>")` plays the chord on each step).
 * A step alone, a ramped term (it reads a chord's first entry) and an empty one: 1.
 */
export function chordSizeAt(p: Plan, of: Series, when: number): number {
  const { m, at } = playingAt(p, of, when);
  if (m.lin) return 1;
  if (m.events.length === 0) return 1;
  if (m.words) return Math.max(1, chordAt(p, m.words.line, at, 0, m.words.shift).tones.length);
  if (!m.clock) return chordOf(m, m.events[0]!).length;
  const c = stepIn(p, m, at);
  const lap = lapOf(Number.isFinite(c) ? c : 0, m.period);
  const e = inForce(m, Number.isFinite(c) ? c : 0);
  // (the entries at its step that play on the lap it is in force on: this lap's, or the lap before's held into it)
  if (!e) return 1;
  const on = [lap, lap - 1].find((l) => drawnOf(m, e, l));
  if (on === undefined) return chordOf(m, e).length;
  return m.events.filter((x) => Math.abs(x.step - e.step) < EPS && (!x.laps || ((on % x.laps.of) + x.laps.of) % x.laps.of === x.laps.is) && soundsOnce(x.ratchets, on)).length;
}

/**
 * A held series' step in force at a time (a kit read under the term that starts notes: the number that picks the
 * member, decision 029); a static one holds its first.
 */
export function heldAt(p: Plan, of: Series, when: number): StepEvent | null {
  const { m, at } = playingAt(p, of, when);
  if (m.events.length === 0) return null;
  if (!m.clock) return m.events[0];
  const c = stepIn(p, m, at);
  return inForce(m, Number.isFinite(c) ? c : 0);
}

/**
 * The step a series sounds at a time, as drawn on its lap: null where it rests there (decision 143: a moving amount read
 * at a step, where a rest sets nothing). A static one sounds its first.
 */
export function soundingAt(p: Pick<Plan, 'result' | 'statics'>, of: Series, when: number): StepEvent | null {
  const { m, at } = playingAt(p, of, when);
  if (m.events.length === 0) return null;
  if (!m.clock) return m.events[0];
  const c = stepIn(p, m, at);
  if (!Number.isFinite(c)) return null;
  const lap0 = lapOf(c, m.period);
  // (this lap's step under c, or a step of the lap before held into it)
  for (const lap of [lap0, lap0 - 1]) {
    let found: StepEvent | null = null;
    for (const e of m.events) {
      const s = lap * m.period + e.step;
      if (s <= c + EPS && c < s + e.duration - EPS) found = drawnOf(m, e, lap) ?? found;
    }
    if (found) return found;
  }
  return null;
}

/**
 * A ramped series (ramp) over [from, to): the value at `from`, a ramp to each
 * step's value as it starts, and to the value at `to`. Values ramp from one
 * step's start to the next; the last holds until the braid starts again (a
 * step). Chords use their first value.
 */
/**
 * A line's events indexed by step (#929): sorted by where they start, with the longest's length, so a read finds the
 * events that can sound at a step, or that start or end inside a window, by binary search rather than over every event.
 * Built once for each list of events (a series keeps its list) and kept while the list lives.
 */
interface StepIndex {
  /** The events by their step, and those steps, in order. */
  readonly byStep: readonly StepEvent[];
  readonly steps: Float64Array;
  /** The longest event, in steps: an event sounding at a step starts at most this far before it. */
  readonly longest: number;
  /**
   * A ramp's points, in step order, and their steps: the events written at each, the last first (as a map keeps the last),
   * an alternation's or a choice's options all there, each for the laps it plays on (#1347).
   */
  readonly starts: readonly (readonly StepEvent[])[];
  readonly startSteps: Float64Array;
}
const INDEXES = new WeakMap<readonly StepEvent[], StepIndex>();
function stepIndex(events: readonly StepEvent[]): StepIndex {
  const known = INDEXES.get(events);
  if (known) return known;
  const byStep = [...events].sort((a, b) => a.step - b.step);
  const starts: StepEvent[][] = [];
  for (const e of byStep) {
    const at = starts.at(-1);
    if (at && e.step - at[0]!.step < EPS) at.unshift(e);
    else starts.push([e]);
  }
  const index: StepIndex = {
    byStep,
    steps: Float64Array.from(byStep, (e) => e.step),
    longest: byStep.reduce((a, e) => Math.max(a, e.duration), 0),
    starts,
    startSteps: Float64Array.from(starts, (es) => es[0]!.step),
  };
  INDEXES.set(events, index);
  return index;
}
/** The first place in `xs` (ascending) at or past `x`. */
function firstFrom(xs: Float64Array, x: number): number {
  let lo = 0;
  let hi = xs.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (xs[mid]! < x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function rampedSeries(p: Plan, m: Series, from: number, to: number, valueOf: (e: StepEvent, at: number) => number): Point[] {
  const tm = clocking(p.result, p.statics).map(m.clock!);
  const { byStep, steps, longest, starts, startSteps } = stepIndex(m.events);
  const at = (c: number) => tm.q((c + (m.base ?? 0)) / m.rate);
  // (what starts at a place on a lap: its step as drawn there; a place no step starts at while one before it still sounds
  // (`<.4 [.1 .2]>` halfway through .4) is none of the ramp's points, `undefined`; where nothing sounds it is a rest, null)
  const startAt = (k: number, lap: number): StepEvent | null | undefined => {
    const es = starts[k]!;
    for (const e of es) {
      const d = drawnOf(m, e, lap);
      if (d) return d;
    }
    if (!es.every((e) => e.laps || e.chosen)) return null;
    const c = startSteps[k]!;
    for (let i = firstFrom(steps, c - longest - EPS); i < byStep.length && steps[i]! < c - EPS; i++)
      if (steps[i]! + byStep[i]!.duration > c + EPS && drawnOf(m, byStep[i]!, lap)) return undefined;
    return null;
  };
  const value = (e: StepEvent | null, time: number) => (e ? valueOf(e, time) : 0);
  // (the nearest place that is a point, from the kth of a lap on, a lap's end to the next's start: every lap has one)
  const point = (k: number, lap: number, by: 1 | -1) => {
    for (let n = 0; ; n++) {
      if (k < 0) [k, lap] = [starts.length - 1, lap - 1];
      if (k >= starts.length) [k, lap] = [0, lap + 1];
      const e = startAt(k, lap);
      if (e !== undefined || n > 2 * starts.length) return { k, c: lap * m.period + startSteps[k]!, lap, e: e ?? null };
      k += by;
    }
  };
  // the value at step c: between the step before and the step after (laps wrap)
  const valueAt = (c: number) => {
    const lap = lapOf(c, m.period);
    // (the last start at or before it: by search, #929)
    const k = firstFrom(startSteps, c - lap * m.period + EPS);
    const a = point(k - 1, lap, -1);
    const va = value(a.e, at(a.c));
    const b = point(a.k + 1, a.lap, 1);
    // a ramp comes round (#1030): its last step ramps to the next lap's first as that lap draws it; with edge, the last
    // value holds, and starting again is a step
    if (b.lap > a.lap && m.edge) return va;
    return va + ((value(b.e, at(b.c)) - va) * (c - a.c)) / Math.max(EPS, b.c - a.c);
  };
  let c0 = stepIn(p, m, from);
  let c1 = stepIn(p, m, to);
  // (a clock gone wild: hold where it was — the series keeps its first value)
  if (!Number.isFinite(c0)) c0 = 0;
  if (!Number.isFinite(c1)) c1 = c0;
  const out: Point[] = [{ at: from, value: valueAt(c0), ramp: false }];
  for (let lap = Math.floor(c0 / m.period); lap * m.period < c1; lap++) {
    const base = lap * m.period;
    // (the starts inside the window on this lap, by search, #929)
    for (let k = firstFrom(startSteps, c0 - base); k < starts.length && startSteps[k]! + base < c1; k++) {
      const c = base + startSteps[k]!;
      const e = c > c0 + EPS && c < c1 - EPS ? startAt(k, lap) : undefined;
      if (e !== undefined) out.push({ at: at(c), value: value(e, at(c)), ramp: !m.edge || k > 0 });
    }
  }
  out.push({ at: to, value: valueAt(c1 - 1e-6), ramp: true }); // just before the end, not the next pass's start
  return out;
}

/**
 * A level's value: as written, or, where the line reads a table of levels (`over=&accent`, #1261), that table's entry
 * at its index, the last past its end and the first before its start (an index held at the table's edge, not turned):
 * `&accent map=amp 1 .6` read by `&hits.hit` is 1 on a lap's first hit and .6 on every other.
 */
function throughTable(result: CompileResult, e: StepEvent): number {
  const t = result.cells.get(e.table);
  if (!t || t.root || !t.units.length) return e.value + e.alter;
  const i = Math.min(t.units.length - 1, Math.max(0, Math.round(e.value + e.alter)));
  const a = t.units[i]!.atom;
  return a.kind === 'note' ? a.value + a.alter : a.kind === 'chord' ? a.notes[0]! + a.alters[0]! : e.value + e.alter;
}

/**
 * A level line as one note of a chord reads it (decision 156): of each chord of levels, `[1,.5,.3]`, its own, paired as
 * written, the last for the notes past it; a single level is every note's. Read by no chord's note (`tone` absent), a chord
 * of levels is its loudest.
 */
export function levelFor(m: Series, tone: number | undefined): Series {
  if (tone === undefined) return m;
  const made = tonesOf.get(m) ?? new Map<number, Series>();
  tonesOf.set(m, made);
  const known = made.get(tone);
  if (known) return known;
  const mine = (es: readonly StepEvent[]) => (es.some((e) => e.tone) ? es.filter((e) => !e.tone || e.tone.at === Math.min(tone, e.tone.of - 1)) : es);
  const { sum, ratcheted } = m;
  const one: Series = {
    ...m,
    events: mine(m.events),
    ...(ratcheted ? { ratcheted: (lap: number, base?: number) => mine(ratcheted(lap, base)) } : {}),
    ...(sum ? { sum: { ...sum, terms: sum.terms.map((t) => ({ ...t, factors: t.factors.map((f) => levelFor(f, tone)) })) } } : {}),
  };
  made.set(tone, one);
  return one;
}
const tonesOf = new WeakMap<Series, Map<number, Series>>();

/** Values through a curve (`map=&curve`, decision 156); a ramp turns where the curve does. */
function throughCurve(points: readonly Point[], curve: readonly number[], signed: boolean): Point[] {
  const held = (x: number) => (Number.isNaN(x) ? x : signed ? along(curve, x) : Math.max(0, along(curve, x)));
  const end = curve.length - 1;
  return points.flatMap((x, i): Point[] => {
    const was = points[i - 1];
    const turns: Point[] = [];
    if (x.ramp && was && end > 0 && x.at > was.at) {
      const [a, b] = [was.value * end, x.value * end];
      for (let k = Math.ceil(Math.max(0, Math.min(a, b))); k <= Math.min(end, Math.max(a, b)); k++)
        if (k !== a && k !== b) turns.push({ at: was.at + ((x.at - was.at) * (k - a)) / (b - a), value: held(k / end), ramp: true });
      turns.sort((p, q) => p.at - q.at);
    }
    return [...turns, { ...x, value: held(x.value) }];
  });
}

/**
 * A volume stream over [from, to): its level at `from`, then each change.
 * Levels are the values as written (map=amp: 1 full, 0 silent); a rest is
 * silence; a stream that doesn't move holds its first value.
 */
export function levelSeries(p: Plan, m: Series, from: number, to: number, written?: number, signed = false, unset = false): Point[] {
  if (m.curve !== undefined) {
    const { curve: table, ...read } = m;
    const curve = curveOf(p.result, table);
    return curve ? throughCurve(levelSeries(p, read, from, to, written, true, unset), curve, signed) : levelSeries(p, read, from, to, written, signed, unset);
  }
  if (m.env) return shaped(envelopeAt(p, m.envCell, m.env, from), from, to);
  // a sum of values (decision 079): its terms, each its factors multiplied by its weight, and the constant, at each change
  // of any (a comparison met or not there, #1258). Not set where none of its cells is, as a line that rests is not
  if (m.sum) {
    const { terms, constant, share } = m.sum;
    const parts = terms.flatMap((t) => [...t.factors, ...t.gates.map((g) => g.series)].map((x) => levelSeries(p, x, from, to, written, true, true)));
    const sum = (xs: readonly number[]) => {
      let [v, k, set] = [constant, 0, !terms.length || !unset];
      for (const t of terms) {
        let x = t.weight;
        for (const _ of t.factors) x *= xs[k++]!;
        for (const g of t.gates) if (!holdsGate(xs[k++]! || 0, g.op, g.edge)) x = Number.isNaN(x) ? x : 0;
        if (Number.isNaN(x)) continue;
        set = true;
        v += x;
      }
      if (!set) return NaN;
      return share ? Math.min(1, Math.max(0, v)) : signed ? v : Math.max(0, v);
    };
    return joined(parts, sum, from);
  }
  // (a value is what it says: at 0 or above as written, below 0 held at 0 as a level or a factor, signed as a term of a sum)
  const val = (e: StepEvent) => {
    const v = throughTable(p.result, e);
    return m.db ? Math.pow(10, v / 20) : signed ? v : Math.max(0, v);
  };
  const none = signed ? -Infinity : -1;
  if (m.events.length === 0) return [{ at: from, value: 0 }];
  // (where the note was written says its first level alone: a section that starts again under it starts its levels again, #1346)
  if (m.section) return overSections(p, m, from, to, (x, a, b, still) => levelSeries(p, x, a, b, still || a !== from ? undefined : written, signed, unset));
  if (m.ratcheted && m.clock) return levelSeries(p, unrolled(p, m, Math.min(from, written ?? from), to), from, to, written, signed, unset);
  // (a line that splices sums of values, decision 097: each step that reads one is that sum while it lasts)
  if (m.reads?.size) return readingSeries(p, m, from, to, written, val, signed, unset);
  if (!m.clock) return [{ at: from, value: val(m.events[0]) }];
  if (m.lin) return rampedSeries(p, m, from, to, (e) => val(e)).map((x) => ({ ...x, value: signed ? x.value : Math.max(0, x.value) }));
  const tm = clocking(p.result, p.statics).map(m.clock);
  let c0 = stepIn(p, m, from);
  let c1 = stepIn(p, m, to);
  // (a clock gone wild: hold where it was — the series keeps its first value)
  if (!Number.isFinite(c0)) c0 = 0;
  if (!Number.isFinite(c1)) c1 = c0;
  // the level at a step: the event sounding there (chords: the loudest), else silence
  const { byStep, steps, longest } = stepIndex(m.events);
  const levelAt = (c: number) => {
    const lap = lapOf(c, m.period);
    const local = c - lap * m.period;
    let best = none;
    // (only the events that can sound here: those starting from the longest's length before it, by search, #929)
    for (let k = firstFrom(steps, local - longest - EPS); k < byStep.length && steps[k]! <= local + EPS; k++) {
      const e = byStep[k]!;
      if (!(local >= e.step - EPS && local < e.step + e.duration - EPS)) continue;
      const d = drawnOf(m, e, lap);
      if (d) best = Math.max(best, val(d));
    }
    // (a rest: silence in a mix; read by an attribute, `unset`, not set there, decision 143, #1252)
    return best === none ? (unset ? NaN : 0) : best;
  };
  // (a note's level is read where it is written, before a swung meter's swing (#287): at the step of this line, as written,
  // that holds the note's written time; a level line on 16n under a lean gives a straight stroke its own level)
  const w = written === undefined ? NaN : clocking(p.result, p.statics).written(m.clock).stepAt(Math.max(0, written)) * m.rate - (m.base ?? 0);
  const out: Point[] = [{ at: from, value: levelAt(Number.isFinite(w) ? w : c0) }];
  const edges = new Set<number>();
  for (let lap = Math.floor(c0 / m.period); lap * m.period < c1; lap++) {
    const base = lap * m.period;
    // (the events that start or end inside the window on this lap, by search, #929)
    for (let k = firstFrom(steps, c0 - base - longest - EPS); k < byStep.length && steps[k]! + base < c1; k++) {
      const e = byStep[k]!;
      for (const s of [base + e.step, base + e.step + e.duration]) if (s > c0 + EPS && s < c1 - EPS) edges.add(s);
    }
  }
  for (const s of [...edges].sort((a, b) => a - b)) {
    const value = levelAt(s + EPS * 10);
    if (!Object.is(value, out[out.length - 1].value)) out.push({ at: tm.q((s + (m.base ?? 0)) / m.rate), value });
  }
  return out;
}

/**
 * A line whose steps splice sums of values (decision 097), over [from, to): at each of its edges and each change of a sum
 * it reads, the level of the step sounding then, a step that reads a sum that sum's level at that moment. A step that
 * holds a number is read as `levelSeries` reads it.
 */
function readingSeries(p: Plan, m: Series, from: number, to: number, written: number | undefined, val: (e: StepEvent) => number, signed: boolean, unset: boolean): Point[] {
  const read = new Map([...m.reads!].map(([name, s]) => [name, levelSeries(p, s, from, to, written, signed)]));
  const none = signed ? -Infinity : -1;
  const tm = m.clock ? clocking(p.result, p.statics).map(m.clock) : null;
  const stepAt = (t: number) => (tm ? stepIn(p, m, t) : 0);
  // (the step sounding at a moment, as drawn on its lap: a chord's loudest, a step that reads a sum its sum's level)
  const levelAt = (t: number) => {
    const c = stepAt(t) + EPS * 10;
    const lap = lapOf(c, m.period);
    const local = c - lap * m.period;
    let best = none;
    let ramp = false;
    for (const e of tm ? m.events : m.events.slice(0, 1)) {
      if (tm && !(local >= e.step - EPS && local < e.step + e.duration - EPS)) continue;
      const d = drawnOf(m, e, lap);
      if (!d) continue;
      const s = d.reads ? read.get(d.reads) : undefined;
      const v = s ? valueThen(s, t) : val(d);
      if (v > best) [best, ramp] = [v, !!s && s.some((x) => x.ramp && Math.abs(x.at - t) < EPS)];
    }
    return { value: best === none ? (unset ? NaN : 0) : best, ramp };
  };
  const times = new Set<number>([from]);
  for (const s of read.values()) for (const x of s) if (x.at > from + EPS && x.at < to - EPS) times.add(x.at);
  if (tm) {
    const c0 = stepAt(from);
    const c1 = stepAt(to);
    for (let lap = Math.floor(c0 / m.period); lap * m.period < c1; lap++)
      for (const e of m.events)
        for (const s of [lap * m.period + e.step, lap * m.period + e.step + e.duration]) if (s > c0 + EPS && s < c1 - EPS) times.add(tm.q((s + (m.base ?? 0)) / m.rate));
  }
  const out: Point[] = [];
  for (const at of [...times].sort((a, b) => a - b)) {
    const { value, ramp } = levelAt(at);
    const last = out[out.length - 1];
    if (!last || !Object.is(value, last.value) || ramp) out.push({ at, value, ...(ramp ? { ramp: true } : {}) });
  }
  return out;
}

/**
 * A series' value at a time: held series hold their last point; ramped ones
 * (any point with ramp) are interpolated between the points around it.
 */
export function valueThen(s: readonly Point[], time: number): number {
  let i = 0;
  for (let k = 0; k < s.length; k++) if (s[k].at <= time + EPS) i = k;
  return between(s, i, time);
}

/** The value at a time whose last point is the ith. */
function between(s: readonly Point[], i: number, time: number): number {
  const a = s[i]!;
  const next = s[i + 1];
  return !next?.ramp || Math.abs(a.at - time) < EPS ? a.value : a.value + ((next.value - a.value) * (time - a.at)) / Math.max(EPS, next.at - a.at);
}

/** Values multiplied: levels, a share's factors. */
export const product = (xs: readonly number[]): number => xs.reduce((a, x) => a * x, 1);
export const total = (xs: readonly number[]): number => xs.reduce((a, x) => a + x, 0);

/**
 * Several streams over one span as one: `combine` of their values at each moment any of them changes (a sum of semitones,
 * a product of levels), ramped where one ramps there; just `combine` of nothing at `from` where there is none. A step one
 * takes while another is on its way stays a step: there up to it, and from it on. In one pass over the points (a drone's
 * note is long: a search at each would be quadratic).
 */
export function joined(parts: readonly (readonly Point[])[], combine: (values: readonly number[], at: number) => number, from: number): Point[] {
  if (!parts.length) return [{ at: from, value: combine([], from) }];
  const times = [...new Set(parts.flatMap((s) => s.map((x) => x.at)))].sort((a, b) => a - b);
  const last = parts.map(() => 0);
  const out: Point[] = [];
  for (const at of times) {
    let ramp = false;
    const before: number[] = [];
    const now = parts.map((s, k) => {
      let i = last[k]!;
      let to: Point | undefined;
      while (i + 1 < s.length && s[i + 1]!.at <= at + EPS) {
        i++;
        if (s[i]!.ramp && Math.abs(s[i]!.at - at) < EPS) to = s[i];
      }
      const value = between(s, i, at);
      const under = !!s[i + 1]?.ramp && Math.abs(s[i]!.at - at) >= EPS;
      if (to || under) ramp = true;
      before.push(to ? to.value : under ? value : s[last[k]!]!.value);
      last[k] = i;
      return value;
    });
    const value = combine(now, at);
    if (ramp && out.length) {
      const to = combine(before, at);
      out.push({ at, value: to, ramp });
      if (Object.is(to, value)) continue;
    }
    out.push({ at, value });
  }
  return out;
}
