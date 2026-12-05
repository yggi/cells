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
 *
 * A guide strikes at each step of its line, as it is written, or holds (`hold: true`): a chord the line strikes again
 * on the next step, every key the same, sounds as one note held until the chord changes, for an arpeggiator that wants
 * an unbroken hold. Holding is a reading of the played notes, not of the text: `holdGuides(plan, notes, guides)` takes
 * a window's notes and gives each held chord once, from where it is first struck, its length looked ahead along the
 * guide's own steps on the plan, and drops a chord the step before already held. It reads the plan by absolute time,
 * so it gives the same notes however the windows are cut.
 * Pure.
 */
import { eventsBetween, type Plan, type Played } from '../engine/realize';
import type { Resolve } from '../engine/program';
import { compileSource } from '../engine/compile';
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
  /** The fragment's optional arguments, by name (`{ bars: 8 }`: `phrase_guide(bars=8)`): a number or a word each. */
  readonly args?: Readonly<Record<string, string | number>>;
  /** Its MIDI channel, 1–16: `GUIDE_CHANNEL` where it names none. */
  readonly channel?: number;
  /** Its output slot, 1 the first: 1 where it names none (midi.md: a slot is the nth output, not a device). */
  readonly port?: number;
  /** Its level, 0–1, as a part's: .8 where it names none, as every level of the band. */
  readonly level?: number;
  /**
   * Whether a chord struck again on the next step holds (`holdGuides`): one note, held until the chord changes. False
   * where it names none: the guide strikes at each step, as its line is written, so the tonic stays one note a bar.
   */
  readonly hold?: boolean;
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
  const args = Object.entries(g.args ?? {});
  for (const [k, v] of args) {
    if (!signature.optional.includes(`&${k}`)) throw new Error(`${where}: ${g.id} takes no ${k}= (its optional parameters: ${signature.optional.join(', ') || 'none'})`);
    if (!/^[A-Za-z0-9.#-]+$/.test(String(v))) throw new Error(`${where}: ${k}=${JSON.stringify(v)} is not a number or a word`);
  }
  const taken = args.length ? `${g.id}(${args.map(([k, v]) => `${k}=${v}`).join(', ')})` : g.id;
  return [
    `&${g.name}Line=${head} from ${taken} &${g.over}`,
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
 * (`resolveBand`'s answers every other id as the seed library does). A guide never changes what the piece itself
 * sounds like: the score's lines are unchanged, and where it writes no card of its own, so that it is heard through the
 * built-in one (decision 028), which a written card would replace (064), its built-in card is written out beside the
 * guides' (`soundCard`), the same sounds at the same master. With no guides it is the score.
 */
export function withGuides(score: string, guides: readonly Guide[], resolve: Resolve = resolveSeed): string {
  if (!guides.length) return score;
  const lines = guideLines(guides, resolve);
  const card = soundCard(score, resolve, lines);
  return [score, ...(card ? [card] : []), lines].join('\n');
}

/** A name no word of the texts is: `base`, else `base2`, … */
const unused = (texts: readonly string[], base: string): string => {
  const taken = new Set(texts.flatMap((t) => t.match(/[A-Za-z_]\w*/g) ?? []));
  let name = base;
  for (let k = 2; taken.has(name); k++) name = `${base}${k}`;
  return name;
};

/**
 * The score's built-in card as a line, where it writes no card of its own and is heard through it (decision 028): a
 * sound card of the sounds it hears, at its master, under a name neither the score nor the guides write. Null where the
 * score writes a card (a band's score does), or hears nothing.
 */
function soundCard(score: string, resolve: Resolve, lines: string): string | null {
  const result = compileSource(score, undefined, { resolve });
  const builtin = result.builtinCard === undefined ? undefined : result.cells.get(result.builtinCard);
  if (!builtin?.mix?.length) return null;
  const postgain = builtin.params.postgain;
  return `&${unused([score, lines], 'guidesSound')} map=sample${postgain === undefined ? '' : ` postgain=${postgain}`} [${builtin.mix.map((m) => `&${m.voice.name}`).join(', ')}]`;
}

/** The guide a played note comes from, by the MIDI card it goes out on (a guide's card is named as it is); null for a note of the score's own. */
export function guideOf(note: Pick<Played, 'midi'>, guides: readonly Pick<Guide, 'name'>[]): string | null {
  const names = new Set(guides.map((g) => g.name));
  return note.midi?.find((m) => names.has(m.card))?.card ?? null;
}

/** How close two times are to be one (seconds): a step's end and the next step's start. */
const EPS = 1e-6;
/**
 * How long a hold runs before it is struck again (seconds): a held chord is struck again at its first step at or after
 * each whole minute, so no note is held for ever and a device that joins late hears it within a minute.
 */
export const HOLD_SECONDS = 60;
/** Whether a step at `at` starts a hold of its own after a step at `prior`: it is the first at or after a whole minute. */
const strikesAgain = (prior: number, at: number) => Math.floor((prior + EPS) / HOLD_SECONDS) !== Math.floor((at + EPS) / HOLD_SECONDS);

/**
 * A frontend's notes with its holding guides held (`Guide.hold`): each chord a holding guide strikes on the step after
 * one it struck with the same keys (where it ends) is left out, and the chord that first struck them lasts until the
 * keys change, or the guide rests, or a whole minute passes (`HOLD_SECONDS`), where it is struck again. Every other note, the score's and a striking guide's, is as it was. `notes` is a
 * window of `plan`'s (`eventsBetween`, `windowAt`); the steps before and after it are read from the plan, so a held
 * chord is given once, in the window it is struck in, however the windows are cut.
 */
export function holdGuides(plan: Plan, notes: readonly Played[], guides: readonly Guide[]): Played[] {
  const holding = guides.filter((g) => g.hold);
  if (!holding.length) return [...notes];
  // (a guide's own notes, read off a plan of its card's tracks alone: what starts in [from, to))
  const plans = new Map(holding.map((g) => [g.name, { ...plan, tracks: plan.tracks.filter((t) => t.output.midi?.some((m) => m.card === g.name)), drones: [] }]));
  const between = (name: string, from: number, to: number) => eventsBetween(plans.get(name)!, from, to).filter((e) => guideOf(e, [{ name }]) === name);
  const keysOf = (chord: readonly Played[]) =>
    chord
      .map((e) => Math.round(1200 * Math.log2(e.freq)))
      .sort((a, b) => a - b)
      .join();
  const chordAt = (name: string, at: number) => between(name, at - EPS, at + EPS);
  // (the chord the guide struck on the step before one starting at `at`, where it ends there; none where it rests)
  const before = (name: string, at: number, length: number): Played[] => {
    for (let span = length; ; span *= 2) {
      const notes = between(name, Math.max(0, at - span), at - EPS);
      if (notes.length) {
        const last = Math.max(...notes.map((e) => e.at));
        const chord = notes.filter((e) => Math.abs(e.at - last) < EPS);
        return chord.every((e) => Math.abs(e.at + e.dur - at) < EPS) ? chord : [];
      }
      if (at - span <= 0 || span > HOLD_SECONDS) return [];
    }
  };
  // (a chord of a holding guide struck at `at`: none where the step before held the same keys, else held while they last)
  const heldOf = (name: string, at: number, chord: readonly Played[]): Played[] => {
    const keys = keysOf(chord);
    const prior = before(name, at, chord[0]!.dur);
    if (prior.length && keysOf(prior) === keys && !strikesAgain(prior[0]!.at, at)) return [];
    let step = at;
    let end = at + chord[0]!.dur;
    for (;;) {
      const next = chordAt(name, end);
      if (!next.length || keysOf(next) !== keys || strikesAgain(step, next[0]!.at)) break;
      step = next[0]!.at;
      end = step + next[0]!.dur;
    }
    return chord.map((e) => ({ ...e, dur: end - e.at }));
  };
  const out: Played[] = [];
  const done = new Set<string>();
  for (const e of notes) {
    const name = guideOf(e, holding);
    if (name === null) {
      out.push(e);
      continue;
    }
    const id = `${name} ${e.at}`;
    if (done.has(id)) continue;
    done.add(id);
    out.push(...heldOf(name, e.at, chordAt(name, e.at)));
  }
  return out;
}
