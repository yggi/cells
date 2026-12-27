/**
 * Every place a number is written, and what may stand there besides one (decision 078): `free(v, lo..hi)` wherever a
 * number is (the text's: its slider rewrites the number, and the piece compiles again), a cell only where the number is
 * read while the piece plays (the playing's). The scanner's one number reader (`LineScanner.free`) takes a place from
 * this table; `docs/language/free.md`'s table is generated from it (`npm run reference`), so the two can't drift.
 */
import type { FreeSpec } from '../ast';
/** One place a number is written. */
export interface NumberPlace {
    /** Its form, as written: `stride=n`. */
    readonly form: string;
    /** The slider's name (a setting's own, given where it is read, overrides it). */
    readonly name: string;
    /** What its free(…) sets: the key a frontend draws it by ('param' with `name`, unless the place has a key of its own). */
    readonly key?: FreeSpec['key'];
    /** A rate: the value may carry its unit (bpm, hz, k). */
    readonly units?: boolean;
    /** A count, an index, a turn: whole numbers, the slider moving by ones. */
    readonly whole?: boolean;
    /** Read before decision 078, its free(…)'s range not checked whole (texts that compiled compile the same); its value is rounded, as every whole place's. */
    readonly rounds?: boolean;
    /** The least and the most a free(…)'s range may reach here. */
    readonly min?: number;
    readonly max?: number;
    /** A free(…) here would move nothing: why a plain number stays (none of the places but these). */
    readonly fixed?: string;
    /** What a cell does here: it moves the number (read while the piece plays), or why it doesn't. */
    readonly cell: string;
    /** A place whose cell is `FILLED`: the number the line holds until compile fills it, and how a message names the place. */
    readonly fills?: {
        readonly placeholder: number;
        readonly read: string;
    };
    /** A filled place that also reads a cell that steps, or a sum of cells, while the piece plays (decision 143, point 3): where. */
    readonly plays?: string;
    /** Moved by a cell: a text where only a number may stand refuses one with the rule; this place reads its cells itself. */
    readonly moves?: true;
    /** A text with a free(…) here (or, for a fixed place, its number), parsed by the tests and shown in the table. */
    readonly example: string;
}
/** A cell where the number is read as the piece is built (decision 078): the shape would change while it plays, a selector's work (#51). */
export declare const BUILT = "no: read as the piece is built";
/**
 * A cell that is one number, or a sum of numbers alone, read as the piece is built and set where the number stands
 * (decision 105, after 093): the one mechanism for every place whose cell is filled, `compiler/built.ts`.
 */
export declare const FILLED = "`&k`, a cell that is one number, or a sum of numbers alone, filled as the piece is built (decision 105)";
/** The places, in the order free.md shows them. */
export declare const NUMBER_PLACES: {
    readonly param: NumberPlace;
    readonly level: NumberPlace;
    readonly slot: NumberPlace;
    readonly axis: NumberPlace;
    readonly end: NumberPlace;
    readonly share: NumberPlace;
    readonly depth: NumberPlace;
    readonly legatoShare: NumberPlace;
    readonly gain: NumberPlace;
    readonly hit: NumberPlace;
    readonly weight: NumberPlace;
    readonly tonic: NumberPlace;
    readonly rate: NumberPlace;
    readonly by: NumberPlace;
    readonly shift: NumberPlace;
    readonly stride: NumberPlace;
    readonly restart: NumberPlace;
    readonly helix: NumberPlace;
    readonly laps: NumberPlace;
    readonly chance: NumberPlace;
    readonly seed: NumberPlace;
    readonly size: NumberPlace;
    readonly interval: NumberPlace;
    readonly intervals: NumberPlace;
    readonly geo: NumberPlace;
    readonly args: NumberPlace;
    readonly noiseStep: NumberPlace;
    readonly noiseFrom: NumberPlace;
    readonly evenArg: NumberPlace;
    readonly fifths: NumberPlace;
    readonly meter: NumberPlace;
    readonly word: NumberPlace;
    readonly snap: NumberPlace;
    readonly figure: NumberPlace;
    readonly grid: NumberPlace;
    readonly ratio: NumberPlace;
    readonly step: NumberPlace;
    readonly modifier: NumberPlace;
    readonly drop: NumberPlace;
    readonly euclidOn: NumberPlace;
    readonly pick: NumberPlace;
    readonly turn: NumberPlace;
    readonly move: NumberPlace;
    readonly voicing: NumberPlace;
    readonly hitNumber: NumberPlace;
};
