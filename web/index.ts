/**
 * The host shell, the page's side (decision 124, #1080): `createLivePlayer` wires an AudioContext, the worklet
 * (`processor.ts`) and a worker the host made, whose file calls `serve` (`@yggi/cells/web/worker`). The player runs in the
 * worker; its blocks go straight to the worklet, which plays them from a ring `ring` frames deep, so the page's own work
 * (an editor, a redraw) never delays a block. What a set or a load waits to be heard is the ring's depth, nothing else.
 *
 * Taps (decision 133) come back as the worker renders, a ring ahead of what is heard: the page keeps them, and `heard()`
 * gives the one heard now, for a host to draw on its own animation frame.
 *
 * A probe (#1161) says each note the player lays: the page keeps each onset until the worklet has played its frame, then
 * gives it with the context's second it was played at (`onsets()`), for a host's checks to count and time what it hears.
 *
 * Live inputs (decision 118) are the worklet's: a host names them (`inputs`) and connects a source to each (`connect`,
 * a microphone's `MediaStreamAudioSourceNode`); a voice `s=input(name)` plays it a ring's depth after it is heard, and a
 * take (`take`) is its frames as they came, for the host to hash, keep, and write in its place (`withInputKept`).
 *
 * Its outputs (decision 149): the mix, where it goes by itself (`destination`), and where a host asks for them (`cards`)
 * each of the piece's sound cards as a node of its own, all on the one clock, for a crossover's bands or a mixer's strips.
 *
 * Not pure: this folder is the one in cells with browser types (AGENTS.md), and `src/` never imports it.
 */
import { PROCESSOR, PROCESSOR_NAME } from './processor';
import type {
  FromWorker,
  ShellHeardOnset,
  ShellLoaded,
  ShellMoved,
  ShellOnset,
  ShellPressed,
  ShellHanded,
  ShellStats,
  ShellTake,
  ShellTapAsk,
  ShellTapFrame,
  ShellTapped,
  ShellWindow,
  ToWorker,
} from './protocol';

export type {
  ShellDiagnostic,
  ShellHeardOnset,
  ShellOnset,
  ShellLoaded,
  ShellMoved,
  ShellPressed,
  ShellHand,
  ShellHanded,
  ShellStats,
  ShellTake,
  ShellTapAsk,
  ShellTapFrame,
  ShellTapped,
  ShellWindow,
  ShellTapReading,
} from './protocol';

/** The frames of a block the worker renders at a time: four render quanta. */
export const DEFAULT_CHUNK = 512;
/** The ring's depth in frames: 3072 at 48 kHz is 64 ms, what a set waits to be heard. */
export const DEFAULT_RING = 3072;
/**
 * A ring for hands (decision 129): 1536 frames, 32 ms at 48 kHz, the smallest that played 60 s of 16 keys held with no
 * late quantum where it was measured. A host that presses keys asks for it (`ring: HANDS_RING`).
 */
export const HANDS_RING = 1536;

/** The most sound cards a shell gives a node each. */
export const MOST_CARDS = 8;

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
  load(code: string, at?: number, options?: { readonly from?: number; readonly paused?: boolean; readonly fed?: boolean; readonly trim?: number }): Promise<ShellLoaded>;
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
export function processorUrl(): string {
  return URL.createObjectURL(new Blob([PROCESSOR], { type: 'text/javascript' }));
}

/** The frames of the fallback's buffer: 8 render quanta, the smallest a ScriptProcessorNode is reliable at. */
const FALLBACK_BUFFER = 1024;

/** What the worklet's processor is to the page: a port, and `process` on two channels. */
interface Processor {
  readonly port: { onmessage: ((e: { data: unknown }) => void) | null };
  process(inputs: unknown, outputs: Float32Array[][]): boolean;
}

/** The worklet's own processor, run on the page: its class made from the same source, its clock the context's. */
function fallbackNode(
  context: BaseAudioContext,
  chunk: number,
  ring: number,
  inputs: readonly string[],
  delay: number,
  cards: number,
): { node: AudioNode; port: Processor['port']; into: AudioNode | null } {
  let made: (new (o: unknown) => Processor) | null = null;
  class AudioWorkletProcessor {
    readonly port = { onmessage: null };
  }
  new Function('AudioWorkletProcessor', 'registerProcessor', 'currentFrame', PROCESSOR)(AudioWorkletProcessor, (_: string, c: new (o: unknown) => Processor) => (made = c), 0);
  const Made = made as unknown as new (o: unknown) => Processor & { now(): number };
  let frame = 0;
  const rate = context.sampleRate;
  const p = new (class extends Made {
    override now() {
      return frame;
    }
  })({ processorOptions: { chunk, ring, inputs, delay } });
  // (its inputs a channel each, mono, merged into the node's one input)
  const node = context.createScriptProcessor(FALLBACK_BUFFER, inputs.length, 2 * (1 + cards));
  const into = inputs.length ? context.createChannelMerger(inputs.length) : null;
  into?.connect(node);
  node.onaudioprocess = (e) => {
    // (its outputs a pair of channels each: the mix, then each card)
    const out = Array.from({ length: 1 + cards }, (_, k) => [e.outputBuffer.getChannelData(2 * k), e.outputBuffer.getChannelData(2 * k + 1)]);
    const heard = inputs.map((_, j) => [e.inputBuffer.getChannelData(j)]);
    // (its clock the context's, at the frame this buffer is heard from, as a worklet's currentFrame is)
    frame = Math.round(e.playbackTime * rate);
    for (let at = 0; at < e.outputBuffer.length; at += 128, frame += 128)
      p.process(
        heard.map((cs) => cs.map((c) => c.subarray(at, at + 128))),
        out.map((cs) => cs.map((c) => c.subarray(at, at + 128))),
      );
  };
  return { node, port: p.port, into };
}

/**
 * The shell, playing (once the context runs: a page resumes it on a gesture). Where no worklet loads (a page not served
 * over HTTPS, an old browser, a worklet that fails), the same processor runs on the page's thread through a
 * ScriptProcessorNode, and `fallback` says why: the ring and the worker are the same, but the page's own work can delay it.
 */
export async function createLivePlayer(options: LivePlayerOptions): Promise<LivePlayer> {
  const made = !options.context;
  const context = options.context ?? new AudioContext({ latencyHint: 'interactive' });
  const chunk = options.chunk ?? DEFAULT_CHUNK;
  const ring = Math.max(chunk, options.ring ?? DEFAULT_RING);
  const inputs = options.inputs ?? [];
  // (an input is heard as far ahead as the worker renders: the blocks the worklet asks for first)
  const delay = Math.max(1, Math.ceil(ring / chunk)) * chunk;
  const cards = options.cards ?? 0;
  if (!Number.isInteger(cards) || cards < 0 || cards > MOST_CARDS) throw new RangeError(`cells: a shell gives 0 to ${MOST_CARDS} sound cards a node each, not ${cards}`);
  /** A node for each card. */
  let outputs: AudioNode[] = [];
  const own = (source: AudioNode, output: number) => {
    const gain = context.createGain();
    source.connect(gain, output);
    return gain;
  };
  let connectInput: (j: number, source: AudioNode) => void = () => {};
  let fallback: string | null = null;
  let node: AudioNode | null = null;
  /** What the processor plays through, where that isn't `node`: the fallback's, split into its outputs. */
  let whole: AudioNode | null = null;
  let toProcessor: (m: unknown, transfer: Transferable[]) => void = () => {};
  if (options.worklet === false) fallback = 'cells: the worklet was not asked for';
  else if (!context.audioWorklet) fallback = 'cells: this context has no audioWorklet (a page must be served over HTTPS, or from localhost)';
  else {
    const url = processorUrl();
    try {
      await context.audioWorklet.addModule(url);
      const worklet = new AudioWorkletNode(context, PROCESSOR_NAME, {
        numberOfInputs: inputs.length,
        numberOfOutputs: 1 + cards,
        outputChannelCount: Array.from({ length: 1 + cards }, () => 2),
        processorOptions: { chunk, ring, inputs, delay },
      });
      toProcessor = (m, transfer) => worklet.port.postMessage(m, transfer);
      connectInput = (j, source) => source.connect(worklet, 0, j);
      node = worklet;
      outputs = Array.from({ length: cards }, (_, k) => own(worklet, k + 1));
    } catch (e) {
      fallback = `cells: the worklet did not load (${e instanceof Error ? e.message : String(e)})`;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  if (!node) {
    const f = fallbackNode(context, chunk, ring, inputs, delay, cards);
    node = f.node;
    if (cards) {
      const split = context.createChannelSplitter(2 * (1 + cards));
      f.node.connect(split);
      whole = f.node;
      const pairs = Array.from({ length: 1 + cards }, (_, k) => {
        const pair = context.createChannelMerger(2);
        for (const c of [0, 1]) split.connect(pair, 2 * k + c, c);
        return pair;
      });
      [node, ...outputs] = pairs as [AudioNode, ...AudioNode[]];
    }
    connectInput = (j, source) => source.connect(f.into!, 0, j);
    // (the processor's port is its own object here: the message is handed over as it would arrive)
    toProcessor = (m) => f.port.onmessage?.({ data: m });
  }
  if (options.destination !== null) node.connect(options.destination ?? context.destination);
  if (fallback) console.warn(`${fallback}: playing through a ScriptProcessorNode on the page's thread`);

  const worker = options.worker;
  const waiting = new Map<number, { resolve: (v: never) => void; reject: (e: Error) => void }>();
  let next = 1;
  /** Tap readings not yet heard, in the order rendered, and where the worklet last stood. */
  let tapped: ShellTapFrame[] = [];
  let clock: ShellStats['clock'] = null;
  /** The most periods kept: 64, two seconds at 30 a second, far more than a ring holds. */
  const KEPT = 64;
  /** Onsets laid and not yet played, and those played and not yet taken. */
  let laid: ShellOnset[] = [];
  let played: ShellHeardOnset[] = [];
  worker.addEventListener('message', (e: MessageEvent<FromWorker>) => {
    const m = e.data;
    if (m.type === 'onsets') {
      laid.push(...m.onsets);
      const c = m.clock;
      // (the first block's end at or after an onset's frame maps it: within a block the frames are played one after
      // another, and a late quantum only falls between blocks)
      if (c && laid.some((o) => o.frame <= c.frame)) {
        for (const o of laid) if (o.frame <= c.frame) played.push({ ...o, time: (c.context - (c.frame - o.frame)) / context.sampleRate });
        laid = laid.filter((o) => o.frame > c.frame);
      }
      return;
    }
    if (m.type === 'taps') {
      if (m.clock) clock = m.clock;
      tapped.push(m.taps);
      if (tapped.length > KEPT) tapped = tapped.slice(-KEPT);
      return;
    }
    const w = waiting.get(m.id);
    if (!w) return;
    waiting.delete(m.id);
    if (m.type === 'error') w.reject(new Error(m.message));
    else if (m.type === 'probed') w.resolve(undefined as never);
    else if (m.type === 'took') w.resolve(m.take as never);
    else w.resolve((m.type === 'loaded' ? m.loaded : m.type === 'moved' ? m.moved : m.type === 'pressed' ? m.pressed : m.type === 'tapped' ? m.tapped : m.stats) as never);
  });
  const ask = <T>(m: Exclude<ToWorker, { type: 'init' }>): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      waiting.set(m.id, { resolve: resolve as (v: never) => void, reject });
      worker.postMessage(m);
    });

  const channel = new MessageChannel();
  const init: ToWorker = {
    type: 'init',
    sampleRate: context.sampleRate,
    chunk,
    port: channel.port1,
    ...(options.window ? { window: options.window } : {}),
    ...(options.voices ? { voices: true } : {}),
    ...(cards ? { cards } : {}),
    ...(options.hz ? { hz: options.hz } : {}),
    ...(options.probe ? { probe: options.probe } : {}),
  };
  worker.postMessage(init, [channel.port1]);
  toProcessor({ type: 'port', port: channel.port2 }, [channel.port2]);

  return {
    context,
    node,
    sampleRate: context.sampleRate,
    fallback,
    latency: delay / context.sampleRate,
    cards: outputs,
    connect(input, source) {
      const j = inputs.indexOf(input);
      if (j < 0) throw new RangeError(`cells: no input ${input} (the shell's inputs: ${inputs.join(', ') || 'none'})`);
      connectInput(j, source);
    },
    take: (input, from, to) => ask({ type: 'take', id: next++, name: input, from, ...(to === undefined ? {} : { to }) }),
    load: (code, at, options) =>
      ask({
        type: 'load',
        id: next++,
        code,
        ...(at === undefined ? {} : { at }),
        ...(options?.from === undefined ? {} : { from: options.from }),
        ...(options?.paused ? { paused: true } : {}),
        ...(options?.trim === undefined ? {} : { trim: options.trim }),
        ...(options?.fed ? { fed: true } : {}),
      }),
    lay: (window, at, scale) => ask({ type: 'lay', id: next++, window, ...(at === undefined ? {} : { at }), ...(scale === undefined ? {} : { scale }) }),
    pause: (at) => ask({ type: 'pause', id: next++, on: true, ...(at === undefined ? {} : { at }) }),
    play: (at) => ask({ type: 'pause', id: next++, on: false, ...(at === undefined ? {} : { at }) }),
    set: (free, value, at) => ask({ type: 'set', id: next++, free, value, ...(at === undefined ? {} : { at }) }),
    knob: (cell, value, at) => ask({ type: 'knob', id: next++, cell, value, ...(at === undefined ? {} : { at }) }),
    press: (voice, key, velocity, at) =>
      ask({ type: 'press', id: next++, voice, ...(key === undefined ? {} : { key }), ...(velocity === undefined ? {} : { velocity }), ...(at === undefined ? {} : { at }) }),
    release: (voice, key, at) => ask({ type: 'release', id: next++, voice, ...(key === undefined ? {} : { key }), ...(at === undefined ? {} : { at }) }),
    strike: (resonator, x, exciter, at) =>
      ask({
        type: 'hand',
        id: next++,
        cell: resonator,
        hand: { kind: 'strike', ...(x === undefined ? {} : { x }), ...(exciter === undefined ? {} : { exciter }) },
        ...(at === undefined ? {} : { at }),
      }),
    damp: (resonator, on, at) => ask({ type: 'hand', id: next++, cell: resonator, hand: { kind: 'damp', on }, ...(at === undefined ? {} : { at }) }),
    bow: (resonator, amount, at) => ask({ type: 'hand', id: next++, cell: resonator, hand: { kind: 'bow', amount }, ...(at === undefined ? {} : { at }) }),
    scrub: (tape, u, at) => ask({ type: 'hand', id: next++, cell: tape, hand: { kind: 'scrub', u }, ...(at === undefined ? {} : { at }) }),
    grab: (cell, speed, at) => ask({ type: 'hand', id: next++, cell, hand: { kind: 'grab', speed }, ...(at === undefined ? {} : { at }) }),
    tap: (source, ask_) => ask({ type: 'tap', id: next++, source, ...(ask_ ? { ask: ask_ } : {}) }),
    untap: (source) => ask({ type: 'untap', id: next++, source }),
    heard() {
      if (!clock) return null;
      const late = 'outputLatency' in context && typeof context.outputLatency === 'number' ? context.outputLatency : 0;
      const now = clock.frame + (context.currentTime - late) * context.sampleRate - clock.context;
      let i = -1;
      while (i + 1 < tapped.length && tapped[i + 1]!.frame <= now) i++;
      if (i < 0) return null;
      tapped = tapped.slice(i);
      return tapped[0]!;
    },
    async probe(on) {
      await ask<void>({ type: 'probe', id: next++, on });
      if (!on) ((laid = []), (played = []));
    },
    onsets() {
      const got = played;
      played = [];
      return got;
    },
    stats: () => ask({ type: 'stats', id: next++ }),
    async close() {
      for (const x of [whole, node, ...outputs]) x?.disconnect();
      worker.terminate();
      for (const w of waiting.values()) w.reject(new Error('cells: the shell was closed'));
      waiting.clear();
      if (made && context instanceof AudioContext) await context.close();
    },
  };
}
