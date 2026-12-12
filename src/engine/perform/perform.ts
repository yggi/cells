/**
 * The default performer (decision 063 §2, #392): each of cells' events in a bar read as Jambot's host reads it
 * (`playSection`, yggi/jambot `packages/score/src/section-play.ts`), given the feel (`feel.ts`) at its performer's widths,
 * and said as played. Lifted from yggi/cell-studio src/session/perform.ts @ d5e7634, which a frontend applies after
 * `realize` to a bar of events, its frame made from what it knows of the bar (a host's `bar` message, its own plan).
 *
 * - **Its part and role** are what its text declares: its performer's role cell's `part=`, its line's `part=`, a drum
 *   line's `role=` (`readerOf`, the feel contract's version 3, decision 075). Nothing is read off a name.
 * - **Its note and velocity** are what cells' MIDI out sends of it, on the host's channels (1 the lead, 2 the bass, 3
 *   the pad and the stab, 10 the drums): the velocity MIDI rounds from its level, the note a drum's or its key.
 * - **Its step and length** are its onset and end in the bar's steps through the swing undone (`writtenPlace`, the bar's
 *   frame as a meter, `meterOfFrame`: the meter's own rule, #15 rung 2): the step rounded, the length from the onset to the end.
 *
 * The feel moves its velocity and length, never its onset: its level is scaled so that MIDI's velocity is the feel's,
 * and it ends where the host ends it, at its step plus the feel's length, through the swing.
 */
import { midiNote, routesOf, type Routes } from '../midi';
import { codeShifts, type CompileResult } from '../program';
import { plan, type Plan, type Played } from '../realize';
import { paramAt } from '../series';
import { CONTRACT_WIDTHS, played, type FeelFrame, type Reading, type Widths } from './feel';
import { meterOfFrame, swungPlace, writtenPlace } from '../meter';

/** The channels a host's text sends its parts on: the lead, the bass, the pad and stab, the drums. */
const CHANNELS: ReadonlySet<number> = new Set([1, 2, 3, 10]);

/** A bar in its text's own time: the song's bar, its frame, and where it starts and how long it lasts (seconds). */
export interface TextBar {
  readonly bar: number;
  readonly frame: FeelFrame;
  readonly start: number;
  readonly seconds: number;
}

/** An event as the performers play it, as Jambot's log says one (`PlayedEvent`): its bar, part, drum role, step, note, velocity and length in steps. */
export interface Performance {
  readonly bar: number;
  readonly part: string;
  readonly role?: string;
  readonly step: number;
  readonly note: number;
  readonly velocity: number;
  readonly length: number;
}

/**
 * One of cells' events in a bar as the performers play it, and what it is as played; the event as it is, and no
 * performance, where it is none of the feel's (no part or role it reads, a drone, sent on none of the host's channels).
 */
export function perform(
  e: Played,
  route: (e: Played) => Routes,
  at: TextBar,
  read: (output: string | undefined) => Reading | null = () => null,
  widths: (output: string | undefined, at?: number) => Widths = () => CONTRACT_WIDTHS,
): { event: Played; performance: Performance | null } {
  const reading = read(e.output);
  const r = routesOf(route(e)).find((x) => CHANNELS.has(x.channel));
  const sent = r && midiNote(e, r);
  if (!reading || e.held || !sent) return { event: e, performance: null };
  const { frame } = at;
  // (the bar's frame as a meter: its eighths its pulses, two steps each, and its swing; a step's place through it)
  const meter = meterOfFrame(frame.groups, [frame.swing]);
  const steps = 2 * meter.pulses;
  const stepsOf = (seconds: number) => ((seconds - at.start) / at.seconds) * steps;
  const writtenStep = (s: number) => 2 * writtenPlace(meter, s / 2);
  const onset = writtenStep(stepsOf(e.at));
  const step = Math.round(onset);
  const length = writtenStep(stepsOf(e.at + Math.max(0, e.dur))) - onset;
  const p = played(frame, { ...reading, step, note: sent.note, velocity: sent.velocity, length }, undefined, widths(e.output, e.code ?? e.at));
  // (MIDI's velocity is 127 √(level × gain): the level scaled so it is the feel's)
  const amp = (e.levels[0]?.level ?? 1) * Math.abs(r.gain ?? Math.max(Math.abs(e.gains[0]), Math.abs(e.gains[1])));
  const k = amp > 0 ? (p.velocity / 127) ** 2 / amp : 1;
  const levels = e.levels.length ? e.levels.map((l) => ({ ...l, level: l.level * k })) : [{ at: e.at, level: k }];
  const end = at.start + ((2 * swungPlace(meter, (step + p.length) / 2)) / steps) * at.seconds;
  const dur = end > e.at ? end - e.at : e.dur;
  return { event: { ...e, levels, dur }, performance: { bar: at.bar, ...reading, step, note: sent.note, velocity: p.velocity, length: p.length } };
}

/**
 * Each event's performer's widths, by its output (decision 063 §2): the `licence=` and `accents=` on the gate it is played
 * through (`Output.via`, or in a stack `through`), each 1 where unwritten, so a performer plays as the contract's does.
 * A width moved by cells (`accents=0..1 * &k`, #1145) is read at the note's start, `at` (the code's seconds), through the
 * piece's plan: `p`, or one made from `result` where it is a whole compiled piece.
 */
export function widthsOf(result: Pick<CompileResult, 'outputs' | 'cells'>, p?: Plan): (output: string | undefined, at?: number) => Widths {
  type Width = number | { readonly range: readonly [number, number] | null; readonly factors: readonly string[] };
  const byOutput = new Map<string, { licence: Width; accents: Width }>();
  const widthOf = (c: NonNullable<ReturnType<typeof result.cells.get>>, key: 'licence' | 'accents'): Width | undefined =>
    typeof c.params[key] === 'number' ? (c.params[key] as number) : c.paramCells?.[key];
  for (const o of result.outputs)
    for (const name of [...o.via, ...o.through]) {
      const c = result.cells.get(name);
      const licence = c && widthOf(c, 'licence');
      const accents = c && widthOf(c, 'accents');
      if (licence === undefined && accents === undefined) continue;
      byOutput.set(o.id, { licence: licence ?? CONTRACT_WIDTHS.licence, accents: accents ?? CONTRACT_WIDTHS.accents });
      break;
    }
  let made: Plan | undefined = p;
  const planOf = () => (made ??= 'clocks' in result ? plan(result as CompileResult, codeShifts(result as CompileResult)) : undefined);
  const read = (w: Width, at: number) => {
    if (typeof w === 'number') return w;
    const q = planOf();
    return q ? paramAt(q, { range: w.range, series: w.factors.map((f) => q.seriesOf(f)), env: null }, at) : (w.range?.[0] ?? 0);
  };
  return (output, at = 0) => {
    const w = output !== undefined ? byOutput.get(output) : undefined;
    return w ? { licence: read(w.licence, at), accents: read(w.accents, at) } : CONTRACT_WIDTHS;
  };
}
