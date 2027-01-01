/**
 * A digit by name (decision 111): `&bar.beat`, the beat of the bar it is on, 0 on the downbeat. The parser reads the name
 * (`Ref.digit`); before anything else compiles, the reference becomes one to an unnamed cell that counts the digit,
 * `step=&bar:beat 0 1 … k−1` for a meter of k beats, held (no note starts on it): a step on each beat, the bar's k beats
 * its braid, so it comes round with the bar. So no phase after this one reads a digit. The cell is named `bar.beat`, a
 * name no line can write, so a tool that writes the piece out writes `&bar.beat` again. One per cell and digit, however
 * many places read it.
 *
 * Decision 111's first digits (#51): a meter's `.beat` and `.pulse` (the pulse of its beat, the next digit down), and any
 * stepped line's `.step` (which entry, on the line's own clock) and `.hit` (which hit, decision 143: a lane's first hit
 * accented); and the two that grow, a meter's `.bar` and a line's
 * `.lap`, each a step each time round on a helix of 1 (decision 113). The others (`.sub`, `.phase`, a pitch's `.degree`)
 * come one at a time, each its own rule here. A name that isn't one yet, or a cell that
 * isn't a meter, is an error that says what there is; the reference is then read as the cell itself.
 */
import type { ParseResult, Token } from '../ast';
/**
 * The digits a reference can read by name, so far: a meter's `.bar`, `.beat` and `.pulse`, any stepped line's `.step`,
 * `.hit` and `.lap`. The two that grow (`.bar`, `.lap`) count on a helix (`helix=1`, decision 113): from 0, one higher each time round.
 */
export declare const DIGITS: readonly ["bar", "beat", "pulse", "step", "hit", "lap"];
/**
 * A line's `.step` or `.hit`, as its braid: its entries numbered from 0, as long as each is (a repeat `x!n` is n entries;
 * a subsequence one). `.step` numbers every entry; `.hit` the entries that strike (any that isn't a rest), a rest holding
 * the hit before it, and the rests before the first counting with it, 0. A line whose laps differ, a generator moving at
 * its lap (`<[lap 0] [lap 1]>@n`, declare.ts), counts each lap's own entries.
 */
export declare function countedTokens(tokens: readonly Token[], digit: 'step' | 'hit', joined?: readonly number[]): Token[];
/** The unnamed cell's name: never one a text can write (a dot can't be in a name). */
export declare const digitCell: (name: string, digit: string) => string;
/** The piece with every digit by name read as the unnamed cell that counts it, and an error for each that can't be. */
export declare function readDigits(parsed: ParseResult): ParseResult;
