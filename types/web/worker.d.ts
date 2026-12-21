/** What a worker needs of its global scope: its messages, both ways. */
export interface WorkerScope {
    postMessage(message: unknown, transfer?: ArrayBuffer[]): void;
    addEventListener(type: 'message', listener: (event: {
        readonly data: unknown;
    }) => void): void;
}
/** A recording as a voice plays it: its rate and its channels (the language's `Sound`, by its own name here). */
export interface ShellSound {
    readonly rate: number;
    readonly channels: readonly Float32Array[];
}
export interface ServeOptions {
    /** Where a piece's `from` lines find their fragments (`resolveSeed` for the seed library). */
    readonly resolve?: (id: string, hash?: string) => string | null;
    /**
     * The recordings its `s=sound(…)` voices play (decision 115), by what is inside the parentheses. The host fills it in
     * its own messages as its library changes, as `resolve` is its own: a voice reads it when a load builds it, so a
     * recording handed in before the load that plays it is heard (#1095).
     */
    readonly sounds?: ReadonlyMap<string, ShellSound>;
}
/** How many times the longest load measured a load before another is covered by blocks rendered ahead (#1188). */
export declare const LOAD_COVER = 1.5;
/** The most rendered ahead for a load (s): a compile longer than that plays late quanta past it. */
export declare const LOAD_AHEAD = 1;
/** Serve the player on a worker's scope. */
export declare function serve(scope: WorkerScope, options?: ServeOptions): void;
