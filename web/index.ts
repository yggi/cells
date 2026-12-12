/**
 * The host shell, the page's side (decision 124, #1080): `createLivePlayer` wires an AudioContext, the worklet
 * (`processor.ts`) and a worker the host made, whose file calls `serve` (`@yggi/cells/web/worker`). The player runs in the
 * worker; its blocks go straight to the worklet, which plays them from a ring `ring` frames deep, so the page's own work
 * (an editor, a redraw) never delays a block. What a set or a load waits to be heard is the ring's depth, nothing else.
 *
 * Not pure: this folder is the one in cells with browser types (AGENTS.md), and `src/` never imports it.
 */
import { PROCESSOR, PROCESSOR_NAME } from './processor';
import type { FromWorker, ShellLoaded, ShellMoved, ShellPressed, ShellStats, ToWorker } from './protocol';

export type { ShellDiagnostic, ShellLoaded, ShellMoved, ShellPressed, ShellStats } from './protocol';

/** The frames of a block the worker renders at a time: four render quanta. */
export const DEFAULT_CHUNK = 512;
/** The ring's depth in frames: 3072 at 48 kHz is 64 ms, what a set waits to be heard. */
export const DEFAULT_RING = 3072;
/**
 * A ring for hands (decision 129): 1536 frames, 32 ms at 48 kHz, the smallest that played 60 s of 16 keys held with no
 * late quantum where it was measured. A host that presses keys asks for it (`ring: HANDS_RING`).
 */
export const HANDS_RING = 1536;

export interface LivePlayerOptions {
  /** A worker whose script calls `serve(self, …)`: the host makes it, so its bundler builds it. */
  readonly worker: Worker;
  /** The context to play on (a new one at the device's rate where left out). */
  readonly context?: BaseAudioContext;
  /** Where the sound goes (the context's destination where left out). */
  readonly destination?: AudioNode;
  readonly chunk?: number;
  readonly ring?: number;
  /** The player's window in frames (`createPlayer`'s, 2048 where left out). */
  readonly window?: number;
  /** False plays through the fallback even where a worklet would load (to try it). */
  readonly worklet?: boolean;
}

export interface LivePlayer {
  readonly context: BaseAudioContext;
  /** What plays: the worklet's node, or the fallback's. */
  readonly node: AudioNode;
  readonly sampleRate: number;
  /** Why the shell plays through the fallback (a ScriptProcessorNode on the page's thread), or null on the worklet. */
  readonly fallback: string | null;
  /** The ring's depth, in seconds: how long after a set or a load it is heard. */
  readonly latency: number;
  /**
   * Compile a piece in the worker and swap it in at the first window at or after `at` seconds of the player, or now;
   * with `from`, heard from that second of the piece (a seek, #1140: the player's `load`).
   */
  load(code: string, at?: number, options?: { readonly from?: number }): Promise<ShellLoaded>;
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
function fallbackNode(context: BaseAudioContext, chunk: number, ring: number): { node: AudioNode; port: Processor['port'] } {
  let made: (new (o: unknown) => Processor) | null = null;
  class AudioWorkletProcessor {
    readonly port = { onmessage: null };
  }
  new Function('AudioWorkletProcessor', 'registerProcessor', 'currentFrame', PROCESSOR)(AudioWorkletProcessor, (_: string, c: new (o: unknown) => Processor) => (made = c), 0);
  const Made = made as unknown as new (o: unknown) => Processor & { now(): number };
  let frame = 0;
  const p = new (class extends Made {
    override now() {
      return frame;
    }
  })({ processorOptions: { chunk, ring } });
  const node = context.createScriptProcessor(FALLBACK_BUFFER, 0, 2);
  node.onaudioprocess = (e) => {
    const left = e.outputBuffer.getChannelData(0);
    const right = e.outputBuffer.getChannelData(1);
    for (let at = 0; at < left.length; at += 128, frame += 128) p.process([], [[left.subarray(at, at + 128), right.subarray(at, at + 128)]]);
  };
  return { node, port: p.port };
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
  let fallback: string | null = null;
  let node: AudioNode | null = null;
  let toProcessor: (m: unknown, transfer: Transferable[]) => void = () => {};
  if (options.worklet === false) fallback = 'cells: the worklet was not asked for';
  else if (!context.audioWorklet) fallback = 'cells: this context has no audioWorklet (a page must be served over HTTPS, or from localhost)';
  else {
    const url = processorUrl();
    try {
      await context.audioWorklet.addModule(url);
      const worklet = new AudioWorkletNode(context, PROCESSOR_NAME, { numberOfInputs: 0, outputChannelCount: [2], processorOptions: { chunk, ring } });
      toProcessor = (m, transfer) => worklet.port.postMessage(m, transfer);
      node = worklet;
    } catch (e) {
      fallback = `cells: the worklet did not load (${e instanceof Error ? e.message : String(e)})`;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  if (!node) {
    const f = fallbackNode(context, chunk, ring);
    node = f.node;
    // (the processor's port is its own object here: the message is handed over as it would arrive)
    toProcessor = (m) => f.port.onmessage?.({ data: m });
  }
  node.connect(options.destination ?? context.destination);
  if (fallback) console.warn(`${fallback}: playing through a ScriptProcessorNode on the page's thread`);

  const worker = options.worker;
  const waiting = new Map<number, { resolve: (v: never) => void; reject: (e: Error) => void }>();
  let next = 1;
  worker.addEventListener('message', (e: MessageEvent<FromWorker>) => {
    const m = e.data;
    const w = waiting.get(m.id);
    if (!w) return;
    waiting.delete(m.id);
    if (m.type === 'error') w.reject(new Error(m.message));
    else w.resolve((m.type === 'loaded' ? m.loaded : m.type === 'moved' ? m.moved : m.type === 'pressed' ? m.pressed : m.stats) as never);
  });
  const ask = <T>(m: Exclude<ToWorker, { type: 'init' }>): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      waiting.set(m.id, { resolve: resolve as (v: never) => void, reject });
      worker.postMessage(m);
    });

  const channel = new MessageChannel();
  const init: ToWorker = { type: 'init', sampleRate: context.sampleRate, chunk, port: channel.port1, ...(options.window ? { window: options.window } : {}) };
  worker.postMessage(init, [channel.port1]);
  toProcessor({ type: 'port', port: channel.port2 }, [channel.port2]);

  return {
    context,
    node,
    sampleRate: context.sampleRate,
    fallback,
    latency: ring / context.sampleRate,
    load: (code, at, options) => ask({ type: 'load', id: next++, code, ...(at === undefined ? {} : { at }), ...(options?.from === undefined ? {} : { from: options.from }) }),
    set: (free, value, at) => ask({ type: 'set', id: next++, free, value, ...(at === undefined ? {} : { at }) }),
    knob: (cell, value, at) => ask({ type: 'knob', id: next++, cell, value, ...(at === undefined ? {} : { at }) }),
    press: (voice, key, velocity, at) =>
      ask({ type: 'press', id: next++, voice, ...(key === undefined ? {} : { key }), ...(velocity === undefined ? {} : { velocity }), ...(at === undefined ? {} : { at }) }),
    release: (voice, key, at) => ask({ type: 'release', id: next++, voice, ...(key === undefined ? {} : { key }), ...(at === undefined ? {} : { at }) }),
    stats: () => ask({ type: 'stats', id: next++ }),
    async close() {
      node.disconnect();
      worker.terminate();
      for (const w of waiting.values()) w.reject(new Error('cells: the shell was closed'));
      waiting.clear();
      if (made && context instanceof AudioContext) await context.close();
    },
  };
}
