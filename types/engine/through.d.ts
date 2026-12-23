import { type CompileOptions, type CompileResult } from './program';
/** A piece whose notes chance draws is read over at least this many bars, then comes round. */
export declare const CHANCE_BARS = 16;
/** The longest a voice's notes are read (s): past it they come round, and the compile says so. */
export declare const LONGEST_READ = 1800;
/** Does a text put a voice through a processor? (Cheap: one that doesn't compiles as it always has.) */
export declare const hasThrough: (text: string) => boolean;
/**
 * A text with voices put through processors, compiled: `base` compiles a text with lines after it (its `from` lines read by
 * `resolve`, the text's own numbers kept), and gives the piece with none of them put through.
 */
export declare function compileThrough(text: string, options: CompileOptions, a4: number, compile: (lines: readonly string[], options: CompileOptions) => CompileResult, alone: (page: string, options: CompileOptions) => CompileResult): CompileResult;
