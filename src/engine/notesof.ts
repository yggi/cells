/**
 * A plan's MIDI notes, in one call (#715): what a frontend that sends or reads a piece's notes did in six, `windowAt` →
 * `router(channelTable)` → `routesOf` → `midiNote`, each note then read back with the part and drum role its text declares
 * (`readerOf`) and the output and voice it came from. The notes are the ones MIDI out sends and `pieceMidi` writes
 * (`engine/midi.ts`: the same channel table, routes, keys and velocities); a note on no MIDI key, or on no card, is none.
 * Pure.
 */
import { channelTable, midiNote, router, routesOf, type MidiNote, type OutputChoice } from './midi';
import { readerOf, type Reading } from './perform/feel';
import type { Plan, Played } from './realize';
import { windowAt } from './schedule';
import { guideOf, holdGuides, type Guide } from '../repository/guides';

/** A note as MIDI sends it, and where it came from. */
export interface PlayedNote extends MidiNote {
  /** The output it plays (`Output.id`): its line, for a kit's member `kit:voices:<line>:…`. */
  readonly output: string | undefined;
  /** The voice cell that sounds it. */
  readonly voice: string;
  /** The part and drum role the text declares for its output (`readerOf`), or null where it declares none of the feel's. */
  readonly reading: Reading | null;
  /** The envelope it plays with (the played event's `env`: map=adsr, seconds), or absent for its voice's own (#918). */
  readonly env?: Played['env'];
  /**
   * Its pitch changes while it sounds as the played event gives them (#918): cents from its start frequency, at seconds
   * from its start (ramp: glide there). The MIDI bends (`bends`) are these as pitch-bend values, sampled.
   */
  readonly cents: readonly { readonly at: number; readonly cents: number; readonly ramp?: boolean }[];
  /** The guide it comes from (`guideOf`), null for a note of the text's own; there where `guides` were given (#1158). */
  readonly guide?: string | null;
}

/** What `notesOf` is asked: the span in seconds (`from` 0 by default, to `to`), and the outputs the channel table is made for. */
export interface NotesOptions {
  readonly from?: number;
  readonly to: number;
  /** The outputs the channels are laid for (`channelTable`'s: one MIDI out with every card on by default). */
  readonly outputs?: readonly OutputChoice[];
  /** The client's guides the text was compiled with (`withGuides`, decision 112): each note then says which it is of, those that hold held (`holdGuides`). */
  readonly guides?: readonly Guide[];
}

/**
 * The MIDI notes a plan plays from `from` to `to` seconds, in the order it plays them, each with its channel, key,
 * velocity, start and end in seconds, the output, voice and reading it comes from, and the envelope and bends in cents it
 * plays with. A note starts in the span or
 * not at all; a note on two cards is two (`routesOf`).
 */
export function notesOf(p: Plan, { from = 0, to, outputs, guides }: NotesOptions): PlayedNote[] {
  const route = router(p.result, channelTable(p.result, outputs));
  const read = readerOf(p.result);
  const played = windowAt(p, from, to - from).events;
  return (guides ? holdGuides(p, played, guides) : played).flatMap((e) =>
    routesOf(route(e)).flatMap((r) => {
      const note = midiNote(e, r);
      if (!note) return [];
      const cents = e.bends.map((b) => ({ ...b, at: b.at - e.at }));
      return [{ ...note, output: e.output, voice: e.voice, reading: read(e.output), ...(e.env ? { env: e.env } : {}), cents, ...(guides ? { guide: guideOf(e, guides) } : {}) }];
    }),
  );
}
