/**
 * A cell's braid as numbers in its own steps: references spliced in, picks and
 * shifts applied (`flatten`). What every reading of a braid starts from — the
 * plan, the live view, labels, Shorten.
 */
import { type Pick, type PlusTerms, type Voicing } from './ast';
import { type CompileResult, type ResolvedCell, type Shifts } from './program';
import { type Chosen, type Laps, type Ratchet } from './subseq';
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
/**
 * A cell's units as played: rotated by its shift (plus a [<<]/[>>] shift); a pick takes from them as they are turned
 * (wrapped entries climbing a lap), or as written (`$`).
 */
export declare function unitsFor(result: CompileResult, name: string, shifts: Shifts, pick: Pick | null, table?: string, extra?: number, climbs?: boolean): import("./program").Unit[];
/** Steps taken by a (picked) cell. */
export declare const stepsOf: (result: CompileResult, name: string, pick: Pick | null) => number;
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
    readonly via?: {
        readonly cell: string;
        readonly index: number;
        readonly ctx: string;
        readonly mul: 1 | -1;
        readonly add: number;
    };
    /** x?p: the probability it is dropped (each time round, reproducibly); with `chanceReads`, the written ones' alone (0 if none). */
    readonly chance?: number;
    /** x?&p, chance=&p: chances read from stepped cells where the step begins (decision 143), each dropping it on its own. */
    readonly chanceReads?: readonly MovingChance[];
    /** x*&r, outermost first: the ratchets it is in whose count a stepped cell gives, read where each begins (decision 143). */
    readonly ratchets?: readonly Ratchet[];
    /** &x:0:g: its gain, times every level it was spliced at. */
    readonly level?: number;
    /** A note of a chord, [0,4,7]: which, as written, and of how many: a chord of levels gives each its own (decision 156). */
    readonly tone?: {
        readonly at: number;
        readonly of: number;
    };
    /**
     * A sum of values spliced (decision 097): the cell its value is read from while the step lasts, a sum being one step
     * that holds a value moving with its terms; `value` is 0 and says nothing.
     */
    readonly reads?: string;
    /** [a|b|c]: what it chooses from (value is the first, for drawing). */
    readonly options?: readonly {
        readonly value: number;
        readonly alter: number;
    }[];
    /** `<a b>`, `x/n`: it plays on the laps (of the cell played) where lap mod `of` is `is`; absent, on every lap. */
    readonly laps?: Laps;
    /** `[a b|c]`: the choices it is in; it plays when each draws its option (realize.ts `thrown`). */
    readonly chosen?: readonly Chosen[];
    /**
     * A note by name (`E`, `F#3`): a pitch on the root grid, whatever its tables. The table it would read as a number,
     * kept so a move by degrees (`&x^n`, `inverse(&x)`) reads it as the degree it sits on (decision 092, #756).
     */
    readonly named?: {
        readonly table: string;
        readonly tableShift: number;
    };
}
/**
 * The degree of `table` a pitch on its root grid sits on, and its accidental (decision 092): the entry that is the
 * pitch, or the entry below it raised by whole steps of the grid under the table (`F#` over C major is its `3#`); null
 * where the table has neither (a table that doesn't climb, a pitch between its grid's steps).
 */
export declare function degreeOf(result: CompileResult, table: string, tableShift: number, position: number, shifts: Shifts): {
    value: number;
    alter: number;
} | null;
export declare class ExpansionLimit extends Error {
}
/** The tones of a chord known only as it is struck (semitones), voiced as `voiced` voices a written one, an octave 12. */
export declare function voicedTones(tones: readonly number[], voicing: readonly Voicing[]): number[];
/**
 * All numbers a cell plays, in its own steps, with &refs spliced in.
 * `&x+n` splices x shifted by n. A spliced cell without over= reads its
 * numbers through the table of whoever splices it.
 */
export declare function flatten(result: CompileResult, root: string, shifts: Shifts, rootPick?: Pick | null, silent?: (name: string) => boolean, rootShift?: number, rootCtx?: string, climbs?: boolean): StepEvent[];
/** A step event's value and accidental: a relative pick's entry as its cell stands now (StepEvent.via), else as written. */
export declare function tapped(result: CompileResult, e: StepEvent, shifts: Shifts): {
    value: number;
    alter: number;
};
