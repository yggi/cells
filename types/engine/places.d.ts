import type { AudioTape, CompileResult, MixLevels, Output, ResolvedCell, Ring } from './program';
/** Does a mix's line do to its sum what it doesn't do to each of its sounds alone: grit, a ladder, a compressor? */
export declare function isPlace(c: ResolvedCell): boolean;
/** What reads sound by a cell's name, with what is switched off left out. */
export interface Readers {
    /** The sound tapes threaded (an off tape records nothing and its heads give nothing), each recording its `source`. */
    readonly tapes: readonly AudioTape[];
    readonly bodies: readonly string[];
    /** The mix that drives each resonator (`excite=`). */
    readonly excites: ReadonlyMap<string, string>;
    /** The pairs coupled (`couple=`, at `coupling=`). */
    readonly couples: readonly {
        readonly a: string;
        readonly b: string;
        readonly k: number;
    }[];
    /** The mix each mix's or head's compressor listens to (`compressorkey=`). */
    readonly keys: ReadonlyMap<string, string>;
    /** The mixes read: by a tape, a resonator or a compressor. */
    readonly mixes: ReadonlySet<string>;
}
export declare function readersOf(result: CompileResult, muted: ReadonlySet<string>): Readers;
/** The mixes a sound is read in, each at its level there, from the source (`after` 0) or from a place it came through. */
export declare const readIn: (x: Pick<Output | Ring, "mixes">, readers: Pick<Readers, "mixes">) => MixLevels;
/** Sound that comes back to where it came from through no tape, each once: the line that closes it, what it says there, and the way round. */
export declare function loopsOfSound(cells: ReadonlyMap<string, ResolvedCell>): {
    readonly cell: string;
    readonly key: 'excite' | 'compressorkey';
    readonly way: readonly string[];
}[];
