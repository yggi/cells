/**
 * The live player (#1079, rung 2 of #1074): a piece in, blocks of sound out, the piece swapped and its controls moved
 * while it plays. It owns the scheduler and the renderer, so a host only calls it and plays what it gives back: the
 * worker of a live host (#1080), a test in Node, an offline render of a scripted performance. Pure, and plain data in
 * and out, so a worker's messages map onto its calls one for one.
 *
 * - **One horizon.** It lays a window's notes just before it renders the window: windows of `window` frames, counted
 *   from the first frame, so where a render's chunks fall moves nothing (a render in chunks is the render whole).
 * - **A load is swapped in at a window's start** (the first at or after its `at`), its beat kept (`keepBeat`, #56), or at
 *   the bar line where a swing's share or a bend's depth moved (`keepBar`, #701), as the headless host does. The new
 *   renderer takes the old one over there (`createRenderer`'s `from`): what sounds the same goes on as it was, the rest
 *   rings out, and a drone is struck again by the new piece. The piece is compiled when it is loaded, and its voices
 *   built then, so playing builds nothing.
 * - **A set** moves a played free() with no compile (decision 122), from the next 32-frame block after its `at`: the ones
 *   the renderer moves live (`live`). The rest (#1081) are moved by loading the text with the value written.
 */
import { compileSource } from './compile';
import { codeShifts, type CompileOptions, type CompileResult, type Env } from './program';
import type { Diagnostic } from './ast';
import { plan, type Plan } from './realize';
import { retime, windowAt } from './schedule';
import { keepBar, keepBeat } from './keepbeat';
import { createRenderer, DEFAULT_RATE, type RenderDiagnostic, type Rendered, type Renderer } from './render';
import type { Sound } from './sounds';

/** A window's length when none is given (frames): 2048, 43 ms at 48 kHz, the longest a set at a note's start waits (#1081). */
export const DEFAULT_WINDOW = 2048;

export interface PlayerOptions {
  /** Hz: `DEFAULT_RATE` where left out. */
  readonly sampleRate?: number;
  /** The mix alone, or a stem a voice too (`'voices'`). */
  readonly tracks?: 'mix' | 'voices';
  /** The recordings its `s=sound(…)` voices play (decision 115). */
  readonly sounds?: ReadonlyMap<string, Sound>;
  /** How many frames of notes it lays at once: a whole number of 32-frame blocks, 32 to 16384. */
  readonly window?: number;
  /** What a piece's `from` lines read through, and its lockfile (`compileSource`'s). */
  readonly env?: Env;
  readonly compile?: CompileOptions;
}

/** What a load did: compiled or not (a piece that doesn't compile changes nothing), and where it takes over (seconds). */
export interface Loaded {
  readonly ok: boolean;
  readonly diagnostics: readonly Diagnostic[];
  /** The second it is heard from: a window's start, or the bar line where it waits for one; null if it didn't compile. */
  readonly at: number | null;
}

/** What it has done so far, for a host's checks: compiles (one a load), and voices or instruments built while playing. */
export interface PlayerStats {
  readonly compiles: number;
  readonly builtWhilePlaying: number;
}

export interface Player {
  readonly sampleRate: number;
  readonly window: number;
  /** Frames rendered so far: the next `render` starts here. */
  readonly position: number;
  /** The piece playing now (the last loaded once it has taken over), or null before the first load. */
  readonly result: CompileResult | null;
  /** The played free()s of the piece playing now that a set moves live (decision 122), by their place among its free()s. */
  readonly live: readonly number[];
  /** Its renderer's diagnostics: what it couldn't sound as written. */
  readonly diagnostics: readonly RenderDiagnostic[];
  /** Compile a piece and swap it in at the first window at or after `at` seconds (now where left out), or at the bar line. */
  load(code: string, at?: number): Loaded;
  /** A played free() of the piece playing now holds `value` from `at` seconds (now where left out): false where it isn't live. */
  set(free: number, value: number, at?: number): boolean;
  /** The values set on the piece playing now, the last of each: what Keep writes (`withHeld`). */
  held(): ReadonlyMap<number, number>;
  /** The knobs of the piece playing now that a turn moves live (decision 123), by the cell that holds each (`knobsOf`). */
  readonly knobs: readonly string[];
  /**
   * A knob of the piece playing at `at` seconds (now where left out) holds `value` from then on (decision 123): false where
   * it isn't live. It goes on through a load while its number is written as it was (#1088).
   */
  knob(cell: string, value: number, at?: number): boolean;
  /** The value each knob turned holds last: what Keep writes into the `from` lines (`withKnobs`). */
  turned(): ReadonlyMap<string, number>;
  /** The next `frames` frames. */
  render(frames: number): Rendered;
  stats(): PlayerStats;
}

/** A piece compiled and planned, with where its seconds stand against the player's and where it took over. */
interface Piece {
  readonly result: CompileResult;
  readonly plan: Plan;
  /** Its own second at each of the player's, less that (keepBeat's shift). */
  readonly offset: number;
  /** The player's frame it takes over at. */
  readonly start: number;
  /** A renderer of it built ahead, never played, for the takeover to take its voices from. */
  readonly built: Renderer;
  /** Sets made on it before it took over, made on its renderer when it does. */
  readonly sets: [number, number, number][];
  /** Knobs turned on it before it took over, likewise. */
  readonly turns: [string, number, number][];
}

export function createPlayer(options: PlayerOptions = {}): Player {
  const rate = options.sampleRate ?? DEFAULT_RATE;
  const tracks = options.tracks ?? 'mix';
  const W = options.window ?? DEFAULT_WINDOW;
  if (!Number.isInteger(W) || W < 32 || W > 16384 || W % 32) throw new RangeError(`a window is a whole number of 32-frame blocks, 32 to 16384 frames, not ${W}`);
  const made = { sampleRate: rate, tracks, ...(options.sounds ? { sounds: options.sounds } : {}) };

  let compiles = 0;
  let builtWhilePlaying = 0;
  let playing = false;
  const onBuild = () => {
    if (playing) builtWhilePlaying++;
  };

  let position = 0;
  /** The frame up to which notes are laid. */
  let laid = 0;
  let current: (Piece & { renderer: Renderer }) | null = null;
  /** The pieces loaded and waiting, by when each takes over: a load replaces those at or after its own. */
  let pending: Piece[] = [];
  /** The player's second the piece playing now began at: its drones are struck from there. */
  let begins = 0;

  const silence = (n: number): Rendered => ({ mix: [new Float32Array(n), new Float32Array(n)], stems: new Map() });

  const load = (code: string, at?: number): Loaded => {
    const r = compileSource(code, options.env, options.compile);
    compiles++;
    if (!r.ok) return { ok: false, diagnostics: r.diagnostics, at: null };
    const shifts = codeShifts(r);
    const p = plan(r, shifts, r.off);
    // (built now, not while playing: the takeover takes its voices)
    const built = createRenderer(r, shifts, { ...made, ready: true });
    // (the first window's start at or after `at`, and not before what is laid: what is laid stays)
    const want = Math.max(0, Math.ceil(((at ?? position / rate) * rate - 1e-6) / W) * W);
    const T = Math.max(want, laid);
    pending = pending.filter((x) => x.start < T);
    // (its beat against the piece heard then: the last one waiting before it, or the one playing)
    const heard = pending[pending.length - 1] ?? current;
    let piece: Piece;
    if (!heard) piece = { result: r, plan: p, offset: 0, start: T, built, sets: [], turns: [] };
    else {
      const anchor = T / rate;
      const bar = keepBar(heard.plan, p, anchor + heard.offset);
      if (bar) {
        const until = bar.line - heard.offset;
        const start = Math.max(T, Math.ceil(until * rate - 1e-6));
        piece = { result: r, plan: p, offset: bar.at - start / rate, start, built, sets: [], turns: [] };
      } else piece = { result: r, plan: p, offset: keepBeat(heard.plan, p, anchor + heard.offset) - anchor, start: T, built, sets: [], turns: [] };
    }
    pending.push(piece);
    return { ok: true, diagnostics: r.diagnostics, at: piece.start / rate };
  };

  /** The piece waiting takes over: a renderer that goes on from the one playing, its voices from the one built ahead. */
  const takeOver = () => {
    const next = pending.shift()!;
    const shifts = codeShifts(next.result);
    const renderer = current
      ? createRenderer(next.result, shifts, { ...made, from: current.renderer, built: next.built, ready: true, onBuild })
      : (() => {
          // (the first piece: its renderer built ahead, moved to where play is)
          if (position === 0) return next.built;
          const r = createRenderer(next.result, shifts, { ...made, ready: true, onBuild });
          r.render(position);
          return r;
        })();
    current = { ...next, renderer };
    begins = next.start / rate;
    for (const [free, value, at] of next.sets) renderer.set(free, value, at);
    for (const [cell, value, at] of next.turns) renderer.knob(cell, value, at);
  };

  /** Lay the notes of [laid, to) of the piece playing now, on the player's seconds. */
  const lay = (to: number) => {
    if (!current || to <= laid) {
      laid = Math.max(laid, to);
      return;
    }
    const from = laid / rate;
    const length = (to - laid) / rate;
    const w = windowAt(current.plan, from + current.offset, length, { begins: begins + current.offset });
    current.renderer.add(current.offset === 0 ? w.events : retime(w, from, 1).events);
    laid = to;
  };

  const render = (frames: number): Rendered => {
    const n = Math.max(0, Math.floor(frames));
    const mix: [Float32Array, Float32Array] = [new Float32Array(n), new Float32Array(n)];
    const stems = new Map<string, [Float32Array, Float32Array]>();
    const end = position + n;
    playing = true;
    try {
      while (position < end) {
        if (pending[0] && position >= pending[0].start) takeOver();
        if (position >= laid) {
          // (a window's notes, up to where a piece waiting takes over)
          let to = (Math.floor(laid / W) + 1) * W;
          if (pending[0] && pending[0].start > laid) to = Math.min(to, pending[0].start);
          lay(to);
        }
        let stop = Math.min(end, laid);
        if (pending[0] && pending[0].start > position) stop = Math.min(stop, pending[0].start);
        const got = current ? current.renderer.render(stop - position) : silence(stop - position);
        const at = n - (end - position);
        mix[0].set(got.mix[0], at);
        mix[1].set(got.mix[1], at);
        for (const [name, ch] of got.stems) {
          let s = stems.get(name);
          if (!s) stems.set(name, (s = [new Float32Array(n), new Float32Array(n)]));
          s[0].set(ch[0], at);
          s[1].set(ch[1], at);
        }
        position = stop;
      }
    } finally {
      playing = false;
    }
    return { mix, stems };
  };

  return {
    sampleRate: rate,
    window: W,
    get position() {
      return position;
    },
    get result() {
      return current?.result ?? null;
    },
    get live() {
      return current?.renderer.live ?? [];
    },
    get diagnostics() {
      return current?.renderer.diagnostics ?? [];
    },
    load,
    set: (free, value, at) => {
      const when = at ?? position / rate;
      // (made on the piece playing at `when`: one waiting holds it until it takes over)
      const waiting = pending.filter((x) => x.start <= when * rate + 1e-6).pop();
      if (!waiting) return current?.renderer.set(free, value, when) ?? false;
      if (!waiting.built.live.includes(free) || !Number.isFinite(value)) return false;
      waiting.sets.push([free, value, when]);
      return true;
    },
    held: () => current?.renderer.held() ?? new Map(),
    get knobs() {
      return current?.renderer.knobs ?? [];
    },
    knob: (cell, value, at) => {
      const when = at ?? position / rate;
      // (made on the piece playing at `when`: one waiting holds it until it takes over)
      const waiting = pending.filter((x) => x.start <= when * rate + 1e-6).pop();
      if (!waiting) return current?.renderer.knob(cell, value, when) ?? false;
      if (!waiting.built.knobs.includes(cell) || !Number.isFinite(value)) return false;
      waiting.turns.push([cell, value, when]);
      return true;
    },
    turned: () => current?.renderer.turned() ?? new Map(),
    render,
    stats: () => ({ compiles, builtWhilePlaying }),
  };
}
