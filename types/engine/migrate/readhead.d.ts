/**
 * Read heads (#782's rung 3): a tape's read head was written `play=&tape`, and is `read=&tape` now, the twin of a tape's
 * `write=`; `play=` is a gate's alone. The old spelling still reads, and warns where it is written; each warning is a
 * migration, the same head spelled the new way, so the two play the same by construction (and are checked so).
 */
import type { CompileResult } from '../program';
import type { Rewrite } from '../rewrite';
/** What the parser says on a read head written the old way (`parser/cell.ts`). */
export declare const OLD_HEAD = "play= on a read head is read= now";
/** Each read head written `play=`, written `read=`. */
export declare function readHeads(source: string, result: CompileResult): Rewrite<'readhead'>[];
