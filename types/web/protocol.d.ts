/**
 * The host shell's messages (decision 124, #1080): plain data between the page, the worker that runs the player and the
 * worklet that plays its blocks. No SharedArrayBuffer: blocks cross as transferred buffers, so a page needs no
 * cross-origin isolation (GitHub Pages sends none).
 */
/** A diagnostic as it crosses to the page: where, how bad, what. */
export interface ShellDiagnostic {
    readonly severity: 'error' | 'warning' | 'info';
    readonly message: string;
    readonly line: number;
}
/** What a load did, as the page hears it: compiled or not, and the second it is heard from. */
export interface ShellLoaded {
    readonly ok: boolean;
    readonly diagnostics: readonly ShellDiagnostic[];
    readonly at: number | null;
    /** A seek's: the piece's second it is heard from there (#1140). */
    readonly from?: number;
}
/** A set or a knob turned: whether it took, and the player's frame it holds from. */
export interface ShellMoved {
    readonly ok: boolean;
    readonly frame: number;
}
/** What a press did (decision 129): whether it sounds, why not, the player's frame it sounds from, the key it let go. */
export interface ShellPressed {
    readonly ok: boolean;
    readonly why?: string;
    readonly frame: number | null;
    /** The oldest key its voice held, let go for it where the voice held 16 (null: the voice's 0). */
    readonly stole?: number | null;
}
/** What the shell has done so far. */
export interface ShellStats {
    /** The player's frames rendered, and those the worklet has played. */
    readonly rendered: number;
    readonly played: number;
    /** Render quanta (128 frames) the worklet played as silence because no block had come: each one named, none invented. */
    readonly late: number;
    /** Where the worklet stood when it last said so: the player's frame it had played to, at the context's frame. */
    readonly clock: {
        readonly frame: number;
        readonly context: number;
    } | null;
    /** The longest and the mean time the worker took to render a block, in ms. */
    readonly worstMs: number;
    readonly meanMs: number;
    readonly compiles: number;
    readonly builtWhilePlaying: number;
}
/** The page to the worker. */
export type ToWorker = {
    readonly type: 'init';
    readonly sampleRate: number;
    readonly chunk: number;
    readonly window?: number;
    /** The worklet's end of their channel, a MessagePort: blocks go straight to it, the page out of the way. */
    readonly port: unknown;
} | {
    readonly type: 'load';
    readonly id: number;
    readonly code: string;
    readonly at?: number;
    readonly from?: number;
} | {
    readonly type: 'set';
    readonly id: number;
    readonly free: number;
    readonly value: number;
    readonly at?: number;
} | {
    readonly type: 'knob';
    readonly id: number;
    readonly cell: string;
    readonly value: number;
    readonly at?: number;
} | {
    readonly type: 'press';
    readonly id: number;
    readonly voice: string;
    readonly key?: number;
    readonly velocity?: number;
    readonly at?: number;
} | {
    readonly type: 'release';
    readonly id: number;
    readonly voice: string;
    readonly key?: number;
    readonly at?: number;
} | {
    readonly type: 'stats';
    readonly id: number;
};
/** The worker to the page: each answer carries the id it answers. */
export type FromWorker = {
    readonly type: 'loaded';
    readonly id: number;
    readonly loaded: ShellLoaded;
} | {
    readonly type: 'moved';
    readonly id: number;
    readonly moved: ShellMoved;
} | {
    readonly type: 'pressed';
    readonly id: number;
    readonly pressed: ShellPressed;
} | {
    readonly type: 'stats';
    readonly id: number;
    readonly stats: ShellStats;
} | {
    readonly type: 'error';
    readonly id: number;
    readonly message: string;
};
/** The worklet to the worker: a block played out (its buffers back), and how many more it wants. */
export interface FromWorklet {
    readonly type: 'need';
    readonly count: number;
    /** The player's frame it has played to, at the context's frame then; the quanta it played late so far. */
    readonly frame: number;
    readonly context: number;
    readonly late: number;
}
/** The worker to the worklet: a block of the player's, from its frame `at`. */
export interface ToWorklet {
    readonly type: 'block';
    readonly at: number;
    readonly left: Float32Array;
    readonly right: Float32Array;
}
