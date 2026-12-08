/** What a worker needs of its global scope: its messages, both ways. */
export interface WorkerScope {
    postMessage(message: unknown): void;
    addEventListener(type: 'message', listener: (event: {
        readonly data: unknown;
    }) => void): void;
}
export interface ServeOptions {
    /** Where a piece's `from` lines find their fragments (`resolveSeed` for the seed library). */
    readonly resolve?: (id: string, hash?: string) => string | null;
}
/** Serve the player on a worker's scope. */
export declare function serve(scope: WorkerScope, options?: ServeOptions): void;
