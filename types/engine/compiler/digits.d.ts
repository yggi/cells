/**
 * A digit by name (decision 111): `&bar.beat`, the beat of the bar it is on, 0 on the downbeat. The parser reads the name
 * (`Ref.digit`); before anything else compiles, the reference becomes one to an unnamed cell that counts the digit,
 * `step=&bar:beat 0 1 … k−1` for a meter of k beats, held (no note starts on it): a step on each beat, the bar's k beats
 * its braid, so it comes round with the bar. So no phase after this one reads a digit. The cell is named `bar.beat`, a
 * name no line can write, so a tool that writes the piece out writes `&bar.beat` again. One per cell and digit, however
 * many places read it.
 *
 * Decision 111's first digits (#51): a meter's `.beat` and `.pulse` (the pulse of its beat, the next digit down), and any
 * stepped line's `.step` (which entry, on the line's own clock); and the two that grow, a meter's `.bar` and a line's
 * `.lap`, each a step each time round on a helix of 1 (decision 113). The others (`.sub`, `.phase`, a pitch's `.degree`)
 * come one at a time, each its own rule here. A name that isn't one yet, or a cell that
 * isn't a meter, is an error that says what there is; the reference is then read as the cell itself.
 */
import type { ParseResult } from '../ast';
/**
 * The digits a reference can read by name, so far: a meter's `.bar`, `.beat` and `.pulse`, any stepped line's `.step` and
 * `.lap`. The two that grow (`.bar`, `.lap`) count on a helix (`helix=1`, decision 113): from 0, one higher each time round.
 */
export declare const DIGITS: readonly ["bar", "beat", "pulse", "step", "lap"];
/** The unnamed cell's name: never one a text can write (a dot can't be in a name). */
export declare const digitCell: (name: string, digit: string) => string;
/** The piece with every digit by name read as the unnamed cell that counts it, and an error for each that can't be. */
export declare function readDigits(parsed: ParseResult): ParseResult;
