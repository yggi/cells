/**
 * Guides (decision 112, #1035, yggi/jambot#784): lines a frontend plays beside the score it is given, so hardware outside
 * follows the band: the key's tonic held a bar for a transposing sequencer, the chord in force for an
 * arpeggiator. Which guides play is each client's, never the score's: a client adds its own to the text it compiles,
 * locally, and they never travel (decision 063 §1: the score travels, the band doesn't, nor do these).
 *
 * `withGuides(score, guides)` is the score with each guide's lines after it: a copy of the guide's fragment (facet
 * `guide`: `tonic_guide`, `chord_guide`, `root_guide`, `phrase_guide`) over the cell of the score the frontend names
 * (`over`, the fragment's main argument: the key, or the harmony), played on a voice at C4 (`GUIDE_REGISTER`), on a MIDI
 * card of its own named as the guide is. The score's text is unchanged, so no part of it moves; a guide adds its notes
 * and nothing else. `guideOf(note, guides)` reads a note back by its card: the guide it comes from, whatever channel it
 * goes out on.
 *
 * A guide is MIDI alone, as the click is (decision 110): its card is a MIDI card, on channel 15 where the frontend names
 * none (`GUIDE_CHANNEL`). Its notes are pitch classes: the voice at C4 places a tonic at 60 to 71, and the frontend's
 * output places the octave its device reads.
 * Pure.
 */
import type { Played } from '../engine/realize';
import type { Resolve } from '../engine/program';
import { signatureOf } from '../engine/use';
import { resolveSeed } from './library';

/** A guide a frontend plays: which fragment, over which cell of the score, and where it goes out. */
export interface Guide {
  /** Its name: the MIDI card it goes out on, by which `guideOf` reads its notes back. A word the score doesn't define, nor `<name>Line` and `<name>V`. */
  readonly name: string;
  /** The fragment it plays, as the compile's resolver answers it: one of the facet `guide` (`tonic_guide`), or a client's own. */
  readonly id: string;
  /** The cell of the score it reads, bare (`key`, `harm`): the fragment's main argument. */
  readonly over: string;
  /** Its MIDI channel, 1–16: `GUIDE_CHANNEL` where it names none. */
  readonly channel?: number;
  /** Its output slot, 1 the first: 1 where it names none (midi.md: a slot is the nth output, not a device). */
  readonly port?: number;
  /** Its level, 0–1, as a part's: .8 where it names none, as every level of the band. */
  readonly level?: number;
}

/**
 * The channel a guide goes out on where the frontend names none: 15, which the default band's card leaves free (it
 * sends on 1, 2, 3, 10 and the click's 16), as Jambot's reading lines do (13 and 14). A guide is read back by its card,
 * not its channel (`guideOf`), so a frontend may put one on any channel its hardware listens on.
 */
export const GUIDE_CHANNEL = 15;

/** Where a guide's voice sits: C4, so a guide's tonic goes out as 60 to 71, its pitch class in one octave; the frontend's output moves it. */
export const GUIDE_REGISTER = 'C4';

/** A guide's level where it names none: .8, the band's level for every part (decision 110: the click's too). */
const GUIDE_LEVEL = 0.8;

const WORD = /^[A-Za-z][A-Za-z0-9]*$/;

/** A guide's three lines, its copy over the score's cell, its voice and its card; throws where it can't write them. */
function linesOf(g: Guide, resolve: Resolve): string[] {
  const channel = g.channel ?? GUIDE_CHANNEL;
  const port = g.port ?? 1;
  const level = g.level ?? GUIDE_LEVEL;
  const where = `guide ${JSON.stringify(g.name)}`;
  if (!WORD.test(g.name)) throw new Error(`${where}: its name is a word of letters and digits, as a cell's`);
  if (!WORD.test(g.over)) throw new Error(`${where}: over=${JSON.stringify(g.over)} is a cell's name, bare (key, harm)`);
  if (!Number.isInteger(channel) || channel < 1 || channel > 16) throw new Error(`${where}: channel ${channel} is not 1–16`);
  if (!Number.isInteger(port) || port < 1) throw new Error(`${where}: port ${port} is not a slot (1, 2, …)`);
  if (!Number.isFinite(level) || level < 0) throw new Error(`${where}: level ${level} is not 0 or more`);
  const text = resolve(g.id);
  const signature = text === null ? null : signatureOf(text);
  if (!signature) throw new Error(`${where}: ${g.id} is ${text === null ? 'no fragment the resolver gives' : 'no template (a guide is a line taken by its signature)'}`);
  if (signature.main === null) throw new Error(`${where}: ${g.id} has no main parameter, the cell of the score it reads`);
  const head = signature.names[0]!.slice(1);
  return [
    `&${g.name}Line=${head} from ${g.id} &${g.over}`,
    `&${g.name}V loop=${GUIDE_REGISTER}`,
    `&${g.name} map=midi(${channel}, ${port}) [&${g.name}Line * &${g.name}V * ${level}]`,
  ];
}

/**
 * The lines that play a frontend's guides, three each: the guide's copy over the score's cell (`&tonicLine=guide from
 * tonic_guide &key`), its voice at C4, and its MIDI card, named as the guide is, on its channel and slot at its level.
 * `resolve` reads each fragment's head (the seed library by default; the compile's own resolver, a client's library).
 * Throws on a guide it can't write: a name that isn't a word, two guides of one name, a channel past 1–16, a fragment
 * that isn't a template with a main parameter.
 */
export function guideLines(guides: readonly Guide[], resolve: Resolve = resolveSeed): string {
  const names = new Set<string>();
  for (const g of guides) {
    if (names.has(g.name)) throw new Error(`guide ${JSON.stringify(g.name)}: two guides of one name`);
    names.add(g.name);
  }
  return guides.flatMap((g) => linesOf(g, resolve)).join('\n');
}

/**
 * A score with a frontend's guides after it: what the frontend compiles, with the resolver it compiles the score with
 * (`resolveBand`'s answers every other id as the seed library does). The score itself is unchanged, so it plays as it
 * did; with no guides it is the score.
 */
export const withGuides = (score: string, guides: readonly Guide[], resolve: Resolve = resolveSeed): string => (guides.length ? `${score}\n${guideLines(guides, resolve)}` : score);

/** The guide a played note comes from, by the MIDI card it goes out on (a guide's card is named as it is); null for a note of the score's own. */
export function guideOf(note: Pick<Played, 'midi'>, guides: readonly Pick<Guide, 'name'>[]): string | null {
  const names = new Set(guides.map((g) => g.name));
  return note.midi?.find((m) => names.has(m.card))?.card ?? null;
}
