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
import { type Plan, type Played } from '../engine/realize';
import type { Resolve } from '../engine/program';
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
export declare const GUIDE_CHANNEL = 15;
/** Where a guide's voice sits: C4, so a guide's tonic goes out as 60 to 71, its pitch class in one octave; the frontend's output moves it. */
export declare const GUIDE_REGISTER = "C4";
/**
 * The lines that play a frontend's guides, three each: the guide's copy over the score's cell (`&tonicLine=guide from
 * tonic_guide &key`), its voice at C4, and its MIDI card, named as the guide is, on its channel and slot at its level.
 * `resolve` reads each fragment's head (the seed library by default; the compile's own resolver, a client's library).
 * Throws on a guide it can't write: a name that isn't a word, two guides of one name, a channel past 1–16, a fragment
 * that isn't a template with a main parameter.
 */
export declare function guideLines(guides: readonly Guide[], resolve?: Resolve): string;
/**
 * A score with a frontend's guides after it: what the frontend compiles, with the resolver it compiles the score with
 * (`resolveBand`'s answers every other id as the seed library does). A guide never changes what the piece itself
 * sounds like: the score's lines are unchanged, and where it writes no card of its own, so that it is heard through the
 * built-in one (decision 028), which a written card would replace (064), its built-in card is written out beside the
 * guides' (`soundCard`), the same sounds at the same master. With no guides it is the score.
 */
export declare function withGuides(score: string, guides: readonly Guide[], resolve?: Resolve): string;
/** The guide a played note comes from, by the MIDI card it goes out on (a guide's card is named as it is); null for a note of the score's own. */
export declare function guideOf(note: Pick<Played, 'midi'>, guides: readonly Pick<Guide, 'name'>[]): string | null;
/**
 * How long a hold runs before it is struck again (seconds): a held chord is struck again at its first step at or after
 * each whole minute, so no note is held for ever and a device that joins late hears it within a minute.
 */
export declare const HOLD_SECONDS = 60;
/**
 * A frontend's notes with its holding guides held (`Guide.hold`): each chord a holding guide strikes on the step after
 * one it struck with the same keys (where it ends) is left out, and the chord that first struck them lasts until the
 * keys change, or the guide rests, or a whole minute passes (`HOLD_SECONDS`), where it is struck again. Every other note, the score's and a striking guide's, is as it was. `notes` is a
 * window of `plan`'s (`eventsBetween`, `windowAt`); the steps before and after it are read from the plan, so a held
 * chord is given once, in the window it is struck in, however the windows are cut.
 */
export declare function holdGuides(plan: Plan, notes: readonly Played[], guides: readonly Guide[]): Played[];
