/**
 * Ramps (#782's rung 4): a level that ramps to the next value was written `map=lin`, and is `ramp` now, a word of its own
 * as `wrap` is, so `map=` says only what a cell's values are read as. The old spelling still reads, and warns where it is
 * written; each warning is a migration, the same cell spelled the new way, so the two play the same by construction (and
 * are checked so).
 */
import type { CompileResult } from '../program';
import type { Rewrite } from '../rewrite';
/** What the parser says on a ramp written the old way (`parser/cell.ts`). */
export declare const OLD_RAMP = "map=lin is ramp now";
/** Each `map=lin`, written `ramp`. */
export declare function ramps(source: string, result: CompileResult): Rewrite<'ramp'>[];
