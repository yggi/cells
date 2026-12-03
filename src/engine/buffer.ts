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
import { anchorSteps, pluginIn, type PluginFragment, type Refusal } from './fills';
import type { CompileResult } from './program';

/** The buffer's numbers (the owner, 2026-12-02, on #691 rung 3). */
export const BUFFER = {
  /** Seconds of play kept filled or asked for ahead of where play stands, at least: below it, the next chunk is asked for. */
  ahead: 4,
  /** Seconds of play one ask covers. */
  chunk: 8,
  /** Milliseconds an ask may go unanswered before its worker counts as hung. */
  hung: 250,
  /** Answers kept behind play, at most (chosen on #1007: a day of fiveto12's bars is 10 080 laps). */
  kept: 1024,
} as const;

/** A lap to fill: its fill's name and its number in its cycle. */
export interface LapAsk {
  readonly fill: string;
  readonly lap: number;
}

/** A plugin-fragment's laps, filled ahead of play by a host and read synchronously (see the module's comment). */
export class LapBuffer {
  /** The plugin-fragment as a piece compiles with it (`CompileOptions.plugins`): its stream fills read from here. */
  readonly fragment: PluginFragment;
  private readonly answers = new Map<string, string | Refusal>();
  private readonly asked = new Map<string, number>();
  private readonly missed = new Map<string, LapAsk>();
  /** Where play last stood on the plugin's clock (seconds): what `kept` counts behind. */
  private at = 0;

  constructor(readonly plugin: PluginFragment) {
    this.fragment = {
      ...plugin,
      fill: (name, lap, args, fuel) => {
        if (plugin.fills[name]?.lap === undefined) return plugin.fill(name, lap, args, fuel);
        const answer = this.answers.get(keyOf(name, lap));
        if (answer !== undefined) return answer;
        this.missed.set(keyOf(name, lap), { fill: name, lap });
        return { refused: `${name}'s lap ${lap} isn't filled yet`, late: true };
      },
    };
  }

  /**
   * What to ask the worker for now, play standing `at` seconds into the plugin's clock (`clockSeconds`), at `now` ms:
   * each stream fill's next chunk where less than `BUFFER.ahead` seconds are filled or asked for ahead. What it returns
   * counts as asked at `now`.
   */
  ask(at: number, now: number): LapAsk[] {
    this.at = at;
    const out: LapAsk[] = [];
    for (const [name, lapSeconds, laps] of this.streams()) {
      // (the laps from the one play stands in, filled or asked for without a gap: where they end)
      // (a whole cycle filled is filled for good: nothing to ask)
      const from = Math.floor(at / lapSeconds + 1e-9);
      let i = from;
      while (i - from < laps && this.has(name, mod(i, laps))) i++;
      if (i - from >= laps) continue;
      const filled = i * lapSeconds;
      if (filled - at >= BUFFER.ahead - 1e-9) continue;
      for (; i * lapSeconds < filled + BUFFER.chunk - 1e-9 && i - from < laps; i++) {
        const lap = mod(i, laps);
        if (this.has(name, lap)) continue;
        this.asked.set(keyOf(name, lap), now);
        out.push({ fill: name, lap });
      }
    }
    return out;
  }

  /** A lap's answer from the worker: kept, its ask answered, and what lies furthest behind play dropped past `BUFFER.kept`. */
  put(fill: string, lap: number, answer: string | Refusal): void {
    const key = keyOf(fill, lap);
    this.asked.delete(key);
    this.missed.delete(key);
    this.answers.set(key, answer);
    if (this.answers.size > BUFFER.kept) this.trim();
  }

  /** Whether an ask has gone unanswered for `BUFFER.hung` ms at `now`: its worker counts as hung. */
  hung(now: number): boolean {
    for (const t of this.asked.values()) if (now - t >= BUFFER.hung) return true;
    return false;
  }

  /** The unanswered asks forgotten (the host dropped its worker): the next `ask` asks for them again. */
  drop(): void {
    this.asked.clear();
  }

  /** The laps read before they were filled and not filled since, in the order read: what the host says ("filling"). */
  get late(): readonly LapAsk[] {
    return [...this.missed.values()];
  }

  /** How many answers it keeps now. */
  get size(): number {
    return this.answers.size;
  }

  /** Each stream fill (a lap of its own): its name, its lap in seconds, and its laps in a cycle. */
  private streams(): [string, number, number][] {
    const p = this.plugin;
    return Object.entries(p.fills).flatMap(([name, f]) =>
      f.lap === undefined ? [] : [[name, f.lap * p.stepSeconds, Math.max(1, Math.round(p.cycle / f.lap))] as [string, number, number]],
    );
  }

  private has(fill: string, lap: number): boolean {
    const key = keyOf(fill, lap);
    return this.answers.has(key) || this.asked.has(key);
  }

  /** The answers behind play dropped, oldest first, until `BUFFER.kept` are left or none is behind. */
  private trim(): void {
    const streams = new Map(this.streams().map(([name, s, laps]) => [name, { s, laps }] as const));
    const cycle = this.plugin.cycle * this.plugin.stepSeconds;
    for (const key of [...this.answers.keys()]) {
      if (this.answers.size <= BUFFER.kept) return;
      const [name, n] = splitKey(key);
      const st = streams.get(name);
      if (!st) continue;
      // (how far past play its lap starts, round the cycle; one play stands in, or in the window, is ahead)
      const start = n * st.s;
      const past = cycle > 0 ? mod(start - this.at, cycle) : start - this.at;
      const holds = past > cycle - st.s;
      if (!holds && past >= BUFFER.ahead + BUFFER.chunk) this.answers.delete(key);
    }
  }
}

/**
 * Where play stands on a plugin-fragment's own clock, in seconds from its lap 0, `seconds` into a piece: the `anchor=`
 * of the clock its call site reads moves it, as realize places its laps. Seconds as they are where the piece plays no
 * fill of it.
 */
export function clockSeconds(result: CompileResult, fragment: string, seconds: number): number {
  const plugin = pluginIn(result, fragment);
  const site = [...result.cells.values()].find((c) => c.fill?.fragment === fragment && c.fill.clock);
  const clock = site?.fill?.clock;
  if (!plugin || !clock) return seconds;
  return seconds + anchorSteps(plugin, result.cells.get(clock)?.params.anchor) * plugin.stepSeconds;
}

const keyOf = (fill: string, lap: number) => `${fill}\n${lap}`;
const splitKey = (key: string): [string, number] => {
  const at = key.lastIndexOf('\n');
  return [key.slice(0, at), Number(key.slice(at + 1))];
};
const mod = (a: number, n: number) => ((a % n) + n) % n;
