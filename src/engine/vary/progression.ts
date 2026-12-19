/**
 * A fragment's progressions as Vary reads them (decision 052, point 8, rung 3): the line one level up (#51). A
 * progression is a harmony the fragment defines itself, a cell no line plays, stepped on the meter, each step a stack of
 * degrees of the table it reads (`&harm over=&key step=1m%8 [0,2,4] [5,7,9]`), a run of one written `!n`, or a
 * step's two halves, a subsequence of two stacks (`[[1,3,5] [4,6#,8]]`). A tone is a whole degree with at most one
 * accidental (`6#`, `1b`). A progression written any other way (a rest, a splice, a hold, a choice) is not read, and so
 * not varied.
 *
 * Its anchor is the cadence, read from the progression (`cadenceOf`, #948): every step that sounds in the lap's last bar,
 * in the last bar of a tonic reached from its dominant, or in a closing dominant's tonic; a frontend's mask
 * (`VaryOptions.fixed`) fixes others instead.
 * Around it, the slot operators every level shares (`slots.ts`: rotate and reverse each span between two cadence steps,
 * swap two adjacent chords, substitute a chord by another the progression holds), and two of its own:
 *
 *  - **third**: one step's chord moved a third, every tone n degrees, n each of `THIRDS` (−2, 2): I to vi or iii;
 *  - **dominant**: the secondary dominant of the next step's chord on the second half of a step (Jambot's `themes.ts` at
 *    high harmony): a major triad a fifth above the next chord's root, a dominant seventh where that chord has four tones
 *    or more, each tone the stack's degree with the accidental that makes it so; none where the next chord is the same
 *    root, a diminished triad, or the step's chord is already its dominant.
 *
 * `third` and `dominant` act on a step that holds one chord. Pure.
 */
import { declWords } from '../edit';
import { resolveIn } from '../helix';
import type { Meter } from '../meter';
import { codeShifts, type CompileResult } from '../program';
import { tapWhole } from './lines';
import { shiftMoves, SLOT_OPERATORS, slotMoves, slotReference, type SlotOperator } from './slots';

/** A tone of a stack: a degree of the table read, and its accidental in the table's grid steps (−1, 0, 1). */
export interface Tone {
  readonly degree: number;
  readonly alter: number;
}

/** A chord: its tones, as written. */
export type Chord = readonly Tone[];

/** A progression's step: one chord, or its two halves. */
export type Slot = readonly Chord[];

/** A progression as read: its cell, the table its degrees read, its steps on the meter, each a slot. */
export interface Progression {
  /** Its cell, as a line is named: `&harm`. */
  readonly name: string;
  /** The table it reads, bare: `key`. */
  readonly table: string;
  readonly slots: readonly Slot[];
  /** A step's length in whole notes. */
  readonly stepWhole: number;
  readonly meter: Meter | null;
  /** Its steps that sound in a cadence bar: no operator moves them. */
  readonly cadence: readonly number[];
}

/** A progression's candidate variation: the operator, its amounts (for `by`), its slots, and what it does, in words. */
export interface Candidate {
  readonly operator: SlotOperator | 'drop' | 'add' | 'third' | 'dominant' | 'shift' | 'split';
  readonly amounts: readonly number[];
  readonly slots: readonly Slot[];
  readonly what: string;
}

/** A third's amounts, in degrees of the table read: a third down, a third up. */
export const THIRDS: readonly number[] = [-2, 2];

const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
/** Whether two pitches, in semitones, are one pitch class. */
const samePitchClass = (a: number, b: number) => near((((a - b + 0.5) % 12) + 12) % 12, 0.5);

const TONE = /^(-?\d+)([#b])?$/;
const STACK = /^\[(-?\d+[#b]?(?:,-?\d+[#b]?)+)\]$/;
const HALVES = /^\[(\[[^[\]]+\])\s+(\[[^[\]]+\])\]$/;
const RUN = /^(.*?)(?:!(\d+))?$/;

function chordOf(text: string): Chord | null {
  const m = STACK.exec(text);
  if (!m) return null;
  const tones: Tone[] = [];
  for (const t of m[1]!.split(',')) {
    const n = TONE.exec(t)!;
    tones.push({ degree: Number(n[1]), alter: n[2] === '#' ? 1 : n[2] === 'b' ? -1 : 0 });
  }
  return tones;
}

/** A step's token as a slot (`[0,2,4]`, `[[1,3,5] [4,6#,8]]`), and how many steps it runs (`!n`); null where it is neither. */
function slotOf(token: string): { slot: Slot; run: number } | null {
  const [, body, run] = RUN.exec(token)!;
  const halves = HALVES.exec(body!);
  const slot = halves ? [chordOf(halves[1]!), chordOf(halves[2]!)] : [chordOf(body!)];
  if (slot.some((c) => c === null)) return null;
  return { slot: slot as Chord[], run: run ? Number(run) : 1 };
}

const toneText = (t: Tone) => `${t.degree}${t.alter > 0 ? '#' : t.alter < 0 ? 'b' : ''}`;
const chordText = (c: Chord) => `[${c.map(toneText).join(',')}]`;
const slotText = (s: Slot) => (s.length === 1 ? chordText(s[0]!) : `[${s.map(chordText).join(' ')}]`);

/** A progression's steps as a braid: each slot's text, a run of one written `!n`. */
export function progressionBraid(slots: readonly Slot[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < slots.length;) {
    const text = slotText(slots[i]!);
    let n = 1;
    while (i + n < slots.length && slotText(slots[i + n]!) === text) n++;
    out.push(n > 1 ? `${text}!${n}` : text);
    i += n;
  }
  return out;
}

/**
 * The progressions among a fragment's own cells: each a harmony no line plays (`played`), stepped on the meter, some
 * step of which is a stack, its braid read as slots. Those written otherwise are left out.
 */
export function progressionsOf(text: string, result: CompileResult, own: ReadonlySet<string>, played: ReadonlySet<string>): Progression[] {
  const out: Progression[] = [];
  for (const name of own) {
    const cell = result.cells.get(name);
    if (!cell?.step || played.has(name) || cell.voice) continue;
    const meter = result.cells.get(cell.step.driver)?.meter ?? null;
    const stepWhole = tapWhole(cell.step.tap, meter);
    const words = declWords(text, name);
    const over = words?.attrs.find((a) => a.startsWith('over=&'))?.slice('over=&'.length);
    if (stepWhole === null || !words || !over || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(over)) continue;
    const slots: Slot[] = [];
    let read = true;
    for (const token of words.braid) {
      const s = slotOf(token);
      if (!s) {
        read = false;
        break;
      }
      for (let k = 0; k < s.run; k++) slots.push(s.slot);
    }
    if (!read || !slots.length || slots.length !== cell.steps) continue;
    const shifts = codeShifts(result);
    const at = (degree: number, alter: number) => resolveIn(result, over, 0, degree, alter, shifts).position;
    out.push({ name: `&${name}`, table: over, slots, stepWhole, meter, cadence: cadenceOf(slots, stepWhole, meter, at) });
  }
  return out;
}

/**
 * The steps that sound in a cadence bar, read from the progression (#948, decision 140): the lap's last bar; the last bar
 * of each tonic reached straight from its dominant (an authentic cadence: `[4,6,8] [0,2,4]`), held as long as it is
 * written (`!n`), but for the lap's first step, which the lap's last bar already cadences into; and, where the lap ends
 * on its dominant reached straight from its tonic (the turnaround, a twelve-bar blues' bars 11 and 12), the tonic's last
 * bar. A chord's root is its first tone, a tonic a root on the table's first degree's pitch class and its dominant one a
 * fifth above it, read by pitch (`at`), so a table without that fifth has none. A step's halves arrive by their first
 * chord and leave by their last.
 */
function cadenceOf(slots: readonly Slot[], stepWhole: number, meter: Meter | null, at: (degree: number, alter: number) => number): number[] {
  const steps = slots.length;
  const bar = meter ? meter.pulses / meter.unit : 1;
  const eps = 1e-9;
  const barOf = (end: number) => Math.ceil((end * stepWhole) / bar - eps) - 1;
  const tonic = at(0, 0);
  const root = (c: Chord) => at(c[0]!.degree, c[0]!.alter);
  const isTonic = (c: Chord) => samePitchClass(root(c), tonic);
  const isDominant = (c: Chord) => samePitchClass(root(c), tonic + 7);
  // (the runs of one slot: the step each starts on and the step after its last)
  const runs: { from: number; to: number }[] = [];
  for (let s = 0; s < steps; s++)
    if (s > 0 && slotText(slots[s]!) === slotText(slots[s - 1]!)) runs[runs.length - 1]!.to = s + 1;
    else runs.push({ from: s, to: s + 1 });
  const first = (r: { from: number }) => slots[r.from]![0]!;
  const last = (r: { from: number }) => slots[r.from]!.at(-1)!;
  const bars = new Set([barOf(steps)]);
  runs.forEach((r, k) => {
    if (k > 0 && isTonic(first(r)) && isDominant(last(runs[k - 1]!))) bars.add(barOf(r.to));
  });
  const end = runs.at(-1)!;
  if (runs.length > 1 && isDominant(first(end)) && isTonic(last(runs.at(-2)!))) bars.add(barOf(runs.at(-2)!.to));
  return Array.from({ length: steps }, (_, s) => s).filter((s) => {
    const [from, to] = [(s * stepWhole) / bar, ((s + 1) * stepWhole) / bar];
    return [...bars].some((b) => from < b + 1 - eps && to > b + eps);
  });
}

/** A progression's chords as recognition compares them: each tone at its onset, keyed as `harmoniesOf` keys an event. */
export function progressionNotes(p: Progression, slots: readonly Slot[], k: number): { at: number; key: string }[] {
  return slots.flatMap((slot, step) =>
    slot.flatMap((chord, h) => {
      const length = p.stepWhole / slot.length;
      return chord.map((t) => ({ at: step * p.stepWhole + h * length, key: `${length} chords#${k} ${p.table}:0:${t.degree}:${t.alter}:0` }));
    }),
  );
}

/**
 * Every candidate variation of a progression by the operators asked, in their order: for each, its rotation, its
 * retrograde, its swaps, its substitutions (`slots.ts`), its thirds by step and then by `THIRDS`, its dominants by
 * step. Each moves no fixed step (its cadence, or the frontend's mask). Whether a
 * candidate plays other notes than its source and the ones before it is the caller's to judge.
 */
export function progressionCandidates(
  p: Progression,
  operators: readonly string[],
  result: CompileResult,
  fixed: readonly number[] = p.cadence,
  degrees: readonly number[] = [-2, -1, 1, 2],
): Candidate[] {
  const out: Candidate[] = [];
  const free = (s: number) => !fixed.includes(s);
  // (each slot's key, its chord as its heard notes read it, #913: a chord written in another order is the same chord)
  const keys = p.slots.map((slot) =>
    progressionNotes(p, [slot], 0)
      .map((n) => `${n.at} ${n.key}`)
      .sort()
      .join(';'),
  );
  const shifts = codeShifts(result);
  const at = (degree: number, alter = 0) => resolveIn(result, p.table, 0, degree, alter, shifts).position;
  for (const operator of operators) {
    if (SLOT_OPERATORS.includes(operator as SlotOperator))
      for (const m of slotMoves(keys, fixed, [operator])) out.push({ operator: m.operator, amounts: m.amounts, slots: m.from.map((f) => p.slots[f]!), what: m.what });
    else if (operator === 'third' || operator === 'shift')
      // (one chord moved n degrees, `slots.ts`'s shift: a third its shift by a third, ±2)
      for (const { slot: s, by: n } of shiftMoves(p.slots.length, fixed, operator === 'third' ? THIRDS : degrees, (s) => p.slots[s]!.length === 1)) {
        const slots = [...p.slots];
        slots[s] = [p.slots[s]![0]!.map((t) => ({ ...t, degree: t.degree + n }))];
        const what = operator === 'third' ? `a third ${n > 0 ? 'up' : 'down'}` : `${Math.abs(n)} degree${Math.abs(n) === 1 ? '' : 's'} ${n > 0 ? 'up' : 'down'}`;
        out.push({ operator, amounts: [s, n], slots, what: `its chord on step ${s} ${what}` });
      }
    // (a split, #912, is a dominant at this level: the step's chord and the next chord's secondary dominant, its halves)
    else if (operator === 'dominant' || operator === 'split')
      p.slots.forEach((slot, s) => {
        if (!free(s) || slot.length !== 1) return;
        const here = slot[0]!;
        const next = p.slots[(s + 1) % p.slots.length]![0]!;
        const dominant = dominantOf(next, here, at);
        if (!dominant) return;
        const slots = [...p.slots];
        slots[s] = [here, dominant];
        out.push({ operator, amounts: [s], slots, what: `the dominant of the next chord on step ${s}'s second half` });
      });
  }
  return out;
}

/**
 * The secondary dominant of `target`: the stack on the degree a fifth above its root (root + 4) or a fourth below it
 * (root − 3), whichever lies nearer the chord before it (`here`), each tone the stack's degree with the accidental, at
 * most one, that puts it 0, 4, 7 (and 10, for a target of four tones or more) semitones above the fifth over the target's
 * root. Null where `here` is on the target's root or already its dominant's, the target is diminished, or a tone needs
 * more than one accidental.
 */
function dominantOf(target: Chord, here: Chord, at: (degree: number, alter?: number) => number): Chord | null {
  const [root, third, fifth] = target;
  if (!root || !third || !fifth) return null;
  const base = at(root.degree, root.alter);
  const from = at(here[0]!.degree, here[0]!.alter);
  if (samePitchClass(from, base) || samePitchClass(from, base + 7) || near(at(fifth.degree, fifth.alter) - base, 6)) return null;
  const intervals = target.length >= 4 ? [0, 4, 7, 10] : [0, 4, 7];
  const spelled = (first: number, five: number): Tone[] | null => {
    const tones: Tone[] = [];
    for (const [k, iv] of intervals.entries()) {
      const degree = first + 2 * k;
      const alter = [0, 1, -1].find((a) => near(at(degree, a), five + iv));
      if (alter === undefined) return null;
      tones.push({ degree, alter });
    }
    return tones;
  };
  const ways = [spelled(root.degree + 4, base + 7), spelled(root.degree - 3, base - 5)].filter((t): t is Tone[] => t !== null);
  const away = (t: Tone[]) => Math.abs(at(t[0]!.degree, t[0]!.alter) - from);
  return ways.sort((a, b) => away(a) - away(b))[0] ?? null;
}

/**
 * A progression's variation as a form on the progression it varies (decision 052, point 7, for rung 3): a copy of it,
 * `base=`, changed on the steps the variation changes, `=` keeping one step and `=!k` k (`base=&harm =!2 [1,3,5]`,
 * `base=&harm [[0,2,4] [2,4#,6]]`), steps past the last change kept; a cell that plays it (`&harm2 base=&harm …`) reads
 * the progression's table and grid. Null where it would be longer than the varied progression written out.
 */
export function progressionReference(p: Progression, slots: readonly Slot[], written: readonly string[]): { form: string; line: (name: string) => string } | null {
  const ref = slotReference(p.name, p.slots.map(slotText), slots.map(slotText));
  return ref && ref.line(p.name.slice(1)).length <= written.join(' ').length ? ref : null;
}
