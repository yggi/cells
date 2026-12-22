/**
 * A style written as a sum (decision 146, #954): `&synthPop map=style [&pop + &(map=style harm=.05 mood=-.2)] ± .1`, a
 * sub-genre as its genre plus an offset, with an area of its own. Its terms are style cells by name and offsets inline,
 * two or more, as decision 100's sum in `style=` reads them: each axis the sum of the terms that name it, held to the
 * axis and rounded to 1e-9. `± r` is its area, one reach on every axis (decision 132); none, and it is a point, whatever
 * area its genre has.
 *
 * The sum is sugar for its numbers. The line keeps its terms (`CellDecl.sum`), and once every line of the text is read
 * each sum is worked out and written into its cell as the four numbers would have been, so whatever reads a style cell
 * (a pick, `style=`, `STYLES`, the repository's names and areas) reads one style and knows no sum.
 */
import type { CellDecl, Diagnostic, StyleSum } from '../ast';
import type { LineScanner } from './scanner';
/** The sum at the scanner (it's at its `[`), and its reach where it has one. */
export declare function readStyleSum(s: LineScanner): StyleSum;
/** Every style written as a sum, worked out: its cell with the four numbers as its braid and its reach, as if they had been written. */
export declare function resolveStyleSums(cells: readonly CellDecl[], diagnostics: Diagnostic[]): readonly CellDecl[];
/** A style's sum as the numbers it stands for, its axes by name: `sync=.3 harm=.45 …`, an area by its ends where they lie within the axis (decision 132). */
export declare function styleSumText(c: CellDecl): string | null;
