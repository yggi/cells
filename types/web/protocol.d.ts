/**
 * The host shell's messages (decision 124, #1080): plain data between the page, the worker that runs the player and the
 * worklet that plays its blocks. No SharedArrayBuffer: blocks cross as transferred buffers, so a page needs no
 * cross-origin isolation (GitHub Pages sends none).
 */
/**
 * A window of a plan, as cells' `windowAt` gives it (decision 141): plain data the worker hands the player as it is. Its
 * notes (`Played`), tapes' speeds and rings' motions are cells' own types; a `Window` is one of these.
 */
export interface ShellWindow {
    readonly from: number;
    readonly to: number;
    readonly events: readonly object[];
    readonly tapes: readonly object[];
    readonly motions?: readonly object[];
}
/** A diagnostic as it crosses to the page: where, how bad, what. */
export interface ShellDiagnostic {
    readonly severity: 'error' | 'warning' | 'info';
    readonly message: string;
    readonly line: number;
}
/** What a load did, as the page hears it: compiled or not, and the second it is heard from. */
export interface ShellLoaded {
    readonly ok: boolean;
    /** Its sound cards, by name, in the order the shell's `cards` play them (decision 149); left out where it didn't load. */
    readonly cards?: readonly string[];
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
/** What a hand did (decision 138): whether it took, why not, and the player's frame it falls on. */
export type ShellHanded = Omit<ShellPressed, 'stole'>;
/**
 * A hand (decision 138): on a resonator, a strike at `x` on an exciter, a damping hand, a bow (null lifts it); on a sound
 * tape's reel, held at `u` tape-seconds; on a physical clock, pulled toward `speed` (null lets go). `cell` names it.
 */
export type ShellHand = {
    readonly kind: 'strike';
    readonly x?: number;
    readonly exciter?: number;
} | {
    readonly kind: 'damp';
    readonly on: boolean;
} | {
    readonly kind: 'bow';
    readonly amount: number | null;
} | {
    readonly kind: 'scrub';
    readonly u: number | null;
} | {
    readonly kind: 'grab';
    readonly speed: number | null;
};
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
    /** A live input's frames rendered before they came (decision 118): heard as silence, each named, none invented. */
    readonly inputLate: number;
    /** Notes laid (decision 141) to start before the frame playing when they came: each heard from there on. */
    readonly laidLate: number;
}
/** What a tap reads besides its levels (decision 133): the player's `TapAsk`, by the shell's own name. */
export interface ShellTapAsk {
    /** Its last frames as they sound (the channels' mean), 32 to 8192. */
    readonly wave?: number;
    /** Its spectrum, in dB, over its last frames: a power of two from 32 to 32768, half as many bins. */
    readonly spectrum?: number;
    /** How much of a spectrum's last reading each holds, 0 to 1 (an `AnalyserNode`'s `smoothingTimeConstant`). */
    readonly smoothing?: number;
}
/** Whether a tap was opened (or closed), and why not. */
export interface ShellTapped {
    readonly ok: boolean;
    readonly why?: string;
}
/** A source read over a period: the mix (`mix`), a voice, a tape head or a resonator (`voice:<name>`), or a mix cell's sum (`mix:<name>`, #1165). */
export interface ShellTapReading {
    readonly source: string;
    readonly peak: readonly [number, number];
    readonly rms: readonly [number, number];
    readonly wave?: Float32Array;
    /** dB, bin `k` at `k · sampleRate / spectrum` Hz. */
    readonly spectrum?: Float32Array;
}
/** A period's readings, at the player's frame it ends on. */
export interface ShellTapFrame {
    readonly frame: number;
    readonly readings: readonly ShellTapReading[];
}
/** A note's onset as the player lays it (#1161): the player's `Onset`, by the shell's own name. */
export interface ShellOnset {
    /** The player's frame its sound starts on. */
    readonly frame: number;
    /** The player's frame its gate closes on; null for a key held. */
    readonly end: number | null;
    readonly voice: string;
    /** Hz, at the start. */
    readonly freq: number;
    /** The louder of its two gains, times its volume at the start. */
    readonly level: number;
    /** A key pressed, not a note of the piece. */
    readonly pressed?: true;
    /** Given out by a processor on the voice's `through` (#1291), on its way to the voice: which (from 0), its id, and its key, semitones from C4. */
    readonly stage?: {
        readonly index: number;
        readonly id: string;
        readonly key: number;
    };
}
/** An onset as it was heard (#1161): the player's, with the context's second it starts on. */
export interface ShellHeardOnset extends ShellOnset {
    /** The context's second its first frame was played at: the clock a started source's `when` is on. */
    readonly time: number;
}
/** The page to the worker. */
export type ToWorker = {
    readonly type: 'init';
    readonly sampleRate: number;
    readonly chunk: number;
    readonly window?: number;
    /** A stem a voice rendered, so a voice can be tapped (decision 133). */
    readonly voices?: boolean;
    /** How many of a piece's sound cards are rendered apart as well (decision 149). */
    readonly cards?: number;
    /** Tap readings a second, at most 30 (where left out). */
    readonly hz?: number;
    /** Probe from the start: each note's onset sent as it is laid (#1161), and with `'stages'` each a processor on a voice gives out (#1291). */
    readonly probe?: boolean | 'stages';
    /** The worklet's end of their channel, a MessagePort: blocks go straight to it, the page out of the way. */
    readonly port: unknown;
} | {
    readonly type: 'load';
    readonly id: number;
    readonly code: string;
    readonly at?: number;
    readonly from?: number;
    readonly paused?: boolean;
    readonly fed?: boolean;
    readonly trim?: number;
}
/** Notes laid from outside (decision 141): a window of a plan, its start heard at `at` seconds of the player, stretched by `scale`. */
 | {
    readonly type: 'lay';
    readonly id: number;
    readonly window: ShellWindow;
    readonly at?: number;
    readonly scale?: number;
}
/** Paused (`on`) or playing again (decision 138): the piece's root clock stands still or steps; the player renders on. */
 | {
    readonly type: 'pause';
    readonly id: number;
    readonly on: boolean;
    readonly at?: number;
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
    readonly type: 'hand';
    readonly id: number;
    readonly cell: string;
    readonly hand: ShellHand;
    readonly at?: number;
} | {
    readonly type: 'tap';
    readonly id: number;
    readonly source: string;
    readonly ask?: ShellTapAsk;
} | {
    readonly type: 'untap';
    readonly id: number;
    readonly source: string;
} | {
    readonly type: 'probe';
    readonly id: number;
    readonly on: boolean | 'stages';
}
/** A take of a live input (decision 118): its frames from the player's second `from` to `to` (now where left out). */
 | {
    readonly type: 'take';
    readonly id: number;
    readonly name: string;
    readonly from: number;
    readonly to?: number;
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
    readonly type: 'tapped';
    readonly id: number;
    readonly tapped: ShellTapped;
}
/** A period's readings, as it is rendered (unasked: no id), with where the worklet stood when it last said so. */
 | {
    readonly type: 'taps';
    readonly taps: ShellTapFrame;
    readonly clock: ShellStats['clock'];
} | {
    readonly type: 'probed';
    readonly id: number;
    readonly on: boolean | 'stages';
}
/** A take (decision 118): the frames as the input wrote them, bit for bit, at the player's rate. */
 | {
    readonly type: 'took';
    readonly id: number;
    readonly take: ShellTake;
}
/**
 * While it probes (#1161), each time the worklet asks for blocks: the onsets laid as it rendered them (none, maybe),
 * and where the worklet stood when it asked: the end of a block it played, so every block's end reaches the page.
 */
 | {
    readonly type: 'onsets';
    readonly onsets: readonly ShellOnset[];
    readonly clock: ShellStats['clock'];
} | {
    readonly type: 'error';
    readonly id: number;
    readonly message: string;
};
/** A take of a live input (decision 118): its rate and channels (one or two), as a recording is handed in. */
export interface ShellTake {
    readonly rate: number;
    readonly channels: readonly Float32Array[];
}
/** The worklet to the worker: a block played out, or what an input played. */
export type FromWorklet = WorkletNeed | WorkletInput;
/**
 * What an input played (decision 118): its frames, one channel or two, to be heard from the player's frame `at` (where
 * the worklet stood as it heard the first, and the ring's depth).
 */
interface WorkletInput {
    readonly type: 'input';
    readonly name: string;
    readonly at: number;
    readonly channels: readonly Float32Array[];
}
/** A block played out, and how many more the worklet wants. */
interface WorkletNeed {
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
    /** Each sound card's channels, where they are rendered apart. */
    readonly cards?: readonly (readonly [Float32Array, Float32Array])[];
}
export {};
