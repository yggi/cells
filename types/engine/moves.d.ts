import type { CompileOptions, CompileResult, Env } from './program';
export type Moves = {
    readonly free: number;
    /** Where each number it moves is, joined: two controls that move one number can't both be patched. */
    readonly paths: readonly string[];
    /** The piece with its numbers at `value` (onto another control's patch of it, where given). */
    patch(value: number, onto?: CompileResult): CompileResult;
} | {
    readonly free: number;
    readonly why: string;
};
/**
 * What the `free()` at place `free` moves in `result` (compiled from `source`): found by compiling the text twice more,
 * the value held at two other points of its range. Run as a piece loads, never as it plays.
 */
export declare function movesOf(source: string, result: CompileResult, free: number, spec: {
    readonly value: number;
    readonly lo: number;
    readonly hi: number;
}, how?: {
    readonly env?: Env;
    readonly compile?: CompileOptions;
    readonly onCompile?: () => void;
}): Moves;
