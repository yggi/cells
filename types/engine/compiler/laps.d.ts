/**
 * A number that shapes a braid, moving at the line's lap (decision 143, point 3; decision 156 for the places and the
 * lengths): a generator's argument (`euclid(&k, 16)`), a step's euclid (`x(&k, &n, &r)`), count, length or division
 * (`x!&n`, `x@&n`, `x/&n`), a turn (`&x[<<&r]`), a pick, a move, a voicing. The cell it reads is stepped once each time
 * the line comes round (`&k step=cycle(&hits) 3 5 2`, or a walk `brown(16, .1, 0..15)`), or is a sum of numbers and such
 * cells (`[&length + &walk]`): the line is filled once a lap and its laps follow one another, in `<[lap 0] [lap 1]>@n`
 * where each is as long, one after the other where they differ. This module says what the values are and joins the laps;
 * `meters` (declare.ts) fills the generators', `fillBuilt` (built.ts) the rest.
 */
import type { Braid, CellDecl, Span } from '../ast';
type Say = (message: string, span: Span) => void;
type Decls = ReadonlyMap<string, CellDecl>;
export declare const lcm: (a: number, b: number) => number;
/** Whether a cell is read at the laps of `line`: stepped there, or a sum that reads one that is. */
export declare function movesAtLap(decls: Decls, name: string, line: string): boolean;
/**
 * The values a number takes, one a lap of `line`, unrounded: a cell stepped at its lap, its entries (a repeat `x!n` and a
 * long step `x@n` n laps) or its noise's or wave's values; a sum, its terms' at each lap, as many laps as they all take to
 * come round. Null, said, for anything else. `what` names the place.
 */
export declare function lapValues(say: Say, decls: Decls, line: string, what: string, name: string, at: Span): number[] | null;
/** Values a lap as a number reads them: whole, held within the place's least and most, and as few laps as they come round in (a walk of depth 0 is one). */
export declare function heldValues(values: readonly number[], least?: number, most?: number): readonly number[];
/** The least a euclid's argument may be as it moves, so a walk past its edge stops there: no fewer than no hits, one step. */
export declare function euclidLeast(text: string, from: number): number | undefined;
/**
 * A line's braids, one a lap, as one (decision 143, point 3, and 156): the alternation `<[lap 0] [lap 1] …>@n` where
 * every lap is n steps, so the line comes round each lap; where their lengths differ, or a step splices a cell (whose
 * length only the piece knows), the laps one after another, the line coming round once they all have (`laps`, the steps
 * written in each, which its digits count by). Null, said, where a lap is no list of steps.
 */
export declare function joined(say: Say, d: CellDecl, what: string, braids: readonly Braid[], at: Span): Braid | null;
export {};
