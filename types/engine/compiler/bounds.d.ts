/**
 * A bound on a lookup (decision 113): `over=&key%2`, a read past the table's end climbs two laps, then comes round;
 * `over=&key%0` reads its first entry. The reader owns it, not the table: two readers of one key can bound it
 * differently. Before anything else compiles, the reference becomes one to an unnamed copy of the table that carries the
 * bound, named `key%2`, a name no line can write, so a tool that writes the piece out writes `&key%2` again. One per
 * table and bound, however many readers write it. So no phase after this one reads a bound off a reference.
 */
import type { ParseResult } from '../ast';
/** The unnamed copy's name: never one a text can write (a % can't be in a name). */
export declare const boundCell: (name: string, bound: number) => string;
/** The piece with every bounded lookup read through the unnamed copy that carries its bound. */
export declare function readBounds(parsed: ParseResult): ParseResult;
