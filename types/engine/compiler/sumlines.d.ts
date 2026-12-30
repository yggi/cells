/**
 * A named sum with a line of notes in it is a line of notes (decision 153, #1308): `&c [&b + 12]`, `&c [&shape + &roots]`.
 * Before anything else compiles, the cell becomes the line of its finest term, as in a mix that term starts the notes, the
 * other terms added to each of its notes as they stand when it starts (`plus`). So whatever reads a line reads it, turned or
 * spliced too; a mix that names it whole reads the sum as written, in its parentheses (law L17).
 *
 * A sum of values alone stays a value (decision 079), and one with a sound in it a mix (decision 006).
 */
import { type CellDecl, type ParseResult } from '../ast';
import type { Clock } from '../program';
import type { Cells } from './context';
/** The piece with each named sum of notes the line it is. `starts`: which term starts its notes, where compile has found the finest. */
export declare function readSumLines(parsed: ParseResult, sounds: (decls: ReadonlyMap<string, CellDecl>) => (name: string) => boolean, starts: ReadonlyMap<string, string>): ParseResult;
/** The term that starts each sum's notes, the finest of its lines at the code's tempo, where it isn't the one taken; and the sums two share. */
export declare function finestOf(decls: ReadonlyMap<string, CellDecl>, cells: Cells, clocks: ReadonlyMap<string, Clock>): {
    starts: Map<string, string>;
    even: [CellDecl, string, string][];
};
