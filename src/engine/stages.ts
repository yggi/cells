/**
 * What each processor on a voice's `through` gives out (#1291): the notes that come out of the first, out of the second …
 * (decision 148), read off the compiled piece as its events are. The last one's are the voice's own. A processor of sound
 * (decision 149) gives no notes: its cell is a mix, and a mix is tapped (`mixTap`).
 *
 * The compile keeps the outputs of each (`CompileResult.stages`), which no card plays; here they are planned and read over
 * any window, as the player lays its own. Pure.
 */
import { eventsBetween, plan, type Plan } from './realize';

/** A note a processor on a voice gave out. */
export interface StageNote {
  /** The voice whose line the processor is on. */
  readonly voice: string;
  /** The processor's place among its `through`s, from 0, its id, and the note's key: semitones from C4. */
  readonly stage: { readonly index: number; readonly id: string; readonly key: number };
  /** Seconds: where it starts and where it ends. */
  readonly at: number;
  readonly end: number;
  /** Hz, at its start. */
  readonly freq: number;
  /** Its level at its start, the voice's own left out. */
  readonly level: number;
}

const plans = new WeakMap<Plan, readonly { readonly voice: string; readonly index: number; readonly id: string; readonly a4: number; readonly plan: Plan }[]>();

/** A plan's stages, each planned once: a host that will read them as the piece plays asks for them as it loads. */
export function stagePlans(p: Plan) {
  let known = plans.get(p);
  if (!known) {
    known = (p.result.stages ?? []).map(({ voice, index, id, a4, outputs }) => ({ voice, index, id, a4, plan: plan({ ...p.result, outputs, rings: [] }, p.statics, p.muted) }));
    plans.set(p, known);
  }
  return known;
}

/** The notes each processor gives out that start in [from, to), seconds of the piece: voice by voice, stage by stage, in time. */
export function stageNotes(p: Plan, from: number, to: number): StageNote[] {
  return stagePlans(p).flatMap(({ voice, index, id, a4, plan: own }) =>
    eventsBetween(own, from, to).map((e) => ({
      voice,
      stage: { index, id, key: +(12 * Math.log2(e.freq / a4) + 9).toFixed(6) },
      at: e.at,
      end: e.at + e.dur,
      freq: e.freq,
      level: Math.max(...e.gains.map(Math.abs)) * (e.levels[0]?.level ?? 1),
    })),
  );
}
