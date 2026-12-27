/**
 * A mix of cells with no voice is the sum of their values (decision 079): `&drift [&section * .5 + &song * .3 + &set * .2]`,
 * each term a cell and its gain, its weight, and any number a constant added. It is a line like any other, read where a
 * moving parameter, a style's axis or a pick reads a cell (`series.ts`, `styles.ts`). A mix with a voice is a sound,
 * as it was (decision 006): the two are told apart by whether a sound is in it.
 */
import type { CellDecl, Comparison, Expr, Pick, Ref, Span } from './ast';
/** A cell read for its value: how far it is turned (`&x[>>n]`, 0 where it isn't: #1257), and which of it is taken (`&x[2]`). */
export interface ValueRead {
    readonly cell: string;
    readonly shift: number;
    readonly pick?: Pick;
}
/** One term of a sum: the cells it multiplies (levels, where there are several: decision 151), and its weight. */
export interface SumTerm {
    readonly factors: readonly ValueRead[];
    readonly weight: number;
    /** Comparisons it is multiplied by, each 1 where it holds and 0 where it doesn't (`&x * (&x >= .25)`, #1258). */
    readonly gates?: readonly SumGate[];
}
/** A comparison in a sum (#1258): a cell, turned as its reference turns it, against a number. */
export interface SumGate {
    readonly cell: string;
    readonly shift: number;
    readonly op: Comparison;
    readonly edge: number;
}
/** Whether a value meets a gate's comparison. */
export declare const holdsGate: (value: number, op: Comparison, edge: number) => boolean;
/** A sum of values: its terms, and a constant added to them. */
export interface ValueSum {
    readonly terms: readonly SumTerm[];
    readonly constant: number;
}
/**
 * Is the cell a line of values: a line of numbers and of cells spliced that carry a value (decision 097), read through
 * no table, a level (ramp, amp, db), or a sum of values? Anything that splices a sound or a plain line, sounds, names
 * a sound or reads through a table is not (a pattern of drum hits is a sound, read through its kit).
 */
export declare function isValueLine(name: string, decls: ReadonlyMap<string, CellDecl>, seen?: ReadonlySet<string>): boolean;
/**
 * Does a line splice a sum of values, itself or through a line it splices (decision 097)? Such a step is the sum's value
 * while it lasts, a level or a moving value; as a note it has no pitch to play, and a pitch reading says so.
 */
export declare function splicesSum(name: string, decls: ReadonlyMap<string, CellDecl>, seen?: ReadonlySet<string>): boolean;
/** Is there an envelope in a sum of values, in a term of it or of a sum it reads: a value of a note's own (decision 151)? */
export declare const shapesNotes: (name: string, decls: ReadonlyMap<string, CellDecl>) => boolean;
/**
 * A declaration as a sum of values, or null: one chord, a sum (or one weighted term) of cells and numbers, each cell a
 * line of values (`isValueLine`), an envelope or a product of levels, and not a bare cell alone (`[&a]`, which names what it mixes). Anything else is a mix
 * of sounds, as it was (decision 006).
 */
export declare function valueSumOf(name: string, decls: ReadonlyMap<string, CellDecl>, seen?: ReadonlySet<string>): ValueSum | null;
/** A cell compile makes that is a sum of values: each term cells (levels, where several) by a weight, and a constant. */
export declare function valueCell(name: string, span: Span, terms: readonly {
    readonly ref: Ref | readonly Ref[];
    readonly weight: number;
}[], constant: number): CellDecl;
/**
 * Notes with their levels (decision 087, #740): a cell whose one chord is a product with no sound in it and a pitch, a
 * melody and its levels named (`&cycle [&notes * &level]`). It is no instrument and no value: in a product with a sound
 * it is its own product, as written in parentheses (`[&cycle * &glass]` is `[(&notes * &level) * &glass]`; law L17),
 * and `inlineNotes` writes it so before a mix is typed.
 *
 * `sounds` says whether a cell that is not a mix is a sound (a voice, a gate, a kit read, a tape's read head, a wave):
 * the compiler's sorts know, this module doesn't; a mix among the factors is read here, as notes in turn or not at all. A product of numbers, sums of values and levels alone (no pitch) is not notes: it stays what it was; a cell that is one number or a sum of values among the factors is a level (decision 088, #856).
 */
export declare function notesProductOf(name: string, decls: ReadonlyMap<string, CellDecl>, sounds: (name: string) => boolean, seen?: ReadonlySet<string>): Extract<Expr, {
    k: 'prod';
}> | null;
/**
 * A cell that is one number and nothing else (decision 088): its value, or null. No clock, no table, no map, no move
 * and no sound, its braid one plain number (a note by name is a pitch, not a number). Named in a mix it is the number
 * it holds: a gain in a product, semitones in a sum (law L18).
 */
export declare function numberCellOf(d: CellDecl | undefined): number | null;
/**
 * A cell's value where the piece is built (decision 105, after 093 and 096): the one number it is (088), or the value of
 * a sum of numbers alone, whatever it names, `[&seed + 1]` with `&seed 7` is 8 (a number may be generated through cells).
 * Null for anything else: a stepped cell, a table, a sound, a sum with a cell that is not a constant, a cell in a cycle.
 */
export declare function constantOf(decls: ReadonlyMap<string, CellDecl>, name: string, seen?: ReadonlySet<string>): number | null;
/**
 * A mix's expression with every bare reference to a cell that is one number written as that number (decision 088):
 * naming a number plays as the number. A reference that picks or moves it stays a reference, read as it was.
 */
export declare function inlineNumbers(e: Expr, decls: ReadonlyMap<string, CellDecl>): Expr;
/**
 * A mix's expression with every bare reference to notes with their levels written as its product, as in parentheses
 * (decision 087), its own references in turn; `named` collects the cells inlined, `moved` the references that name
 * one but move or pick it (not yet: an error says so).
 */
export declare function inlineNotes(e: Expr, decls: ReadonlyMap<string, CellDecl>, sounds: (name: string) => boolean, found?: {
    named: string[];
    moved: Extract<Expr, {
        k: 'ref';
    }>[];
}, seen?: ReadonlySet<string>): Expr;
