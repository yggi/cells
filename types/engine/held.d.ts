/**
 * free() values moved by hand: what plays, not what's written, until they are kept. They are held by
 * their place among the code's free()s (the first, the second … in reading order), so rewriting the
 * code around them can't lose them.
 */
import type { FreeSpec } from './ast';
import type { CompileResult } from './program';
/** Held values by their place among the code's free()s. */
export type Held = ReadonlyMap<number, number | string>;
/** Every free() in the code, in reading order. */
export declare const freeList: (r: CompileResult) => FreeSpec[];
/** The place of the free() written at a span, or −1. */
export declare const freeIndex: (r: CompileResult, spec: {
    span: {
        line: number;
        col: number;
    };
}) => number;
/**
 * The code with the held values written in. A free() of a copy's (decision 143, point 7, #1264), written in its template,
 * not here, is written on the copy's `from` line: a head's attribute before `from` (decision 065 §4, `&lead lpq=free(…)
 * from synth`), any other cell's braid as a keyword by the template's name for it (`from lane(notes=free(0 ~ 0 ~))`), so
 * the copy's line has it, as a parameter's default does, and any other cell's attribute as one by its cell and its name
 * (`through arpeggiator(arp.legato=free(.3, .1..1))`, decision 148). One in a braid of several words has no keyword: it
 * is left as it plays.
 */
export declare function withHeld(src: string, r: CompileResult, held: Held): string;
