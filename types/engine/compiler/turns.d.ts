/**
 * A part of a cell read for its value (decision 151): `lpf=&k[>>1]`, `swing=8n:&lean[2]`. Before anything else compiles,
 * the reference becomes one to an unnamed sum of that one term, `[&k[>>1] + 0]`, named `k[>>1]`, a name no line can write,
 * so what reads a number reads a whole cell, and a tool that writes the piece out writes `&k[>>1]` again. A gate's level is
 * played as a mix's gain, where a plain line would be a pitch, so what it reads is written as the sum it is: a line `[&k + 0]`,
 * a range `lo..hi * &g` `[&g * (hi − lo) + lo]`.
 */
import { type ParseResult } from '../ast';
/** The piece with every number moved by a part of a cell read through an unnamed cell that is that part. */
export declare function readTurns(parsed: ParseResult): ParseResult;
