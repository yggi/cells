/**
 * What a knob reaches (decisions 123, 156): a cell of one number, worked through the cells that read it and nothing else, a sum with a
 * depth and an offset (`[&cut * .5 + .2]`), another such cell (`&x &cut`), a curve (`map=&curve`), to the number a parameter
 * is multiplied by. A cell that a moving line goes into too is none of these: what it holds isn't the knobs' alone.
 */
import type { Atom } from './ast';
import type { CompileResult } from './program';
/**
 * A table read as a curve (`map=&curve` on a value, decision 156): a share from 0 to 1 across its entries, the first at 0,
 * the last at 1, straight between two. Null where the cell is no table of numbers.
 */
export declare function curveOf(result: CompileResult, table: string): readonly number[] | null;
/** A curve's value at a share. */
export declare function along(curve: readonly number[], x: number): number;
/** What a cell holds with each knob at `value`, or null where it isn't numbers and knobs alone. `share`: a sum is held to 0…1, as a range reads one. */
export declare function heldWith(result: CompileResult, name: string, value: (knob: string) => number, { signed, share }?: {
    signed?: boolean | undefined;
    share?: boolean | undefined;
}, depth?: number): number | null;
/** The cells an atom names, in a mix's sums and products. */
export declare function cellsIn(atom: Atom): string[];
/** The knobs a cell is worked out from, through the cells it reads: itself, where it is one. */
export declare function knobsIn(result: CompileResult, name: string, depth?: number): string[];
/** A cell with the knobs at the numbers written. */
export declare const asWritten: (result: CompileResult, name: string, how?: {
    readonly signed?: boolean;
    readonly share?: boolean;
}) => number | null;
/** An envelope's times and its sustain that knobs alone move (decision 156): each slot, its range and its cells. */
export declare function knobbedSlots(result: CompileResult, envelope: string): {
    readonly slot: string;
    readonly range: readonly [number, number] | null;
    readonly factors: readonly string[];
}[];
/** A moved number at what its factors hold: their product, laid on its range. */
export declare const laidAt: (range: readonly [number, number] | null, factors: readonly number[]) => number;
