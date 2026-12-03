/**
 * The buffer a host fills ahead of play (decision 085 §6, #691 rung 3): a plugin-fragment's stream fills, lap by lap,
 * asked of a worker before they play and read synchronously when they do, so realize never waits for foreign code.
 * Pure: no timers, no worker. The host says where play stands and what time it is; the buffer says which laps to ask
 * for, keeps the answers, answers `fill` from them, and says which laps came too late and whether a worker hangs.
 *
 * - **Asked:** while less than `BUFFER.ahead` seconds of play past where play stands are filled or asked for, the
 *   next `BUFFER.chunk` seconds are asked for, so a fill's laps arrive in chunks and stay between 4 and 12 s ahead.
 *   Seconds of play on the plugin's own clock (`clockSeconds`), not laps: a lap of an hour and one of a second keep
 *   the same window.
 * - **Read:** a lap filled is its answer. One not filled is late: it plays nothing, as a refusal does (085 §8), it is
 *   named in `late` for the host to say so, and it is never kept, so once filled it plays.
 * - **Hung:** an ask unanswered for `BUFFER.hung` ms. The host drops its worker, and `drop` forgets the asks, so
 *   the next `ask` asks for them again.
 * - **Kept:** at most `BUFFER.kept` answers behind play; those ahead of it, inside the window, are never dropped.
 *
 * A host fills lap 0 of each stream before it compiles a piece: compiling reads it (the copy's first lap), and one not
 * filled yet is said on the `from` line, "<id> is filling". A braid fill (no lap) is not buffered: it is answered once, at expansion, and the lockfile keeps its answer (085 §8.2).
 * The buffer hands it to the plugin's own `fill`. A stream fill takes no arguments, so a lap is its fill and its number.
 */
import { type PluginFragment, type Refusal } from './fills';
import type { CompileResult } from './program';
/** The buffer's numbers (the owner, 2026-12-02, on #691 rung 3). */
export declare const BUFFER: {
    /** Seconds of play kept filled or asked for ahead of where play stands, at least: below it, the next chunk is asked for. */
    readonly ahead: 4;
    /** Seconds of play one ask covers. */
    readonly chunk: 8;
    /** Milliseconds an ask may go unanswered before its worker counts as hung. */
    readonly hung: 250;
    /** Answers kept behind play, at most (chosen on #1007: a day of fiveto12's bars is 10 080 laps). */
    readonly kept: 1024;
};
/** A lap to fill: its fill's name and its number in its cycle. */
export interface LapAsk {
    readonly fill: string;
    readonly lap: number;
}
/** A plugin-fragment's laps, filled ahead of play by a host and read synchronously (see the module's comment). */
export declare class LapBuffer {
    readonly plugin: PluginFragment;
    /** The plugin-fragment as a piece compiles with it (`CompileOptions.plugins`): its stream fills read from here. */
    readonly fragment: PluginFragment;
    private readonly answers;
    private readonly asked;
    private readonly missed;
    /** Where play last stood on the plugin's clock (seconds): what `kept` counts behind. */
    private at;
    constructor(plugin: PluginFragment);
    /**
     * What to ask the worker for now, play standing `at` seconds into the plugin's clock (`clockSeconds`), at `now` ms:
     * each stream fill's next chunk where less than `BUFFER.ahead` seconds are filled or asked for ahead. What it returns
     * counts as asked at `now`.
     */
    ask(at: number, now: number): LapAsk[];
    /** A lap's answer from the worker: kept, its ask answered, and what lies furthest behind play dropped past `BUFFER.kept`. */
    put(fill: string, lap: number, answer: string | Refusal): void;
    /** Whether an ask has gone unanswered for `BUFFER.hung` ms at `now`: its worker counts as hung. */
    hung(now: number): boolean;
    /** The unanswered asks forgotten (the host dropped its worker): the next `ask` asks for them again. */
    drop(): void;
    /** The laps read before they were filled and not filled since, in the order read: what the host says ("filling"). */
    get late(): readonly LapAsk[];
    /** How many answers it keeps now. */
    get size(): number;
    /** Each stream fill (a lap of its own): its name, its lap in seconds, and its laps in a cycle. */
    private streams;
    private has;
    /** The answers behind play dropped, oldest first, until `BUFFER.kept` are left or none is behind. */
    private trim;
}
/**
 * Where play stands on a plugin-fragment's own clock, in seconds from its lap 0, `seconds` into a piece: the `anchor=`
 * of the clock its call site reads moves it, as realize places its laps. Seconds as they are where the piece plays no
 * fill of it.
 */
export declare function clockSeconds(result: CompileResult, fragment: string, seconds: number): number;
