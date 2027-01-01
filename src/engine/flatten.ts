/**
 * A cell's braid as numbers in its own steps: references spliced in, picks and
 * shifts applied (`flatten`). What every reading of a braid starts from — the
 * plan, the live view, labels, Shorten.
 */
import { pickLabel, type Atom, type Pick, type PlusTerms, type Voicing } from './ast';
import { ROOT, MAX_EVENTS, pickIndices, pickSteps, type CompileResult, type ResolvedCell, type Shifts } from './program';
import { entries, isRelativePick, positionOf, resolveIn, rootOf, shiftedUnits } from './helix';
import { placed, whole, type Chosen, type Hit, type Laps, type Leaf, type Ratchet } from './subseq';

/**
 * A step's chance read from stepped cells where it begins (decision 143, point 3): the first of `from` that sounds there
 * (`x?&p`, then the line's `chance=&p`), else `otherwise`, the line's chance= as a number (½ unless set): a cell that
 * rests at the step sets nothing there.
 */
export interface MovingChance {
  readonly from: readonly string[];
  readonly otherwise: number;
}

/** How a line's chords go from one to the next (decision 143): what a splice of it keeps. */
export interface LineWords {
  readonly lead?: ResolvedCell['lead'];
  readonly each?: boolean;
  readonly tie?: boolean;
}

/** What a slot holds as flatten reads it: a leaf, or a note of a cell spliced in (by the reference that splices it). */
type Held = Leaf | { readonly kind: 'spliced'; readonly e: StepEvent; readonly ref: Extract<Atom, { kind: 'ref' }> };

/**
 * A cell's units as played: rotated by its shift (plus a [<<]/[>>] shift); a pick takes from them as they are turned
 * (wrapped entries climbing a lap), or as written (`$`).
 */
export function unitsFor(result: CompileResult, name: string, shifts: Shifts, pick: Pick | null, table?: string, extra = 0, climbs = true) {
  if (!pick) return shiftedUnits(result, name, shifts(name) + extra, table, climbs);
  const all = shiftedUnits(result, name, pick.abs ? 0 : shifts(name), table);
  // (a pick's indices are in range: pickIndices counts them over `all`)
  return (pickIndices(all.length, pick) ?? []).map((i) => all[i]!);
}

/** Steps taken by a (picked) cell. */
export const stepsOf = (result: CompileResult, name: string, pick: Pick | null) => pickSteps(result.cells.get(name)!, pick) ?? 0;

const pickKey = (p: Pick | null, shift = 0) => (!p ? `>${shift}` : pickLabel(p));

export interface StepEvent {
  readonly step: number;
  readonly duration: number;
  readonly value: number;
  readonly alter: number;
  /** Cell the number was written in. */
  readonly cell: string;
  /** Table it indexes (the cell's over=, else its player's), with that reference's shift. */
  readonly table: string;
  readonly tableShift: number;
  /**
   * The line whose `on=` it counts its degrees from (#1221), where the cell it was written in writes none: the nearest that
   * splices it and writes one (#1272: a shape read by reference, or a voicing of one, counts from the note held too).
   */
  readonly on?: string;
  /** The words of the nearest line it is spliced from that writes any (`lead`, `each`, `tie`): a line spliced plays as it does alone (#1308). */
  readonly words?: LineWords;
  /** What the sums of notes it is in add to it (decision 153), the innermost first. */
  readonly plus?: readonly PlusTerms[];
  /** The voicings around such a sum (`invert(&c, 1)`), innermost first: its chord's, placed as it is struck. */
  readonly voiced?: readonly Voicing[];
  /** Grid steps it's transposed by (the ^$n of every reference it was spliced through). */
  readonly transpose?: number;
  /**
   * A relative pick, a fixed reader: the value is entry `index` of `cell` turned as it stands when it sounds (read in `ctx`,
   * for its lap), times mul plus add (degree(…), inverse(…)); `value` is that entry as the code has it.
   */
  readonly via?: { readonly cell: string; readonly index: number; readonly ctx: string; readonly mul: 1 | -1; readonly add: number };
  /** x?p: the probability it is dropped (each time round, reproducibly); with `chanceReads`, the written ones' alone (0 if none). */
  readonly chance?: number;
  /** x?&p, chance=&p: chances read from stepped cells where the step begins (decision 143), each dropping it on its own. */
  readonly chanceReads?: readonly MovingChance[];
  /** x*&r, outermost first: the ratchets it is in whose count a stepped cell gives, read where each begins (decision 143). */
  readonly ratchets?: readonly Ratchet[];
  /** &x:0:g: its gain, times every level it was spliced at. */
  readonly level?: number;
  /** A note of a chord, [0,4,7]: which, as written, and of how many: a chord of levels gives each its own (decision 156). */
  readonly tone?: { readonly at: number; readonly of: number };
  /**
   * A sum of values spliced (decision 097): the cell its value is read from while the step lasts, a sum being one step
   * that holds a value moving with its terms; `value` is 0 and says nothing.
   */
  readonly reads?: string;
  /** [a|b|c]: what it chooses from (value is the first, for drawing). */
  readonly options?: readonly { readonly value: number; readonly alter: number }[];
  /** `<a b>`, `x/n`: it plays on the laps (of the cell played) where lap mod `of` is `is`; absent, on every lap. */
  readonly laps?: Laps;
  /** `[a b|c]`: the choices it is in; it plays when each draws its option (realize.ts `thrown`). */
  readonly chosen?: readonly Chosen[];
  /**
   * A note by name (`E`, `F#3`): a pitch on the root grid, whatever its tables. The table it would read as a number,
   * kept so a move by degrees (`&x^n`, `inverse(&x)`) reads it as the degree it sits on (decision 092, #756).
   */
  readonly named?: { readonly table: string; readonly tableShift: number };
}

/**
 * The degree of `table` a pitch on its root grid sits on, and its accidental (decision 092): the entry that is the
 * pitch, or the entry below it raised by whole steps of the grid under the table (`F#` over C major is its `3#`); null
 * where the table has neither (a table that doesn't climb, a pitch between its grid's steps).
 */
export function degreeOf(result: CompileResult, table: string, tableShift: number, position: number, shifts: Shifts): { value: number; alter: number } | null {
  const c = result.cells.get(table);
  if (!c || c.root) return null;
  const n = Math.max(1, entries(result, table, shifts(table) + tableShift, true).length);
  const at = (d: number, alter = 0) => resolveIn(result, table, tableShift, d, alter, shifts).position;
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
  // (a table that climbs, a scale: walk from 0 to the entry at or under the pitch, 16 laps either way at most)
  let d = 0;
  const limit = 16 * n;
  while (d < limit && at(d + 1) <= position + 1e-6) d++;
  while (d > -limit && at(d) > position + 1e-6) d--;
  if (near(at(d), position)) return { value: d, alter: 0 };
  if (at(d) > position || at(d + 1) <= position) return null;
  for (let alter = 1; alter <= 12; alter++) {
    const p = at(d, alter);
    if (near(p, position)) return { value: d, alter };
    if (p > position) break;
  }
  return null;
}

export class ExpansionLimit extends Error {}

/** An octave of a table (#1247): a lap of it, in its own entries (7 over a diatonic key; a grid's own cycle). */
function octaveOf(result: CompileResult, table: string, tableShift: number, shifts: Shifts): number {
  const c = result.cells.get(table);
  if (!c) return 12;
  if (c.root) return c.cycle;
  return Math.max(1, entries(result, table, shifts(table) + tableShift, true).length);
}

/**
 * A stack's tones voiced (#1247, decision 143): the notes a reference splices, each onset's together a stack, moved by
 * octaves of their tables, the voicings innermost first. Each reads the stack as it stands after the ones inside it,
 * from its lowest pitch (its highest, under an `inverse(…)` inside it, whose `mul` turns the order over), and moves a
 * tone by an octave of its own table; the move is made to the value before the values' map reads it, so a degree or a
 * mirror round it moves the voiced stack.
 */
function voiced(result: CompileResult, events: readonly StepEvent[], voicing: readonly Voicing[], shifts: Shifts): StepEvent[] {
  const stacks = new Map<string, number[]>();
  events.forEach((e, i) => {
    const key = `${Math.round(e.step * 1e9)}|${e.laps ? `${e.laps.of}/${e.laps.is}` : ''}|${e.chosen ? JSON.stringify(e.chosen) : ''}|${e.ratchets?.some((r) => r.within) ? JSON.stringify(e.ratchets) : ''}`;
    const at = stacks.get(key);
    if (at) at.push(i);
    else stacks.set(key, [i]);
  });
  const moved = events.map(() => 0);
  const pitch = (i: number) => {
    const e = events[i]!;
    return resolveIn(result, e.table, e.tableShift, e.value + moved[i]!, e.alter, shifts).position + (e.transpose ?? 0);
  };
  const octave = (i: number) => octaveOf(result, events[i]!.table, events[i]!.tableShift, shifts);
  for (const tones of stacks.values())
    for (const v of voicing) {
      // (lowest first, as this voicing reads the stack; a tie keeps the order written)
      const order = () =>
        tones
          .map((i, j) => ({ i, j, p: v.mul * pitch(i) }))
          .sort((a, b) => a.p - b.p || a.j - b.j)
          .map((t) => t.i);
      const by = (i: number, octaves: number) => (moved[i] = moved[i]! + v.mul * octaves * octave(i));
      if (v.kind === 'invert') for (let k = 0; k < Math.abs(v.n); k++) v.n > 0 ? by(order()[0]!, 1) : by(order().at(-1)!, -1);
      else if (v.kind === 'drop') {
        const top = order().reverse()[v.n - 1];
        if (v.n > 0 && top !== undefined) by(top, -1);
      } else order().forEach((i, j) => j % 2 === 1 && by(i, v.n));
    }
  return events.map((e, i) => {
    const d = moved[i]!;
    if (d === 0) return e;
    return {
      ...e,
      value: e.value + d,
      ...(e.via ? { via: { ...e.via, add: e.via.add + d } } : {}),
      ...(e.options ? { options: e.options.map((o) => ({ ...o, value: o.value + d })) } : {}),
    };
  });
}

/** The tones of a chord known only as it is struck (semitones), voiced as `voiced` voices a written one, an octave 12. */
export function voicedTones(tones: readonly number[], voicing: readonly Voicing[]): number[] {
  const out = [...tones];
  for (const v of voicing) {
    const order = () => out.map((_, i) => i).sort((a, b) => v.mul * (out[a]! - out[b]!) || a - b);
    const by = (i: number, octaves: number) => (out[i] = out[i]! + v.mul * octaves * 12);
    if (!out.length) return out;
    if (v.kind === 'invert') for (let k = 0; k < Math.abs(v.n); k++) v.n > 0 ? by(order()[0]!, 1) : by(order().at(-1)!, -1);
    else if (v.kind === 'drop') {
      const top = order().reverse()[v.n - 1];
      if (v.n > 0 && top !== undefined) by(top, -1);
    } else order().forEach((i, j) => j % 2 === 1 && by(i, v.n));
  }
  return out;
}

/**
 * All numbers a cell plays, in its own steps, with &refs spliced in.
 * `&x+n` splices x shifted by n. A spliced cell without over= reads its
 * numbers through the table of whoever splices it.
 */
export function flatten(
  result: CompileResult,
  root: string,
  shifts: Shifts,
  rootPick: Pick | null = null,
  silent: (name: string) => boolean = () => false,
  rootShift = 0,
  rootCtx = ROOT,
  climbs = true,
): StepEvent[] {
  const memo = new Map<string, StepEvent[]>();
  const walk = (name: string, pick: Pick | null, extra: number, ctx: string, ctxShift: number): StepEvent[] => {
    const cell = result.cells.get(name)!;
    const table = cell.root ? name : (cell.over ?? ctx);
    const tShift = cell.root ? 0 : cell.over ? cell.overShift : ctxShift;
    const key = `${name}|${pickKey(pick, extra)}|${table}|${tShift}`;
    const hit = memo.get(key);
    if (hit) return hit;
    const out: StepEvent[] = [];
    // (a sum of values is one step, its value read from it while the step lasts: decision 097)
    if (cell.sum && !silent(name)) out.push({ step: 0, duration: 1, value: 0, alter: 0, cell: name, table, tableShift: tShift, reads: name });
    else if (!silent(name)) {
      // a relative pick of plain numbers: which entry each is, looked up again as the cell turns (StepEvent.via)
      const reads = isRelativePick(result, name, pick) ? pickIndices(result.cells.get(name)!.units.length, pick) : null;
      const units = unitsFor(result, name, shifts, pick, table, extra, climbs);
      const unit = (x: Leaf) => (x.kind === 'ref' ? stepsOf(result, x.name, x.pick) || 1 : 1);
      // (a splice's own notes, as hits in its step's frame: what holds it — <…>, /n, *n, (k,n,r) — plays them as it does a note)
      const leaf = (x: Leaf, at: number, dur: number): readonly Hit<Held>[] => {
        if (x.kind !== 'ref') return whole<Held>(x, at, dur);
        const k = dur / unit(x);
        // (invert(…), drop(…), spread(…): each onset's stack voiced, before what holds it places its notes)
        // (a chord a sum of notes adds is there only as it is struck: voiced then, decision 153)
        const inner = walk(x.name, x.pick, x.shift, table, tShift);
        const late = inner.some((e) => e.plus?.some((s) => s.terms.length));
        const stacks = !x.voicing ? inner : late ? inner.map((e) => ({ ...e, voiced: [...(e.voiced ?? []), ...x.voicing!] })) : voiced(result, inner, x.voicing, shifts);
        return stacks.map((e) => ({
          atom: { kind: 'spliced', e, ref: x },
          at: at + e.step * k,
          dur: e.duration * k,
          of: e.laps?.of ?? 1,
          is: e.laps?.is ?? 0,
          // (the ratchets it is in where it is written, inside those of the step it is spliced into)
          ...(e.ratchets ? { ratchets: e.ratchets } : {}),
          chances: [],
          picks: (e.chosen ?? []).map((c) => ({ ...c, at: at + c.at * k })),
        }));
      };
      // (each leaf where it plays: a subsequence's steps squeezed into its one, on the laps it plays: subseq.ts)
      for (const { atom: a, at, dur, chances, ratchets, top, level, laps, chosen } of placed(units, unit, leaf, `${name}:`)) {
        const ev = {
          step: at,
          duration: dur,
          cell: name,
          table,
          tableShift: tShift,
          ...(reads ? { via: { cell: name, index: reads[top], ctx: table, mul: 1 as const, add: 0 } } : {}),
          // <a b>, x/n: the laps it plays on; [a b|c]: the choices it is in
          ...(laps ? { laps } : {}),
          ...(chosen ? { chosen } : {}),
          ...(ratchets ? { ratchets } : {}),
        };
        // x?p: the probability it is dropped (a bare ? takes the cell's chance=; inside a subsequence, each bracket's too: it
        // sounds if none drops it); x?&p and chance=&p read where the step begins (decision 143)
        const line = cell.chanceFrom ? [cell.chanceFrom] : [];
        const drop = chances.flatMap((c) => (typeof c === 'number' ? [c] : c === null && !line.length ? [cell.chance ?? 0.5] : []));
        const moving = chances.flatMap((c): MovingChance[] =>
          typeof c === 'string' ? [{ from: [c, ...line], otherwise: cell.chance }] : c === null && line.length ? [{ from: line, otherwise: cell.chance }] : [],
        );
        const odds: { chance?: number; chanceReads?: MovingChance[]; level?: number } = {
          ...(!drop.length && !moving.length ? {} : { chance: drop.length === 1 ? drop[0] : 1 - drop.reduce((keep, c) => keep * (1 - c), 1) }),
          ...(moving.length ? { chanceReads: moving } : {}),
          // &x:0:g: its gain
          ...(level === undefined ? {} : { level }),
        };
        // (a note by name is a pitch: a place on the grid at the root of its tables, not an index into them)
        const pitch = (semis: number) => ({
          ...ev,
          table: rootOf(result, table),
          tableShift: 0,
          value: Math.round(positionOf(result, rootOf(result, table), semis) * 1e6) / 1e6,
          alter: 0,
          // (the table it would read as a number: a move by degrees reads it there, decision 092)
          ...(table !== rootOf(result, table) ? { named: { table, tableShift: tShift } } : {}),
        });
        if (a.kind === 'note') out.push(a.pitched ? { ...pitch(a.value), ...odds } : { ...ev, value: a.value, alter: a.alter, ...odds });
        else if (a.kind === 'chord')
          a.notes.forEach((v, j) => {
            // (a member's own gain, [&bd, &hh:0:.4], times the step's)
            const own = a.levels?.[j];
            const lv = { ...(own === undefined ? {} : { level: own * (level ?? 1) }), ...(a.notes.length > 1 ? { tone: { at: j, of: a.notes.length } } : {}) };
            out.push(a.pitched?.[j] ? { ...pitch(v), ...odds, ...lv } : { ...ev, value: v, alter: a.alters[j], ...odds, ...lv });
          });
        else if (a.kind === 'choice') out.push({ ...ev, value: a.values[0], alter: a.alters[0], ...odds, options: a.values.map((v, j) => ({ value: v, alter: a.alters[j] })) });
        else if (a.kind === 'spliced') {
          const { e, ref } = a;
          const up = ref.transpose ?? 0;
          // degree(…) / inverse(…): its values moved before its tables read them (accidentals mirrored with them)
          const m = ref.values;
          // (its laps and choices are the ones placed() worked out, through what holds it)
          const { laps: _laps, chosen: _chosen, ratchets: _ratchets, ...spliced } = e;
          // (a note by name moved by degrees: the degree it sits on in the table it would read, then moved as a number
          // is, decision 092; where the table has no such degree it stays a pitch, and moves on the grid as it did)
          const degree = m && e.named ? degreeOf(result, e.named.table, e.named.tableShift, e.value, shifts) : null;
          const { named: _named, ...unnamed } = spliced;
          const own = degree ? { ...unnamed, table: e.named!.table, tableShift: e.named!.tableShift, value: degree.value, alter: degree.alter } : spliced;
          out.push({
            ...own,
            ...(m
              ? {
                  value: m.mul * own.value + m.add,
                  alter: m.mul * own.alter,
                  ...(e.options ? { options: e.options.map((o) => ({ value: m.mul * o.value + m.add, alter: m.mul * o.alter })) } : {}),
                  ...(e.via ? { via: { ...e.via, mul: (m.mul * e.via.mul) as 1 | -1, add: m.mul * e.via.add + m.add } } : {}),
                }
              : {}),
            step: at,
            duration: dur,
            ...(laps ? { laps } : {}),
            ...(chosen ? { chosen } : {}),
            ...(ratchets ? { ratchets } : {}),
            // (the step's chance beside its own: it sounds if neither drops it, #1329)
            ...(odds.chance === undefined ? {} : { chance: e.chance === undefined ? odds.chance : 1 - (1 - e.chance) * (1 - odds.chance) }),
            ...(moving.length ? { chanceReads: [...moving, ...(e.chanceReads ?? [])] } : {}),
            ...(up || e.transpose ? { transpose: (e.transpose ?? 0) + up } : {}),
            // (a splice at a gain, &fill:0:.5: every step of it at that gain too)
            ...(level !== undefined ? { level: (e.level ?? 1) * level } : {}),
            // (under this line's on=, where nothing nearer writes one, #1272)
            ...(cell.on && !own.on && !result.cells.get(own.cell)?.on ? { on: cell.on } : {}),
          });
        }
        if (out.length > MAX_EVENTS) throw new ExpansionLimit(name);
      }
    }
    if (cell.lead || cell.each || cell.tie) {
      const words: LineWords = { ...(cell.lead ? { lead: cell.lead } : {}), ...(cell.each ? { each: true } : {}), ...(cell.tie ? { tie: true } : {}) };
      out.forEach((e, i) => (out[i] = { ...e, words: { ...e.words, ...words } }));
    }
    const plus = cell.plus;
    if (plus) out.forEach((e, i) => (out[i] = { ...e, plus: [...(e.plus ?? []), plus] }));
    memo.set(key, out);
    return out;
  };
  return [...walk(root, rootPick, rootShift, rootCtx, 0)].sort((a, b) => a.step - b.step || a.value - b.value);
}

/** A step event's value and accidental: a relative pick's entry as its cell stands now (StepEvent.via), else as written. */
export function tapped(result: CompileResult, e: StepEvent, shifts: Shifts): { value: number; alter: number } {
  if (!e.via) return { value: e.value, alter: e.alter };
  const u = shiftedUnits(result, e.via.cell, shifts(e.via.cell), e.via.ctx)[e.via.index];
  // (the entry under the reader now, its accidental with it: mirrored with it by inverse(…))
  return u?.atom.kind === 'note' ? { value: e.via.mul * u.atom.value + e.via.add, alter: e.via.mul * u.atom.alter } : { value: e.value, alter: e.alter };
}
