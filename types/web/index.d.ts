import type { ShellHeardOnset, ShellLoaded, ShellMoved, ShellPressed, ShellHanded, ShellStats, ShellTake, ShellTapAsk, ShellTapFrame, ShellTapped, ShellWindow } from './protocol';
export type { ShellDiagnostic, ShellHeardOnset, ShellOnset, ShellLoaded, ShellMoved, ShellPressed, ShellHand, ShellHanded, ShellStats, ShellTake, ShellTapAsk, ShellTapFrame, ShellTapped, ShellWindow, ShellTapReading, } from './protocol';
/** The frames of a block the worker renders at a time: four render quanta. */
export declare const DEFAULT_CHUNK = 512;
/** The ring's depth in frames: 3072 at 48 kHz is 64 ms, what a set waits to be heard. */
export declare const DEFAULT_RING = 3072;
/**
 * A ring for hands (decision 129): 1536 frames, 32 ms at 48 kHz, the smallest that played 60 s of 16 keys held with no
 * late quantum where it was measured. A host that presses keys asks for it (`ring: HANDS_RING`).
 */
export declare const HANDS_RING = 1536;
/** The most sound cards a shell gives a node each. */
export declare const MOST_CARDS = 8;
export interface LivePlayerOptions {
    /** A worker whose script calls `serve(self, …)`: the host makes it, so its bundler builds it. */
    readonly worker: Worker;
    /** The context to play on (a new one at the device's rate where left out). */
    readonly context?: BaseAudioContext;
    /** Where the mix goes (the context's destination where left out); null: nowhere, for a host that plays the `cards`. */
    readonly destination?: AudioNode | null;
    /**
     * How many of a piece's sound cards (`map=sample`) are given a node each as well, 1 to `MOST_CARDS`, in the order the piece
     * writes them (decision 149): `LivePlayer.cards`. What plays on a card past them is in the mix alone.
     */
    readonly cards?: number;
    readonly chunk?: number;
    readonly ring?: number;
    /** The player's window in frames (`createPlayer`'s, 2048 where left out). */
    readonly window?: number;
    /** False plays through the fallback even where a worklet would load (to try it). */
    readonly worklet?: boolean;
    /** Render a stem a voice, so a voice can be tapped (`tap('voice:<name>')`): more work in the worker for each voice. */
    readonly voices?: boolean;
    /** Tap readings a second: more than 0, at most 30 (where left out). */
    readonly hz?: number;
    /** Probe from the start (`probe(true)`): each note's onset kept for `onsets()`. */
    readonly probe?: boolean | 'stages';
    /**
     * The live inputs a piece's `s=input(name)` voices play (decision 118), by name: each an input of the worklet's node
     * (a channel of the fallback's: mono there), a source connected to it with `connect`.
     */
    readonly inputs?: readonly string[];
}
export interface LivePlayer {
    readonly context: BaseAudioContext;
    /** What plays: the worklet's node, or the fallback's. */
    readonly node: AudioNode;
    readonly sampleRate: number;
    /** Why the shell plays through the fallback (a ScriptProcessorNode on the page's thread), or null on the worklet. */
    readonly fallback: string | null;
    /**
     * The ring's depth, in seconds: how long after a set or a load it is heard, and a live input after it is played (the
     * device's own input and output latencies come on top).
     */
    readonly latency: number;
    /** A node for each sound card asked for (`cards`), in the order a piece writes them (`ShellLoaded.cards`, their names), silent past its own; the same nodes through every load. */
    readonly cards: readonly AudioNode[];
    /** A source played into a live input named in `inputs` (decision 118): a microphone, a line in, any node. */
    connect(input: string, source: AudioNode): void;
    /**
     * A take of a live input (decision 118): its frames from the player's second `from` to `to` (now where left out), as
     * they came, bit for bit, at the player's rate: what a host hashes and keeps, then writes in its place (`withInputKept`).
     */
    take(input: string, from: number, to?: number): Promise<ShellTake>;
    /**
     * Compile a piece in the worker and swap it in at the first window at or after `at` seconds of the player, or now;
     * with `from`, heard from that second of the piece (a seek, #1140: the player's `load`); `paused`, standing at its start
     * until `play` (decision 138); `fed`, sounding only the notes laid into it (`lay`, decision 141), at the very frame `at` asks;
     * `trim`, the loudness check's gain from its file (`pieceMeta(file).trim`, #1215).
     */
    load(code: string, at?: number, options?: {
        readonly from?: number;
        readonly paused?: boolean;
        readonly fed?: boolean;
        readonly trim?: number;
    }): Promise<ShellLoaded>;
    /**
     * Notes laid from outside (decision 141): a window of a plan (`windowAt`, `eventsBetween`: plain data), its start heard at
     * `at` seconds of the player (now where left out), its times and lengths stretched by `scale` (1). Sounded by the piece
     * in force there, fed or not, and while paused too; the frame is where its window starts. Lay it ahead of the frames
     * it falls in, as the blocks are rendered `latency` ahead: a note laid late is heard from the frame rendering, and
     * counted (`stats().laidLate`).
     */
    lay(window: ShellWindow, at?: number, scale?: number): Promise<ShellHanded>;
    /**
     * Paused at `at` seconds of the player (now where left out; decision 138): the piece's root clock stands still, its
     * notes sounding let go, while resonators ring, hands work and keys sound. False where it is paused already.
     */
    pause(at?: number): Promise<ShellMoved>;
    /** Playing again from `at` seconds: the piece goes on from where it stood. False where it isn't paused. */
    play(at?: number): Promise<ShellMoved>;
    /** A played free() of the piece playing holds `value` from `at` seconds (now where left out). */
    set(free: number, value: number, at?: number): Promise<ShellMoved>;
    /** A knob of the piece playing holds `value` from `at` seconds (now where left out). */
    knob(cell: string, value: number, at?: number): Promise<ShellMoved>;
    /**
     * A key pressed into a voice of the piece playing (decision 129): `key` in semitones from C4 (a MIDI key less 60; left
     * out, the voice's own 0), `velocity` 0 to 1 (a MIDI velocity over 127), from `at` seconds of the player (now where left
     * out), held until `release`. A kit's member is pressed by its name.
     */
    press(voice: string, key?: number, velocity?: number, at?: number): Promise<ShellPressed>;
    /** A key let go, at `at` seconds of the player (now where left out). */
    release(voice: string, key?: number, at?: number): Promise<ShellMoved>;
    /**
     * A resonator of the piece playing struck at `x` (0 its rim, .5 its middle, where left out) on its `exciter`th exciter
     * (the first where left out), at `at` seconds of the player (now where left out): decision 138, falling on its frame.
     */
    strike(resonator: string, x?: number, exciter?: number, at?: number): Promise<ShellHanded>;
    /** A damping hand down (`on`) or lifted on a resonator (decision 138). */
    damp(resonator: string, on: boolean, at?: number): Promise<ShellHanded>;
    /** A resonator bowed, `amount` 0 to .6; null lifts the bow (decision 138). */
    bow(resonator: string, amount: number | null, at?: number): Promise<ShellHanded>;
    /** A hand on a sound tape's reel, holding it at `u` tape-seconds; null lets go (decision 138). */
    scrub(tape: string, u: number | null, at?: number): Promise<ShellHanded>;
    /** A hand on a physical clock, pulling it toward `speed` (1 on tempo, 0 still) for 0.35 s unless renewed; null lets go (decision 138). */
    grab(cell: string, speed: number | null, at?: number): Promise<ShellHanded>;
    /**
     * Read a source as it plays (decision 133): `mix`, or where the shell renders voices `voice:<name>` (a voice, a read head,
     * a resonator) or `mix:<name>` (a mix cell's sum, rendered from the next window once tapped, #1165); its peak and RMS on
     * each channel each period, and its waveform and spectrum where asked. Asked again, it reads what is asked anew.
     */
    tap(source: string, ask?: ShellTapAsk): Promise<ShellTapped>;
    untap(source: string): Promise<ShellTapped>;
    /**
     * The readings heard now: the newest period that ends at or before the frame the listener hears (the worklet's clock,
     * and the context's output latency where it says one), or null before any is. Older ones are dropped as it is asked.
     */
    heard(): ShellTapFrame | null;
    /**
     * Probe or stop (#1161): while on, each note the player lays is kept until it is played, for `onsets()`. Off drops
     * those not yet taken. `'stages'`: with them, each note a processor on a voice's `through` gives out (#1291), its
     * onset's `stage` saying which.
     */
    probe(on: boolean | 'stages'): Promise<void>;
    /**
     * The onsets played since the last call, in the order laid: each with `time`, the context's second its first frame was
     * played at (exact to the frame where the worklet plays: a late quantum falls between blocks, and the clock that maps
     * an onset is the end of the block it is in). Those laid but not yet played wait for the next call.
     */
    onsets(): ShellHeardOnset[];
    stats(): Promise<ShellStats>;
    /** Stops the sound and the worker; the context is closed if the shell made it. */
    close(): Promise<void>;
}
/** A Blob URL of the worklet's source, for `audioWorklet.addModule`. */
export declare function processorUrl(): string;
/**
 * The shell, playing (once the context runs: a page resumes it on a gesture). Where no worklet loads (a page not served
 * over HTTPS, an old browser, a worklet that fails), the same processor runs on the page's thread through a
 * ScriptProcessorNode, and `fallback` says why: the ring and the worker are the same, but the page's own work can delay it.
 */
export declare function createLivePlayer(options: LivePlayerOptions): Promise<LivePlayer>;
