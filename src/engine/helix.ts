/**
 * Helix arithmetic: pure functions of a compiled program and the shifts — a cell's entries as
 * turned, a number resolved through its tables down to a grid, positions as pitches and colours.
 */
import type { Atom, Pick } from './ast';
import type { CompileResult, ResolvedCell, Shifts, Unit } from './program';
import { ROOT, codeShifts } from './program';
import { midiOf, mod } from '../theory/modes';
import { leaves, mapLeaves } from './subseq';

export interface Entry {
  readonly value: number;
  readonly alter: number;
}

/** One lap of `name`'s helix, measured in the grid it sits on. */
export function period(result: CompileResult, name: string, ctx?: string): number {
  const c = result.cells.get(name);
  if (!c) return 12;
  if (c.root) return c.cycle;
  if (c.scan) return c.scan.lap; // a scan's lap is the sum of its intervals
  return result.cells.get(c.over ?? ctx ?? c.context)?.cycle ?? 12;
}

/**
 * The braid shifted by `shift`: list braids rotate (entries that wrap climb a
 * lap of the grid below); generated braids are read from index `shift` on.
 * Either way, entry i of the result is entry i + shift of the original helix. Read as values (a term of a sum of
 * values, `[&x[>>1] * .5]`, #1257), `climbs` is false: values have no lap to climb, and wrap as they are.
 */
export function shiftedUnits(result: CompileResult, name: string, shift: number, ctx?: string, climbs = true): Unit[] {
  const c = result.cells.get(name)!;
  // (a sum of notes is its first line's steps: it turns as that line does, decision 153)
  if (c.plus && shift) return c.units.map((u) => (u.atom.kind === 'ref' ? { ...u, atom: { ...u.atom, shift: u.atom.shift + shift } } : u));
  return rotated(c.units, shift, () => (climbs ? period(result, name, ctx) : 0));
}

/** `units` rotated by `shift`, the ones that wrap climbing `lap()` per lap (a subsequence with every number in it): the first `n` of them. */
function rotated(units: readonly Unit[], shift: number, lap: () => number, n = units.length): Unit[] {
  const k = units.length;
  if (k === 0 || shift === 0) return units.slice(0, n);
  const p = lap();
  const laps = Math.floor(shift / k);
  const r = shift - laps * k;
  return Array.from({ length: Math.min(k, n) }, (_, i) => {
    const u = units[(i + r) % k];
    const climb = p * (laps + (i + r >= k ? 1 : 0));
    if (climb === 0) return u;
    const atom = mapLeaves(u.atom, (a) =>
      a.kind === 'note'
        ? { ...a, value: a.value + climb }
        : a.kind === 'choice'
          ? { ...a, values: a.values.map((x) => x + climb) }
          : a.kind === 'chord'
            ? { ...a, notes: a.notes.map((x) => x + climb) }
            : a,
    );
    return atom === u.atom ? u : { ...u, atom };
  });
}

const turnCache = new WeakMap<CompileResult, Map<string, readonly Unit[]>>();

/**
 * The entries a table turns through, in order: its steps, and a subsequence's each one (`[a b] c` turns a, b, c), since
 * a table turns by its braid's own steps (#122). Without a subsequence, its units as written. Shared: don't change it.
 */
export function tableUnits(result: CompileResult, name: string): readonly Unit[] {
  let cache = turnCache.get(result);
  if (!cache) turnCache.set(result, (cache = new Map()));
  let us = cache.get(name);
  if (us) return us;
  const c = result.cells.get(name)!;
  if (!c.units.some((u) => u.atom.kind === 'seq')) us = c.units;
  else us = c.units.flatMap((u) => (u.atom.kind === 'seq' ? leaves(u.atom).map((atom) => ({ atom, repeat: 1, subdivide: 1, elongate: 1 })) : [u]));
  cache.set(name, us);
  return us;
}

/**
 * A braid every step of which is a stack (`[0,2,4] [5,7,9]`), or a rest between stacks (`[0,2,4] ~ [5,7,9]`, #1052):
 * read through, it is the chord in force (#95). A cell spliced that is such a braid is stacks as well (#1308).
 */
export const isStacks = (result: CompileResult, name: string): boolean => {
  let cache = stacksCache.get(result);
  if (!cache) stacksCache.set(result, (cache = new Map()));
  const kept = cache.get(name);
  if (kept !== undefined) return kept;
  cache.set(name, false); // (a cell that splices itself is none)
  const us = tableUnits(result, name);
  const chord = ({ atom: a }: Unit) => a.kind === 'chord' || (a.kind === 'ref' && isStacks(result, a.name));
  // (a sum of notes with a chord among its terms is a chord on each of its notes, decision 153)
  const added = !!us.length && !!result.cells.get(name)!.plus?.terms.some((t) => isStacks(result, t.cell));
  const stacks = added || (us.some(chord) && us.every((u) => chord(u) || u.atom.kind === 'rest'));
  cache.set(name, stacks);
  return stacks;
};

/** Is a ratchet a cell counts in a step, or in a bracket of it? */
const counted = (u: { atom: Atom; subdivideBy?: unknown }): boolean => !!u.subdivideBy || (u.atom.kind === 'seq' && u.atom.layers.some((l: readonly Unit[]) => l.some(counted)));

/**
 * Is a line of chords more than the numbers written in it (#1308): its stacks spliced (`&I &IV`, `invert(&b, 1)`), or
 * placed by a word (`lead`, `each`, `on=`), or struck as often as a cell says (`[[0,4,7] [5,9,12]]*&r`, #1341)? What reads it reads what it plays (`chordline.ts`); any other table is read here.
 */
export const isPlayed = (result: CompileResult, name: string): boolean => {
  let cache = playedCache.get(result);
  if (!cache) playedCache.set(result, (cache = new Map()));
  let played = cache.get(name);
  if (played === undefined) {
    const c = result.cells.get(name);
    played = !!c && isStacks(result, name) && (!!c.lead || !!c.each || !!c.on || tableUnits(result, name).some((u) => u.atom.kind === 'ref') || c.units.some(counted));
    cache.set(name, played);
  }
  return played;
};
const playedCache = new WeakMap<CompileResult, Map<string, boolean>>();

/** Which cells are such braids, asked at every note read through one: kept as `turnCache` is. */
const stacksCache = new WeakMap<CompileResult, Map<string, boolean>>();

/**
 * Where a braid of stacks is a rest at a turn, the turn of the chord in force (#1052): the last struck before it, round
 * the braid's end as a lap that opens on a rest keeps the entry before it (#122), at the pitch the braid writes it.
 */
function struck(result: CompileResult, name: string, shift: number): number {
  const us = tableUnits(result, name);
  const k = us.length;
  for (let back = 0; back < k; back++) {
    const s = shift - back;
    if (us[mod(s, k)]!.atom.kind === 'chord') return s < 0 && shift >= 0 ? mod(s, k) : s;
  }
  return shift;
}

/**
 * The turn whose chord is in force at `shift` (decision 120): through a braid of stacks, the last struck at or before it
 * (#1052); any other table, `shift` itself. Two shifts in the same chord's time give the same turn; a chord struck again
 * is a new one.
 */
export function struckTurn(result: CompileResult, name: string, shift: number): number {
  return isStacks(result, name) ? struck(result, name, shift) : shift;
}

/** Whether a table's step at `shift` is a rest (decision 120's `gaps`: a reader rests where its harmony does). */
export function restsAt(result: CompileResult, name: string, shift: number): boolean {
  const us = tableUnits(result, name);
  return us.length > 0 && us[mod(shift, us.length)]!.atom.kind === 'rest';
}

/**
 * `entries` is asked for the same table at the same shift over and over (every note of every glyph that reads
 * through it, on every flush: issue #41). It is a pure function of (program, cell, shift), so the answers are
 * kept per compiled program (a new compile starts empty and the old one's go with it), a few hundred at most.
 */
const ENTRY_CACHE = 256;
const entryCache = new WeakMap<CompileResult, Map<string, readonly Entry[]>>();

/**
 * The cell as a lookup table: its numbers in order (chords contribute each member, subsequences theirs in order), turned
 * by `shift` entries (a subsequence's steps each one). With `inForce`, a braid of stacks is the stack the turn has
 * brought round, its tones the entries (#95); any other table, all its numbers. Shared: don't change it.
 */
export function entries(result: CompileResult, name: string, shift: number, inForce = false): readonly Entry[] {
  let cache = entryCache.get(result);
  if (!cache) entryCache.set(result, (cache = new Map()));
  const stacks = inForce && isStacks(result, name);
  if (stacks) {
    const s = struck(result, name, shift);
    if (s !== shift) return entries(result, name, s, true);
  }
  const key = `${name}|${shift}${stacks ? '|in force' : ''}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const out: Entry[] = [];
  const table = tableUnits(result, name);
  const turned = rotated(table, shift, () => period(result, name), stacks ? 1 : table.length);
  for (const a of turned.flatMap((u) => leaves(u.atom))) {
    if (a.kind === 'note') out.push({ value: a.value, alter: a.alter });
    else if (a.kind === 'chord') a.notes.forEach((v, j) => out.push({ value: v, alter: a.alters[j] }));
  }
  if (cache.size >= ENTRY_CACHE) cache.delete(cache.keys().next().value!); // (the oldest)
  cache.set(key, out);
  return out;
}

/**
 * Entry x of a table (its own shift plus `extra`), climbing the helix outside [0, k). Through a braid of stacks, entry
 * x of the chord in force (#95): past its last tone the same chord a lap up, below its first a lap down.
 */
export function lookup(result: CompileResult, name: string, x: number, shifts: Shifts, extra = 0): Entry {
  const c = result.cells.get(name)!;
  if (c.root) return { value: x + shifts(name) + extra, alter: 0 };
  const es = entries(result, name, shifts(name) + extra, true);
  if (es.length === 0) return { value: 0, alter: 0 };
  // (a reader's bound, over=&t%n, decision 113: %0 holds the first entry; %n climbs n laps and comes round; none walks for ever)
  if (c.bound === 0) return es[0]!;
  const xi = Math.floor(x);
  const walked = Math.floor(xi / es.length);
  const lap = c.bound === null ? walked : mod(walked, c.bound);
  const e = es[xi - walked * es.length]!;
  return { value: e.value + lap * period(result, name), alter: e.alter };
}

export interface Resolved {
  readonly root: string;
  readonly position: number;
  /** Each table touched, with the entry used (for display). */
  readonly path: { cell: string; index: number }[];
}

/** Entry x of the chord a line plays, `turns` chords on from the one in force, moved by `alter` degrees of the table below (#1308). */
export type ChordEntry = (line: string, x: number, turns: number, alter: number) => { readonly root: string; readonly position: number };

/**
 * Resolve a number that indexes `table` (used with `tableShift`), down to a
 * root. An accidental moves one step on the grid below the table indexed
 * (so `6#` over a scale is the 7th degree raised a semitone).
 */
export function resolveIn(result: CompileResult, table: string, tableShift: number, value: number, alter: number, shifts: Shifts, chord?: ChordEntry): Resolved {
  const path: { cell: string; index: number }[] = [];
  let at = table;
  let atShift = tableShift;
  let x = value;
  let pending = alter;
  for (let guard = 0; guard < 64; guard++) {
    const c: ResolvedCell | undefined = result.cells.get(at);
    // (a table that doesn't exist, mid-edit or a fragment the host can't resolve: the path so far, #307)
    if (!c) return { root: at, position: x, path };
    if (c.root) {
      const position = x + pending + shifts(at) + atShift;
      path.push({ cell: at, index: Math.round(position) });
      return { root: at, position, path };
    }
    path.push({ cell: at, index: Math.floor(x + atShift) });
    // (a line of chords read as it plays: its note is placed already, #1308)
    if (chord && isPlayed(result, at)) return { ...chord(at, x, atShift, pending), path };
    const e = lookup(result, at, x, shifts, atShift);
    x = e.value + pending;
    pending = e.alter;
    atShift = c.over ? c.overShift : 0;
    at = c.over ?? c.context;
  }
  return { root: at, position: x, path };
}

/** Resolve a number written in `cell`, shown on its own (through its over= or display context). */
export function resolvePitch(result: CompileResult, cell: string, value: number, alter: number, shifts: Shifts): Resolved {
  const c = result.cells.get(cell)!;
  if (c.root) return { root: cell, position: value + alter + shifts(cell), path: [] };
  return resolveIn(result, c.over ?? c.context, c.over ? c.overShift : 0, value, alter, shifts);
}

/** Semitones above the root's zero for a resolved position (12 per root cycle). */
export function semitones(result: CompileResult, root: string, position: number): number {
  const c = result.cells.get(root);
  if (c?.map?.kind === 'ratios') {
    // the tone's ratio in its period, times the period per lap (between tones: log-interpolated)
    const r = c.map.ratios;
    const n = r.length - 1;
    const period = r[n] / r[0];
    const lap = Math.floor(position / n);
    const at = position - lap * n;
    const i = Math.floor(at);
    const f = at - i;
    const ratio = Math.pow(r[i] / r[0], 1 - f) * Math.pow(r[i + 1] / r[0], f);
    return 12 * Math.log2(Math.pow(period, lap) * ratio);
  }
  // its size in equal steps to the grid's period: an octave (2), or ed(r)'s ratio
  const period = c?.map?.kind === 'edo' ? c.map.period : 2;
  return (position * 12 * Math.log2(period)) / (c?.cycle ?? 12);
}

/** The colour of a position on a grid: a rainbow per period, by position (on 12 to the octave: C red, D yellow, G light blue …). */
export function positionHue(result: CompileResult, root: string, position: number): number {
  const cycle = result.cells.get(root)?.cycle ?? 12;
  return (mod(Math.round(position), cycle) / cycle) * 360;
}

/**
 * A position's octave on its grid, for colour: 0 the natural range — 0 … 12 inclusive, C4 to C5 on the
 * usual grid — then −1, 1 … below and above (muted, darker or lighter).
 */
export function positionOctave(result: CompileResult, root: string, position: number): number {
  const cycle = result.cells.get(root)?.cycle ?? 12;
  const p = Math.round(position);
  return p === cycle ? 0 : Math.floor(p / cycle);
}

/** Where a pitch (semitones from position 0) falls on a grid — the inverse of semitones(). */
export function positionOf(result: CompileResult, root: string, semis: number): number {
  const c = result.cells.get(root);
  const ratio = Math.pow(2, semis / 12);
  if (c?.map?.kind === 'ratios') {
    const given = c.map.ratios;
    const r = given.map((x) => x / given[0]);
    const n = r.length - 1;
    const lap = Math.floor(Math.log(ratio) / Math.log(r[n]) + 1e-9);
    const within = ratio / Math.pow(r[n], lap);
    let i = 0;
    while (i < n - 1 && r[i + 1] <= within + 1e-12) i++;
    const f = Math.log(within / r[i]) / Math.log(r[i + 1] / r[i]);
    return lap * n + i + f;
  }
  const period = c?.map?.kind === 'edo' ? c.map.period : 2;
  return (semis * (c?.cycle ?? 12)) / (12 * Math.log2(period));
}

/** The grid a voice's notes are read through (its melodies' root), or the default grid. */
export function voiceGrid(result: CompileResult, voice: string): string {
  for (const o of result.outputs)
    if (o.voice === voice && !o.kit && !o.gate)
      try {
        return resolvePitch(result, o.cell, 0, 0, codeShifts(result)).root;
      } catch {
        /* try the next */
      }
  return ROOT;
}

/** The colour of a frequency a voice sounds, on the voice's own grid (position 0 at its pitch 0). */
export function freqHue(result: CompileResult, voice: string, freq: number): number | null {
  const v = result.cells.get(voice);
  if (!v || !(freq > 0) || !(v.freq > 0)) return null;
  const root = voiceGrid(result, voice);
  return positionHue(result, root, positionOf(result, root, 12 * Math.log2(freq / v.freq)));
}

/**
 * A voice's note named on its own grid — for grids other than 12 to the octave:
 * the grid, the position, and the nearest 12-tone note with its distance in cents
 * (null on the 12-tone grid, where the note's name says it all).
 */
export function gridName(result: CompileResult, voice: string, freq: number): { grid: string; position: number; nearest: string; cents: number } | null {
  const v = result.cells.get(voice);
  if (!v || !(freq > 0) || !(v.freq > 0)) return null;
  const root = voiceGrid(result, voice);
  const g = result.cells.get(root);
  if (!g || (g.cycle === 12 && g.map?.kind === 'edo' && g.map.period === 2)) return null;
  const midi = midiOf(freq);
  const m = Math.round(midi);
  const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
  return {
    grid: root,
    position: Math.round(positionOf(result, root, 12 * Math.log2(freq / v.freq))),
    nearest: `${NAMES[mod(m, 12)]}${Math.floor(m / 12) - 1}`,
    cents: Math.round((midi - m) * 100),
  };
}

/** A table and every table below it, down to its root. */
export function tableChain(result: CompileResult, table: string): string[] {
  const out: string[] = [];
  let at: string | null = table;
  for (let guard = 0; at !== null && guard < 64; guard++) {
    out.push(at);
    const c: ResolvedCell | undefined = result.cells.get(at);
    at = !c || c.root ? null : (c.over ?? c.context);
  }
  return out;
}

/**
 * A relative pick of plain numbers (a table, a motif) is a fixed reader: what it plays is entry i of the cell as it
 * stands when the note sounds, so it follows the cell while it turns (a stepped or free key).
 */
export const isRelativePick = (result: CompileResult, name: string, pick: Pick | null) => !!pick && !pick.abs && isPicked(result, name, pick);

/** A pick of plain numbers, relative or absolute ($): read from the cell, not played; the cell is a table. */
export const isPicked = (result: CompileResult, name: string, pick: Pick | null) =>
  !!pick && result.cells.get(name)!.units.every((u) => u.atom.kind === 'note' && u.repeat === 1 && u.subdivide === 1 && u.chance === undefined);

/** The grid at the root of a table's chain (over=, else the context it is read in): where a pitch by name is placed. */
export function rootOf(result: CompileResult, table: string): string {
  let at = table;
  for (let guard = 0; guard < 64; guard++) {
    const c = result.cells.get(at);
    if (!c || c.root) return at;
    at = c.over ?? c.context;
  }
  return at;
}
