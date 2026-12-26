/**
 * The numbers of a declaration that cells move (decision 151): a parameter, a swing's share, a bend's depth, a rate. Each is
 * one thing, a range or none and the cells that move it, so one walk finds them, one check says what may move them
 * (`checkMoves`), and one reading gives the value held where there is no time, each cell's first (decision 130).
 */
import type { CellDecl, ParamCells } from '../ast';
type Decls = ReadonlyMap<string, CellDecl>;
/** A number cells move, and the place it is written at, as a message names it (`lpf=`, `swing=8n:`). */
export interface Moved {
    readonly at: string;
    readonly by: ParamCells;
}
/** The declaration with every number cells move read again by `f`; the declaration itself where none changes. */
export declare function mapMoves(d: CellDecl, f: (by: ParamCells, key: string) => ParamCells): CellDecl;
/** Every number of a declaration cells move. */
export declare function movesOf(d: CellDecl): Moved[];
/**
 * The values a cell holds, as its text gives them: a line's, those a line reads from its table, a sum's own at the start;
 * none where the text doesn't say (a wave, a noise, an envelope).
 */
export declare function valuesOf(decls: Decls, name: string, seen?: ReadonlySet<string>): number[];
/** The value a moved number holds where there is no time: its range at the product of its cells' first values, or that product; null where a cell has none. */
export declare function startOf(decls: Decls, { range, factors }: ParamCells): number | null;
/** What a place can hold, and how a message says it; none where any number stands. */
export declare function holdsAt(d: CellDecl, at: string): {
    ok: (v: number) => boolean;
    say: string;
} | null;
/** The meters' swings, the bends' depths and the rates cells move, each holding its value at the start where there is no time (a drawing, a delay as a note value). */
export declare function heldMoves(decls: Map<string, CellDecl>): void;
export {};
