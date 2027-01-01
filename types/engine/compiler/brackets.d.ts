/**
 * A bracket of names, read as steps where it is steps (#1329, decision 155). `[&a]` and `[&a, &b]` are written alike for a
 * mix of sounds and for steps, and what the names are says which: of sounds, a mix, or in a line of steps a chord of voices
 * (`compiler/declare.ts` reads it into the piece's kit); of anything else, steps, as `[0 4]` and `[0, 4]` are, each name's
 * own squeezed into the bracket's. Lines on clocks of their own, stacked on a line with none, stay the stack a gate plays.
 */
import type { ParseResult } from '../ast';
/** The lines of a piece with each bracket of names that is steps read as steps. */
export declare function readBrackets(parsed: ParseResult): ParseResult;
