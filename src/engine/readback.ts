/**
 * A text read back: where its bars start and the chord in force at each moment, with no line of the frontend's (#715). A
 * frontend that wants them added lines of its own to every text it compiled, a cell stepping `1m` and a voice, each read
 * through a MIDI card on channels it reserved, and found each bar's start in the notes of one and the chord in the other.
 * `readBack` has cells write those lines (`CompileOptions.reading`, `reading.ts`), under names the text doesn't use, as sound outputs that no card sends, compiles the
 * text with them, and returns the plan (to play the text's own notes: `notesOf`, none of them is one) with what they read.
 *
 * The bar starts are where the main meter's `1m` tap comes round, through its swing, bends and tempo, in seconds. The chord
 * is the notes a cell sounds through a voice on C4, as the cell is read through one (`[&harm * &voice]`): a played table turns
 * for the lines read through it (cells v0.6.0), so the cell named is read as the text plays it. No cell is read by its
 * name unless the caller names it (decision 075). Pure.
 */
import type { CompileOptions } from './program';
import { planOf } from './host';
import { noteOf } from './midi';
import { eventsBetween, type Plan } from './realize';

/** What a text read back is asked: the seconds read, the chord cell's name if one is to be read, and how its `from` lines resolve. */
export interface ReadBackOptions {
  /** The seconds read, from 0: the bar starts and chords before it. */
  readonly to: number;
  /** The cell to read as a chord (`&harm` or `harm`): none, none read. A name the text doesn't define reads none. */
  readonly chord?: string;
  /** How the text's `from` lines read (`CompileOptions.resolve`). */
  readonly resolve?: CompileOptions['resolve'];
}

/** The notes a cell sounds at one moment: the MIDI keys it sounds through a voice on C4, from `at` seconds. */
export interface ChordRead {
  readonly at: number;
  readonly notes: readonly number[];
}

/** A text compiled with its reading, and what was read: the plan, each bar's start in seconds, and the chords. */
export interface ReadBack extends PlanRead {
  /** The plan of the text and its reading lines: the text's own notes are those of `notesOf`, the reading's none. */
  readonly plan: Plan;
}

/** What a read of a compiled plan is asked: the seconds read, from 0. */
export interface ReadOptions {
  /** The seconds read, from 0: the bar starts and chords before it. */
  readonly to: number;
}

/** What a plan read: each bar's start in seconds, and the chords. */
export interface PlanRead {
  /** Where each bar starts, in seconds, in order, from the first. */
  readonly barStarts: readonly number[];
  /** The chord cell's notes at each moment it sounds, in order of time: the keys of one onset sorted. */
  readonly chords: readonly ChordRead[];
}

/**
 * The bar starts and chords of a plan compiled with its reading (`CompileOptions.reading`, #917), from `0` to `to` seconds:
 * the second half of `readBack`, for a frontend that compiles its text before it knows the window it reads. A plan compiled
 * without the reading's lines has none to read: an error that says so.
 */
export function readOf(plan: Plan, { to }: ReadOptions): PlanRead {
  const voices = plan.result.reading;
  if (!voices) throw new Error('readOf: this plan was compiled without its reading; compile it with the option reading (CompileOptions.reading: { chord })');
  const { bars, chords } = voices;
  // (the reading's own tracks alone are played, so a read beside `notesOf` costs one window of the text, not two: #1158)
  const own = ({ output }: { readonly output: { readonly voice: string } }) => output.voice === bars || output.voice === chords;
  const events = eventsBetween({ ...plan, tracks: plan.tracks.filter(own), drones: plan.drones.filter(own) }, 0, to);
  const barStarts = [...new Set(events.filter((e) => e.voice === bars).map((e) => e.at))].sort((a, b) => a - b);
  const byAt = new Map<number, number[]>();
  for (const e of events) if (e.voice === chords) byAt.set(e.at, [...(byAt.get(e.at) ?? []), noteOf(e.freq).note]);
  return { barStarts, chords: [...byAt].sort(([a], [b]) => a - b).map(([at, notes]) => ({ at, notes: notes.sort((a, b) => a - b) })) };
}

/**
 * The text compiled with its reading, and its bar starts and chords read from `0` to `to` seconds: the two halves, the
 * compile with `reading` and `readOf`, in one call. The text is not changed: its own notes are those `notesOf` gives of
 * the plan, since the reading's outputs have no card.
 */
export function readBack(text: string, { to, chord, resolve }: ReadBackOptions): ReadBack {
  const plan = planOf(text, undefined, { ...(resolve ? { resolve } : {}), reading: chord === undefined ? {} : { chord } });
  return { plan, ...readOf(plan, { to }) };
}
