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
 * - **A set** moves a played free() with no compile (decision 122). The ones the renderer moves live (`live`) move from the
 *   next 32-frame block after its `at`. The ones read as notes start (`starts`: a tempo, a swing's share, a gain in a
 *   mix, an axis; decision 127, #1081) move the piece's numbers that `movesOf` found as it loaded: the piece with them
 *   moved is laid again and swapped in as a load is, at the first window at or after `at` (its beat kept, or at the bar
 *   line), so it is heard on the first note that starts there. The rest (a value that moves the piece's shape) are
 *   moved by loading the text with the value written.
 * - **A seek** (#1140) is a load with `from`: the piece is heard from its second `from` (within it where it ends, `laps=`),
 *   at the first window at or after `at`, its beat not kept. The notes under way there are struck for the rest of their
 *   length (`struckAt`), and what the piece before sounded is let go there (`createRenderer`'s `seek`).
 * - **A probe** (#1161) says what it lays: each note's onset (`NoteOnset`: its frame, its voice, its frequency, its level, the
 *   frame its gate closes), as its renderer is handed the note, a window ahead of the frames rendered. Off where nobody
 *   asks; on or off, the sound is the same to the bit.
 */
import { compileSource } from './compile';
import { codeShifts, type CompileOptions, type CompileResult, type Env } from './program';
import type { Diagnostic } from './ast';
import { stageNotes, stagePlans } from './stages';
import { eventsBetween, plan, pressedNote, struckAnew, type Plan, type Played } from './realize';
import { retime, windowAt, type Window } from './schedule';
import { keepBar, keepBeat } from './keepbeat';
import { clocking, clocksBehind, physicsOf, tapeMotion } from './clocking';
import { grab as grabWarp } from './physics';
import { cardsOf, createRenderer, DEFAULT_RATE, struckAt, type BodyHand, type NoteOnset, type RenderDiagnostic, type Rendered, type Renderer } from './render';
import type { Sound } from './sounds';
import { Inputs, INPUT_REACH } from './inputs';
import { controlsOf } from './addresses';
import { freeList } from './held';
import { movesOf, type Moves } from './moves';
import { lastingAt, takeover } from './takeover';

/** A window's length when none is given (frames): 2048, 43 ms at 48 kHz, the longest a set at a note's start waits (#1081). */
export const DEFAULT_WINDOW = 2048;

/**
 * How far before a seek's `from` it looks for notes under way there (s): a note begun longer ago than this isn't struck.
 * A minute, the longest step a piece is likely to hold; a drone is struck from `from` whatever this is.
 */
export const REACH_BACK = 60;

/** The keys one voice holds at once (decision 129): a key pressed past them takes the oldest one's place. */
export const KEYS = 16;

/** What a press did: whether it sounds, why not, the player's second it sounds from, and the key it let go to make room. */
export interface Pressed {
  readonly ok: boolean;
  readonly why?: string;
  readonly at: number | null;
  /** The key let go for it, the oldest its voice held, where it already held `KEYS` (its key; null: the voice's 0). */
  readonly stole?: number | null;
}

/** What a hand on a resonator did (decision 138): whether it took, why not, and the player's second it falls on. */
export interface Handed {
  readonly ok: boolean;
  readonly why?: string;
  readonly at: number | null;
}

export interface PlayerOptions {
  /** Hz: `DEFAULT_RATE` where left out. */
  readonly sampleRate?: number;
  /** The mix alone, or a stem a voice too (`'voices'`). */
  readonly tracks?: 'mix' | 'voices';
  /** How many of a piece's sound cards are rendered apart as well, in the order it writes them (`RenderOptions.cards`). */
  readonly cards?: number;
  /** The recordings its `s=sound(…)` voices play (decision 115). */
  readonly sounds?: ReadonlyMap<string, Sound>;
  /** How many seconds of each live input it keeps for a take (decision 118): `INPUT_REACH` (60) where left out. */
  readonly inputReach?: number;
  /** How many frames of notes it lays at once: a whole number of 32-frame blocks, 32 to 16384. */
  readonly window?: number;
  /** What a piece's `from` lines read through, and its lockfile (`compileSource`'s). */
  readonly env?: Env;
  readonly compile?: CompileOptions;
  /** Probe from the start (`probe`). */
  readonly probe?: boolean | 'stages';
}

/** How a load places its piece. */
export interface LoadOptions {
  /**
   * A seek (#1140): the piece's second it is heard from, in its own time as written (within its length where it ends,
   * `laps=`; one that loops comes round by itself). Its notes under way there are struck for the rest of their length,
   * and it doesn't keep the beat of the piece heard before it, whose notes are let go where it takes over. Left out, a
   * load keeps the beat (or waits for the bar line), and the first piece starts at its own 0.
   */
  readonly from?: number;
  /** Loaded paused (decision 138): it stands at its start until `play`. */
  readonly paused?: boolean;
  /**
   * Fed (decision 141): its voices, mixes and effects sound only the notes laid from outside (`lay`), none of its own: a
   * followed session's text, whose notes another clock lays. It takes over at the frame asked, keeping no beat and waiting
   * for no bar line.
   */
  readonly fed?: boolean;
  /** Its trim (#1215, `CompileOptions.trim`): the loudness check's gain from its file (`pieceMeta(file).trim`); 1 left out. */
  readonly trim?: number;
}

/** What a load did: compiled or not (a piece that doesn't compile changes nothing), and where it takes over (seconds). */
export interface Loaded {
  readonly ok: boolean;
  readonly diagnostics: readonly Diagnostic[];
  /** The second it is heard from: a window's start, or the bar line where it waits for one; null if it didn't compile. */
  readonly at: number | null;
  /** A seek's: the piece's second it is heard from there (`from`, within the piece where it ends). */
  readonly from?: number;
  /** Its sound cards by name, in the order `Rendered.cards` gives them, where the player renders them apart. */
  readonly cards?: readonly string[];
}

/**
 * What it has done so far, for a host's checks: compiles (a load's, and two more for each free() it reads as notes start,
 * to find what that moves; a set compiles nothing), and voices or instruments built while playing.
 */
export interface PlayerStats {
  readonly compiles: number;
  readonly builtWhilePlaying: number;
  /** A live input's frames heard before they were written (silence, decision 118), and skipped between two writes. */
  readonly inputLate: number;
  readonly inputLost: number;
  /** Notes laid (`lay`) to start before the frame playing when they were laid: each heard from there on (decision 141). */
  readonly laidLate: number;
}

/** What a lay did: taken or not (and why not), and the player's second its window starts at. */
export interface Laid {
  readonly ok: boolean;
  readonly why?: string;
  readonly at: number | null;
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
  /**
   * Compile a piece and swap it in at the first window at or after `at` seconds (now where left out), or at the bar line;
   * with `from`, heard from that second of it there (a seek).
   */
  load(code: string, at?: number, options?: LoadOptions): Loaded;
  /**
   * The played free()s of the piece playing now read as notes start that a set moves with no compile (decision 127):
   * from the first window at or after the set, its beat kept, or from the bar line for a swing's share or a depth.
   */
  readonly starts: readonly number[];
  /**
   * A played free() of the piece playing at `at` seconds (now where left out) holds `value` from then on: false where
   * neither the renderer moves it (`live`) nor its numbers do (`starts`), and a load of the text moves it.
   */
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
  /**
   * A key pressed into a voice of the piece playing (decision 129), from `at` seconds (now where left out): `key` in
   * semitones from C4 in concert pitch (left out: the voice's own 0, as written), `velocity` 0 to 1 (its level its
   * square). It sounds as the voice does on the first line that plays it, held until `release`, with no load and no
   * compile; a voice already holding `KEYS` keys lets the oldest go for it. It goes on through a load where its voice
   * sounds as it did, and is let go there where it doesn't.
   */
  press(voice: string, key?: number, velocity?: number, at?: number): Pressed;
  /**
   * A key let go at `at` seconds (now where left out); false where the voice holds no such key then. A key whose release
   * was sent ahead is held until its frame: a release before it takes its place (the later one dropped, #1190), one at
   * or after it lets go of nothing more.
   */
  release(voice: string, key?: number, at?: number): boolean;
  /** The keys held now, voice by voice, in the order pressed (null: the voice's 0): one let go ahead until its frame. */
  pressed(): ReadonlyMap<string, readonly (number | null)[]>;
  /**
   * A resonator of the piece playing struck at `at` seconds (decision 138; now where left out), at `x` (0 its rim, .5
   * its middle, where a note strikes; .5 where left out), on its `exciter`th exciter (the first where left out). It falls
   * on its frame, as a key does. Refused, with why, where `resonator` isn't one of the piece's or the exciter isn't one of
   * its.
   */
  strike(resonator: string, x?: number, exciter?: number, at?: number): Handed;
  /** A damping hand down (`on`) or lifted on a resonator at `at` seconds (decision 138): each mode's Q to 2 at most. */
  damp(resonator: string, on: boolean, at?: number): Handed;
  /** A resonator bowed at `at` seconds (decision 138), `amount` 0 to .6; null lifts the bow. */
  bow(resonator: string, amount: number | null, at?: number): Handed;
  /**
   * A hand on a sound tape's reel at `at` seconds (decision 138): the tape held at `u` tape-seconds, each head reading
   * what was written when the tape stood at `u` less its distance (a still hand is silence; back faster than time runs
   * reads backwards); null lets go, each head playing on until fresh tape reaches it. Refused, with why, where `tape`
   * isn't a sound tape of the piece playing.
   */
  scrub(tape: string, u: number | null, at?: number): Handed;
  /**
   * A hand on a physical clock (a meter with a motor, a belted cell) at `at` seconds (decision 138): pulled hard toward
   * `speed` (1 on tempo, 0 held still, −1 backwards) for 0.35 s unless renewed; null lets go. The notes and tapes it
   * drives follow from its frame. Refused, with why, where `cell` isn't a physical clock of the piece playing.
   */
  grab(cell: string, speed: number | null, at?: number): Handed;
  /**
   * Paused at `at` seconds (decision 138; now where left out): the piece's root clock, and every clock it drives, stands
   * still there. No note is laid while it stands; the notes sounding are let go there and ring out; resonators ring and
   * take hands, and keys sound, for the player renders on. False where it is paused already.
   */
  /**
   * Notes laid from outside (decision 141): a window of a plan (its notes, its moving tapes' speeds, its bodies'
   * tunings), its start heard at `at` seconds of the player (now where left out) and its times and lengths stretched by
   * `scale`, as `retime` puts it. Sounded by the piece in force there, whether it is fed or plays its own notes, and
   * while paused too (a turntable turned by hand); a voice that piece doesn't sound is silent. A note that starts before
   * the frame playing is heard from there on, and counted (`laidLate`).
   */
  lay(window: Window, at?: number, scale?: number): Laid;
  pause(at?: number): boolean;
  /** Playing again from `at` seconds: the piece goes on from where it stood. False where it isn't paused. */
  play(at?: number): boolean;
  /** Whether it is paused (or will be, by a pause given and not yet fallen), as the last `pause` or `play` left it. */
  readonly paused: boolean;
  /**
   * A live input's frames (decision 118), one channel or two, heard from the player's frame `at` on: a voice that plays it
   * (`s=input(name)`) reads them as it renders. Written ahead of the frames rendered: one rendered before its frames came
   * is silence there, counted (`stats().inputLate`).
   */
  input(name: string, at: number, channels: readonly Float32Array[]): void;
  /**
   * A take of a live input (decision 118): its frames from the player's second `from` to `to` (now where left out) as they
   * were written, bit for bit, at the player's rate, silence where none was. What Keep writes into the host's sound
   * store, its hash then written into the text in place of the input (`withInputKept`). At most `inputReach` seconds back.
   */
  take(name: string, from: number, to?: number): Sound;
  /** The next `frames` frames. */
  render(frames: number): Rendered;
  /**
   * The mix cells to tap (#1165), where the player renders voices: each a stem `mix:<name>`, its sum, from the next window
   * laid on, and on each piece loaded that has it. The list replaces the one before; returns those the piece playing has.
   */
  tapMixes(names: readonly string[]): string[];
  /**
   * Probe or stop (#1161): while on, each note laid is kept for `onsets`. Off drops those not yet taken. `'stages'`: with
   * them, each note a processor on a voice's `through` gives out (#1291, `NoteOnset.stage`), a window's after its own.
   */
  probe(on: boolean | 'stages'): void;
  /**
   * The onsets laid since the last call, in the order laid (a window's notes by their start, a key where it is pressed):
   * each note's frame on the player's frames, a window ahead of `position` at most.
   */
  onsets(): NoteOnset[];
  /**
   * The lasting notes let go at a takeover since the last call, while probing (#1244): a lasting note's onset ends where
   * the piece it was struck in is taken over by one that doesn't tie it, at that frame.
   */
  released(): { readonly frame: number; readonly voice: string; readonly freq: number }[];
  stats(): PlayerStats;
}

/** A text compiled, with what its note-start free()s move: what a load gives, and a set on one of those keeps. */
interface Text {
  /** As compiled: its free()s as written. */
  readonly base: CompileResult;
  /** What each played free() read as notes start moves (`movesOf`), by its place. */
  readonly moves: ReadonlyMap<number, Moves>;
  /** Each free()'s address (`controlsOf`): a value held goes on through a load to the one at the same address. */
  readonly addresses: readonly string[]; /** The harmonies a figure reads (decision 120), each its line as written: one loaded otherwise is struck anew (#1222). */
  readonly harmonies: ReadonlyMap<string, string>;
}

/** A piece to place: a text, the values held at its note-start free()s, and the frame asked for. */
interface Asked {
  readonly text: Text;
  /** Values set on it not yet heard (a set's piece, or one it replaced); those of the piece before are added as it is placed. */
  readonly own: ReadonlyMap<number, number>;
  readonly want: number;
  readonly sets: [number, number, number][];
  readonly turns: [string, number, number][];
  /** Its text's renderer built ahead, where it has one: it plays that where it holds no value. */
  readonly ready?: Renderer;
  /** A seek's: the piece's second it is heard from (`LoadOptions.from`). */
  readonly from?: number;
  /** Fed (`LoadOptions.fed`): it lays none of its own notes. */
  readonly fed?: boolean;
}

/**
 * A key pressed (its renderer id and its note) or let go (its id and second), or a hand on a resonator (decision 138), at
 * the frame it is laid.
 */
type Hand = (
  | { readonly id: string; readonly note: Played }
  | { readonly id: string; readonly at: number }
  | { readonly body: string; readonly hand: BodyHand; readonly at: number }
  | { readonly tape: string; readonly delays: ((at: number) => number) | null; readonly at: number }
  | { readonly clock: string; readonly speed: number | null; readonly at: number }
  | { readonly pause: boolean }
  | { readonly laid: ReturnType<typeof retime> }
) & { readonly frame: number };

/** A piece compiled and planned, with where its seconds stand against the player's and where it took over. */
interface Piece extends Asked {
  /** Its values held at note-start free()s, its own and carried. */
  readonly starts: ReadonlyMap<number, number>;
  /** Its text with those values: what it plays. */
  readonly result: CompileResult;
  readonly plan: Plan;
  /** Its own second at each of the player's, less that (keepBeat's shift). */
  readonly offset: number;
  /** The player's frame it takes over at. */
  readonly start: number;
  /** A renderer of it built ahead, never played, for the takeover to take its voices from. */
  readonly built: Renderer;
  /** Its clocks a set left alone, each its seconds behind the piece's own: they run on from the piece before (#1118). */
  readonly behind: ReadonlyMap<string, number>;
  /** A seek's notes under way where it takes over, struck there (`struckAt`), on the player's seconds. */
  readonly strike: readonly Played[];
  /** The heard piece's lasting notes this one ties (#1244): held on where it takes over, not let go. */
  readonly keep?: readonly { readonly voice: string; readonly freq: number }[];
  /** A seek's `from`, within the piece. */
  readonly heardFrom?: number;
}

/** The cells a figure reads as its harmony (decision 120), each its line as written in the code. */
function harmoniesOf(code: string, r: CompileResult): Map<string, string> {
  const read = new Set<string>();
  for (const c of r.cells.values()) if (c.figure && c.over) read.add(c.over);
  const out = new Map<string, string>();
  if (!read.size) return out;
  for (const line of code.split('\n')) {
    const name = /^&([A-Za-z_][A-Za-z0-9_]*)(?=[\s=]|$)/.exec(line)?.[1];
    if (name && read.has(name)) out.set(name, line.trim());
  }
  return out;
}

const patchable = (m: Moves | undefined): m is Extract<Moves, { patch: unknown }> => !!m && 'patch' in m;

export function createPlayer(options: PlayerOptions = {}): Player {
  const rate = options.sampleRate ?? DEFAULT_RATE;
  const tracks = options.tracks ?? 'mix';
  /** The mix cells asked to be tapped (#1165). */
  let mixTaps: string[] = [];
  const W = options.window ?? DEFAULT_WINDOW;
  if (!Number.isInteger(W) || W < 32 || W > 16384 || W % 32) throw new RangeError(`a window is a whole number of 32-frame blocks, 32 to 16384 frames, not ${W}`);
  let probing = options.probe ?? false;
  let laidOnsets: NoteOnset[] = [];
  const onOnset = (o: NoteOnset) => {
    if (probing) laidOnsets.push(o);
  };
  let releases: { readonly frame: number; readonly voice: string; readonly freq: number }[] = [];
  const onRelease = (r: { readonly frame: number; readonly voice: string; readonly freq: number }) => {
    if (probing) releases.push(r);
  };
  const inputs = new Inputs(rate, options.inputReach ?? INPUT_REACH);
  const made = { sampleRate: rate, tracks, onOnset, inputs, ...(options.cards ? { cards: options.cards } : {}), ...(options.sounds ? { sounds: options.sounds } : {}) };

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
  /**
   * The keys held, voice by voice, in the order pressed: the renderer's ids, and the release waiting for its frame, if
   * one was sent ahead (#1190): the key is held until that frame, and a release before it takes its place.
   */
  const hands = new Map<string, { key: number | null; id: string; off?: Hand }[]>();
  const idOf = (voice: string, key: number | null) => `${voice}\u0000${key ?? ''}`;
  /** The pieces loaded and waiting, by when each takes over: a load replaces those at or after its own. */
  let pending: Piece[] = [];
  /** The player's second the piece playing now began at: its drones are struck from there. */
  let begins = 0;

  const silence = (n: number): Rendered => ({ mix: [new Float32Array(n), new Float32Array(n)], stems: new Map() });

  /** The frame at or after `at` seconds (now where left out): where a fed piece takes over, the feed's clock its own. */
  const frameAt = (at?: number) => Math.max(0, Math.ceil((at ?? position / rate) * rate - 1e-6));
  /** The first window's start at or after `at` seconds (now where left out). */
  const windowFrom = (at?: number) => Math.max(0, Math.ceil(((at ?? position / rate) * rate - 1e-6) / W) * W);

  /** What a text's note-start free()s move: found once, as it loads (two compiles each). */
  const textOf = (code: string, r: CompileResult, live: readonly number[]): Text => {
    const moves = new Map<number, Moves>();
    const paths = new Set<string>();
    const controls = controlsOf(r, code);
    for (const c of controls) {
      if (!c.played || !c.written || live.includes(c.index) || c.scale === 'text') continue;
      let m = movesOf(code, r, c.index, c.spec, {
        ...(options.env ? { env: options.env } : {}),
        ...(options.compile ? { compile: options.compile } : {}),
        onCompile: () => compiles++,
      });
      // (two that move one number can't both be patched: the later is a load's)
      if (patchable(m) && m.paths.some((x) => paths.has(x))) m = { free: c.index, why: 'it moves a number another control moves: a load moves it' };
      if (patchable(m)) for (const x of m.paths) paths.add(x);
      moves.set(c.index, m);
    }
    return { base: r, moves, addresses: controls.map((c) => c.address), harmonies: harmoniesOf(code, r) };
  };

  /**
   * Place a piece at the first window at or after what it asks for, not before what is laid, against the piece heard
   * then (its beat kept, or at the bar line), and with the values held there at its note-start free()s that are written
   * as they were: those waiting from there on are dropped, and a value set on one of them goes on in it.
   */
  const place = (asked: Asked): Piece => {
    const T = Math.max(asked.want, laid);
    const dropped = pending.filter((x) => x.start >= T);
    pending = pending.filter((x) => x.start < T);
    // (its beat against the piece heard then: the last one waiting before it, or the one playing)
    const heard = pending[pending.length - 1] ?? current;
    const { text } = asked;
    // (what is held there goes on, where it is written as it was: the values set on the pieces it replaces, still
    // waiting, are its own, the later first; and the piece heard's, unless it holds its own)
    const now = freeList(text.base);
    const carry = (from: Piece, values: ReadonlyMap<number, number>, into: Map<number, number>) => {
      const was = freeList(from.text.base);
      for (const [free, value] of values) {
        const i = text.addresses.indexOf(from.text.addresses[free]!);
        const a = was[free];
        const b = now[i];
        if (i < 0 || !patchable(text.moves.get(i)) || !a || !b) continue;
        if (a.value === b.value && a.lo === b.lo && a.hi === b.hi) into.set(i, value);
      }
    };
    const own = new Map<number, number>();
    for (const x of dropped) carry(x, x.own, own);
    for (const [i, value] of asked.own) own.set(i, value);
    const starts = new Map<number, number>();
    if (heard) carry(heard, heard.starts, starts);
    for (const [i, value] of own) starts.set(i, value);
    let result = text.base;
    for (const [free, value] of starts) result = (text.moves.get(free) as Extract<Moves, { patch: unknown }>).patch(value, result);
    const shifts = codeShifts(result);
    const p = plan(result, shifts, result.off);
    if (probing === 'stages') stagePlans(p);
    // (built now, not while playing: the takeover takes its voices)
    // (only what the renderer playing now hasn't alike: the takeover goes on with the rest, from it or from the pieces
    // between, which took it over)
    const besides = current?.renderer ?? heard?.built;
    const built = result === text.base && asked.ready ? asked.ready : createRenderer(result, shifts, { ...made, ready: true, ...(besides ? { besides } : {}) });
    let offset = 0;
    let start = T;
    // (a seek: its second `from` at the window, within the piece where it ends; no beat kept)
    const seek = asked.from === undefined ? undefined : Number.isFinite(p.end) && p.end > 0 ? ((asked.from % p.end) + p.end) % p.end : Math.max(0, asked.from);
    if (seek !== undefined) offset = seek - T / rate;
    // (a fed piece keeps no beat and waits for no bar line: what is laid is in time, and it takes over where it is asked to)
    else if (heard && !asked.fed) {
      const anchor = T / rate;
      const bar = keepBar(heard.plan, p, anchor + heard.offset);
      if (bar) {
        // (from the frame the line falls in, the line itself where it is heard: a note on it starts there, exactly)
        start = Math.max(T, Math.floor((bar.line - heard.offset) * rate + 1e-6));
        offset = bar.at - (bar.line - heard.offset);
      } else offset = keepBeat(heard.plan, p, anchor + heard.offset) - anchor;
    }
    // (a set's piece, the text the piece heard plays with numbers moved: a clock whose rate the set leaves alone, and its
    // drivers', runs on in the time it ran in, its phase kept where the beat moved, a vibrato under a tempo set: #1118)
    const behind = new Map<string, number>();
    if (seek === undefined && heard && heard.text === text) {
      const kept = keptClocks(heard.result, result);
      for (const c of kept) {
        const by = offset - heard.offset + (heard.behind.get(c) ?? 0);
        if (Math.abs(by) > 1e-12) behind.set(c, by);
      }
      if (behind.size) clocksBehind(result, shifts, behind);
    }
    // (a seek's notes under way at `from`, found now, not while playing)
    let strike: Played[] = [];
    // (a fed piece's notes are laid from outside: none of its own struck)
    if (seek !== undefined && seek > 0 && !asked.fed) {
      const under = [...struckAt(eventsBetween(p, Math.max(0, seek - REACH_BACK), seek, true, { begins: seek }), seek).filter((e) => !e.lasting), ...lastingAt(p, seek)];
      if (under.length) strike = retime({ from: seek, to: seek, events: under, tapes: [], clock: null }, T / rate, 1).events;
    }
    // (a line stepped by a stepless one, the keys held, #1234: its notes under way where the piece takes over are struck
    // there, the heard piece's let go, as a drone's are; but a tone the heard piece sounds there and the new one ties
    // holds on, struck once, #1244, and a line under lead leads from the chord the heard piece sounds, #1243)
    // (as a host that plans its windows makes it: takeover.ts)
    let planned = p;
    let keep: { voice: string; freq: number }[] = [];
    if (!(seek !== undefined && seek > 0) && heard && !asked.fed) {
      const at = start / rate + offset;
      const t = takeover(heard.plan, p, start / rate + heard.offset, at);
      planned = t.plan;
      keep = t.keep.map((w) => ({ voice: w.voice, freq: w.freq }));
      if (t.strike.length) strike = retime({ from: at, to: at, events: [...t.strike], tapes: [], clock: null }, start / rate, 1).events;
    }
    // (a harmony a figure reads, loaded with other notes, is struck anew where the piece takes over: the keys held, #1222;
    // one loaded as it was goes on from where it was struck)
    if (heard && seek === undefined && !asked.fed) {
      const anew: string[] = [];
      const carried = new Map<string, number>();
      for (const [name, line] of text.harmonies) {
        const was = heard.text.harmonies.get(name);
        if (was === undefined) continue;
        if (was !== line) anew.push(name);
        else if (heard.plan.struck?.has(name)) carried.set(name, heard.plan.struck.get(name)! - heard.offset + offset);
      }
      if (anew.length || carried.size) planned = struckAnew({ ...planned, struck: carried }, anew, start / rate + offset);
    }
    const piece: Piece = {
      ...asked,
      own,
      starts,
      result,
      plan: planned,
      offset,
      start,
      built,
      behind,
      strike,
      ...(keep.length ? { keep } : {}),
      ...(seek !== undefined ? { heardFrom: seek } : {}),
    };
    pending.push(piece);
    return piece;
  };

  const load = (code: string, at?: number, how: LoadOptions = {}): Loaded => {
    const r = compileSource(code, options.env, how.trim === undefined ? options.compile : { ...options.compile, trim: how.trim });
    compiles++;
    if (!r.ok) return { ok: false, diagnostics: r.diagnostics, at: null };
    if (how.from !== undefined && !Number.isFinite(how.from)) throw new RangeError(`a seek's from is a second of the piece, not ${how.from}`);
    // (built now, not while playing: the takeover takes its voices)
    const ready = createRenderer(r, codeShifts(r), { ...made, ready: true });
    const seek = how.from !== undefined ? { from: how.from } : {};
    const piece = place({
      text: textOf(code, r, ready.live),
      own: new Map(),
      want: how.fed ? frameAt(at) : windowFrom(at),
      sets: [],
      turns: [],
      ready,
      ...seek,
      ...(how.fed ? { fed: true } : {}),
    });
    if (how.paused) pauseAt(true, piece.start / rate);
    return {
      ok: true,
      diagnostics: r.diagnostics,
      at: piece.start / rate,
      ...(piece.heardFrom !== undefined ? { from: piece.heardFrom } : {}),
      ...(options.cards ? { cards: cardsOf(r).slice(0, options.cards) } : {}),
    };
  };

  /**
   * A set on a note-start free() (decision 127): the piece in force then, its numbers moved, placed as a load is; the
   * pieces waiting after it placed again after it, each taking the value where its free() is written as it was.
   */
  const setStart = (free: number, value: number, when: number): boolean => {
    const T = Math.max(windowFrom(when), laid);
    // (the last asked for by then: one waiting for its line, a bar's or a 64n's, is in force from it, and a set replaces it)
    const from = pending.filter((x) => x.want <= T).pop() ?? current;
    if (!from || !Number.isFinite(value)) return false;
    const m = from.text.moves.get(free);
    if (!patchable(m)) return false;
    const spec = freeList(from.text.base)[free]!;
    const later = pending.filter((x) => x.start >= T && x !== from);
    pending = pending.filter((x) => x.start < T);
    // (one waiting to take over at that very window is replaced, where it asked to be, its own values kept; one in force
    // before it goes on, and the piece made carries its values)
    const replaces = from !== current && from.start >= T;
    const own = new Map(replaces ? from.own : []).set(free, Math.min(spec.hi, Math.max(spec.lo, value)));
    // (a seek replaced is a seek still: it is heard from its second, a set's value in it)
    const seek = replaces && from.from !== undefined ? { from: from.from } : {};
    const fed = from.fed ? { fed: true } : {};
    let last = place({ text: from.text, own, want: replaces ? from.want : T, sets: replaces ? from.sets : [], turns: replaces ? from.turns : [], ...seek, ...fed });
    // (each after the one before it: no earlier than the next window, where one waiting for a bar line asked for less)
    for (const x of later) {
      const after = (Math.floor(last.start / W) + 1) * W;
      // (this set is the later: it holds there, not a value set before it on one still waiting)
      const own = new Map([...x.own].filter(([i]) => x.text.addresses[i] !== from.text.addresses[free]));
      last = place({
        text: x.text,
        own,
        want: Math.max(x.want, after),
        sets: x.sets,
        turns: x.turns,
        ...(x.ready ? { ready: x.ready } : {}),
        ...(x.from !== undefined ? { from: x.from } : {}),
        ...(x.fed ? { fed: true } : {}),
      });
    }
    return true;
  };

  /** The piece waiting takes over: a renderer that goes on from the one playing, its voices from the one built ahead. */
  const takeOver = () => {
    const next = pending.shift()!;
    const was = current?.renderer.pressed ?? [];
    const shifts = codeShifts(next.result);
    const renderer = current
      ? createRenderer(next.result, shifts, {
          ...made,
          from: current.renderer,
          built: next.built,
          onRelease,
          ready: true,
          onBuild,
          ...(next.from !== undefined ? { seek: true } : {}),
          ...(next.keep ? { keep: next.keep } : {}),
        })
      : (() => {
          // (the first piece: its renderer built ahead, moved to where play is)
          if (position === 0) return next.built;
          const r = createRenderer(next.result, shifts, { ...made, ready: true, onBuild });
          r.render(position);
          return r;
        })();
    current = { ...next, renderer };
    begins = next.start / rate;
    // (a piece taking over while paused stands at where it takes over)
    if (standing !== null) standing = Math.max(standing, next.start);
    // (the mix cells asked for, tapped on each piece that has them)
    if (mixTaps.length) renderer.tapMixes(mixTaps);
    if (next.strike.length) renderer.add(next.strike);
    for (const [free, value, at] of next.sets) renderer.set(free, value, at);
    for (const [cell, value, at] of next.turns) renderer.knob(cell, value, at);
    // (the keys its renderer let go, on voices that changed, are no longer held)
    const still = new Set(renderer.pressed);
    const gone = new Set(was.filter((id) => !still.has(id)));
    for (const [voice, ks] of hands) {
      const left = ks.filter((k) => !gone.has(k.id));
      if (left.length) hands.set(voice, left);
      else hands.delete(voice);
    }
  };

  /**
   * Hands wait for the frame they fall on: the notes before it are laid first, then the hand, then the rest (a window
   * is cut there), so a scripted run of hands renders as it would whole, in chunks of any size. A hand on a frame
   * already laid is the renderer's at once.
   */
  const queue: Hand[] = [];
  const frameOf = (when: number) => Math.ceil(when * rate - 1e-6);
  const give = (h: Hand) => {
    if ('pause' in h) {
      const at = h.frame / rate;
      if (h.pause) {
        standing = h.frame;
        if (current) {
          current.renderer.hush(at);
          // (each tape stands where its clock stopped it: a reel held still, as a hand holds it)
          for (const tape of current.renderer.soundTapes) current.renderer.scrub(tape, reelHeld(current, tape, at), at);
        }
      } else if (standing !== null) {
        // (the piece goes on from where it stood: its seconds behind the player's by as long as it stood)
        if (current) {
          current = { ...current, offset: current.offset - (h.frame - standing) / rate };
          for (const tape of current.renderer.soundTapes) current.renderer.scrub(tape, null, at);
        }
        standing = null;
      }
      return;
    }
    if (!current) return;
    if ('laid' in h) {
      const w = h.laid;
      const late = w.events.filter((e) => Math.ceil(e.at * rate - 1e-6) < position).length;
      laidLate += late;
      current.renderer.add(w.events);
      if (w.tapes.length) current.renderer.speed(w.tapes);
      if (w.motions?.length) current.renderer.move(w.motions);
    } else if ('body' in h) current.renderer.touch(h.body, h.hand, h.at);
    else if ('tape' in h) current.renderer.scrub(h.tape, h.delays, h.at);
    else if ('clock' in h) {
      // (on the piece's own seconds; its warps are this player's, its result compiled by it)
      const w = physicsOf(current.plan.result, current.plan.statics, h.clock);
      if (w) grabWarp(current.plan.result, w, h.at + current.offset, h.speed);
    } else if ('note' in h) current.renderer.press(h.id, h.note);
    else current.renderer.release(h.id, h.at);
  };
  const hand = (h: Hand) => {
    if (h.frame <= laid && current && !pending.some((x) => x.start <= h.frame)) return give(h);
    let i = queue.length;
    while (i > 0 && queue[i - 1]!.frame > h.frame) i--;
    queue.splice(i, 0, h);
  };
  const due = () => {
    while (queue[0] && queue[0].frame <= laid) give(queue.shift()!);
  };

  /** The piece in force at frame `f`: the last waiting to take over by then, or the one playing. */
  const inForce = (f: number): Piece | null => pending.filter((x) => x.start <= f + 1e-6).pop() ?? current;

  const press = (voice: string, key: number | undefined, velocity: number, at: number | undefined): Pressed => {
    const when = Math.max(at ?? position / rate, position / rate);
    const piece = inForce(when * rate);
    if (!piece) return { ok: false, why: 'nothing is loaded', at: null };
    const got = pressedNote(piece.plan, { voice, ...(key !== undefined ? { key } : {}), velocity, at: when + piece.offset });
    if (typeof got === 'string') return { ok: false, why: got, at: null };
    const note = piece.offset === 0 ? got : retime({ from: when + piece.offset, to: when + piece.offset, events: [got], tapes: [], clock: null }, when, 1).events[0]!;
    const k = key ?? null;
    const id = idOf(voice, k);
    const frame = frameOf(when);
    // (the keys still held then: one let go by then is not; the same key pressed again is let go where this starts,
    // its release sent ahead dropped, since it would let this one go)
    const ks = (hands.get(voice) ?? []).filter((x) => {
      if (x.off && x.off.frame <= frame) return false;
      if (x.id === id) unqueue(x.off);
      return x.id !== id;
    });
    let stole: number | null | undefined;
    if (ks.length >= KEYS) {
      const oldest = ks.shift()!;
      unqueue(oldest.off);
      letGo(oldest.id, when);
      stole = oldest.key;
    }
    hand({ id, note, frame });
    ks.push({ key: k, id });
    hands.set(voice, ks);
    return { ok: true, at: when, ...(stole !== undefined ? { stole } : {}) };
  };

  /** A hand on a resonator of the piece in force when it falls: refused where the piece has no such resonator or exciter. */
  const touch = (body: string, h: BodyHand, at: number | undefined): Handed => {
    const when = Math.max(at ?? position / rate, position / rate);
    const piece = inForce(when * rate);
    if (!piece) return { ok: false, why: 'nothing is loaded', at: null };
    const exciters = (piece === current ? current.renderer : piece.built).bodies.get(body);
    if (exciters === undefined) return { ok: false, why: `${body} is no resonator the piece playing sounds`, at: null };
    if (h.kind === 'strike' && !(Number.isInteger(h.exciter) && h.exciter >= 0 && h.exciter < exciters))
      return { ok: false, why: `${body} has ${exciters} exciter${exciters === 1 ? '' : 's'}: no exciter ${h.exciter}`, at: null };
    hand({ body, hand: h, at: when, frame: frameOf(when) });
    return { ok: true, at: when };
  };

  /** Where the piece stands still from (a frame), while paused (decision 138); and whether the last pause or play asked it to. */
  let standing: number | null = null;
  let asked = false;
  const pauseAt = (on: boolean, at: number | undefined): boolean => {
    if (on === asked) return false;
    asked = on;
    const when = Math.max(at ?? position / rate, position / rate);
    hand({ pause: on, frame: frameOf(when) });
    return true;
  };

  /** A hand on a physical clock of the piece in force when it falls. */
  const grab = (cell: string, speed: number | null, at: number | undefined): Handed => {
    const when = Math.max(at ?? position / rate, position / rate);
    const piece = inForce(when * rate);
    if (!piece) return { ok: false, why: 'nothing is loaded', at: null };
    if (!physicsOf(piece.plan.result, piece.plan.statics, cell))
      return { ok: false, why: `${cell} is no physical clock of the piece playing (a meter with a motor, a belted cell)`, at: null };
    if (speed !== null && !Number.isFinite(speed)) return { ok: false, why: `a hand pulls toward a speed, not ${speed}`, at: null };
    hand({ clock: cell, speed, at: when, frame: frameOf(when) });
    return { ok: true, at: when };
  };

  /** Each read's distance where a tape's reel is held at `u` tape-seconds (by default where its clock has it) at `when`. */
  const reelHeld = (piece: Piece, tape: string, when: number, u?: number) => {
    // (what sits under a read at distance a was written when the tape stood at u − a: now less then)
    const motion = tapeMotion(piece.plan.result, clocking(piece.plan.result, piece.plan.statics), tape);
    const now = when + piece.offset;
    const at = u ?? motion.pos(now);
    return (a: number) => now - motion.real(at - a);
  };

  /** A hand on a sound tape's reel, its distances worked out on the piece in force when it falls. */
  const scrub = (tape: string, u: number | null, at: number | undefined): Handed => {
    const when = Math.max(at ?? position / rate, position / rate);
    const piece = inForce(when * rate);
    if (!piece) return { ok: false, why: 'nothing is loaded', at: null };
    if (!(piece === current ? current.renderer : piece.built).soundTapes.includes(tape)) return { ok: false, why: `${tape} is no sound tape the piece playing sounds`, at: null };
    if (u !== null && !Number.isFinite(u)) return { ok: false, why: `a reel is held at a tape-second, not ${u}`, at: null };
    hand({ tape, delays: u === null ? null : reelHeld(piece, tape, when, u), at: when, frame: frameOf(when) });
    return { ok: true, at: when };
  };

  /** Notes laid from outside that started before the frame playing (decision 141). */
  let laidLate = 0;
  const layWindow = (w: Window, at: number | undefined, scale: number): Laid => {
    const when = at ?? position / rate;
    if (!Number.isFinite(when) || !Number.isFinite(scale) || scale <= 0)
      return { ok: false, why: `a window is laid at a second, stretched by more than 0, not at ${at} by ${scale}`, at: null };
    if (!inForce(Math.max(when, position / rate) * rate)) return { ok: false, why: 'nothing is loaded', at: null };
    const laidThere = retime(w, when, scale);
    // (where its first note starts, or its start: a window of no notes still moves its tapes and bodies there)
    const first = laidThere.events.reduce((t, e) => Math.min(t, e.at), when);
    hand({ laid: laidThere, frame: Math.max(position, frameOf(first)) });
    return { ok: true, at: when };
  };

  const letGo = (id: string, when: number): Hand => {
    const h: Hand = { id, at: when, frame: frameOf(when) };
    hand(h);
    return h;
  };
  /** A hand waiting for its frame taken back: one given already stays given. */
  const unqueue = (h: Hand | undefined) => {
    const i = h ? queue.indexOf(h) : -1;
    if (i >= 0) queue.splice(i, 1);
  };
  /** The keys of `voice` still held at `frame`: those let go by then dropped. */
  const heldAt = (voice: string, frame: number) => {
    const ks = (hands.get(voice) ?? []).filter((x) => !x.off || x.off.frame > frame);
    if (ks.length) hands.set(voice, ks);
    else hands.delete(voice);
    return ks;
  };

  const release = (voice: string, key: number | undefined, at: number | undefined): boolean => {
    const id = idOf(voice, key ?? null);
    const when = Math.max(at ?? position / rate, position / rate);
    const frame = frameOf(when);
    const ks = heldAt(voice, position);
    const held = ks.find((x) => x.id === id);
    const piece = inForce(when * rate);
    // (a key let go at or before this frame already is let go of nothing more)
    if (!piece || !held || (held.off && held.off.frame <= frame)) return false;
    // (a release sent ahead, taken back for this earlier one: #1190)
    unqueue(held.off);
    held.off = letGo(id, when);
    return true;
  };

  /** Lay the notes of [laid, to) of the piece playing now, on the player's seconds. */
  const lay = (to: number) => {
    if (!current || to <= laid || standing !== null || current.fed) {
      laid = Math.max(laid, to);
      return;
    }
    const from = laid / rate;
    const length = (to - laid) / rate;
    const w = windowAt(current.plan, from + current.offset, length, { begins: begins + current.offset });
    const laidWindow = current.offset === 0 ? w : retime(w, from, 1);
    current.renderer.add(laidWindow.events);
    if (laidWindow.tapes.length) current.renderer.speed(laidWindow.tapes);
    if (laidWindow.motions?.length) current.renderer.move(laidWindow.motions);
    if (probing === 'stages')
      for (const { voice, stage, at, end, freq, level } of stageNotes(current.plan, from + current.offset, to / rate + current.offset))
        laidOnsets.push({ frame: frameOf(at - current.offset), end: frameOf(end - current.offset), voice, freq, level, stage });
    laid = to;
  };

  const render = (frames: number): Rendered => {
    const n = Math.max(0, Math.floor(frames));
    const mix: [Float32Array, Float32Array] = [new Float32Array(n), new Float32Array(n)];
    const stems = new Map<string, [Float32Array, Float32Array]>();
    const cards = options.cards ? Array.from({ length: options.cards }, (): [Float32Array, Float32Array] => [new Float32Array(n), new Float32Array(n)]) : undefined;
    const end = position + n;
    playing = true;
    try {
      while (position < end) {
        if (pending[0] && position >= pending[0].start) takeOver();
        if (position >= laid) {
          due();
          // (a window's notes, up to where a piece waiting takes over, or a hand falls)
          let to = (Math.floor(laid / W) + 1) * W;
          if (pending[0] && pending[0].start > laid) to = Math.min(to, pending[0].start);
          if (queue[0] && queue[0].frame > laid) to = Math.min(to, queue[0].frame);
          // (laid no further than asked: a hand made before the next call, a grab or a pause, falls before what it moves)
          to = Math.min(to, end);
          lay(to);
        }
        let stop = Math.min(end, laid);
        if (pending[0] && pending[0].start > position) stop = Math.min(stop, pending[0].start);
        const got = current ? current.renderer.render(stop - position) : silence(stop - position);
        const at = n - (end - position);
        mix[0].set(got.mix[0], at);
        mix[1].set(got.mix[1], at);
        for (const [i, card] of got.cards?.entries() ?? []) for (const c of [0, 1] as const) cards![i]![c].set(card[c], at);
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
    return { mix, stems, ...(cards ? { cards } : {}) };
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
    load: (code, at, how) => load(code, at, how),
    get starts() {
      return current ? [...current.text.moves.values()].filter(patchable).map((m) => m.free) : [];
    },
    set: (free, value, at) => {
      const when = at ?? position / rate;
      // (made on the piece playing at `when`: one waiting holds it until it takes over)
      const waiting = pending.filter((x) => x.start <= when * rate + 1e-6).pop();
      const piece = waiting ?? current;
      if (piece && patchable(piece.text.moves.get(free))) return setStart(free, value, when);
      if (!waiting) return current?.renderer.set(free, value, when) ?? false;
      if (!waiting.built.live.includes(free) || !Number.isFinite(value)) return false;
      waiting.sets.push([free, value, when]);
      return true;
    },
    held: () => new Map([...(current?.renderer.held() ?? []), ...(current?.starts ?? [])]),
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
    press: (voice, key, velocity = 1, at) => press(voice, key, velocity, at),
    release: (voice, key, at) => release(voice, key, at),
    pressed: () => new Map([...hands].flatMap(([v]) => (heldAt(v, position).length ? [[v, hands.get(v)!.map((k) => k.key)] as const] : []))),
    strike: (resonator, x = 0.5, exciter = 0, at) => touch(resonator, { kind: 'strike', x: Math.min(1, Math.max(0, x)), exciter }, at),
    damp: (resonator, on, at) => touch(resonator, { kind: 'damp', on }, at),
    bow: (resonator, amount, at) => touch(resonator, { kind: 'bow', amount }, at),
    scrub: (tape, u, at) => scrub(tape, u, at),
    grab: (cell, speed, at) => grab(cell, speed, at),
    lay: (window, at, scale = 1) => layWindow(window, at, scale),
    pause: (at) => pauseAt(true, at),
    play: (at) => pauseAt(false, at),
    get paused() {
      return asked;
    },
    render,
    tapMixes: (names) => {
      if (tracks !== 'voices') throw new RangeError("a mix cell is tapped where the player renders voices ('voices')");
      mixTaps = [...names];
      return current?.renderer.tapMixes(mixTaps) ?? [];
    },
    probe: (on) => {
      probing = on;
      // (planned now, not as they are first laid)
      if (on === 'stages') for (const x of [current, ...pending]) if (x) stagePlans(x.plan);
      if (!on) [laidOnsets, releases] = [[], []];
    },
    onsets: () => {
      const got = laidOnsets;
      laidOnsets = [];
      return got;
    },
    released: () => {
      const got = releases;
      releases = [];
      return got;
    },
    input: (name, at, channels) => inputs.write(name, at, channels),
    take: (name, from, to) => {
      const a = Math.round(from * rate);
      const b = to === undefined ? position : Math.round(to * rate);
      const got = inputs.get(name);
      if (got) return got.take(a, b);
      // (an input never written: silence, as long as asked)
      if (!(b >= a && a >= 0)) throw new RangeError(`a take is seconds from ≤ to, not ${from} to ${to}`);
      return { rate, channels: [new Float32Array(b - a), new Float32Array(b - a)] };
    },
    stats: () => ({ compiles, builtWhilePlaying, inputLate: inputs.stats().late, inputLost: inputs.stats().lost, laidLate }),
  };
}

/**
 * The clocks of a piece a set placed that run as they ran in the piece before (#1118): each at the rate it had, driven by
 * none that moved (its drivers up the chain, a belt's, a tap's meter). A tap is its meter's, and goes with it.
 */
function keptClocks(before: CompileResult, after: CompileResult): string[] {
  const same = new Map<string, boolean>();
  const kept = (name: string, depth = 0): boolean => {
    const known = same.get(name);
    if (known !== undefined) return known;
    same.set(name, false);
    const a = before.clocks.get(name);
    const b = after.clocks.get(name);
    const c = after.cells.get(name);
    let ok = depth < 32 && !!c === !!before.cells.get(name);
    if (ok && b?.tap) ok = kept(b.tap.meter, depth + 1);
    else if (ok && b)
      ok =
        !!a &&
        a.perSecond === b.perSecond &&
        a.positional === b.positional &&
        (!b.belt || kept(b.belt.driver, depth + 1)) &&
        a.lean?.share === b.lean?.share &&
        (!b.lean || kept(b.lean.driver, depth + 1));
    else if (ok && a) ok = false;
    if (ok && c?.step) ok = kept(c.step.driver, depth + 1);
    same.set(name, ok);
    return ok;
  };
  return [...after.clocks].filter(([name, clock]) => !clock.tap && kept(name)).map(([name]) => name);
}
