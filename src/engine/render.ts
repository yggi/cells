/**
 * The renderer (decision 062): events in, samples out, in blocks. A text's events, or what a performer played, and the
 * voices of a compiled piece go in; stereo tracks come out, a mix and, when asked, a stem a voice. Offline (a WAV, a
 * test in Node) and live (a worklet, a stream) are the same calls: `add` the events of a window, `render` the frames
 * after it. A render in chunks is the render whole, sample for sample, and the stems sum to the mix.
 *
 * What a parameter means is superdough's, written from what it documents (it is AGPL: none of its code is here); the
 * level scale and a note's articulation are the ones the examples' `postgain=` were set by (Cell studio's voices, yggi/
 * cell-studio `src/audio/voice/voice.ts` @ f18aa7a). Stage R1 sounds the waveforms, noise, envelopes, levels, pan,
 * bends and a pitch's shape, and the filters, moving or not; R2 the echo, the reverb, grit and FM; R3 the resonators
 * (`resonator.ts`) and the sound tapes (`tape.ts`). Voices, heads and resonators meet in places (decision 149,
 * `places.ts`): a mix that shapes its sum, and one read by name.
 */
import { DOUGH_SOURCES } from './dough-params';
import { Biquad } from './biquad';
import type { FreeSpec } from './ast';
import { inputOf, soundOf, type Sound } from './sounds';
import type { LiveInput } from './inputs';
import { filterModel, LIVE_KNOBS, PARAMS } from './attributes';
import { cellId } from './ids';
import { grainKeyOf, grainOffset, noise, NOISE_SECONDS } from './noise';
import { DEFAULT_FREQ, noteFrequency, type AudioTape, type CompileResult, type MixLevels, type Output, type ResolvedCell, type Ring, type Shifts } from './program';
import { HELD, heardGains, outputSounds, type Played } from './realize';
import { readIn, readersOf } from './places';
import { DRIVE, isBody, Resonator } from './resonator';
import { SoundTape, STRIP_REACH } from './tape';
import { ringId, type Motion, type TapeSpeed } from './schedule';
import { asWritten, heldWith, knobbedSlots, knobsIn, laidAt } from './knobs';
import { knobNumber, type ParamTrack } from './series';
import { harmonics, waveform } from './wave';

/** A render's sample rate when none is given (Hz): cells' `SAMPLE_RATE`. */
export const DEFAULT_RATE = 48000;
/** The rates a render takes (Hz). */
export const RATES = { lowest: 8000, highest: 192000 } as const;

/**
 * What a stem is (decision 062): `mix`, the mix alone; `voices`, a stem for each voice heard; `entries`, a stem for each
 * entry of the sound card (each term of its mix, or of a channel's: what the piece mixes, at the level it mixes it). The
 * mix is given with either, and the stems sum to it.
 */
export type Tracks = 'mix' | 'voices' | 'entries';

export interface RenderOptions {
  /** Hz: `DEFAULT_RATE` where left out. */
  readonly sampleRate?: number;
  readonly tracks?: Tracks;
  /**
   * The piece's sound cards rendered apart as well (decision 149, #1284): the first so many of its `map=sample` cells, in the
   * order the text writes them, each with its own master, echoes and reverb. The mix is their sum still.
   */
  readonly cards?: number;
  /** What is switched off (graph ids): the piece's `off` cells where left out. */
  readonly muted?: ReadonlySet<string>;
  /** The recordings its `s=sound(…)` voices play, by what is inside the parentheses (decision 115): the host's to hand in. */
  readonly sounds?: ReadonlyMap<string, Sound>;
  /**
   * The live inputs its `s=input(…)` voices play (decision 118), by name: frames on the render's frames, written by the
   * host ahead of the frames rendered (`Inputs`). Left out, such a voice is silent and said: a render offline hears no
   * input (a take kept is a recording, `s=sound(…)`).
   */
  readonly inputs?: { get(name: string): LiveInput | undefined };
  /**
   * A renderer this one takes over from, at its position (#1079): its voices, instruments, returns and places whose sound
   * is unchanged go on as they were, matched by what they sound like, not by their names (a rename cuts nothing, L1); the
   * rest ring out their notes and go; drones are let go there, for the new piece to strike its own. The old renderer is
   * spent. Its rate and tracks are this one's; not by entry.
   */
  readonly from?: Renderer;
  /**
   * With `from`: a seek (#1140), the piece heard from elsewhere. Every note of the renderer taken over is let go where it
   * takes over, as its drones are, not only those of voices that change; a key held goes on.
   */
  readonly seek?: boolean;
  /**
   * With `from`: the lasting notes it ties (#1244), each by the voice it sounds on here and its frequency: held on where
   * it takes over, not let go as a lasting note is, for the new piece doesn't strike them again.
   */
  readonly keep?: readonly { readonly voice: string; readonly freq: number }[];
  /**
   * Told of each lasting note a takeover lets go (#1244), by the voice it sounded on and its frequency at the start, at
   * the frame it is let go: where a probe's lasting note (its onset's end a drone's) ends.
   */
  readonly onRelease?: (release: { readonly frame: number; readonly voice: string; readonly freq: number }) => void;
  /** Build every voice it hears and every instrument they play through now, not at their first note (a live player). */
  readonly ready?: boolean;
  /**
   * With `ready`: the renderer it is to take over from, as far as known, whose voices and instruments it would go on
   * with; those it has alike (by what they sound like, as a takeover matches them) aren't built (a live player's set,
   * #1081, builds only what the set moves).
   */
  readonly besides?: Renderer;
  /**
   * With `from`: a renderer of this same compiled piece, made ahead and never played, whose voices and instruments this
   * one takes where it has none to go on with, so a takeover builds nothing (a live player builds it when a piece is loaded).
   */
  readonly built?: Renderer;
  /** Told each time a voice or an instrument is built (its cell): a live host's check that none is built while it plays. */
  readonly onBuild?: (cell: string) => void;
  /**
   * Told of each note it will sound as the note is added (#1161, a host's probe): its onset, in the order added. Told
   * nothing of a note it leaves out (heard nowhere, a voice it can't sound). Telling changes nothing it renders.
   */
  readonly onOnset?: (onset: NoteOnset) => void;
}

/** A note's onset as the renderer sounds it (#1161): where it starts and ends, on its frames, and what it is. */
export interface NoteOnset {
  /** The frame its sound starts on: its start's frame, rounded up, or where it was added where that was later. */
  readonly frame: number;
  /** The frame its gate closes on; null for a key held, whose end is its release. */
  readonly end: number | null;
  readonly voice: string;
  /** Its frequency at the start, Hz. */
  readonly freq: number;
  /** Its level at the start: the louder of its two gains, times its volume there. */
  readonly level: number;
  /** A key pressed (decision 129), not a note of the piece. */
  readonly pressed?: true;
  /** Given out by a processor on the voice's `through` (#1291), on its way to the voice: which (from 0), its id, and its key, semitones from C4. */
  readonly stage?: { readonly index: number; readonly id: string; readonly key: number };
}

/** A hand on a resonator (decision 138): struck at `x` (0 the rim, .5 its middle) on an exciter, damped, or bowed. */
export type BodyHand =
  | { readonly kind: 'strike'; readonly x: number; readonly exciter: number }
  | { readonly kind: 'damp'; readonly on: boolean }
  | { readonly kind: 'bow'; readonly amount: number | null };

/** Something the renderer couldn't sound as written: a voice's parameter of a later stage, which it renders dry. */
export interface RenderDiagnostic {
  readonly voice: string;
  readonly param: string;
  readonly message: string;
}

/** Frames rendered: the mix's two channels, and each stem's (`tracks: 'voices'` or `'entries'`), by its name. */
export interface Rendered {
  readonly mix: readonly [Float32Array, Float32Array];
  readonly stems: ReadonlyMap<string, readonly [Float32Array, Float32Array]>;
  /** Each sound card's sound, where they are rendered apart (`cards`): as many as asked for, silent past the piece's own. */
  readonly cards?: readonly (readonly [Float32Array, Float32Array])[];
}

export interface Renderer {
  readonly sampleRate: number;
  /**
   * The stems' names, in order: the voices heard, in the order the text defines them (`'voices'`); the card's entries,
   * named by the cells they name (`crackle*vinyl`, a second of a name `#2`, on a card of two channels `:left`, `:right`),
   * in the card's order (`'entries'`); none for `'mix'`.
   */
  readonly stems: readonly string[];
  /** Frames rendered so far: the next `render` starts here. */
  readonly position: number;
  readonly diagnostics: readonly RenderDiagnostic[];
  /** Notes to sound. One that starts before `position` sounds from there on. Stems by entry need each note's `output` (`eventsBetween(…, true)`). */
  add(events: readonly Played[]): void;
  /** The next `frames` frames. */
  render(frames: number): Rendered;
  /**
   * The played free()s this renderer moves live (decision 122), by their place among the code's free()s in reading
   * order (`freeList`, as `Held` counts them): today a voice's or an instrument's filters (`lpf=` … `bpq=`) and its sends
   * (`delay=`, `room=`). A played free() not listed is moved by compiling again (#1079 lays the rest at a note's start).
   */
  readonly live: readonly number[];
  /**
   * A control set: the free() at place `free` holds `value` (its own units, kept within its range) from `at` seconds on,
   * as a hold line's step would (law L27: a performance is its take written). Heard from the next 32-frame block after
   * `at`, notes that ring included; an `at` already rendered is taken as `position`. Sets are ordered by `at`, not by when
   * they are made, so a render in chunks is the render whole. False, and nothing set, where the free() isn't `live`.
   */
  set(free: number, value: number, at: number): boolean;
  /** The value each control set holds last (the latest `at`): what Keep writes into the text (`withHeld`). */
  held(): ReadonlyMap<number, number>;
  /**
   * The knobs this renderer moves live (decision 123), by the cell that holds each (`bass_cutoff`, a `Take`'s `knobs`):
   * a cell of one number, not 0, that is a factor of a voice's or an instrument's moving filter or send
   * (`lpf=70..4800 * &cutoff`).
   */
  readonly knobs: readonly string[];
  /**
   * A knob turned: the cell holds `value` from `at` seconds on in place of the number written, as if written so: what
   * it multiplies is moved by `value` over the written number, from the next 32-frame block, on the note that rings (its
   * points; an envelope's peak from the next note) and on every note after it. False, and nothing moved, where the cell
   * isn't one of `knobs`.
   */
  knob(cell: string, value: number, at: number): boolean;
  /** The value each knob turned holds last: what Keep writes into the `from` line's arguments (`withKnobs`). */
  turned(): ReadonlyMap<string, number>;
  /**
   * A key pressed (decision 129): its note (`pressedNote`), held under `id` from its start until `release`, its gate open
   * and its envelopes held at their sustain. A note that isn't held (a hit, `oneshot=1`) plays its length, and its id
   * is held only until then. A key already held under `id` is let go first, where the new one starts.
   */
  press(id: string, note: Played): void;
  /**
   * A key let go at `at` seconds (one already rendered is taken as `position`): its note sounds as a note of that length
   * would have (its gate closed there, its envelopes and moving parameters released there), and rings out its release.
   * False where no key is held under `id`.
   */
  release(id: string, at: number): boolean;
  /** The ids of the keys held now (a hit's until its length is over). */
  readonly pressed: readonly string[];
  /** Its resonators, by name, each with how many exciters it has: what a hand on a resonator may name. */
  readonly bodies: ReadonlyMap<string, number>;
  /**
   * A hand on a resonator at `at` seconds (decision 138; one already rendered is taken as `position`): a strike, a damping
   * hand down or lifted, a bow (null lifts it). It falls on its frame. False where `body` isn't one of its resonators or
   * the exciter isn't one of its.
   */
  touch(body: string, hand: BodyHand, at: number): boolean;
  /**
   * Every note of the piece sounding at `at` seconds let go there (decision 138: a pause), its gate closed and its release
   * rung out; a key held goes on. Notes laid after it are laid as before.
   */
  hush(at: number): void;
  /** Its sound tapes, by name: what a hand on a reel may name. */
  readonly soundTapes: readonly string[];
  /**
   * A hand on a sound tape's reel at `at` seconds (decision 138): `delays` gives each read's distance (s) by its distance
   * as written, where the hand holds it then (`tapeMotion` turns a hand's tape-second into these); null lets go. False
   * where `tape` isn't one of its sound tapes.
   */
  scrub(tape: string, delays: ((at: number) => number) | null, at: number): boolean;
  /**
   * Sound tapes' speeds (`tapeSpeeds`, a window's `tapes`), at seconds of the render: each tape's distances divided by
   * its speed, ramped from point to point; a tape given none runs at 1. Given with the notes of the same window.
   */
  speed(tapes: readonly TapeSpeed[]): void;
  /**
   * What cells move of its rings and resonators (`motionsOf`, a window's `motions`), at seconds of the render: a resonator
   * retuned in place from the frame of each point (decision 130; the owner, 2026-12-16: "retune it in place"), a ring's
   * level, a parameter of a mix only rings play through.
   */
  move(motions: readonly Motion[]): void;
  /**
   * The mix cells to tap (#1165), by name, where the stems are voices: each a stem `mix:<name>`, its sum (each voice, read
   * head and resonator it plays, at its level there, through the instruments in it), from the notes laid from now on. A
   * name that is no mix cell of the piece is left out; the list replaces the one before. Returns the names taken.
   */
  tapMixes(names: readonly string[]): string[];
}

/** A moving parameter a knob multiplies: its range's bottom, how its factors are read, its factors, and whether one held at 0 is one (its notes' `unit`). */
interface Knobbed {
  readonly lo: number;
  readonly how: { readonly signed: boolean; readonly share: boolean };
  readonly factors: readonly string[];
  readonly unit: boolean;
}
/** A filter's parameters, which move per note on the voice's filter. */
type FilterKey = (typeof FILTERS)[number]['key' | 'q'];
/** A resonator's moving parameters (#1185): how long it rings, set at a block; its mallet, read at each strike. */
const RES = ['ring', 'hard'] as const;
type ResKey = (typeof RES)[number];
/** What else moves on a voice's or a stage's automation (decision 151), each with its value where nothing sets it. */
const PLAIN = {
  crush: 16,
  distort: 0,
  /** A ladder's drive where `drive=` gives none: superdough's (decision 074 §5). */
  drive: 0.69,
  compressor: NaN,
  compressorRatio: 12,
  compressorKnee: 30,
  compressorAttack: 0.003,
  compressorRelease: 0.25,
  delaytime: 0.375,
  delayfeedback: 0.35,
  low: 0,
  lowf: 200,
  mid: 0,
  midf: 1000,
  midq: 0.8,
  high: 0,
  highf: 4000,
} as const;
/** What moves on a voice or a stage's automation: its filters' parameters, a resonator's own, its grit's, its equalizer's, its compressor's, its echo's. */
type Moved = FilterKey | ResKey | keyof typeof PLAIN;
/**
 * A cell's filters, in the order its sound goes through them (decision 074, superdough's): each its cutoff's key, its
 * Q's, its Web Audio type, and where it sits when it has no cutoff written but moves (a low-pass from 2 kHz …).
 */
const FILTERS = [
  { key: 'lpf', q: 'lpq', follows: 'lpkey', type: 'lowpass', from: 2000 },
  { key: 'hpf', q: 'hpq', follows: 'hpkey', type: 'highpass', from: 200 },
  { key: 'bpf', q: 'bpq', follows: 'bpkey', type: 'bandpass', from: 1000 },
] as const;
/** An equalizer's bands (decision 156, #1231), after the filters: each its gain's key, where it turns, its Q, its type. */
const BANDS = [
  { key: 'low', hz: 'lowf', q: null, type: 'lowshelf' },
  { key: 'mid', hz: 'midf', q: 'midq', type: 'peaking' },
  { key: 'high', hz: 'highf', q: null, type: 'highshelf' },
] as const;
type Band = (typeof BANDS)[number]['key'];
/** What is heard on a log scale, so a ramp of it is exponential and never under 1 Hz. */
const IN_HZ: ReadonlySet<string> = new Set(['lpf', 'hpf', 'bpf', 'lowf', 'midf', 'highf']);
type Filter = (typeof FILTERS)[number]['key'];

/** Frames between a filter's coefficients, counted from the render's first frame, so a chunk boundary moves nothing. */
const BLOCK = 32;
/** A note's peak per unit of level, and a voice's own gain after its filters: the scale the examples' `postgain=` assume. */
const NOTE_PEAK = 0.35;
const NOISE_PEAK = 2.8;
const VOICE_GAIN = 0.4;
/**
 * The card's scale: what its `postgain=` of 1 hears, a linear gain after everything, every voice's own level and stage left as
 * they are (decision 062 §5, #359). It sets the examples' `postgain=`, from a loudness check, about 1: their median is .96.
 */
export const CARD_SCALE = 2.5;
/** A note is articulated: its gate open for this share of its length (a drone's, all of it). */
const ARTICULATION = 0.9;
/** A voice with no envelope in its product plays quick and full (sound.md). */
const DEFAULT_ENV = { attack: 0.005, decay: 0.1, sustain: 1, release: 0.05 };
/** A recording's envelope where it gives none: as it was recorded, from its first sample (decision 115). */
const SOUND_ENV = { attack: 0, decay: 0, sustain: 1, release: 0.05 };
/** A recording's peak per unit of level: at level 1 it leaves its voice as it was recorded (`NOTE_PEAK` is a wave's). */
const SOUND_PEAK = 1 / VOICE_GAIN;

/**
 * The pitch a recording was made at (`root=`, decision 115): a note name in concert pitch, A4 440 whatever the piece's
 * tuning (it is the recording's, not the piece's), or Hz; the voice's own pitch where it gives none, so its note 0
 * plays it as recorded.
 */
function rootOf(root: unknown, own: number): number {
  if (typeof root === 'number' && root > 0) return root;
  if (typeof root === 'string') return noteFrequency(root) ?? own;
  return own;
}

/** A recording's channel at a fractional frame: cubic (Catmull-Rom) through its four nearest frames, 0 outside [from, to). */
function readAt(x: Float32Array, pos: number, from: number, to: number): number {
  const i = Math.floor(pos);
  const f = pos - i;
  const at = (k: number) => (k >= from && k < to ? x[k]! : 0);
  const y0 = at(i - 1);
  const y1 = at(i);
  const y2 = at(i + 1);
  const y3 = at(i + 2);
  return y1 + 0.5 * f * (y2 - y0 + f * (2 * y0 - 5 * y1 + 4 * y2 - y3 + f * (3 * (y1 - y2) + y3 - y0)));
}

// ---- automation: a parameter's value over time, set, ramped or approaching a target ----

interface AutoEvent {
  readonly at: number;
  readonly value: number;
  /** set: from then on; lin, exp: a ramp ending then; target: from then on, approaching the value by `tau`. */
  readonly kind: 'set' | 'lin' | 'exp' | 'target';
  readonly tau?: number;
}

/**
 * How far a second may fall past a frame and still start on it, in frames: a millionth, as the player's takeover reads a
 * line (#1102), wide enough for a second's last bits summed over hours, too narrow for any note meant there.
 */
const NOTE_SLACK = 1e-6;

/** A parameter's events, read at times that only grow. */
class Auto {
  private events: AutoEvent[] = [];
  private j = -1;
  private start: number;
  /**
   * `own`: the parameter's value where a point is not set (NaN, decision 143, #1252: a rest in a line it reads), as if it
   * weren't written; a filter's cutoff NaN, the filter let through.
   */
  constructor(
    readonly written: number,
    readonly own = written,
  ) {
    this.start = written;
  }
  /** Events from `at` on dropped (a note scheduling its own track on the voice's parameter). */
  cancel(at: number): void {
    this.cuts.push({ at, by: Auto.by });
    const k = this.events.findIndex((e) => e.at >= at);
    if (k >= 0) {
      const n = this.events[k]!;
      const e = this.events[k - 1];
      if ((n.kind === 'lin' || n.kind === 'exp') && n.at >= at) {
        const t0 = e ? e.at : 0;
        const v0 = e ? e.value : this.written;
        const x = n.at > t0 ? Math.min(1, Math.max(0, (at - t0) / (n.at - t0))) : 1;
        const v = n.kind === 'exp' && v0 > 0 && n.value > 0 ? v0 * Math.pow(n.value / v0, x) : v0 + (n.value - v0) * x;
        this.events = [...this.events.slice(0, k), { at, value: v, kind: n.kind }];
      } else this.events = this.events.slice(0, k);
    }
    if (this.j >= this.events.length) this.j = this.events.length - 1;
  }
  push(e: AutoEvent): void {
    let i = this.events.length;
    while (i > 0 && this.events[i - 1]!.at > e.at) i--;
    this.events.splice(i, 0, e);
  }
  /** The key's note being laid now, if any (decision 129): each cut says whose it was. */
  static by: unknown = null;
  /** Every time `cancel` cut it at, in the order cut, and whose note cut it: a key let go asks which notes cut its points. */
  readonly cuts: { readonly at: number; readonly by: unknown }[] = [];
  /**
   * A key let go (decision 129): what its note `me`, laid from `from` with its end open (`laid` seconds on), laid there, laid where its
   * true length `d` puts it; where another note's laying cut it since (`since`, its cuts), as that cut would have: what
   * falls before the cut kept, a ramp across it ending there. `min` is the shortest its envelope holds (attack and
   * decay); a points track with no envelope in it (`min` null) loses what it laid past its end, one with an envelope
   * (`points`) goes from what it holds there down as its release does, what else moves it standing still.
   */
  close(me: unknown, since: number, from: number, laid: number, d: number, min: number | null, points = false): void {
    const cut = Math.min(Infinity, ...this.cuts.slice(since).flatMap((c) => (c.by !== me && c.at > from ? [c.at] : [])));
    const end = from + d;
    if (min === null) {
      this.events = this.events.filter((e) => !(e.at > end && e.at < cut));
    } else {
      const open = from + laid;
      let i = -1;
      this.events.forEach((e, k) => {
        if (e.kind === 'set' && Math.abs(e.at - open) < 1e-6) i = k;
      });
      if (i < 0) return;
      const next = this.events[i + 1];
      let far = [this.events[i]!, ...(next && (next.kind === 'lin' || next.kind === 'exp') && next.at > open ? [next] : [])];
      const by = open - (from + Math.max(d, min));
      this.events = this.events.filter((e) => !far.includes(e) && !(points && e.at > open - by && e.at < Math.min(cut, open)));
      if (points) {
        const fall = this.peek(open - by) - far[0]!.value;
        far = far.map((e) => ({ ...e, value: e.value + fall }));
      }
      let prev: AutoEvent | null = null;
      for (const f of far) {
        const e: AutoEvent = { ...f, at: f.at - by };
        if (e.at < cut) this.push(e);
        else {
          if (prev && prev.at < cut && f.kind !== 'set' && e.at > prev.at) {
            const x = (cut - prev.at) / (e.at - prev.at);
            const v = e.kind === 'exp' && prev.value > 0 && e.value > 0 ? prev.value * Math.pow(e.value / prev.value, x) : prev.value + (e.value - prev.value) * x;
            // (before what the cutting note laid there: a ramp up to it, as cancel leaves one)
            const k = this.events.findIndex((y) => y.at >= cut);
            this.events.splice(k < 0 ? this.events.length : k, 0, { at: cut, value: v, kind: e.kind });
          }
          break;
        }
        prev = e;
      }
    }
    if (this.j >= this.events.length) this.j = this.events.length - 1;
  }
  /** What it holds at `t`, wherever it is read now. */
  private peek(t: number): number {
    const was = [this.j, this.start] as const;
    [this.j, this.start] = [-1, this.written];
    const v = this.at(t);
    [this.j, this.start] = was;
    return v;
  }
  private segment(t: number): number {
    const e = this.events[this.j];
    const n = this.events[this.j + 1];
    const t0 = e ? e.at : 0;
    if (n && (n.kind === 'lin' || n.kind === 'exp') && n.at > t0) {
      const x = Math.min(1, Math.max(0, (t - t0) / (n.at - t0)));
      if (n.kind === 'exp' && this.start > 0 && n.value > 0) return this.start * Math.pow(n.value / this.start, x);
      return this.start + (n.value - this.start) * x;
    }
    if (e?.kind === 'target') return e.value + (this.start - e.value) * Math.exp(-(t - e.at) / Math.max(1e-6, e.tau ?? 0));
    return this.start;
  }
  /**
   * How far past a frame a point may fall and still be on it: a note's start is placed on the frame its second rounds
   * up to less a millionth of a frame (`NOTE_SLACK`, the player's own at a takeover), and its points are read so too, so a note and its envelope start on one frame
   * whatever a second's last bit says (#1102). Set by the renderer from its rate as it renders.
   */
  static slack = NOTE_SLACK / 48000;
  at(t: number): number {
    while (this.j + 1 < this.events.length && this.events[this.j + 1]!.at <= t + Auto.slack) {
      const next = this.events[this.j + 1]!;
      const before = this.j < 0 && next.kind !== 'set' ? this.written : this.segment(next.at);
      this.j++;
      this.start = next.kind === 'target' ? before : next.value;
    }
    return this.segment(t);
  }
}

// ---- wavetables: a waveform's harmonics, as many as fit under the Nyquist frequency ----

const TABLE = 2048;
const MOST_HARMONICS = TABLE / 2 - 1;

/** A waveform as tables: `tables[l]` holds its harmonics up to 2^l, all scaled by one factor so the fullest peaks at 1. */
interface Wave {
  readonly tables: readonly Float32Array[];
}

const SINES = (() => {
  const s = new Float64Array(TABLE);
  for (let i = 0; i < TABLE; i++) s[i] = Math.sin((2 * Math.PI * i) / TABLE);
  return s;
})();

function waveOf(real: ArrayLike<number>, imag: ArrayLike<number>): Wave {
  const top = Math.max(1, Math.min(MOST_HARMONICS, Math.max(real.length, imag.length) - 1));
  const levels = Math.ceil(Math.log2(top)) + 1;
  const raw: Float64Array[] = [];
  for (let l = 0; l < levels; l++) {
    const most = Math.min(top, 2 ** l);
    const t = new Float64Array(TABLE);
    for (let k = 1; k <= most; k++) {
      const a = real[k] ?? 0;
      const b = imag[k] ?? 0;
      if (!a && !b) continue;
      for (let i = 0; i < TABLE; i++) {
        const p = (k * i) % TABLE;
        // (cos is sin a quarter on)
        t[i]! += a * SINES[(p + TABLE / 4) % TABLE]! + b * SINES[p]!;
      }
    }
    raw.push(t);
  }
  const full = raw[raw.length - 1]!;
  let peak = 0;
  for (let i = 0; i < TABLE; i++) peak = Math.max(peak, Math.abs(full[i]!));
  const scale = peak > 0 ? 1 / peak : 0;
  return { tables: raw.map((t) => Float32Array.from(t, (v) => v * scale)) };
}

type Builtin = 'sine' | 'triangle' | 'sawtooth' | 'square';

/** The built-in waveforms' harmonics, as Web Audio's oscillators define them (sine terms). */
function builtin(type: Builtin): Wave {
  return waveOf(new Float64Array(MOST_HARMONICS + 1), builtinTerms(type));
}

/** A built-in waveform's sine terms, by harmonic. */
function builtinTerms(type: Builtin): Float64Array {
  const n = type === 'sine' ? 1 : MOST_HARMONICS;
  const imag = new Float64Array(n + 1);
  for (let k = 1; k <= n; k++)
    imag[k] =
      type === 'sine'
        ? 1
        : type === 'sawtooth'
          ? (2 / (Math.PI * k)) * (k % 2 ? 1 : -1)
          : type === 'square'
            ? (2 / (Math.PI * k)) * (1 - (k % 2 ? -1 : 1))
            : (8 * Math.sin((Math.PI * k) / 2)) / (Math.PI * k) ** 2;
  return imag;
}

const BUILTIN = new Map<string, Wave>();
const builtinWave = (type: 'sine' | 'triangle' | 'sawtooth' | 'square') => {
  let w = BUILTIN.get(type);
  if (!w) BUILTIN.set(type, (w = builtin(type)));
  return w;
};

/** How finely a blend's share is read: in hundredths, each share's wave made once. */
const BLEND_STEPS = 100;
const BLENDS = new Map<string, Wave>();

/**
 * A blend of two built-in waves (`s=tri..square * &x`, #411): their harmonics crossfaded, the share of the second `w`
 * (0 the first wave, 1 the second), heard at one peak as each wave alone is (`waveOf`). Read at each note's start.
 */
function blendWave(a: Builtin, b: Builtin, w: number): Wave {
  const share = Math.round(Math.min(1, Math.max(0, w)) * BLEND_STEPS);
  const key = `${a}|${b}|${share}`;
  let wave = BLENDS.get(key);
  if (!wave) {
    const x = builtinTerms(a);
    const y = builtinTerms(b);
    // (each at its own peak, then mixed: the first wave alone at 0, the second at 1)
    const [px, py] = [peakOf(a), peakOf(b)];
    const n = Math.max(x.length, y.length);
    const imag = new Float64Array(n);
    for (let k = 0; k < n; k++) imag[k] = ((1 - share / BLEND_STEPS) * (x[k] ?? 0)) / px + ((share / BLEND_STEPS) * (y[k] ?? 0)) / py;
    BLENDS.set(key, (wave = waveOf(new Float64Array(n), imag)));
  }
  return wave;
}

const PEAKS = new Map<Builtin, number>();
/** A built-in wave's peak, its sine terms summed over one cycle. */
const peakOf = (type: Builtin): number => {
  let p = PEAKS.get(type);
  if (p === undefined) PEAKS.set(type, (p = peakTerms(builtinTerms(type))));
  return p;
};

/** The peak of a wave its sine terms make, over one cycle. */
function peakTerms(imag: Float64Array): number {
  let peak = 0;
  for (let i = 0; i < TABLE; i++) {
    let v = 0;
    for (let k = 1; k < imag.length; k++) if (imag[k]) v += imag[k]! * SINES[(k * i) % TABLE]!;
    peak = Math.max(peak, Math.abs(v));
  }
  return peak || 1;
}

/** The table to read at a frequency: the fullest whose harmonics all stay under the Nyquist frequency (null: none fits). */
function tableFor(w: Wave, freq: number, rate: number): Float32Array | null {
  const allowed = Math.floor(rate / 2 / Math.abs(freq));
  if (!(allowed >= 1)) return null;
  const l = Math.min(w.tables.length - 1, Math.floor(Math.log2(allowed)));
  return w.tables[l]!;
}

// ---- a ladder, a low-pass of its own (decision 074 §5) ----

/** tanh, near enough and cheap, as the ladder's core has it. */
const fastTanh = (x: number) => {
  const x2 = x * x;
  return (x * (27 + x2)) / (27 + 9 * x2);
};

/**
 * A ladder low-pass (decision 074 §5): four one-pole stages, each through a tanh, the last fed back by its resonance,
 * its output a blend of the last stage now and its three samples before. Its core is the MIT one superdough adapts:
 * Lifted from TheBouteillacBear/webaudioworklet-wasm src/moog/filterKernel.c @ 0632e13 (MIT), its `filter()` and
 * `fast_tanh`. Around it, superdough's numbers for the same three things (superdough 1.3.0, `worklets.mjs`, read, its
 * code not copied: it is AGPL, this package MIT), so it sounds as superdough's ladder does:
 * - the input driven by e^drive (`drive=`, .69 unless given), within .1 and 2000;
 * - the feedback k = min(8, 0.13 · resonance), the cell's `lpq=` read as superdough's resonance (not in dB);
 * - its output made up by min(1.75, 1 + k) over the drive.
 * Its cutoff, resonance and drive are read once a block, as a filter's coefficients are (superdough reads them once a quantum).
 */
class Ladder {
  private cutoff = 0;
  private k = 0;
  private makeup = 1;
  private drive = 1;
  private readonly p = [new Float64Array(7), new Float64Array(7)];
  /** Let through, its cutoff not set (decision 143, #1252): as if the voice had no low-pass. */
  private through = false;
  /** How hard its input is driven from here on (`drive=`): before `set`, which makes up for it. */
  push(drive: number): void {
    this.drive = Math.min(2000, Math.max(0.1, Math.exp(drive)));
  }
  set(freq: number, q: number, rate: number): void {
    this.through = Number.isNaN(freq);
    this.cutoff = Math.min(1, (freq * 2 * Math.PI) / rate);
    this.k = Math.min(8, q * 0.13);
    this.makeup = (1 / this.drive) * Math.min(1.75, 1 + this.k);
  }
  run(x: number, ch: 0 | 1): number {
    if (this.through) return x;
    // (p: the four stages, then the last stage's three samples before; as the core's p0 p1 p2 p3 p32 p33 p34)
    const p = this.p[ch];
    const out = p[3]! * 0.360891 + p[4]! * 0.41729 + p[5]! * 0.177896 + p[6]! * 0.0439725;
    p[6] = p[5]!;
    p[5] = p[4]!;
    p[4] = p[3]!;
    p[0]! += (fastTanh(x * this.drive - this.k * out) - fastTanh(p[0]!)) * this.cutoff;
    p[1]! += (fastTanh(p[0]!) - fastTanh(p[1]!)) * this.cutoff;
    p[2]! += (fastTanh(p[1]!) - fastTanh(p[2]!)) * this.cutoff;
    p[3]! += (fastTanh(p[2]!) - fastTanh(p[3]!)) * this.cutoff;
    return out * this.makeup;
  }
}

// ---- a voice and its notes ----

/**
 * The shared echo every voice with a `delay=` and no `delaytime=` of its own sends to, and a voice's own echo's
 * defaults: Cell studio's (`src/audio/voices.ts`, `voice/voice.ts` @ 420e9d6), so an example's `postgain=` keeps
 * its meaning, as R1's levels did (decision 062 §5).
 */
const SHARED_ECHO = { time: PLAIN.delaytime, feedback: PLAIN.delayfeedback } as const;
/** A voice's send to its own echo where it gives `delaytime=` and no `delay=`. */
const OWN_ECHO_SEND = 0.3;
/** The shortest echo, in frames: a delay in a cycle is at least one render quantum in Web Audio, as Cell studio's are. */
const QUANTUM = 128;

/**
 * An echo (decision 062 R2, #452): a delay line on each channel whose output is fed back into it, heard wet only, as
 * Tone's FeedbackDelay at `wet: 1` (y[n] = z[n − D], z[n] = x[n] + feedback · y[n]), the delay read between two frames
 * where it falls between them, as Web Audio's DelayNode reads it.
 */
interface Return {
  /** Its return's stem: `echo`, the shared one, `echo:<voice>`, `reverb`; on a card after the first, that and `@<card>`. */
  readonly name: string;
  /** The card it is heard on, by its place among the piece's. */
  readonly card: number;
  /** The same for what is heard on another card. */
  on(card: number): Return;
  /** Its input this block, summed from the voices that send to it. */
  readonly input: [Float64Array, Float64Array];
  /** Frames [from, to) of the block starting at `blockStart`: what it gives back, written to `out`, its input cleared. */
  run(from: number, to: number, blockStart: number, out: [Float64Array, Float64Array]): void;
  /** Frames it may still sound after its input stops and its output falls quiet: its longest line. */
  readonly memory: number;
}

class Echo implements Return {
  /** Its input this block, summed from the voices that send to it. */
  readonly input: [Float64Array, Float64Array] = [new Float64Array(BLOCK), new Float64Array(BLOCK)];
  private line: [Float64Array, Float64Array];
  private n = 0;
  /**
   * Its delay in frames and its feedback, and the delay it had a block before: where its time moves, it glides there over
   * the block that says so (`at`), as a tape's head does. The same on each card it is heard on.
   */
  private readonly now: { was: number; delay: number; feedback: number; at: number };
  constructor(
    readonly name: string,
    time: number,
    feedback: number,
    private readonly rate: number,
    readonly card = 0,
    of?: Echo,
  ) {
    const delay = Math.max(QUANTUM, time * rate);
    this.now = of?.now ?? { was: delay, delay, feedback, at: -1 };
    this.line = [new Float64Array(2), new Float64Array(2)];
    this.reach();
  }
  get memory(): number {
    return this.line[0].length;
  }
  on(card: number): Echo {
    return new Echo(`${this.name}@${card + 1}`, 0, 0, this.rate, card, this);
  }
  /** Its time (seconds) and feedback over the block starting at `blockStart`: what first says so, the voice that has it. */
  set(time: number, feedback: number, blockStart: number): void {
    const { now } = this;
    if (now.at === blockStart) return;
    now.at = blockStart;
    now.feedback = feedback;
    now.was = now.delay;
    now.delay = Math.max(QUANTUM, time * this.rate);
  }
  /** Its line long enough for its delay: a longer one where it isn't, what is in it kept, the oldest first. */
  private reach(): void {
    const size = this.line[0].length;
    const needs = Math.floor(this.now.delay) + 2;
    if (needs <= size) return;
    const longer = (z: Float64Array) => {
      const out = new Float64Array(needs);
      out.set(z.subarray(this.n));
      out.set(z.subarray(0, this.n), size - this.n);
      return out;
    };
    this.line = [longer(this.line[0]), longer(this.line[1])];
    this.n = size;
  }
  /** Frames [from, to) of the block starting at `blockStart`: what it gives back, written to `out`, its input cleared. */
  run(from: number, to: number, blockStart: number, out: [Float64Array, Float64Array]): void {
    this.reach();
    const { was, delay, feedback, at } = this.now;
    const glides = at === blockStart ? delay - was : 0;
    const size = this.line[0].length;
    for (let f = from; f < to; f++) {
      const i = f - blockStart;
      const d = glides ? was + (glides * (i + 1)) / BLOCK : delay;
      const whole = Math.floor(d);
      const frac = d - whole;
      const a = (this.n - whole + size * 2) % size;
      const b = (a - 1 + size) % size;
      for (const ch of [0, 1] as const) {
        const z = this.line[ch];
        const y = z[a]! * (1 - frac) + z[b]! * frac;
        z[this.n] = this.input[ch][i]! + feedback * y;
        out[ch][i] = y;
        this.input[ch][i] = 0;
      }
      this.n = (this.n + 1) % size;
    }
  }
}

/**
 * The reverb every voice with a `room=` sends to: Cell studio's (`src/audio/voices.ts` @ 420e9d6), Tone's Reverb at
 * `decay: 2.8, preDelay: .01, wet: 1`, a burst of noise its impulse: from 10 ms on, an amplitude falling with Tone's time
 * constant for a 2.8 s decay, ln(3.8) / ln(200) = 0.252 s, through a convolver that normalizes it as Chromium does
 * (to 10^(−58/20) over its RMS, times 44100 over the sample rate). Its noise is new each session in Cell studio, so
 * what it fixes is its loudness and its decay, not its samples: a wet energy of 2.81 · 44100² · 10^(−5.8) / rate a
 * channel (0.196 at 44.1 kHz), what that convolver gives, whatever its noise.
 */
const SHARED_ROOM = { preDelay: 0.01, tau: Math.log(2.8 + 1) / Math.log(200), seconds: 2.81 } as const;
/** The shortest delay lines of the reverb's network on each channel, in ms: mutually prime once in frames, the right a set of its own, so the two sides don't correlate. */
const ROOM_LINES: readonly (readonly number[])[] = [
  [29.7, 37.1, 41.1, 43.7, 53.3, 59.3, 61.7, 71.9],
  [31.3, 35.9, 39.7, 47.1, 51.7, 57.1, 67.3, 73.3],
];

/**
 * A reverb (decision 062 R2, #452) as a feedback delay network on each channel: eight lines, mixed by a Hadamard matrix
 * (orthogonal, so it keeps energy), each attenuated by e^(−length/τ) a pass, so its energy falls as the noise burst's
 * does; fed after the pre-delay, its output scaled once, by its own impulse's energy, to the convolver's wet energy. A
 * channel's sound stays on its channel, as a stereo convolver keeps it (left by the left impulse, right by the right).
 */
class Reverb implements Return {
  readonly input: [Float64Array, Float64Array] = [new Float64Array(BLOCK), new Float64Array(BLOCK)];
  readonly memory: number;
  readonly on: (card: number) => Reverb;
  private readonly sides: [Network, Network];
  private readonly pre: [Float64Array, Float64Array];
  private n = 0;
  constructor(
    readonly name: string,
    rate: number,
    readonly card = 0,
  ) {
    this.on = (n) => new Reverb(`${name}@${n + 1}`, rate, n);
    const size = Math.max(1, Math.round(SHARED_ROOM.preDelay * rate));
    this.pre = [new Float64Array(size), new Float64Array(size)];
    this.memory = size + Math.ceil((Math.max(...ROOM_LINES.flat()) / 1000) * rate);
    // (the convolver's wet energy a channel: its normalization over the impulse's own energy, 2.81 s of frames)
    const wet = SHARED_ROOM.seconds * rate * Math.pow(10, -5.8) * Math.pow(44100 / rate, 2);
    this.sides = [new Network(ROOM_LINES[0]!, SHARED_ROOM.tau, rate, wet), new Network(ROOM_LINES[1]!, SHARED_ROOM.tau, rate, wet)];
  }
  run(from: number, to: number, blockStart: number, out: [Float64Array, Float64Array]): void {
    const size = this.pre[0].length;
    for (let f = from; f < to; f++) {
      const i = f - blockStart;
      for (const ch of [0, 1] as const) {
        const x = this.pre[ch][this.n]!;
        this.pre[ch][this.n] = this.input[ch][i]!;
        this.input[ch][i] = 0;
        out[ch][i] = this.sides[ch].step(x);
      }
      this.n = (this.n + 1) % size;
    }
  }
}

/**
 * The energy of each network's impulse, by its lines, time constant and rate. It is 7.5 s of reverb a channel to measure,
 * most of what loading a piece with `room=` cost, and the same for every network built alike, so a worker measures it once.
 * Lifted from yggi/microcell lib/microcell_core/src/microcell/cells/render.h @ ae8b9c8.
 */
const ENERGIES = new Map<string, number>();

/** A feedback delay network: its lines, each fed the input and the Hadamard mix of all their outputs, each attenuated a pass. */
class Network {
  private readonly lines: Float64Array[];
  private readonly at: number[];
  private readonly gains: number[];
  private readonly outs = new Float64Array(8);
  private readonly scale: number;
  constructor(ms: readonly number[], tau: number, rate: number, wet: number) {
    const lengths = ms.map((m) => Math.max(1, Math.round((m / 1000) * rate)));
    this.lines = lengths.map((l) => new Float64Array(l));
    this.at = lengths.map(() => 0);
    this.gains = lengths.map((l) => Math.exp(-l / (tau * rate)));
    this.scale = 1;
    // (its impulse's energy, then the scale that gives the convolver's: measured once for these lines at this rate)
    const known = `${ms.join(' ')}|${tau}|${rate}`;
    let energy = ENERGIES.get(known);
    if (energy === undefined) ENERGIES.set(known, (energy = this.energy(tau, rate)));
    this.scale = Math.sqrt(wet / energy);
  }
  /** The energy of its answer to one click, its tail past 30 τ below 10⁻²⁶; its lines are left empty. */
  private energy(tau: number, rate: number): number {
    let energy = 0;
    const frames = Math.ceil(30 * tau * rate);
    for (let f = 0; f < frames; f++) {
      const y = this.step(f === 0 ? 1 : 0);
      energy += y * y;
    }
    for (const l of this.lines) l.fill(0);
    this.at.fill(0);
    return energy;
  }
  step(x: number): number {
    const o = this.outs;
    for (let k = 0; k < 8; k++) o[k] = this.lines[k]![this.at[k]!]! * this.gains[k]!;
    // (a fast Hadamard transform, 8 points, over √8: orthogonal)
    for (let h = 1; h < 8; h *= 2)
      for (let i = 0; i < 8; i += 2 * h)
        for (let j = i; j < i + h; j++) {
          const a = o[j]!;
          const b = o[j + h]!;
          o[j] = a + b;
          o[j + h] = a - b;
        }
    let y = 0;
    for (let k = 0; k < 8; k++) {
      const line = this.lines[k]!;
      const out = line[this.at[k]!]! * this.gains[k]!;
      y += k % 2 ? -out : out;
      line[this.at[k]!] = x + o[k]! / Math.SQRT2 / 2;
      this.at[k] = (this.at[k]! + 1) % line.length;
    }
    return y * this.scale;
  }
}

// ---- grit: a curve each sample goes through ----

/**
 * A wave shaper's curve, applied as Web Audio's WaveShaperNode applies one (the spec's): the input from −1 to 1 laid across
 * the curve's points and read between the two it falls between; past either end, that end's point. A point is worked out
 * when it is first read, so a curve that moves each block costs what it is read.
 */
class Shaper {
  private readonly points: Float32Array;
  private amount = 0;
  constructor(
    n: number,
    private readonly at: (x: number, amount: number) => number,
  ) {
    this.points = new Float32Array(n).fill(NaN);
  }
  /** Frames [a, b) of a channel, through the curve of `amount`. */
  run(x: Float64Array, a: number, b: number, amount: number): void {
    if (amount !== this.amount) this.points.fill(NaN);
    this.amount = amount;
    const end = this.points.length - 1;
    for (let j = a; j < b; j++) {
      const v = (end / 2) * (x[j]! + 1);
      const i = !(v > 0) ? 0 : v >= end ? end : Math.floor(v);
      const f = i < end && v > 0 ? v - i : 0;
      x[j] = f ? (1 - f) * this.point(i) + f * this.point(i + 1) : this.point(i);
    }
  }
  private point(i: number): number {
    const p = this.points[i]!;
    return p === p ? p : (this.points[i] = Math.fround(this.at((i / (this.points.length - 1)) * 2 - 1, this.amount)));
  }
}

/**
 * A cell's grit, in the order its sound goes through it, as Cell studio's chain has it (`voice/voice.ts` @ 420e9d6), read
 * once a block:
 * - `crush=`: fewer bits, each sample rounded to 2^(bits − 1) `levels` a side, a curve of 4096 points; 0, none (16 bits and
 *   more, or under 1);
 * - `distort=`: Tone's Distortion, its curve (`setMap`, 1024 points): (3 + k) · x · 20° / (π + k · |x|), k = 100 · amount, and 0 within
 *   .001 of silence. Tone oversamples it twice; here it is read at the render's rate, which moves its loudness by less than
 *   its aliasing.
 */
class Grit {
  private levels = 0;
  private k = 0;
  private readonly crushed = new Shaper(4096, (x, levels) => Math.round(x * levels) / levels);
  private readonly distorted = new Shaper(1024, (x, k) => (Math.abs(x) < 0.001 ? 0 : ((3 + k) * x * 20 * (Math.PI / 180)) / (Math.PI + k * Math.abs(x))));
  set(crush: number, distort: number): void {
    this.levels = crush >= 1 && crush < 16 ? Math.pow(2, Math.round(crush) - 1) : 0;
    this.k = distort > 0 ? distort * 100 : 0;
  }
  /** Frames [a, b) of a channel. */
  run(x: Float64Array, a: number, b: number): void {
    if (this.levels) this.crushed.run(x, a, b, this.levels);
    if (this.k) this.distorted.run(x, a, b, this.k);
  }
}

// ---- dynamics: a compressor on a voice ----

/** A compressor's settings (#1055): Web Audio's DynamicsCompressorNode's, superdough's compressor, its defaults theirs. */
export interface CompressorSettings {
  /** The level above which it compresses, dB below full scale at the voice's level into the mix (`compressor=`). */
  readonly threshold: number;
  /** How much a level over the threshold is reduced: 4 lets a quarter of it through (`compressorRatio=`, 1 to 20). */
  readonly ratio: number;
  /** The width of the soft knee around the threshold, dB (`compressorKnee=`, 0 hard). */
  readonly knee: number;
  /** How fast it clamps down, seconds (`compressorAttack=`), and lets go (`compressorRelease=`). */
  readonly attack: number;
  readonly release: number;
}

export const COMPRESSOR_DEFAULTS: Omit<CompressorSettings, 'threshold'> = {
  ratio: PLAIN.compressorRatio,
  knee: PLAIN.compressorKnee,
  attack: PLAIN.compressorAttack,
  release: PLAIN.compressorRelease,
};

/**
 * A feed-forward compressor (Giannoulis, Massberg and Reiss, "Digital dynamic range compressor design", JAES 60(6),
 * 2012): its level read by a smooth decoupled peak detector (held at a peak, falling by the release, rising by the
 * attack), then the static curve's gain, a soft knee around the threshold. Stereo-linked: both channels read as their
 * louder and take one gain, so the image stays. Each sample in turn, its state carried from frame to frame, so a render
 * in chunks is the render whole. Web Audio's make-up gain after it (`makeup`).
 */
export class Compressor {
  private held = 0;
  private level = 0;
  private attack = 0;
  private release = 0;
  /**
   * Its make-up gain, dB: Web Audio's (the DynamicsCompressorNode's, superdough's), the curve's cut at full scale
   * given back to the power .6, `(1 / curve(1))^0.6`; 0 where full scale is under the knee, and the voice is as it was.
   */
  makeup = 0;
  constructor(
    private s: CompressorSettings,
    private readonly rate: number,
  ) {
    this.set(s);
  }
  /** Its settings from here on; a threshold that is not set (NaN) lets the sound through. */
  set(s: CompressorSettings): void {
    this.s = s;
    this.attack = s.attack > 0 ? Math.exp(-1 / (s.attack * this.rate)) : 0;
    this.release = s.release > 0 ? Math.exp(-1 / (s.release * this.rate)) : 0;
    this.makeup = -0.6 * this.curve(0) + 0; // (+ 0: not -0)
  }
  /** The gain the static curve gives a level (dB, ≤ 0). */
  curve(db: number): number {
    const { threshold: t, ratio: r, knee: w } = this.s;
    const over = db - t;
    if (2 * over < -w) return 0;
    if (w > 0 && 2 * Math.abs(over) <= w) return ((1 / r - 1) * (over + w / 2) ** 2) / (2 * w);
    return t + over / r - db;
  }
  /** The linear gain for a frame whose louder channel is `peak` (linear, full scale 1). */
  next(peak: number): number {
    this.held = Math.max(peak, this.release * this.held + (1 - this.release) * peak);
    this.level = this.attack * this.level + (1 - this.attack) * this.held;
    if (Number.isNaN(this.s.threshold)) return 1;
    const g = this.curve(this.level > 1e-9 ? 20 * Math.log10(this.level) : -180) + this.makeup;
    return g === 0 ? 1 : Math.pow(10, g / 20);
  }
}

/** A compressor's settings where a block begins, from its parameters' tracks. */
function settingsAt(autos: Unit['autos'], t: number): CompressorSettings {
  const at = (k: keyof typeof PLAIN, lo: number, hi: number) => Math.min(hi, Math.max(lo, autos[k]!.at(t)));
  return {
    threshold: autos.compressor!.at(t),
    ratio: at('compressorRatio', 1, 20),
    knee: at('compressorKnee', 0, 40),
    attack: at('compressorAttack', 0, 1),
    release: at('compressorRelease', 0, 1),
  };
}

// ---- FM: a modulator swinging its carrier's frequency ----

/**
 * A note's modulator (decision 062 R2, #452), as Cell studio's voices play one (`voice/voice.ts` @ 420e9d6): an
 * oscillator of the modulator voice's wave at the carrier's note frequency times its `ratio=` (1 unless given), started
 * with the note at phase 0, whose output times its own frequency times the carrier's `index=` (1 unless given; moving, as
 * the note moves it) is added to the carrier's frequency before its bends, as an oscillator's frequency input is added to
 * its value; and its own modulator swings it the same way, five deep at most.
 */
interface Mod {
  readonly wave: Wave;
  /** Its frequency (Hz): its carrier's note frequency times its ratio. */
  readonly freq: number;
  readonly index: number;
  /** The carrier's moving index=, over the note; its fixed index where absent. */
  readonly moving: Auto | null;
  readonly inner: Mod | null;
  phase: number;
}

/** How far a modulator swings its carrier now (Hz), its phase moved on a frame: its own modulator first. */
function swing(m: Mod, t: number, rate: number): number {
  const hz = m.freq + (m.inner ? swing(m.inner, t, rate) : 0);
  const table = tableFor(m.wave, Math.abs(hz), rate);
  let y = 0;
  if (table) {
    const p = m.phase * TABLE;
    const i = Math.floor(p);
    const frac = p - i;
    const s0 = table[((i % TABLE) + TABLE) % TABLE]!;
    const s1 = table[(((i + 1) % TABLE) + TABLE) % TABLE]!;
    y = s0 + (s1 - s0) * frac;
  }
  m.phase += hz / rate;
  m.phase -= Math.floor(m.phase);
  return y * m.freq * (m.moving ? m.moving.at(t) : m.index);
}

/** A send to a return (an echo, the reverb), at the level it moves to (`delay=`, `room=`). */
interface Send {
  readonly key: 'delay' | 'room';
  readonly to: Return;
  readonly level: Auto;
  /** An echo of its own: its time and its feedback, as they move. */
  readonly echo?: { readonly to: Echo; readonly time: Auto; readonly feedback: Auto };
}

type Params = { readonly params: Readonly<Record<string, number | string>>; readonly paramCells?: Readonly<Record<string, { readonly range: readonly [number, number] | null }>> };

/** What a cell's line does to a sound, from its parameters: its filters, its grit, its compressor, its echo, each parameter a track. */
function stagesIn(c: Params) {
  const moves = c.paramCells ?? {};
  const start = (k: string, d: number) => (typeof c.params[k] === 'number' ? c.params[k] : (moves[k]?.range?.[0] ?? d));
  const given = (k: string) => typeof c.params[k] === 'number' || !!moves[k];
  const autos: Partial<Record<Moved, Auto>> = {};
  const has = Object.fromEntries(FILTERS.map(({ key }) => [key, given(key)])) as Record<Filter, boolean>;
  for (const { key, q, from } of FILTERS)
    if (has[key]) {
      // (where a line moving it rests, its own: the cutoff not set, the filter let through, and the Q's default)
      autos[key] = new Auto(start(key, from), NaN);
      autos[q] = new Auto(start(q, 1), 1);
    }
  const plain = (...keys: (keyof typeof PLAIN)[]) => {
    for (const k of keys) autos[k] = new Auto(start(k, PLAIN[k]), PLAIN[k]);
  };
  // (its model: 24db two stages; a ladder its low-pass, driven by drive=, its high- and band-pass biquads)
  const model = filterModel(c.params.ftype);
  const ladder = model === 'ladder' && has.lpf;
  if (ladder) plain('drive');
  // (an equalizer: a band where its gain is given)
  const bands = new Set<Band>();
  for (const { key, hz, q } of BANDS)
    if (given(key)) {
      bands.add(key);
      plain(key, hz, ...(q ? [q] : []));
    }
  // (how far each filter it has follows the note)
  const follows: Partial<Record<Filter, number>> = {};
  for (const { key, follows: k } of FILTERS) if (has[key] && typeof c.params[k] === 'number' && c.params[k] !== 0) follows[key] = c.params[k];
  const grit = given('crush') || given('distort');
  if (grit) plain('crush', 'distort');
  const compressor = given('compressor');
  if (compressor) plain('compressor', 'compressorRatio', 'compressorKnee', 'compressorAttack', 'compressorRelease');
  if (given('delaytime')) plain('delaytime', 'delayfeedback');
  return { has, autos, bands, follows, stages: model === '24db' ? 2 : 1, ladder, grit, compressor };
}

/** A mix cell's tap's stem (#1165): `mix:` and its name; its chains sound in it alone. */
const TAP = 'mix:';

type Stereo = [Float64Array, Float64Array];
const stereo = (): Stereo => [new Float64Array(BLOCK), new Float64Array(BLOCK)];
type Gains = readonly [number, number];

/**
 * What a cell's line does to a sound (decision 149): a voice's to its notes, a mix's to its sum, a head's to its read. Its
 * parameters move for every sound through it alike, each note through it scheduling them.
 */
interface Unit {
  readonly name: string;
  /** Has it grit (`crush=`, `distort=`), before its filters? */
  readonly grit: boolean;
  /** Which filters it has. */
  readonly has: Readonly<Record<Filter, boolean>>;
  /** How many biquads each of its filters is: 1, or 2 under `ftype=24db` (decision 074). */
  readonly stages: number;
  /** Under `ftype=ladder`, its low-pass is a ladder (decision 074 §5). */
  readonly ladder: boolean;
  /** How far each of its filters follows the note (`lpkey=`, decision 156); absent, not at all. */
  readonly follows: Readonly<Partial<Record<Filter, number>>>;
  /** Which bands its equalizer has, after its filters. */
  readonly bands: ReadonlySet<Band>;
  readonly autos: Partial<Record<Moved, Auto>>;
  /** Has it a compressor (`compressor=`, #1055), after its filters? And the mix it listens to where not its own sound. */
  readonly compressor: boolean;
  readonly key: string | null;
  /** Its sends to an echo (`delay=`) and the reverb (`room=`), after all of it, each at the level it moves to. */
  readonly sends: readonly Send[];
}

/** A unit at work on one sound: its grit, its filters' and its compressor's state. */
interface Work {
  readonly unit: Unit;
  readonly grit: Grit | null;
  readonly filters: readonly { readonly f: Biquad | Ladder; readonly hz: Auto; readonly q: Auto }[];
  readonly bands: readonly { readonly f: Biquad; readonly gain: Auto; readonly hz: Auto; readonly q: Auto | null }[];
  readonly compressor: Compressor | null;
  /** What its compressor reads the sound at: a voice's at its level into the mix. */
  readonly level: number;
  readonly key: Sum | null;
}

/** A mix read by name (a tape's, a resonator's, a compressor's key): what plays in it this block. */
interface Sum {
  readonly mix: string;
  readonly x: Stereo;
}

/** Where a sound goes once it is made: through its units, then to each that hears it, at gains. */
interface Way {
  readonly works: readonly Work[];
  /** The place it is summed in, or none: it reaches the card, at `card`. */
  readonly place: { readonly to: Place; readonly gains: Gains } | null;
  readonly card: Gains;
  /** The card it goes to, by its place among the piece's (0 where they aren't kept apart). */
  readonly out: number;
  /** Its gains onto the card, whatever places it comes through: what its sends take, their returns beside the mix. */
  readonly aside: Gains;
  /** The sends of every unit it came through since its source or its last place. */
  readonly sends: readonly Send[];
  readonly reads: readonly { readonly sum: Sum; readonly gains: Gains }[];
  /** Its level in the mixes it goes through, for those tapped. */
  readonly mixes: MixLevels;
  /** Its stem: a place's or a ring's name, an entry's key, a tap's; '' the voice's own (whatever a takeover names it). */
  readonly stem: string;
  /** A ring's level, where cells move it. */
  readonly level: Auto | null;
  /** The knobs its level there is multiplied by (decision 156), applied where its gains are. */
  readonly dials: readonly Dial[];
}

/** A knob on a level (`[&osc * &a]`, decision 156): how many times the number written it is turned to, read once a block. */
interface Dial {
  readonly auto: Auto;
  /** Whether it was ever turned: until then it is 1, and nothing is multiplied. */
  turned: boolean;
  readonly x: Float64Array;
  /** The frame `x` was last read from. */
  read: number;
}
/** How fast a level turned goes there (s): a level line's own step (#734), so no click. */
const DIAL_TAU = 0.004;

/** A mix at work on the sum of what plays into it (`isPlace`), one for each way it goes on. */
interface Place {
  readonly key: string;
  readonly units: readonly Unit[];
  readonly x: Stereo;
  readonly way: Way;
}

/** Sound with no notes: a tape's head (`read`, its frame) or a resonator, once through its own line, and its ways out. */
interface Source {
  readonly name: string;
  readonly own: Work;
  readonly x: Stereo;
  readonly ways: readonly (Way & { readonly sig: string; readonly x: Stereo })[];
}
interface Head extends Source {
  readonly read: readonly [number, number];
}
interface Body extends Source {
  readonly res: Resonator;
  /** What it is built from (`resonatorKey`): a takeover goes on with one built alike. */
  readonly key: string;
  readonly excite: Sum | null;
  /** What drives it this frame. */
  ext: number;
}

interface Voice extends Unit {
  readonly seed: number;
  readonly wave: Wave | null;
  /** A blend of two built-in waves (`s=tri..square * &x`, #411): each note plays the share it starts on. */
  readonly blend: { readonly from: Builtin; readonly to: Builtin } | null;
  readonly noise: Float32Array | null;
  /** A recording it plays (`s=sound(…)`, decision 115), the part `begin=` to `end=` (frames), at `root` Hz as recorded. */
  readonly sound: { readonly sound: Sound; readonly from: number; readonly to: number; readonly root: number } | null;
  /** The live input it plays (`s=input(…)`, decision 118), by name: read at the frame heard, whatever the note's pitch. */
  readonly input: string | null;
  /** Its sound on each way it goes: one, or one for each entry of the card, each tap, each level its mixes are read at. */
  readonly chains: Chain[];
}

/** A voice's notes going one way, through filters of their own (so a stem by entry is filtered as the mix is). */
interface Chain {
  readonly key: string;
  readonly way: Way;
  /** Its notes sounding or to come, in order of their start. */
  notes: Note[];
  /** Its sound this block. */
  readonly dry: Stereo;
}

interface Note {
  readonly start: number;
  readonly at: number;
  /** A drone's note (decision 028), or a lasting one (#1234): let go where a renderer is taken over, for the new piece to strike its own. */
  readonly held: boolean;
  /** A key's note (decision 129): held until it is let go, its id the key's; a takeover lets it go only with its voice. */
  readonly press?: string;
  readonly end: number;
  readonly gateEnd: number;
  readonly peak: number;
  /** Its gain on each channel: where it is panned, times the share of it that goes its chain's way. */
  readonly left: number;
  readonly right: number;
  /** Where it is panned (−1 to 1), and the share of it that goes its chain's way on each side: a stereo recording's. */
  readonly pan: number;
  readonly share: readonly [number, number];
  readonly env: { readonly attack: number; readonly decay: number; readonly sustain: number; readonly release: number };
  /** Its envelope's cell, where knobs move its times. */
  readonly envCell?: string;
  /** Its own wave, a blend's at its start (#411); the voice's where absent. */
  readonly wave?: Wave;
  readonly level: Auto | null;
  /** Its pitch: Hz at the start, and what moves it (semitones from a shape, cents from bends), or none. */
  readonly freq: number;
  readonly semis: Auto | null;
  readonly cents: Auto | null;
  /** A recording's note: where it stands in the recording (frames, fractional), and its ratio at its start. */
  pos: number;
  readonly ratio: number;
  /** The part of the recording it plays (frames). */
  readonly cut?: { readonly from: number; readonly to: number };
  /** A noise note: where in the noise it starts (frames). */
  readonly grain: number;
  /** Its modulator (`fm=`), swinging its frequency, and the modulator's own, each started with the note; none without. */
  readonly fm: Mod | null;
  phase: number;
  /** The voice it is multiplied by (`&a * &b`, decision 156). */
  readonly ring?: Multiplied;
}

/**
 * What a note is multiplied by, sample by sample (ring modulation, decision 156): another voice at its own pitch, started
 * with the note at phase 0. Each of the two plays its harmonics under a quarter of the sample rate alone, so what they make,
 * every sum and difference of them, stays under half of it, and nothing folds back.
 */
interface Multiplied {
  readonly wave: Wave | null;
  readonly noise: Float32Array | null;
  readonly grain: number;
  readonly freq: number;
  readonly semis: Auto | null;
  readonly cents: Auto | null;
  readonly fm: Mod | null;
  phase: number;
}

/** A wave at a phase (0 to 1), read between its table's two nearest points; 0 where no harmonic of it fits. */
function readWave(table: Float32Array | null, phase: number): number {
  if (!table) return 0;
  const p = phase * TABLE;
  const i = Math.floor(p);
  const s0 = table[i % TABLE]!;
  return s0 + (table[(i + 1) % TABLE]! - s0) * (p - i);
}

/** What a note is multiplied by now, its phase moved on a frame; `k`, the frames since the note began. */
function multipliedBy(n: Multiplied, k: number, t: number, rate: number): number {
  if (n.noise) return n.noise[(n.grain + k) % n.noise.length]!;
  let hz = n.freq;
  if (n.semis) hz *= Math.pow(2, n.semis.at(t) / 12);
  if (n.fm) hz += swing(n.fm, t, rate);
  if (n.cents) hz *= Math.pow(2, n.cents.at(t) / 1200);
  const y = readWave(tableFor(n.wave!, hz, rate / 2), n.phase);
  n.phase += hz / rate;
  n.phase -= Math.floor(n.phase);
  return y;
}

const finite = (x: number) => Number.isFinite(x);

/** A key held (decision 129): its id, its start, and what its note laid open, each closed when it is let go, given its length. */
interface Open {
  readonly id: string;
  readonly at: number;
  readonly closers: ((d: number) => void)[];
  /** The voice its note sounds on: a takeover carries the key where that voice goes on, and lets it go where it doesn't. */
  voice?: Voice;
}

/** Its amplitude envelope at t: a line up to its peak, a fall to its sustain, and after the gate a fall to silence. */
function envelopeAt(n: Note, t: number): number {
  const { attack, decay, sustain } = n.env;
  const open = (w: number) => {
    // (a note opens on the frame it starts on, a second's last bits past it included: NOTE_SLACK)
    if (w < -Auto.slack) return 0;
    const u = Math.max(0, w);
    if (u < attack) return (n.peak * u) / attack;
    const s = n.peak * sustain;
    return decay > 0 ? s + (n.peak - s) * Math.exp(-(u - attack) / (decay / 3)) : s;
  };
  if (t < n.gateEnd) return open(t - n.at);
  return open(n.gateEnd - n.at) * Math.exp(-(t - n.gateEnd) / (Math.max(n.env.release, 0.005) / 3));
}

/** A track scheduled on a voice's filter parameter for one note, as a moving parameter does (exponential for a frequency). */
function schedule(auto: Auto, key: Moved | Send['key'] | 'index', track: ParamTrack, time: number, dur: number): void {
  const freq = IN_HZ.has(key);
  const v = (x: number) => (freq ? Math.max(1, x) : x);
  const ramp = freq ? 'exp' : 'lin';
  auto.cancel(time);
  if (track.kind === 'points') {
    track.points.forEach((x, i) => {
      if (!finite(x.at)) return;
      // (a point not set: the parameter's own value, set there, decision 143, #1252)
      if (Number.isNaN(x.value)) return void auto.push({ at: Math.max(time, x.at), value: auto.own, kind: 'set' });
      if (!finite(x.value)) return;
      auto.push({ at: Math.max(time, x.at), value: v(x.value), kind: i > 0 && x.ramp ? ramp : 'set' });
    });
    return;
  }
  const { from, peak, attack, decay, sustain, release } = track;
  const hold = from + (peak - from) * sustain;
  const held = time + Math.max(dur, attack + decay + 0.003);
  auto.push({ at: time, value: v(from), kind: 'set' });
  auto.push({ at: time + Math.max(0.001, attack), value: v(peak), kind: ramp });
  auto.push({ at: time + Math.max(0.002, attack + decay), value: v(hold), kind: ramp });
  auto.push({ at: held, value: v(hold), kind: 'set' });
  auto.push({ at: held + Math.max(0.005, release), value: v(from), kind: ramp });
}

/**
 * A fixed cutoff that follows its notes (`lpkey=`, decision 156): what it is written or set at, and how far each note moves
 * it, each from its time on. Kept with the automation, so a takeover that goes on with one goes on with the other.
 */
interface Followed {
  base: { readonly at: number; readonly value: number }[];
  by: { readonly at: number; readonly value: number }[];
}
const FOLLOWED = new WeakMap<Auto, Followed>();
/** A cutoff that follows its notes: a note's move (`by`), or a live set (`base`), from `at` on, and all laid after it again. */
function followed(auto: Auto, at: number, change: { readonly base?: number; readonly by?: number }): void {
  const f = FOLLOWED.get(auto) ?? { base: [{ at: -Infinity, value: auto.written }], by: [{ at: -Infinity, value: 1 }] };
  FOLLOWED.set(auto, f);
  const into = (xs: Followed['base'], value: number | undefined) =>
    value === undefined ? xs : [...xs.filter((x) => x.at < at).slice(-FOLLOWED_KEPT), { at, value }, ...xs.filter((x) => x.at > at)];
  f.base = into(f.base, change.base);
  f.by = into(f.by, change.by);
  const then = (xs: Followed['base'], t: number) => xs.reduce((v, x) => (x.at <= t ? x.value : v), xs[0]!.value);
  auto.cancel(at);
  for (const t of [...new Set([at, ...f.base.map((x) => x.at), ...f.by.map((x) => x.at)])].filter((x) => x >= at).sort((a, b) => a - b))
    auto.push({ at: t, value: Math.max(1, then(f.base, t) * then(f.by, t)), kind: 'set' });
}
/** How many changes before one laid now are kept: enough for notes laid a little out of order. */
const FOLLOWED_KEPT = 64;

/** A pitch's shape in semitones over one note (`pitch=lo..hi * &shape`): with no attack it starts at its peak, a drop. */
function pitchShape(track: ParamTrack, time: number, dur: number, a = new Auto(0)): Auto {
  if (track.kind === 'points') {
    track.points.forEach((x, i) => {
      // (a point not set: no shape there, 0 semitones, decision 143, #1252)
      if (finite(x.at) && Number.isNaN(x.value)) a.push({ at: Math.max(time, x.at), value: 0, kind: 'set' });
      else if (finite(x.at) && finite(x.value)) a.push({ at: Math.max(time, x.at), value: x.value, kind: i > 0 && x.ramp ? 'lin' : 'set' });
    });
    return a;
  }
  const { from, peak, attack, decay, sustain, release } = track;
  const hold = from + (peak - from) * sustain;
  if (attack > 0) {
    a.push({ at: time, value: from, kind: 'set' });
    a.push({ at: time + attack, value: peak, kind: 'lin' });
  } else a.push({ at: time, value: peak, kind: 'set' });
  a.push({ at: time + Math.max(0.002, attack + decay), value: hold, kind: 'lin' });
  const end = time + Math.max(dur, attack + decay + 0.003);
  a.push({ at: end, value: hold, kind: 'set' });
  if (hold !== from) a.push({ at: end + Math.max(0.005, release), value: from, kind: 'lin' });
  return a;
}

/** The voices heard on a card, sound or MIDI (decision 064): an output's voice, or a kit's members. */
function heardVoices(result: CompileResult, muted: ReadonlySet<string>, silent = false): Set<string> {
  const off = (name: string) => muted.has(cellId(name));
  return new Set(
    result.outputs
      .filter((o) => (silent || !o.silent) && outputSounds(result, o, muted))
      .flatMap((o) => (o.kit ? [o.voice, ...[...(result.cells.get(o.voice)?.children.keys() ?? [])].filter((m) => !off(m))] : [o.voice])),
  );
}

/** How a parameter's factors are read: with a sign where it takes one, a sum held to 0…1 under a range. */
const howRead = (key: string, range: readonly [number, number] | null) => ({ signed: !!PARAMS[key]?.signed, share: !!range });

/** A resonator's gains from its level, left and right: their mean, panned by their balance, as a mono sound is. */
function panned([l, r]: Gains): Gains {
  const pan = l + r > 0 ? Math.min(1, Math.max(-1, (r - l) / (l + r))) : 0;
  const x = ((pan + 1) / 2) * (Math.PI / 2);
  return [((l + r) / 2) * Math.cos(x), ((l + r) / 2) * Math.sin(x)];
}

/** Two gains as a level and a place, panned as Web Audio's stereo panner pans a mono note. */
function placed([g0, g1]: Gains): { level: number; x: number; pan: number } {
  const size = Math.max(Math.abs(g0), Math.abs(g1));
  const pan = (4 / Math.PI) * Math.atan2(Math.abs(g1), Math.abs(g0)) - 1;
  return { level: g0 + g1 < 0 ? -size : size, x: ((pan + 1) / 2) * (Math.PI / 2), pan };
}

/** A place's gains on each channel: a sound in its middle leaves it as a note at those gains is panned. */
function edge(g: Gains): Gains {
  const { level, x } = placed(g);
  return [level * Math.SQRT2 * Math.cos(x), level * Math.SQRT2 * Math.sin(x)];
}

const plus = (a: Gains, b: Gains): Gains => [a[0] + b[0], a[1] + b[1]];
const times = (a: Gains, b: Gains | number): Gains => (typeof b === 'number' ? [a[0] * b, a[1] * b] : [a[0] * b[0], a[1] * b[1]]);
const some = (g: Gains) => g[0] !== 0 || g[1] !== 0;

/** A piece's sound cards (`map=sample`), by name, in the order it writes them: what it plays out through. */
export const cardsOf = (result: CompileResult): string[] => [...result.cells.values()].filter((c) => c.sink).map((c) => c.name);

/** A renderer for a compiled piece's voices (see the module's comment). */
export function createRenderer(result: CompileResult, shifts: Shifts, options: RenderOptions = {}): Renderer {
  const rate = options.sampleRate ?? DEFAULT_RATE;
  if (!(rate >= RATES.lowest && rate <= RATES.highest)) throw new RangeError(`a render's sample rate is ${RATES.lowest} to ${RATES.highest} Hz, not ${rate}`);
  const muted = options.muted ?? result.off;
  const tracks = options.tracks ?? 'mix';
  // (the renderer taken over, #1079: its state, which this one goes on with)
  const prior = options.from ? STATE.get(options.from) : undefined;
  if (options.from) {
    if (!prior) throw new Error('a renderer takes over only from a renderer cells made');
    if (prior.spent()) throw new Error('that renderer was taken over already');
    if (prior.rate !== rate || prior.tracks !== tracks) throw new RangeError(`a renderer takes over one of its rate and tracks (${prior.rate} Hz, ${prior.tracks})`);
    if (tracks === 'entries') throw new RangeError("a renderer by entry ('entries') isn't taken over: render the mix or the voices");
  }
  const ahead = options.built ? STATE.get(options.built) : undefined;
  /** With `ready`: the renderer it is to take over from, as far as known (`besides`). */
  const beside = options.ready && options.besides ? STATE.get(options.besides) : undefined;
  if (options.built && (!ahead || ahead.result !== result || ahead.rate !== rate || ahead.tracks !== tracks || ahead.position() !== 0))
    throw new Error('a renderer built ahead is one of this compiled piece, at its rate and tracks, never played');
  const heard = heardVoices(result, muted);
  /** The voices that play, on a card or into a mix read by name alone. */
  const playing = heardVoices(result, muted, true);
  const readers = readersOf(result, muted);
  const on = (name: string) => !muted.has(cellId(name));
  // each sound card's master: its postgain=, linear, at the card's scale, and the piece's trim (#1215); below 0 it inverts
  // what the card plays
  const cardNames = cardsOf(result);
  // (where a noise note starts in its noise is keyed on the seed its voice writes, else on its place among the noise voices, not on
  // its name: a text renamed or respelled starts every noise where it did, and an edit that adds a noise voice leaves the others',
  // #481, #932; S1 hears a noise by its colour and level, not its samples, decision 070)
  const grainKey = grainKeyOf(result);
  const masters = cardNames.map((n) => {
    const own = result.cells.get(n)!.params.postgain;
    return (typeof own === 'number' ? own : 1) * CARD_SCALE * (result.trim ?? 1);
  });
  const master = masters[0] ?? CARD_SCALE * (result.trim ?? 1);
  if (options.cards && tracks === 'entries')
    throw new RangeError("the cards are rendered apart with the mix or with stems by voice, not by entry ('entries': each entry is its card's own)");
  /** Is what goes to each card kept apart on its way: they are asked for, or their masters differ? */
  const apart = cardNames.length > 1 && (!!options.cards || masters.some((m) => m !== master));
  const diagnostics: RenderDiagnostic[] = [];
  const said = new Set<string>();
  const say = (voice: string, param: string, message: string) => {
    const key = `${voice}\u0000${param}`;
    if (said.has(key)) return;
    said.add(key);
    diagnostics.push({ voice, param, message });
  };
  /** Each knob's turns, by time (decision 123). */
  const turned = new Map<string, { at: number; value: number }[]>();
  const voices = new Map<string, Voice>();
  const voiceOf = (name: string): Voice | null => {
    const known = voices.get(name);
    if (known) return known;
    const c = result.cells.get(name);
    if (!c?.voice) return null;
    const ref = soundOf(c.params.s);
    const live = inputOf(c.params.s);
    const src = c.params.s !== undefined && ref === null && live === null ? DOUGH_SOURCES[String(c.params.s)] : null;
    const isNoise = src === 'white' || src === 'pink' || src === 'brown';
    let wave: Wave | null = null;
    const to = c.paramCells?.s?.to !== undefined ? DOUGH_SOURCES[c.paramCells.s.to] : undefined;
    const blend = src && !isNoise && to && to !== 'white' && to !== 'pink' && to !== 'brown' ? { from: src as Builtin, to } : null;
    let recording: Voice['sound'] = null;
    if (ref !== null) {
      const got = options.sounds?.get(ref);
      if (got && got.channels.length && got.channels[0]!.length) {
        const n = got.channels[0]!.length;
        const at = (k: string, d: number) => (typeof c.params[k] === 'number' ? Math.min(1, Math.max(0, c.params[k] as number)) : d);
        const root = rootOf(c.params.root, c.freq || DEFAULT_FREQ);
        recording = { sound: got, from: Math.floor(at('begin', 0) * n), to: Math.ceil(at('end', 1) * n), root };
      } else say(name, 's', `&${name} plays sound(${ref}), which the host hasn't handed in: silent`);
    } else if (live !== null) {
      if (!options.inputs) say(name, 's', `&${name} plays input(${live}), a live input, which a render offline doesn't hear: silent (a take kept plays it, s=sound(…))`);
    } else if (src && !isNoise) wave = builtinWave(src as Builtin);
    else if (!src) {
      // the braid is the waveform
      const { real, imag } = harmonics(waveform(result, name, shifts));
      wave = waveOf(real, imag);
    }
    const { autos, ...unit } = unitOf(c);
    let { sends } = unit;
    if (isBody(c)) {
      // (a resonator, #1185: its ring and mallet move as its filters do; and since it sounds between its notes, each moving
      // parameter stands where its knobs hold it until a note lays its own, not at its range's bottom)
      for (const k of RES) if (c.paramCells?.[k]) autos[k] = new Auto(k === 'ring' ? 4 : 0.5);
      for (const k of Object.keys(autos) as Moved[]) {
        const at = standing(c, k);
        if (at !== undefined) autos[k] = new Auto(IN_HZ.has(k) ? Math.max(1, at) : at, autos[k]!.own);
      }
      sends = sends.map((sd) => {
        const at = standing(c, sd.key);
        return at === undefined ? sd : { ...sd, level: new Auto(at, sd.level.own) };
      });
    }
    const v: Voice = {
      ...unit,
      autos,
      sends,
      seed: c.seed,
      wave,
      blend,
      noise: isNoise ? noise(src, rate) : null,
      sound: recording,
      input: live !== null && options.inputs ? live : null,
      chains: [],
    };
    voices.set(name, v);
    options.onBuild?.(name);
    return v;
  };

  /** Where a cell's moving parameter stands when every factor is a knob, at the numbers written: undefined otherwise. */
  const standing = (c: ResolvedCell, k: string): number | undefined => {
    const pc = c.paramCells?.[k];
    if (!pc || !pc.factors.length) return undefined;
    const held = pc.factors.map((f) => asWritten(result, f, howRead(k, pc.range)));
    return held.some((w) => w === null) ? undefined : laidAt(pc.range, held as number[]);
  };

  /**
   * A note's modulator chain: the modulator `of` names (fm=), at `carrier` Hz times its ratio=, swung by its own, five deep
   * at most; a modulator's wave its own (a noise one's, as an oscillator given none, a sine). `index`: the carrier's
   * moving index= over the note, the first modulator's only, as Cell studio schedules it.
   */
  const fmOf = (of: string, carrier: number, depth: number, index: ParamTrack | undefined, e: Played, dur: number, open?: Open): Mod | null => {
    const c = result.cells.get(of);
    const name = c?.params.fm;
    if (typeof name !== 'string' || depth > 5) return null;
    const m = result.cells.get(name);
    if (!m?.voice) return null;
    const mv = voiceOf(name);
    const freq = carrier * (typeof m.params.ratio === 'number' ? m.params.ratio : 1);
    const fixed = typeof c!.params.index === 'number' ? c!.params.index : 1;
    let moving: Auto | null = null;
    if (index) {
      const m = (moving = new Auto(fixed));
      opened(open, m, index, e, dur, () => schedule(m, 'index', index, e.at, dur));
    }
    return { wave: mv?.wave ?? builtinWave('sine'), freq, index: fixed, moving, inner: fmOf(name, freq, depth + 1, undefined, e, dur), phase: 0 };
  };

  // the returns (the echoes, the reverb), in the order they are first sent to; each a stem of its own (but in a mix alone)
  const returns = new Map<string, Return>();
  // (what each return is made as, so one taken over under its name but made otherwise rings out beside a new one, #1079)
  const returnSig = new Map<Return, string>();
  /** Returns a takeover left behind: they sound out what they hold, into the mix alone, and go once quiet. */
  const spare = new Set<Return>();
  const returnOf = (name: string, make: () => Return, sig = ''): Return => {
    let e = returns.get(name);
    if (e && returnSig.get(e) !== sig) {
      returns.delete(name);
      returns.set(`${name}\u0000spare${spare.size}\u0000${returns.size}`, e);
      spare.add(e);
      e = undefined;
    }
    if (!e) {
      // (built ahead beside the renderer it takes over from: its return of that name and make, which the takeover keeps,
      // not one made only to be let go; one built ahead never plays)
      const kept = beside?.returns().find(([n, r]) => n === name && beside.returnSig(r) === sig)?.[1];
      e = kept ?? make();
      returns.set(name, e);
      returnSig.set(e, sig);
      if (tracks !== 'mix' && !stems.includes(name)) stems.push(name);
    }
    return e;
  };
  /** Where a send returns for what is heard on the card `at`. */
  const returnOn = (to: Return, at: number) => (at === to.card ? to : returnOf(`${to.name}@${at + 1}`, () => to.on(at), returnSig.get(to)));
  const echoOf = (name: string, time: number, feedback: number, sig = `${time}|${feedback}`) => returnOf(name, () => new Echo(name, time, feedback, rate), sig);

  /**
   * A cell's sends: to its own echo where it gives delaytime=, else to the shared one where it sends (delay=, fixed or
   * moving); to the reverb where it gives room=, fixed or moving.
   */
  const sendsOf = (name: string, c: Params, autos: Unit['autos']): Send[] => {
    const out: Send[] = [];
    const start = (k: 'delay' | 'room') => (typeof c.params[k] === 'number' ? c.params[k] : c.paramCells?.[k]?.range?.[0]);
    const own = !!autos.delaytime;
    if (own || typeof c.params.delay === 'number' || !!c.paramCells?.delay) {
      const [time, feedback] = [autos.delaytime, autos.delayfeedback];
      const moved = c.paramCells?.delaytime || c.paramCells?.delayfeedback;
      const to = own ? echoOf(`echo:${name}`, time!.at(-1), feedback!.at(-1), moved ? 'moves' : undefined) : echoOf('echo', SHARED_ECHO.time, SHARED_ECHO.feedback);
      out.push({
        key: 'delay',
        to,
        level: new Auto(start('delay') ?? (own ? OWN_ECHO_SEND : 0), own ? OWN_ECHO_SEND : 0),
        ...(own ? { echo: { to: to as Echo, time: time!, feedback: feedback! } } : {}),
      });
    }
    if (typeof c.params.room === 'number' || !!c.paramCells?.room)
      out.push({ key: 'room', to: returnOf('reverb', () => new Reverb('reverb', rate)), level: new Auto(start('room') ?? 0, 0) });
    return out;
  };

  const unitOf = (c: ResolvedCell): Unit => {
    const stages = stagesIn(c);
    return {
      name: c.name,
      ...stages,
      key: typeof c.params.compressorkey === 'string' && readers.mixes.has(c.params.compressorkey) ? c.params.compressorkey : null,
      sends: sendsOf(c.name, c, stages.autos),
    };
  };
  const stages = new Map<string, Unit>();
  /** An instrument's unit, or a head's, made when a sound first goes through it; null where its line does nothing to a sound. */
  const stageOf = (name: string): Unit | null => {
    let u = stages.get(name);
    if (!u) {
      const c = result.cells.get(name);
      if (!c) return null;
      stages.set(name, (u = unitOf(c)));
      options.onBuild?.(name);
    }
    return FILTERS.some(({ key }) => u.has[key]) || u.sends.length || u.grit || u.bands.size || u.compressor ? u : null;
  };
  /** The instruments a sound goes through, the innermost first. */
  const unitsOf = (through: readonly string[]) => [...through].reverse().flatMap((n) => stageOf(n) ?? []);
  const sums = new Map<string, Sum>(prior?.sums());
  const sumOf = (mix: string): Sum => sums.get(mix) ?? sums.set(mix, { mix, x: stereo() }).get(mix)!;
  /** A unit put to work on one sound: `was`, the state it goes on with. */
  const work = (unit: Unit, level: number, was?: Work): Work => ({
    unit,
    grit: unit.grit ? new Grit() : null,
    filters: FILTERS.filter(({ key }) => unit.has[key]).flatMap(({ key, q, type }, i) =>
      Array.from({ length: key === 'lpf' && unit.ladder ? 1 : unit.stages }, (_, j) => ({
        f: was?.filters[i * unit.stages + j]?.f ?? (key === 'lpf' && unit.ladder ? new Ladder() : new Biquad(type)),
        hz: unit.autos[key]!,
        q: unit.autos[q]!,
      })),
    ),
    bands: BANDS.filter(({ key }) => unit.bands.has(key)).map(({ key, hz, q, type }, i) => ({
      f: was?.bands[i]?.f ?? new Biquad(type),
      gain: unit.autos[key]!,
      hz: unit.autos[hz]!,
      q: q && unit.autos[q]!,
    })),
    compressor: unit.compressor ? (was?.compressor ?? new Compressor(settingsAt(unit.autos, -1), rate)) : null,
    level,
    key: unit.key === null ? null : sumOf(unit.key),
  });

  /** A way out, its gains as written: what `settle` turns into gains on each channel. */
  type Exit = Omit<Way, 'works' | 'sends' | 'stem' | 'level' | 'dials'> & { readonly units: readonly Unit[]; readonly dials: readonly string[] };
  const dials = new Map<string, Dial>(prior?.dials());
  /** A level's knob, by its cell and the number written: a takeover goes on with one written alike, as it was turned. */
  const dialOf = (cell: string): Dial => {
    const w = knobNumber(result, cell)!;
    const key = `${cell}\u0000${w}`;
    let d = dials.get(key);
    if (!d) {
      dials.set(key, (d = { auto: new Auto(1), turned: false, x: new Float64Array(BLOCK), read: -1 }));
      for (const x of turned.get(cell) ?? []) turnDial(d, x.value / w, x.at, x.at * rate <= position);
    }
    return d;
  };
  const turnDial = (d: Dial, value: number, at: number, now = false) => {
    d.turned = true;
    d.auto.push(now ? { at, value, kind: 'set' } : { at, value, kind: 'target', tau: DIAL_TAU });
  };
  /** The knobs of a sound's level from its `k`th place on (0: up to its first). */
  const dialsOf = (x: Output | Ring, k: number): readonly string[] => ('voice' in x ? (x.dials?.[k] ?? []).filter((c) => knobNumber(result, c)) : []);
  /**
   * The way a sound goes on: from itself (`k` 0), or from the `k`th place it came through, by the units still ahead, to the
   * next place or the card (`entry`, one of the card's alone). `carry`: it is the one that says so to the mixes' readers.
   */
  const wayOn = (x: Output | Ring, k: number, units: readonly Unit[], entry: string | null, carry: boolean): Exit => {
    const at = x.places?.[k];
    const n = at ? units.findIndex((u) => u.name === at.mix) : -1;
    const mixes = carry ? (x.mixes ?? []).filter((m) => (m.after ?? 0) === k) : [];
    const reads = readIn({ mixes }, readers).map((m) => ({ sum: sumOf(m.mix), gains: m.gains }));
    if (at && n >= 0) {
      const to = placeOf(x, k, units.slice(n), entry, carry);
      return { units: units.slice(0, n), place: { to, gains: at.gains }, out: outOf(entry), card: [0, 0], aside: to.way.aside, reads, mixes, dials: dialsOf(x, k) };
    }
    const card = cardOf(x, k, entry);
    return { units, place: null, out: outOf(entry), card, aside: card, reads, mixes, dials: dialsOf(x, k) };
  };
  /** What a sound reaches the card at, from the last place it came through (`after` it), by what is on. */
  const cardOf = (x: Output | Ring, after: number, entry: string | null): Gains => {
    if ('silent' in x && x.silent) return [0, 0];
    const parts = x.parts.filter((p) => on(p.mix) && on(p.sink));
    if (!x.parts.length && 'voice' in x) return (x.places ?? []).reduce((g, p) => [g[0] / (p.gains[0] || 1), g[1] / (p.gains[1] || 1)], heardGains(x, muted) as Gains);
    return parts.filter((p) => entry === null || legOf(p) === entry).reduce((g, p) => plus(g, after ? (p.last ?? [0, 0]) : p.gains), [0, 0] as Gains);
  };
  /** An exit settled: `law` the gains of what leaves there, as its kind of sound takes them. */
  const settle = ({ units, place, out, card, aside, reads, mixes, dials }: Exit, law: (g: Gains) => Gains, stem: string, from: Unit, was?: Way): Way => ({
    works: units.map((u, i) => work(u, 1, was?.works[i])),
    place: place && { to: place.to, gains: law(place.gains) },
    out,
    card: law(card),
    aside: place ? times(law(place.gains), aside) : law(card),
    // (its returns on that card made with it)
    sends: [from, ...units].flatMap((u) => u.sends.map((x) => (returnOn(x.to, out), x))),
    reads: reads.map((r) => ({ ...r, gains: law(r.gains) })),
    mixes: mixes.map((m) => ({ ...m, gains: law(m.gains) })),
    stem,
    level: null,
    dials: dials.map(dialOf),
  });
  /** What a level's knobs are known by: their cells and the numbers written. */
  const dialKeys = (ways: readonly (readonly string[])[]): string[] => ways.flatMap((w, i) => w.map((c) => `${i}:${c}:${knobNumber(result, c)}`));
  const places = new Map<string, Place>(prior?.places());
  /** The places a takeover found that nothing here goes through: they sound out what still plays into them, and go. */
  const leaving = new Set(places.values());
  let meeting: (Place | Body)[] | null = null;
  function placeOf(x: Output | Ring, k: number, units: readonly Unit[], entry: string | null, carry: boolean): Place {
    const ahead = (x.mixes ?? []).filter((m) => (m.after ?? 0) > k);
    const key = JSON.stringify([
      entry,
      units.map((u) => u.name),
      x.places!.slice(k + 1),
      cardOf(x, 1, entry),
      carry && ahead,
      ...[dialKeys(('voice' in x ? (x.dials ?? []) : []).slice(k + 1).map((_, i) => dialsOf(x, k + 1 + i)))].filter((d) => d.length),
    ]);
    let p = places.get(key);
    // (one of that name through instruments since made again, after a takeover, sounds out under another key)
    if (p && !p.units.every((u, i) => u === units[i])) {
      places.delete(key);
      places.set(`${key}\u0000${places.size}`, p);
      p = undefined;
    }
    if (!p) {
      const stem = tracks === 'entries' ? entry! : units[0]!.name;
      const way = settle(wayOn(x, k + 1, units.slice(1), entry, carry), edge, stem, units[0]!);
      p = { key, units, x: stereo(), way: { ...way, works: [work(units[0]!, 1), ...way.works] } };
      places.set(key, p);
      meeting = null;
      if (tracks === 'voices' && some(way.card) && !stems.includes(stem)) stems.push(stem);
    }
    leaving.delete(p);
    return p;
  }
  /** A voice's chain on a way: through its instruments to a place (`exit`), or at its notes' own gains to the card or a stem. */
  const chainOf = (v: Voice, stem: string, exit: Exit): Chain => {
    const key = [
      stem,
      ...exit.units.map((u) => u.name),
      exit.place?.to.key,
      exit.out,
      ...exit.reads.map((x) => `${x.sum.mix}:${x.gains.map((g) => +g.toPrecision(9)).join()}`),
      some(exit.card),
      ...dialKeys([exit.dials]),
    ].join('\u0000');
    // (by its instruments and its place themselves, not their names alone: after a takeover one may be made again under its name)
    let ch = v.chains.find((x) => x.key === key && x.way.place?.to === exit.place?.to && exit.units.every((u, i) => x.way.works[i + 1]!.unit === u));
    if (!ch) {
      const way = settle(exit, (g) => times(g, VOICE_GAIN), stem, v);
      ch = { key, way: { ...way, works: [work(v, VOICE_GAIN), ...way.works] }, notes: [], dry: stereo() };
      // (chains in the order of their stems, so a voice's chains are summed alike however its notes came)
      v.chains.push(ch);
      const rank = (x: Chain) => entryOrder.get(x.way.stem) ?? -1;
      v.chains.sort((a, b) => rank(a) - rank(b) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    }
    return ch;
  };
  /** The card's entry a part comes through, by its key (card, channel, place). */
  const entryOf = (p: Output['parts'][number]) => p.entry && `${p.sink}|${p.entry.channel}|${p.entry.index}`;
  /** What a part is kept apart by, where the parts of a sound are: its entry (stems by entry), or its card. */
  const legOf = (p: Output['parts'][number]) => (tracks === 'entries' ? entryOf(p) : apart ? String(cardNames.indexOf(p.sink)) : null);
  /** The card a leg goes to. */
  const outOf = (leg: string | null) => (leg === null ? 0 : tracks === 'entries' ? Math.max(0, cardNames.indexOf(entries.get(leg)?.sink ?? '')) : Number(leg));
  // the card's entries, by key, in the card's order, each with its stem's name
  const entries = new Map<string, { sink: string; channel: number; index: number; label: string }>();
  for (const o of result.outputs) if (heard.has(o.voice) || o.kit) for (const p of o.parts) if (p.entry) entries.set(entryOf(p)!, { sink: p.sink, ...p.entry });
  const entryKeys = [...entries.keys()].sort((a, b) => {
    const x = entries.get(a)!;
    const y = entries.get(b)!;
    return cardNames.indexOf(x.sink) - cardNames.indexOf(y.sink) || x.channel - y.channel || x.index - y.index;
  });
  const entryOrder = new Map<string, number>(entryKeys.map((k, i) => [k, i]));
  const entryName = new Map<string, string>();
  {
    const stereo = new Set([...entries.values()].filter((e) => e.channel > 0).map((e) => e.sink));
    const taken = new Map<string, number>();
    for (const k of entryKeys) {
      const e = entries.get(k)!;
      const base = `${e.label}${stereo.has(e.sink) ? (e.channel ? ':right' : ':left') : ''}`;
      const n = (taken.get(base) ?? 0) + 1;
      taken.set(base, n);
      entryName.set(k, n > 1 ? `${base}#${n}` : base);
    }
  }
  const outputsById = new Map(result.outputs.map((o) => [o.id, o]));
  /** How a sound reaching the cards through `parts` shares itself among its legs (the cards' entries, or the cards), per channel. */
  const sharesOfParts = (parts: Output['parts']): { key: string; left: number; right: number }[] => {
    const by = new Map<string, [number, number]>();
    for (const p of parts) {
      const key = legOf(p);
      if (!key || muted.has(cellId(p.mix)) || muted.has(cellId(p.sink))) continue;
      const g = by.get(key) ?? [0, 0];
      g[0] += p.gains[0];
      g[1] += p.gains[1];
      by.set(key, g);
    }
    const total = [...by.values()].reduce((t, g) => [t[0] + g[0], t[1] + g[1]], [0, 0]);
    return [...by].map(([key, g]) => ({ key, left: total[0] ? g[0] / total[0] : 0, right: total[1] ? g[1] / total[1] : 0 }));
  };
  const split = tracks === 'entries' || apart;
  const UNROUTED = 'unrouted';
  /** The leg of a sound that reaches no card. */
  const NOWHERE = tracks === 'entries' ? UNROUTED : null;
  /** The stem of what only a mix's readers hear. */
  const READ = 'read:';
  /** Does an output play this voice, itself or as a kit's member? */
  const playsOn = (o: Output, voice: string) => (o.kit ? !!result.cells.get(o.voice)?.children.has(voice) : o.voice === voice);

  // ---- resonators (stage R3, #494): built once, each struck, driven and coupled a frame at a time ----
  /** Each resonator's tunings to come (`move`): the frame it takes each from, in order. */
  const tuning = new Map<string, { frame: number; freq: number }[]>();
  /** Resonators a takeover let go: they ring out into the mix alone, on the ways they had, and go once quiet. */
  let ringing: Body[] = [];
  /** Its sound tapes, by name: a takeover goes on with one built alike (what is on it stays). */
  const tapes = new Map<string, SoundTape>();
  const rings = result.rings.filter((r) => on(r.cell) && r.through.every(on));
  const bodies = new Map<string, Body>();
  const heads: Head[] = [];
  /** The levels cells move, by their ring's id. */
  const swells = new Map<string, Auto>();
  /** What a source's sound is, once through its own line, on each of the ways `xs` go: those alike added up. */
  const waysOf = (name: string, xs: readonly (Output | Ring)[], law: (g: Gains) => Gains, from: Unit, was: Source | undefined): Source['ways'] => {
    const by = new Map<string, { exit: Exit; stem: string; level: Auto | null }>();
    for (const x of xs) {
      const id = !('voice' in x) && x.levels.length ? ringId(x) : null;
      if (id && !swells.has(id)) swells.set(id, new Auto(1));
      const via = split ? [...new Set(sharesOfParts(x.parts).map((s) => s.key))] : [null];
      for (const [i, entry] of (via.length ? via : [NOWHERE]).entries()) {
        const exit = wayOn(x, 0, unitsOf(x.through), entry, i === 0);
        const key = JSON.stringify([entry, id, exit.units.map((u) => u.name), exit.place?.to.key, ...dialKeys([exit.dials])]);
        const had = by.get(key)?.exit;
        const all = !had
          ? exit
          : {
              ...exit,
              card: plus(had.card, exit.card),
              place: exit.place && { to: exit.place.to, gains: plus(had.place!.gains, exit.place.gains) },
              reads: [...had.reads, ...exit.reads],
              mixes: [...had.mixes, ...exit.mixes],
            };
        by.set(key, { exit: exit.place ? all : { ...all, aside: all.card }, stem: tracks === 'entries' ? entry! : name, level: id ? swells.get(id)! : null });
      }
    }
    return [...by].map(([key, { exit, stem, level }]) => {
      const sig = JSON.stringify([key, exit.units.map((u) => [u.has, u.stages, u.ladder, [...u.bands], u.compressor])]);
      return {
        ...settle(
          exit,
          law,
          stem,
          from,
          was?.ways.find((w) => w.sig === sig),
        ),
        level,
        sig,
        x: stereo(),
      };
    });
  };
  /** Does it reach the card itself: a stem of its own where the stems are voices. */
  const heardAlone = (x: Ring | Output) => !x.places?.length && some(cardOf(x, 0, null));

  /** The mix cells tapped (`tapMixes`, #1165): a note laid from then on sounds in each it goes through, at its level there. */
  const tapped = new Set<string>((options.from ? (STATE.get(options.from)?.tapped() ?? []) : []).filter((m) => !!result.cells.get(m)?.mix && !result.cells.get(m)!.sink));
  const stems =
    tracks === 'voices'
      ? [
          ...[...result.cells.values()]
            .filter((c) => c.voice && (isBody(c) ? rings.some((x) => x.cell === c.name && heardAlone(x)) || heard.has(c.name) : heard.has(c.name)))
            .map((c) => c.name),
          ...new Set(rings.filter((x) => x.tape && heardAlone(x)).map((x) => x.cell)),
        ]
      : tracks === 'entries'
        ? entryKeys.map((k) => entryName.get(k)!)
        : [];
  for (const m of tapped) stems.push(TAP + m);
  let position = 0;
  const sendLevels = new Map<Send, Float64Array>();
  const sendRead = new Map<Send, number>();
  /** Voices a takeover retired (#1079): rendered after this piece's own until their last note ends. */
  let retired: Voice[] = [];
  // (a spare return's loudest over the block so far, and how long it has been quiet)
  const loudest = new Map<Return, number>();
  const quietFor = new Map<Return, number>();

  // ---- a takeover (#1079): what sounds the same goes on as it was, matched by what it sounds like, not by its name ----
  /** The cells that went on from the renderer taken over (their automation with them). */
  const claimedVoices = new Set<string>();
  const claimedStages = new Set<string>();
  /** What a takeover found renamed: the prior renderer's voice or stage each of this one's goes on from, by name (#1092). */
  const renamed = new Map<string, string>();
  if (prior) {
    prior.spend();
    position = prior.position();
    const was = prior.voices();
    const claimed = new Set<Voice>();
    // (each voice its own name's first, where it sounds as it did; then one renamed, alike to the ear: a voice that
    // changed never takes the one a voice alike to it, unchanged, goes on with)
    const mine = [...result.cells.values()].filter((c) => c.voice).map((c) => ({ name: c.name, key: soundKey(result, c.name, shifts) }));
    const claim = (name: string, from: string, v: Voice) => {
      voices.set(name, v);
      renamed.set(name, from);
      claimed.add(v);
      claimedVoices.add(name);
    };
    for (const { name, key } of mine) {
      const same = was.find(([n]) => n === name);
      if (same && !claimed.has(same[1]) && prior.voiceKey(same[0]) === key) claim(name, same[0], same[1]);
    }
    for (const { name, key } of mine) {
      if (claimedVoices.has(name)) continue;
      const other = was.find(([n, v]) => !claimed.has(v) && prior.voiceKey(n) === key);
      if (other) claim(name, other[0], other[1]);
    }
    retired = [...was.filter(([, v]) => !claimed.has(v) && v.chains.some((ch) => ch.notes.length)).map(([, v]) => v), ...prior.retired()];
    const stagesWere = prior.stages();
    const taken = new Set<Unit>();
    // (likewise: its own name's first, then one renamed)
    const through = [...new Set([...result.outputs.flatMap((o) => o.through), ...rings.flatMap((x) => [...x.through, ...(x.tape ? [x.cell] : [])])])]
      .filter((name) => result.cells.has(name))
      .map((name) => ({ name, key: stageKey(result, name) }));
    const take = (name: string, from: string, st: Unit) => {
      stages.set(name, st);
      renamed.set(name, from);
      taken.add(st);
      claimedStages.add(name);
    };
    for (const { name, key } of through) {
      const same = stagesWere.find(([n]) => n === name);
      if (same && !taken.has(same[1]) && prior.stageKey(same[0]) === key) take(name, same[0], same[1]);
    }
    for (const { name, key } of through) {
      if (claimedStages.has(name)) continue;
      const other = stagesWere.find(([n, st]) => !taken.has(st) && prior.stageKey(n) === key);
      if (other) take(name, other[0], other[1]);
    }
    for (const [k, r] of prior.returns()) {
      returns.set(k, r);
      returnSig.set(r, prior.returnSig(r));
      if (prior.spare(r)) spare.add(r);
      else if (tracks !== 'mix' && !stems.includes(r.name)) stems.push(r.name);
    }
    for (const [k, x] of prior.sendLevels()) sendLevels.set(k, x);
    for (const [k, x] of prior.sendRead()) sendRead.set(k, x);
    // (the rest from the renderer built ahead, if any: their sends rebound to this one's returns, by name and make)
    if (ahead) {
      ahead.spend();
      const rebind = (sends: readonly Send[]) => sends.map((sd) => ({ ...sd, to: returnOf(sd.to.name, () => sd.to, ahead.returnSig(sd.to)) }));
      for (const [name, st] of ahead.stages())
        if (!stages.has(name)) {
          const own: Unit = { ...st, sends: rebind(st.sends) };
          stages.set(name, own);
        }
      for (const [name, v] of ahead.voices()) if (!voices.has(name)) voices.set(name, { ...v, sends: rebind(v.sends), chains: [] });
    }
    // (a drone is let go here: the new piece strikes its own; under a seek, every note is; a lasting note the new piece
    // ties holds on, #1244)
    const now = position / rate;
    const names = new Map<Voice, string>([...was.map(([n, v]): [Voice, string] => [v, n]), ...[...voices].map(([n, v]): [Voice, string] => [v, n])]);
    const kept = (v: Voice, n: Note) =>
      !options.seek && voices.get(names.get(v) ?? '') === v && (options.keep ?? []).some((k) => k.voice === names.get(v) && Math.abs(1200 * Math.log2(k.freq / n.freq)) < 1);
    for (const v of [...voices.values(), ...retired])
      for (const ch of v.chains)
        ch.notes = ch.notes.map((n) => {
          if (!((n.held || options.seek) && !n.press && n.gateEnd > now) || kept(v, n)) return n;
          if (n.held && !n.press) options.onRelease?.({ frame: position, voice: names.get(v) ?? '', freq: n.freq });
          return { ...n, gateEnd: Math.max(n.at, now), end: Math.max(n.at, now) + n.env.release * 4 + 0.05 };
        });
  }
  {
    // a tape's strip (decision 117): its recordings as the host hands them in, each one missing said, one too long said
    const stripOf = (t: AudioTape) => {
      const got = (t.strip ?? []).map((ref) => {
        const x = options.sounds?.get(ref);
        if (!x || !x.channels.length) say(t.name, 'strip', `&${t.name}'s strip holds sound(${ref}), which the host hasn't handed in: blank there`);
        return x && x.channels.length ? x : undefined;
      });
      const seconds = got.reduce((a, x) => a + (x ? x.channels[0]!.length / x.rate : 0), 0);
      if (seconds > STRIP_REACH) say(t.name, 'strip', `&${t.name}'s strip is ${seconds.toFixed(1)} s: a tape holds ${STRIP_REACH} s at most, so none of it is laid`);
      else if (t.length > 0 && seconds > t.length)
        say(
          t.name,
          'strip',
          `&${t.name}'s strip is ${seconds.toFixed(1)} s, longer than its loop (length=${t.length}): the heads read it once, and only its last ${t.length} s come round`,
        );
      return got;
    };
    const tapesWere = prior?.tapes() ?? [];
    const tapesMade = ahead?.tapes() ?? [];
    const pink = readers.tapes.some((t) => t.hiss > 0) ? noise('pink', rate) : new Float32Array(1);
    for (const t of readers.tapes) {
      const key = JSON.stringify(t);
      const got =
        tapesWere.find((x) => x.name === t.name && x.key === key) ??
        tapesMade.find((x) => x.name === t.name && x.key === key) ??
        (options.onBuild?.(t.name), new SoundTape(t, rate, BLOCK, pink, stripOf(t)));
      tapes.set(t.name, got);
    }
    // (each resonator its own name's, where built alike; else the one built ahead; else made now)
    const was = prior?.bodies() ?? [];
    for (const name of readers.bodies) {
      const c = result.cells.get(name)!;
      const key = resonatorKey(result, name, shifts);
      const alike = (x: Body) => x.name === name && x.key === key;
      const got = was.find(alike);
      const res = (got ?? ahead?.bodies().find(alike))?.res ?? (options.onBuild?.(name), new Resonator(c, rate));
      // (one carried over at another tuning is retuned in place, where the new piece takes over: a set on its free())
      res.tune(c.freq > 0 ? c.freq : 440);
      const v = voiceOf(name) ?? unitOf(c);
      // (its mallet as it stands at each strike: read there, so a strike is struck with the note's own)
      const hard = v.autos.hard;
      res.hardAt = hard ? (frame) => hard.at(frame / rate) : null;
      const xs = [...result.outputs.filter((o) => playsOn(o, name) && outputSounds(result, o, muted)), ...rings.filter((x) => x.cell === name)];
      const ways = waysOf(name, xs, (g) => times(panned(g), VOICE_GAIN), v, got);
      const by = readers.excites.get(name);
      bodies.set(name, { name, key, res, own: work(v, VOICE_GAIN, got?.own), ways, x: stereo(), excite: by === undefined ? null : sumOf(by), ext: 0 });
    }
    const headsWere = prior?.heads() ?? [];
    for (const name of new Set(rings.filter((x) => x.tape && tapes.has(x.tape)).map((x) => x.cell))) {
      const xs = rings.filter((x) => x.cell === name);
      const read = tapes.get(xs[0]!.tape!)!.heads.find((h) => h.name === name)?.out;
      const got = headsWere.find((h) => h.name === name);
      const unit = stageOf(name) ?? stages.get(name)!;
      if (read) heads.push({ name, read, own: work(unit, 1, stages.get(name) === got?.own.unit ? got?.own : undefined), ways: waysOf(name, xs, (g) => g, unit, got), x: stereo() });
    }
    if (prior) {
      const kept = new Set([...bodies.values()].map((x) => x.res));
      const gone = was.filter((x) => !kept.has(x.res));
      // (a hand on one that changed is let go where the new piece takes over: decision 138 item 6)
      for (const x of gone) {
        x.res.damp(position, false);
        x.res.bow(position, null);
      }
      ringing = [...prior.ringing(), ...gone.map((x) => ({ ...x, excite: null, ext: 0 }))];
    }
  }

  /**
   * A note's track laid on a parameter's points. A key's has its end open, closed where it is let go (`Auto.close`); one
   * with an envelope among its points (`holds`) was laid over the note as written, `e.dur`, and closes where it is released.
   */
  const opened = (open: Open | undefined, auto: Auto, track: ParamTrack | null, e: Played, dur: number, lay: () => void) => {
    const holds = track?.kind === 'points' ? track.holds : track && track.attack + track.decay;
    const points = track?.kind === 'points';
    if (!open && !(points && holds !== undefined)) return lay();
    const since = auto.cuts.length;
    const me = open ?? e;
    Auto.by = me;
    try {
      lay();
    } finally {
      Auto.by = null;
    }
    const min = holds == null ? null : holds + 0.003;
    if (open) open.closers.push((d) => auto.close(me, since, open.at, HELD, d, min, points));
    else auto.close(me, since, e.at, Math.max(e.dur, min!), dur, min, points);
  };

  /**
   * A note's moving parameters laid on its voice's automation (its filters, its sends, a resonator's ring and mallet),
   * and on each instrument's it plays through; those instruments' stages, after the voice's own filters.
   */
  const lay = (e: Played, v: Voice, o: Output | undefined, dur: number, open?: Open): Unit[] => {
    /** A unit's own parameters, by the note's tracks; a filter that follows the note (`lpkey=`), `key` times its voice's own pitch. */
    const own = (unit: Unit, name: string, params: NonNullable<Played['params']>, key: number) => {
      for (const [k, auto] of Object.entries(unit.autos) as [Moved, Auto][]) {
        const track = params[k];
        const share = unit.follows[k as Filter];
        const by = share ? key ** share : 1;
        if (track) opened(open, auto, track, e, dur, () => scheduled(name, auto, k, track, e.at, dur, open, by));
        else if (share) followed(auto, e.at, { by });
      }
    };
    const key = e.freq / (result.cells.get(e.voice)!.freq || DEFAULT_FREQ);
    own(v, e.voice, e.params ?? {}, key);
    const params = e.params ?? {};
    for (const sd of v.sends) if (params[sd.key]) opened(open, sd.level, params[sd.key]!, e, dur, () => scheduled(e.voice, sd.level, sd.key, params[sd.key]!, e.at, dur, open));
    // the instruments it plays through, each a stage after the voice's own filters, its parameters moved by this note
    const through: Unit[] = [];
    for (const x of e.through ?? []) {
      const st = stageOf(x.instrument);
      if (!st) continue;
      // (a mix's filters follow the note it is played at, not each voice's own place in it)
      own(st, x.instrument, x.params ?? {}, key * (o?.keyed?.[x.instrument] ?? 1));
      for (const sd of st.sends)
        if (x.params?.[sd.key]) opened(open, sd.level, x.params[sd.key]!, e, dur, () => scheduled(x.instrument, sd.level, sd.key, x.params![sd.key]!, e.at, dur, open));
      through.push(st);
    }
    return through;
  };

  /**
   * Where a note goes, through the instruments `units`: to the first place on its way or to the card, each with the mixes
   * read by name that hear it at a level of their own (a chain of its own where that is another balance), and into each mix
   * tapped (#1165), at its level there.
   */
  const renditions = (e: Played, v: Voice, o: Output | undefined, units: readonly Unit[]): { chain: Chain; gains: Gains; share: Gains }[] => {
    const out: { chain: Chain; gains: Gains; share: Gains }[] = [];
    const go = (stem: string, exit: Exit, gains: Gains, share: Gains = [1, 1]) => {
      if (some(gains) && some(share)) out.push({ chain: chainOf(v, stem, exit), gains, share });
    };
    const to = (extra: Partial<Exit> = {}): Exit => ({ units, place: null, out: 0, card: [0, 0], aside: [0, 0], reads: [], mixes: [], dials: o ? dialsOf(o, 0) : [], ...extra });
    // (the note is laid at the level it reaches its first place at)
    const alone = (x: Exit): Exit => ({ ...x, place: x.place && { ...x.place, gains: [1, 1] } });
    const h = o ? heardGains(o, muted) : [1, 1];
    const own: Gains = e.own ?? [h[0] ? e.gains[0] / h[0] : 1, h[1] ? e.gains[1] / h[1] : 1];
    const entries = tracks === 'entries';
    if (entries && !(e.output && o))
      say(e.voice, 'output', `a note of &${e.voice} names no output, so no entry of the card: it goes to the stem "${UNROUTED}" (render the events of eventsBetween(…, true))`);
    // (its legs: the whole of it to the card, or its share of each entry or card)
    const whole = { key: NOWHERE as string | null, left: 1, right: 1 };
    const legs = split && o && (e.output || !entries) ? sharesOfParts(o.parts) : [whole];
    if (entries && legs.includes(whole) && !stems.includes(UNROUTED)) stems.push(UNROUTED);
    const first = o?.places?.[0];
    const base = first ? times(own, first.gains) : e.gains;
    // (heard with the first at so many times its level)
    const reads = (o ? readIn(o, readers) : []).filter((m) => !m.after).map((m) => ({ sum: sumOf(m.mix), gains: times(own, m.gains) }));
    const beside = (g: Gains) =>
      !entries &&
      legs.length < 2 &&
      some(base) &&
      !!(first || !o?.silent) &&
      Math.abs(g[0] * base[1] - g[1] * base[0]) <= 1e-9 * Math.abs(base[0] || base[1]) * Math.abs(g[0] || g[1]);
    const along = reads
      .filter((x) => beside(x.gains))
      .map((x) => ({ sum: x.sum, gains: base[0] ? ([x.gains[0] / base[0], x.gains[0] / base[0]] as const) : ([x.gains[1] / base[1], x.gains[1] / base[1]] as const) }));
    if (first && o)
      for (const [i, x] of (legs.length ? legs : [whole]).entries()) go(entries ? x.key! : '', { ...alone(wayOn(o, 0, units, x.key, i === 0)), reads: along, mixes: [] }, base);
    else if (!o?.silent) for (const x of legs) go(entries ? x.key! : '', to({ out: outOf(x.key), card: [1, 1], aside: [1, 1], reads: along }), base, [x.left, x.right]);
    for (const x of reads) if (!beside(x.gains)) go(READ, to({ reads: [{ sum: x.sum, gains: [1, 1] }] }), x.gains);
    if (tapped.size)
      for (const m of o?.mixes ?? [])
        if (!m.after && tapped.has(m.mix))
          go(
            TAP + m.mix,
            to(
              first
                ? {
                    units: units.slice(
                      0,
                      units.findIndex((u) => u.name === first.mix),
                    ),
                  }
                : {},
            ),
            times(own, m.gains),
          );
    return out;
  };

  const add = (events: readonly Played[], open?: Open, pressing = false) => {
    const sorted = [...events].sort((a, b) => a.at - b.at || (a.voice < b.voice ? -1 : a.voice > b.voice ? 1 : 0) || a.freq - b.freq || a.dur - b.dur);
    for (const e of sorted) {
      // (a key is pressed into any voice of the piece, one no card hears included: decision 129)
      const o = e.output ? outputsById.get(e.output) : result.outputs.find((x) => playsOn(x, e.voice) && !x.silent);
      if (e.unheard || (!pressing && !playing.has(e.voice))) continue;
      if (pressing) playing.add(e.voice);
      if (!finite(e.at) || !finite(e.dur) || !finite(e.freq)) continue;
      const v = voiceOf(e.voice);
      if (!v) continue;
      if (open) open.voice = v;
      // (a recording the host hasn't handed in: silent, and said where its voice was made)
      if (!v.sound && !v.wave && !v.noise && !v.input) continue;
      const c = result.cells.get(e.voice)!;
      if (typeof c.params.body === 'string') {
        // (a resonator's note strikes the exciter nearest its pitch, at its middle, whatever its level: Cell studio's; its
        // moving parameters laid as a voice's are, over the note as it is held, #1185)
        const res = bodies.get(e.voice)?.res;
        const frame = Math.ceil(e.at * rate - NOTE_SLACK);
        lay(e, v, o, Math.max(0.02, e.held ? e.dur : e.dur * ARTICULATION), open);
        if (res && frame >= position) {
          res.strike(frame, res.nearest(e.freq), 0.5);
          const [g0, g1] = e.gains;
          options.onOnset?.({
            frame,
            end: frame,
            voice: e.voice,
            freq: e.freq,
            level: Math.max(Math.abs(g0), Math.abs(g1)) * (e.levels[0]?.level ?? 1),
            ...(pressing ? { pressed: true as const } : {}),
          });
        }
        continue;
      }
      const size = Math.max(Math.abs(e.gains[0]), Math.abs(e.gains[1]));
      const given = e.env ?? (v.sound || v.input ? SOUND_ENV : DEFAULT_ENV);
      const envCell = envelopeOf(e, o);
      const env = envCell !== undefined && turned.size ? { ...given, ...slotsAt(envCell, e.at) } : given;
      // (a recording's note lasts its step as any voice's, its part from begin= to end= at most; under oneshot=1 it plays
      // that part through, a hit (decision 068). Its ratio, the note's pitch over its root at the start and the
      // recording's rate over the render's, sets how long the part is)
      const cut = v.sound && partOf(v.sound, e.params);
      const ratio = v.sound ? (e.freq / v.sound.root) * (v.sound.sound.rate / rate) : 1;
      const part = cut ? (cut.to - cut.from) / ratio / rate : Infinity;
      const dur = v.sound && c.oneshot ? part : Math.min(part, Math.max(0.02, e.held ? e.dur : e.dur * ARTICULATION));
      const gateEnd = e.at + dur;
      const end = gateEnd + env.release * 4 + 0.05;
      const levels = e.levels.filter((l) => finite(l.at) && finite(l.level));
      // (made for each note it becomes: an Auto is read at times that only grow, so two chains can't share one)
      const lvl = (): Auto | null => {
        if (!(levels.length > 1 || (levels[0] && levels[0].level !== 1))) return null;
        const a = new Auto(1);
        a.push({ at: e.at, value: levels[0]?.level ?? 1, kind: 'set' });
        for (const l of levels.slice(1)) a.push(l.ramp ? { at: l.at, value: l.level, kind: 'lin' } : { at: l.at, value: l.level, kind: 'target', tau: 0.004 });
        return a;
      };
      const bends = e.bends.filter((b) => finite(b.at) && finite(b.cents));
      const cents = (): Auto | null => {
        if (!bends.length) return null;
        const a = new Auto(0);
        a.push({ at: e.at, value: 0, kind: 'set' });
        for (const b of bends) a.push({ at: b.at, value: b.cents, kind: b.ramp ? 'lin' : 'set' });
        return a;
      };
      const params = e.params ?? {};
      const semis = (pitch: ParamTrack | null = params.pitch ?? null) => {
        if (!pitch) return null;
        const a = new Auto(0);
        opened(open, a, pitch, e, dur, () => pitchShape(pitch, e.at, dur, a));
        return a;
      };
      // (a blend's share where the note starts: the wave it plays through)
      // (not set there, decision 143: the voice's own wave, the first)
      const blendOf = ({ blend }: Voice, s: ParamTrack | undefined) => {
        const first = s?.kind === 'points' ? s.points[0]?.value : undefined;
        const share = first !== undefined && Number.isNaN(first) ? 0 : first;
        return blend && share !== undefined ? blendWave(blend.from, blend.to, share) : undefined;
      };
      const blended = blendOf(v, params.s);
      const grainOf = (name: string) => Math.floor(grainOffset(grainKey(name).seed, grainKey(name).place, e.code ?? e.at, NOISE_SECONDS) * rate);
      const other = e.ring && voiceOf(e.ring.voice);
      const ring = (): Multiplied | undefined => {
        if (!e.ring || !other || !(other.wave || other.noise)) return undefined;
        const freq = e.freq * e.ring.ratio;
        const own = e.ring.params ?? {};
        return {
          wave: blendOf(other, own.s) ?? other.wave,
          noise: other.noise,
          grain: other.noise ? grainOf(e.ring.voice) : 0,
          freq,
          semis: semis(own.pitch ?? null),
          cents: cents(),
          fm: other.noise ? null : fmOf(e.ring.voice, freq, 0, own.index, e, end - e.at, open),
          phase: 0,
        };
      };
      const goes = renditions(e, v, o, lay(e, v, o, dur, open));
      if (!goes.length) continue;
      if (options.onOnset) {
        const frame = Math.max(position, Math.ceil(e.at * rate - NOTE_SLACK));
        if (Math.ceil(end * rate) > frame)
          options.onOnset({
            frame,
            end: open && e.held ? null : Math.max(frame, Math.ceil(gateEnd * rate - NOTE_SLACK)),
            voice: e.voice,
            freq: e.freq,
            level: size * (levels[0]?.level ?? 1),
            ...(pressing ? { pressed: true as const } : {}),
          });
      }
      for (const { chain, gains, share } of goes) {
        const { level, x, pan } = placed(gains);
        const start = Math.max(0, Math.ceil(e.at * rate - NOTE_SLACK));
        const note: Note = {
          start,
          at: e.at,
          held: !!e.held || !!e.lasting,
          ...(open ? { press: open.id } : {}),
          end,
          gateEnd,
          peak: (v.sound || v.input ? SOUND_PEAK : NOTE_PEAK) * level * (v.noise ? NOISE_PEAK : 1) * (other?.noise ? NOISE_PEAK : 1),
          left: Math.cos(x) * share[0],
          right: Math.sin(x) * share[1],
          pan,
          share,
          env,
          ...(envCell !== undefined ? { envCell } : {}),
          ...(blended ? { wave: blended } : {}),
          level: lvl(),
          freq: e.freq,
          semis: semis(),
          cents: cents(),
          grain: v.noise ? grainOf(e.voice) : 0,
          fm: v.noise || v.sound || v.input ? null : fmOf(e.voice, e.freq, 0, params.index, e, end - e.at, open),
          phase: 0,
          // (where the note starts between two frames, it starts as far into the recording)
          pos: cut ? cut.from + (start - e.at * rate) * ratio : 0,
          ...(cut ? { cut } : {}),
          ratio,
          ...(other ? { ring: ring()! } : {}),
        };
        let i = chain.notes.length;
        while (i > 0 && chain.notes[i - 1]!.at > note.at) i--;
        chain.notes.splice(i, 0, note);
        // (a key held: let go, its gate closes there, and it rings out its release)
        if (open)
          open.closers.push((d) => {
            const gate = e.at + Math.min(part, Math.max(0.02, d));
            chain.notes = chain.notes.map((n) => (n.press === open.id && n.at === e.at ? { ...n, gateEnd: gate, end: gate + env.release * 4 + 0.05 } : n));
          });
      }
    }
  };

  /** One chain's dry sound for frames [from, to) of the block starting at `blockStart`. */
  const sound = (v: Voice, ch: Chain, from: number, to: number, blockStart: number) => {
    const [dl, dr] = ch.dry;
    dl.fill(0, from - blockStart, to - blockStart);
    dr.fill(0, from - blockStart, to - blockStart);
    const inp = v.input ? (options.inputs?.get(v.input) ?? null) : null;
    /** Two channels through Web Audio's stereo panner: at its centre each side as it was, panned the far side folded in. */
    const stereo = (n: Note, i: number, l: number, r: number) => {
      const p = n.pan;
      const [gl, gr] = p <= 0 ? [Math.cos(((p + 1) * Math.PI) / 2), Math.sin(((p + 1) * Math.PI) / 2)] : [Math.cos((p * Math.PI) / 2), Math.sin((p * Math.PI) / 2)];
      dl[i]! += (p <= 0 ? l + r * gl : l * gl) * n.share[0];
      dr[i]! += (p <= 0 ? r * gr : r + l * gr) * n.share[1];
    };
    for (const n of ch.notes) {
      if (n.start >= to) break;
      const lastFrame = Math.ceil(n.end * rate);
      const a = Math.max(from, n.start);
      const b = Math.min(to, lastFrame);
      for (let f = a; f < b; f++) {
        const t = f / rate;
        if (f === n.start) n.phase = 0;
        let s: number;
        if (v.sound) {
          // a recording: read where the note stands, both channels, then on at its pitch's ratio
          const { sound: rec } = v.sound;
          const { from: lo, to: hi } = n.cut!;
          let amp = envelopeAt(n, t);
          if (n.level) amp *= n.level.at(t);
          const l = readAt(rec.channels[0]!, n.pos, lo, hi) * amp;
          if (rec.channels.length > 1) {
            stereo(n, f - blockStart, l, readAt(rec.channels[1]!, n.pos, lo, hi) * amp);
          } else {
            dl[f - blockStart]! += l * n.left;
            dr[f - blockStart]! += l * n.right;
          }
          let k = n.ratio;
          if (n.semis) k *= Math.pow(2, n.semis.at(t) / 12);
          if (n.cents) k *= Math.pow(2, n.cents.at(t) / 1200);
          n.pos += k;
          continue;
        }
        if (v.input) {
          // a live input: its frame heard now, both channels as a recording's (decision 118), whatever the note's pitch
          let amp = envelopeAt(n, t);
          if (n.level) amp *= n.level.at(t);
          stereo(n, f - blockStart, (inp?.read(f, 0) ?? 0) * amp, (inp?.read(f, 1) ?? 0) * amp);
          continue;
        }
        if (v.noise) s = v.noise[(n.grain + (f - n.start)) % v.noise.length]!;
        else {
          let hz = n.freq;
          if (n.semis) hz *= Math.pow(2, n.semis.at(t) / 12);
          if (n.fm) hz += swing(n.fm, t, rate);
          if (n.cents) hz *= Math.pow(2, n.cents.at(t) / 1200);
          const table = tableFor(n.wave ?? v.wave!, hz, n.ring ? rate / 2 : rate);
          if (table) {
            const p = n.phase * TABLE;
            const i = Math.floor(p);
            const frac = p - i;
            const s0 = table[i % TABLE]!;
            const s1 = table[(i + 1) % TABLE]!;
            s = s0 + (s1 - s0) * frac;
          } else s = 0;
          n.phase += hz / rate;
          n.phase -= Math.floor(n.phase);
        }
        if (n.ring) s *= multipliedBy(n.ring, f - n.start, t, rate);
        let amp = envelopeAt(n, t);
        if (n.level) amp *= n.level.at(t);
        const y = s * amp;
        dl[f - blockStart]! += y * n.left;
        dr[f - blockStart]! += y * n.right;
      }
    }
    // the notes that have ended go
    const done = Math.ceil;
    ch.notes = ch.notes.filter((n) => done(n.end * rate) > to);
  };

  /** The places and the resonators, each after every one that plays into it: into a place, or into a mix it reads. */
  const ordered = (): (Place | Body)[] => {
    const all = [...places.values(), ...bodies.values(), ...ringing];
    const waysFrom = (x: Place | Body): readonly Way[] => ('res' in x ? x.ways : [x.way]);
    const readsOf = (x: Place | Body) => ('res' in x ? [x.excite] : x.way.works.map((w) => w.key));
    const out: (Place | Body)[] = [];
    const seen = new Set<Place | Body>();
    const visit = (x: Place | Body) => {
      if (seen.has(x)) return;
      seen.add(x);
      for (const w of waysFrom(x)) {
        if (w.place) visit(w.place.to);
        for (const { sum } of w.reads) for (const y of all) if (readsOf(y).includes(sum)) visit(y);
      }
      out.unshift(x);
    };
    for (const x of all.reverse()) visit(x);
    return out;
  };
  /** Its units set where the block begins, a unit's for every sound through it alike. */
  const setWorks = (works: readonly Work[], blockStart: number) => {
    const t = blockStart / rate;
    for (const { unit, grit, filters, bands, compressor } of works) {
      const { autos } = unit;
      if (grit) grit.set(autos.crush!.at(t), autos.distort!.at(t));
      for (const { f, hz, q } of filters) {
        if (f instanceof Ladder) f.push(autos.drive!.at(t));
        f.set(hz.at(t), q.at(t), rate);
      }
      for (const { f, gain, hz, q } of bands) f.set(hz.at(t), q ? q.at(t) : 1, rate, gain.at(t));
      if (compressor) compressor.set(settingsAt(autos, t));
    }
  };
  /** Frames [a, b) of a block through units: each one's grit, its filters, its equalizer, its compressor (one gain a frame, from the louder channel of what it listens to). */
  const run = (works: readonly Work[], [l, r]: Stereo, a: number, b: number) => {
    for (const w of works) {
      w.grit?.run(l, a, b);
      w.grit?.run(r, a, b);
      for (const { f } of w.filters)
        for (let i = a; i < b; i++) {
          l[i] = f.run(l[i]!, 0);
          r[i] = f.run(r[i]!, 1);
        }
      for (const { f } of w.bands)
        for (let i = a; i < b; i++) {
          l[i] = f.run(l[i]!, 0);
          r[i] = f.run(r[i]!, 1);
        }
      if (w.compressor)
        for (let i = a; i < b; i++) {
          const g = w.compressor.next(w.key ? Math.max(Math.abs(w.key.x[0][i]!), Math.abs(w.key.x[1][i]!)) : Math.max(Math.abs(l[i]!), Math.abs(r[i]!)) * w.level);
          l[i]! *= g;
          r[i]! *= g;
        }
    }
  };

  const render = (frames: number): Rendered => {
    Auto.slack = NOTE_SLACK / rate;
    const n = Math.max(0, Math.floor(frames));
    const mix: [Float32Array, Float32Array] = [new Float32Array(n), new Float32Array(n)];
    const cards = options.cards ? Array.from({ length: options.cards }, (): [Float32Array, Float32Array] => [new Float32Array(n), new Float32Array(n)]) : undefined;
    const stemOut = new Map<string, [Float32Array, Float32Array]>(stems.map((s) => [s, [new Float32Array(n), new Float32Array(n)]]));
    const stemOf = (name: string) => stemOut.get(tracks === 'entries' ? (entryName.get(name) ?? (name === UNROUTED ? name : '')) : name);
    // (each voice's sum, in the text's order, so the mix is the stems added in that order)
    const order = [...result.cells.values()].filter((c) => c.voice && playing.has(c.name)).map((c) => c.name);
    const end = position + n;
    const wet: [Float64Array, Float64Array] = [new Float64Array(BLOCK), new Float64Array(BLOCK)];
    // (a send's level over a block, read once a block: its Auto is read at times that only grow)
    const levels = (send: Send, from: number, to: number, blockStart: number) => {
      // (keyed by the frame it starts on: a block's second part, in the next call, is read again)
      if (sendRead.get(send) === from) return;
      sendRead.set(send, from);
      let a = sendLevels.get(send);
      if (!a) sendLevels.set(send, (a = new Float64Array(BLOCK)));
      for (let f = from; f < to; f++) a[f - blockStart] = send.level.at(f / rate);
    };
    /**
     * Frames [from, to) of a sound sent on its way: through its units, then to each that hears it. `own`: of this piece (its
     * stem); else what a takeover let go, into the mix alone. `lines`: how many of its units come before the level it is sent at, a place's own line.
     */
    const send = (way: Way, x: Stereo, own: boolean, from: number, to: number, blockStart: number, voice = '', lines = 0) => {
      const [a, b] = [from - blockStart, to - blockStart];
      const at = from - position;
      const [l, r] = x;
      // (a level's knobs, where its gains are: on a voice's notes as they are made, on a place's sum once through its own line)
      if (way.dials.some((d) => d.turned)) {
        run(way.works.slice(0, lines), x, a, b);
        for (const d of way.dials) {
          if (!d.turned) continue;
          if (d.read !== blockStart + a) {
            d.read = blockStart + a;
            for (let i = a; i < b; i++) d.x[i] = d.auto.at((blockStart + i) / rate);
          }
          for (let i = a; i < b; i++) {
            l[i]! *= d.x[i]!;
            r[i]! *= d.x[i]!;
          }
        }
        run(way.works.slice(lines), x, a, b);
      } else run(way.works, x, a, b);
      if (way.level)
        for (let i = a; i < b; i++) {
          const g = way.level.at((blockStart + i) / rate);
          l[i]! *= g;
          r[i]! *= g;
        }
      const into = ([y0, y1]: Stereo | [Float32Array, Float32Array], [g0, g1]: Gains, shift = 0) => {
        for (let i = a; i < b; i++) {
          y0[i + shift]! += l[i]! * g0;
          y1[i + shift]! += r[i]! * g1;
        }
      };
      if (way.place) into(way.place.to.x, way.place.gains);
      for (const m of way.reads) into(m.sum.x, m.gains);
      if (tapped.size && own)
        for (const m of way.mixes) {
          const stem = tapped.has(m.mix) ? stemOut.get(TAP + m.mix) : undefined;
          if (stem) into(stem, times(m.gains, master), at - a);
        }
      if (way.stem.startsWith(TAP)) {
        const stem = own ? stemOut.get(way.stem) : undefined;
        if (stem) into(stem, [VOICE_GAIN * master, VOICE_GAIN * master], at - a);
        return;
      }
      const volume = masters[way.out] ?? master;
      for (const sd of some(way.aside) ? way.sends : []) {
        const levels = sendLevels.get(sd)!;
        const { input } = returnOn(sd.to, way.out);
        for (let i = a; i < b; i++) {
          const g = levels[i]! * volume;
          input[0][i]! += l[i]! * way.aside[0] * g;
          input[1][i]! += r[i]! * way.aside[1] * g;
        }
      }
      if (!some(way.card)) return;
      const [g0, g1] = times(way.card, volume);
      const stem = own && tracks !== 'mix' ? stemOf(way.stem || voice) : undefined;
      if (stem) into(stem, [g0, g1], at - a);
      // (by entry, the mix is the entries added below)
      if (tracks === 'entries') return;
      const card = cards?.[way.out];
      if (card) into(card, [g0, g1], at - a);
      for (let i = a; i < b; i++) {
        mix[0][at - a + i]! += Math.fround(l[i]! * g0);
        mix[1][at - a + i]! += Math.fround(r[i]! * g1);
      }
    };
    /** What a block needs once: a unit's filters set, its sends' levels read. */
    const ready = (works: readonly Work[], from: number, to: number, blockStart: number) => {
      setWorks(works, blockStart);
      for (const w of works)
        for (const sd of w.unit.sends) {
          levels(sd, from, to, blockStart);
          sd.echo?.to.set(sd.echo.time.at(blockStart / rate), sd.echo.feedback.at(blockStart / rate), blockStart);
        }
    };
    /** A voice's chains over frames [from, to) of the block at `blockStart`. */
    const voiceBlock = (v: Voice, name: string, own: boolean, from: number, to: number, blockStart: number) => {
      for (const ch of v.chains) {
        if (!ch.notes.length && !ch.way.works.some((w) => w.filters.length || w.bands.length || w.compressor)) continue;
        ready(ch.way.works, from, to, blockStart);
        sound(v, ch, from, to, blockStart);
        send(ch.way, ch.dry, own, from, to, blockStart, name);
      }
    };
    /**
     * What meets after the voices (decision 149): the tapes' heads, the resonators and the places, each after all that plays
     * into it. A loop of sound goes through a tape or a resonator's neighbour, so where there is either, a frame at a time:
     * each head read (what was written a frame or more before), each source and place sent on, then each tape written.
     */
    const meet = (from: number, to: number, blockStart: number) => {
      const nodes = (meeting ??= ordered());
      const old = new Set<Place | Body>([...leaving, ...ringing]);
      const all = [...bodies.values(), ...ringing];
      const reels = [...tapes.values()];
      const loud = new Map<Place | Body, number>();
      for (const x of [...heads, ...all]) {
        ready([x.own], from, to, blockStart);
        for (const w of x.ways) ready(w.works, from, to, blockStart);
        const ring = x.own.unit.autos.ring;
        if (ring && 'res' in x) x.res.setRing(ring.at(blockStart / rate));
      }
      for (const p of places.values()) ready(p.way.works, from, to, blockStart);
      const links = readers.couples.map((c) => ({ a: bodies.get(c.a)!, b: bodies.get(c.b)!, k: c.k }));
      const inputs = readers.tapes.map((t) => ({ to: tapes.get(t.name)!.input, from: sumOf(t.source).x }));
      const step = reels.length || all.length ? 1 : to - from;
      /** Does what a source gives wait for nothing in the block (it feeds no place, no mix read by name, no keyed unit): then its ways are sent a block at a time, after. */
      const later = (x: Source) => x.ways.every((w) => !w.place && !w.reads.length && !w.works.some((u) => u.key));
      const held = new Set<Source>([...heads, ...all].filter(later));
      /** A source's frame, once through its own line, on each of its ways. */
      const give = (x: Source, y: number, own: boolean, f: number) => {
        const i = f - blockStart;
        x.x[0][i] = x.x[1][i] = y;
        run([x.own], x.x, i, i + 1);
        for (const w of x.ways) {
          w.x[0][i] = w.x[1][i] = x.x[0][i]!;
          if (!held.has(x)) send(w, w.x, own, f, f + 1, blockStart);
        }
        return Math.abs(x.x[0][i]!);
      };
      for (let f = from; f < to; f += step) {
        const i = f - blockStart;
        for (const t of reels) t.read(f);
        // (a head's two channels as one, at its gains left and right, as a channel merger takes them)
        for (const h of heads) give(h, (h.read[0] + h.read[1]) / 2, true, f);
        // (each feels the other's motion a coupling's delay ago, read before either moves this frame)
        for (const c of links) {
          const [a, b] = [c.a.res.coupled.read(), c.b.res.coupled.read()];
          c.b.ext += c.k * a;
          c.a.ext += c.k * b;
        }
        for (const x of nodes) {
          const own = !old.has(x);
          if (!('res' in x)) {
            send(x.way, x.x, own, f, f + step, blockStart, '', 1);
            if (!own) for (let j = i; j < i + step; j++) loud.set(x, Math.max(loud.get(x) ?? 0, Math.abs(x.x[0][j]!), Math.abs(x.x[1][j]!)));
            x.x[0].fill(0, i, i + step);
            x.x[1].fill(0, i, i + step);
            continue;
          }
          const tunes = own ? tuning.get(x.name) : undefined;
          while (tunes?.length && tunes[0]!.frame <= f) x.res.tune(tunes.shift()!.freq);
          const e = x.excite?.x;
          const y = x.res.step(f, x.ext + (e ? ((e[0][i]! + e[1][i]!) / 2) * DRIVE : 0));
          x.ext = 0;
          const heardAt = give(x, y, own, f);
          if (!own) loud.set(x, Math.max(loud.get(x) ?? 0, heardAt));
        }
        for (const t of inputs)
          for (let j = i; j < i + step; j++) {
            t.to[0][j]! += t.from[0][j]!;
            t.to[1][j]! += t.from[1][j]!;
          }
        for (const t of reels) t.write(f, i);
      }
      for (const x of held) for (const w of x.ways) send(w, w.x, !old.has(x as Body), from, to, blockStart);
      // (what a takeover let go goes once a whole block of it is quiet, with nothing to come: judged where a block is
      // rendered in one call, which a block is however the chunks fall, its last part a call of its own)
      if (!old.size || from !== blockStart || to !== blockStart + BLOCK) return;
      const quiet = (x: Place | Body) => (loud.get(x) ?? 0) < QUIET;
      ringing = ringing.filter((x) => !quiet(x) || !x.res.idle);
      const fed = new Set([
        ...[...voices.values(), ...retired].flatMap((v) => v.chains.filter((c) => c.notes.length).map((c) => c.way.place?.to)),
        ...ringing.flatMap((x) => x.ways.map((w) => w.place?.to)),
        ...[...places.values()].map((p) => p.way.place?.to),
      ]);
      for (const [key, p] of places)
        if (leaving.has(p) && quiet(p) && !fed.has(p)) {
          places.delete(key);
          leaving.delete(p);
        }
      meeting = null;
    };
    for (let from = position; from < end;) {
      const blockStart = Math.floor(from / BLOCK) * BLOCK;
      const to = Math.min(end, blockStart + BLOCK);
      for (const name of order) {
        const v = voices.get(name);
        if (!v) continue;
        voiceBlock(v, name, true, from, to, blockStart);
      }
      // (the voices a takeover retired, after this piece's own: they ring out their notes, and go)
      for (const v of retired) voiceBlock(v, '', false, from, to, blockStart);
      if (places.size || bodies.size || ringing.length || tapes.size) meet(from, to, blockStart);
      for (const { x } of sums.values()) for (const ch of x) ch.fill(0, from - blockStart, to - blockStart);
      // the returns, after every voice: each a stem of its own, added to the mix as a voice's is
      for (const ret of returns.values()) {
        ret.run(from, to, blockStart, wet);
        const stem = spare.has(ret) ? undefined : stemOut.get(ret.name);
        if (spare.has(ret)) for (let i = from - blockStart; i < to - blockStart; i++) loudest.set(ret, Math.max(loudest.get(ret) ?? 0, Math.abs(wet[0][i]!), Math.abs(wet[1][i]!)));
        const card = cards?.[ret.card];
        for (let f = from; f < to; f++) {
          const i = f - blockStart;
          if (card) {
            card[0][f - position]! += wet[0][i]!;
            card[1][f - position]! += wet[1][i]!;
          }
          if (tracks === 'entries') {
            stem![0][f - position] = wet[0][i]!;
            stem![1][f - position] = wet[1][i]!;
          } else if (stem) {
            stem[0][f - position] = wet[0][i]!;
            stem[1][f - position] = wet[1][i]!;
            mix[0][f - position]! += stem[0][f - position]!;
            mix[1][f - position]! += stem[1][f - position]!;
          } else {
            mix[0][f - position]! += Math.fround(wet[0][i]!);
            mix[1][f - position]! += Math.fround(wet[1][i]!);
          }
        }
      }
      // (at a block's end, whatever the chunks: a retired voice with no note left goes; a spare return, quiet for as long as it holds sound, goes)
      if (to === blockStart + BLOCK) {
        if (retired.length) retired = retired.filter((v) => v.chains.some((ch) => ch.notes.length));
        for (const [key, ret] of [...returns]) {
          if (!spare.has(ret)) continue;
          const q = (loudest.get(ret) ?? 0) < QUIET ? (quietFor.get(ret) ?? 0) + BLOCK : 0;
          loudest.delete(ret);
          quietFor.set(ret, q);
          if (q >= ret.memory + BLOCK) {
            returns.delete(key);
            spare.delete(ret);
            quietFor.delete(ret);
          }
        }
      }
      from = to;
    }
    // the entries' stems added in the card's order: the mix
    if (tracks === 'entries')
      for (const s of stems) {
        const [l, r] = stemOut.get(s)!;
        for (let i = 0; i < n; i++) {
          mix[0][i]! += l[i]!;
          mix[1][i]! += r[i]!;
        }
      }
    position = end;
    return { mix, stems: stemOut, ...(cards ? { cards } : {}) };
  };

  // ---- controls (decision 122): a played free() is a cell the host holds, its sets pushed on the automation it feeds ----
  /** Where each live free() goes: its cell, its parameter, its range, and whether that cell is a voice or an instrument's stage. */
  const controls = new Map<
    number,
    { readonly cell: string; readonly param: Moved | Send['key']; readonly lo: number; readonly hi: number; readonly voice: boolean; readonly written: string }
  >();
  {
    // (every free() with its cell, in reading order, as `freeList` counts them)
    const frees: [FreeSpec, string][] = [...result.cells.values()].flatMap((c) => c.frees.map((f): [FreeSpec, string] => [f, c.name]));
    frees.sort(([a], [b]) => a.span.line - b.span.line || a.span.col - b.span.col);
    frees.forEach(([f, name], i) => {
      if (!f.played || f.key !== 'param' || f.param === undefined) return;
      const c = result.cells.get(name)!;
      const k = f.param;
      if (typeof c.params[k] !== 'number') return;
      const filter = FILTERS.find(({ key, q }) => key === k || q === k);
      // (a Q moves only a filter the cell has; a send only where it sends, as sendsOf makes one)
      const band = BANDS.find(({ key, hz, q }) => key === k || hz === k || q === k);
      const has = (x: string) => typeof c.params[x] === 'number' || !!c.paramCells?.[x];
      const ok = filter ? has(filter.key) : band ? has(band.key) : k === 'delay' || k === 'room';
      if (ok) controls.set(i, { cell: name, param: k as Moved | Send['key'], lo: f.lo, hi: f.hi, voice: !!c.voice, written: `${f.value}\u0000${f.lo}\u0000${f.hi}` });
    });
  }
  const sets = new Map<number, { at: number; value: number }>();
  const set = (free: number, value: number, at: number): boolean => {
    const ctl = controls.get(free);
    if (!ctl || !Number.isFinite(value) || !Number.isFinite(at)) return false;
    const target = ctl.voice ? voiceOf(ctl.cell) : stageOf(ctl.cell);
    if (!target) return false;
    const auto = ctl.param === 'delay' || ctl.param === 'room' ? target.sends.find((sd) => sd.key === ctl.param)?.level : target.autos[ctl.param];
    if (!auto) return false;
    const v = Math.min(ctl.hi, Math.max(ctl.lo, value));
    const when = Math.max(at, position / rate);
    const hz = IN_HZ.has(ctl.param);
    if (FOLLOWED.has(auto)) followed(auto, when, { base: v });
    else auto.push({ at: when, value: hz ? Math.max(1, v) : v, kind: 'set' });
    const last = sets.get(free);
    if (!last || when >= last.at) sets.set(free, { at: when, value: v });
    return true;
  };

  // (a takeover carries what the host holds: a free() of the same cell and setting, written as it was (its value and
  // range: written anew, it is the text's again). A cell that goes on as it was carries it in its automation already; a
  // cell built anew is set there from the takeover on)
  if (prior)
    for (const [i, ctl] of controls) {
      const x = prior.held().get(`${ctl.cell}\u0000${ctl.param}`);
      if (!x || x.written !== ctl.written) continue;
      const goesOn = ctl.voice ? claimedVoices.has(ctl.cell) : claimedStages.has(ctl.cell);
      if (goesOn) sets.set(i, { at: x.at, value: x.value });
      else set(i, x.value, position / rate);
    }

  // (built up front: a live player builds nothing while it plays)
  if (options.ready) {
    const has = beside;
    // (counted: two voices alike take two of the other's, as a takeover claims them one for one)
    const count = (keys: readonly string[]) => keys.reduce((m, k) => m.set(k, (m.get(k) ?? 0) + 1), new Map<string, number>());
    const voiceKeys = count(has ? has.voices().map(([n]) => has.voiceKey(n)) : []);
    const stageKeys = count(has ? has.stages().map(([n]) => has.stageKey(n)) : []);
    const goesOn = (keys: Map<string, number>, key: string) => {
      const n = keys.get(key) ?? 0;
      if (n) keys.set(key, n - 1);
      return n > 0;
    };
    // (each voice heard, and the modulators it plays through, five deep, as `fmOf` reads them)
    const voicesHeard = new Set<string>();
    for (const name of [...heard, ...result.outputs.flatMap((o) => (o.ring !== undefined && heard.has(o.voice) ? [o.ring] : []))]) {
      voicesHeard.add(name);
      for (let m = result.cells.get(name)?.params.fm, depth = 0; typeof m === 'string' && depth <= 5 && result.cells.get(m)?.voice; m = result.cells.get(m)?.params.fm, depth++)
        voicesHeard.add(m);
    }
    for (const name of voicesHeard) if (!goesOn(voiceKeys, soundKey(result, name, shifts))) voiceOf(name);
    for (const name of new Set(result.outputs.filter((o) => heard.has(o.voice)).flatMap((o) => o.through)))
      if (result.cells.has(name) && !goesOn(stageKeys, stageKey(result, name))) stageOf(name);
  }

  // ---- knobs (decision 123): a template's parameter, a cell of one number, moved where it multiplies a moving parameter ----
  /** Each knob's written number, and where it multiplies: the cell (a voice or a stage) and the parameter, its range's bottom. */
  const knobWritten = new Map<string, number>();
  const knobUses = new Map<string, { readonly target: string; readonly voice: boolean; readonly key: Moved | Send['key'] | 'level' | 'slots' }[]>();
  const used = (cell: string, use: NonNullable<ReturnType<typeof knobUses.get>>[number]) => {
    knobWritten.set(cell, knobNumber(result, cell)!);
    knobUses.set(cell, [...(knobUses.get(cell) ?? []), use]);
  };
  /** Each moving parameter a knob multiplies: its range's bottom and its factors, by `target\0key`. */
  const knobbed = new Map<string, Knobbed>();
  for (const c of result.cells.values())
    for (const [k, pc] of Object.entries(c.paramCells ?? {})) {
      if (!LIVE_KNOBS.has(k)) continue;
      const how = howRead(k, pc.range);
      const held = pc.factors.filter((f) => asWritten(result, f, how) !== null);
      for (const f of new Set(held.flatMap((x) => knobsIn(result, x)))) {
        used(f, { target: c.name, voice: !!c.voice, key: k as Moved | Send['key'] });
        // (a knob written 0 multiplies a note's track laid with it at 1, `unit`, from 0: so it stays live, #1096)
        const unit = held.some((x) => asWritten(result, x, how) === 0 && knobsIn(result, x).length > 0);
        knobbed.set(`${c.name}\u0000${k}`, { lo: pc.range?.[0] ?? 0, how, factors: held, unit });
      }
    }
  // (a level's, decision 156: a voice's in a mix, an instrument's in another; one written 0 plays nothing to turn up)
  for (const o of result.outputs)
    for (const f of new Set((o.dials ?? []).flat())) if (knobNumber(result, f) && !o.fixed?.includes(f)) used(f, { target: o.voice, voice: true, key: 'level' });
  // (an envelope's times, decision 156: read again for each note that starts after the turn)
  for (const c of result.cells.values())
    for (const s of knobbedSlots(result, c.name)) for (const f of new Set(s.factors.flatMap((x) => knobsIn(result, x)))) used(f, { target: c.name, voice: false, key: 'slots' });
  /** The tracks laid on each knobbed parameter, by time (the one in force and those after it: older ones are dropped). */
  const laidTracks = new Map<string, { readonly track: ParamTrack; readonly at: number; dur: number; readonly by: number; readonly open?: Open }[]>();
  /**
   * What a parameter's knobs multiply its track by at a time: each one's value then (turned, or as written) over the
   * number the track was laid with: the one written, or 1 for a knob written 0 (its track's `unit`).
   */
  const ratioOf = (kb: Knobbed, t: number) =>
    kb.factors.reduce((r, f) => {
      const w = asWritten(result, f, kb.how)!;
      const value = heldWith(result, f, (k) => turnedAt(k, t), kb.how)!;
      const laid = kb.unit && w === 0 ? 1 : w;
      return value === laid ? r : (r * value) / laid;
    }, 1);
  /** What a knob holds at a time: its last turn by then, or its number. */
  const turnedAt = (knob: string, t: number): number =>
    turned.get(knob)?.reduce<number | undefined>((v, x) => (x.at <= t + 1e-9 ? x.value : v), undefined) ?? knobNumber(result, knob)!;
  /** An envelope's slots as its knobs hold them at a time, as the notes' own are read (`envelopeAt`). */
  const slotsAt = (cell: string, t: number): Partial<Note['env']> =>
    Object.fromEntries(
      knobbedSlots(result, cell).map(({ slot, range, factors }) => {
        const v = Math.max(
          0,
          laidAt(
            range,
            factors.map((f) => heldWith(result, f, (k) => turnedAt(k, t), { share: !!range })!),
          ),
        );
        return [slot, slot === 'sustain' ? Math.min(1, v) : v];
      }),
    );
  /** The envelopes whose times knobs move, and each parameter such a one shapes, by `target\0key`. */
  const timedCells = new Set([...result.cells.keys()].filter((n) => knobbedSlots(result, n).length));
  const timedBy = new Map(
    timedCells.size
      ? [...result.cells.values()].flatMap((c) =>
          Object.entries(c.paramCells ?? {}).flatMap(([k, pc]): [string, string][] => pc.factors.filter((f) => timedCells.has(f)).map((f) => [`${c.name}\u0000${k}`, f])),
        )
      : [],
  );
  /** The envelope a note opens with, where knobs move its times: its product's, or its voice's own. */
  const envelopeOf = (e: Played, o: Output | undefined): string | undefined => {
    const cell = e.env && (o?.envelope ? o.envelopeCell : result.cells.get(e.voice)?.env);
    return cell && timedCells.has(cell) ? cell : undefined;
  };
  /** A track with its envelope's times as they stand at a note's start, where a knob has moved them. */
  const timed = (k: string, track: ParamTrack, at: number): ParamTrack => {
    const cell = track.kind === 'env' && turned.size ? timedBy.get(k) : undefined;
    return cell === undefined ? track : ({ ...track, ...slotsAt(cell, at) } as ParamTrack);
  };
  const scaledBy = (given: ParamTrack, kb: Knobbed, r: number): ParamTrack => {
    const lo = kb.lo;
    const track = kb.unit ? (given.unit ?? given) : given;
    if (kb.unit && !given.unit) return given;
    return r === 1
      ? track
      : track.kind === 'points'
        ? { kind: 'points', points: track.points.map((x) => ({ ...x, value: lo + (x.value - lo) * r })) }
        : { ...track, peak: lo + (track.peak - lo) * r };
  };
  /** A track at so many times its values: a cutoff that follows its note. */
  const followedBy = (track: ParamTrack, by: number): ParamTrack =>
    by === 1
      ? track
      : track.kind === 'points'
        ? { ...track, points: track.points.map((x) => ({ ...x, value: x.value * by })) }
        : { ...track, from: track.from * by, peak: track.peak * by };
  /** A note's track laid on a parameter, a knob turned on it applied (and kept, for a turn while it rings); `by`, how far its note moves it (`lpkey=`). */
  function scheduled(target: string, auto: Auto, key: Moved | Send['key'], track: ParamTrack, at: number, dur: number, open?: Open, by = 1): void {
    const k = `${target}\u0000${key}`;
    const kb = knobbed.get(k);
    if (!kb && !timedBy.has(k)) return schedule(auto, key, followedBy(track, by), at, dur);
    const list = (laidTracks.get(k) ?? []).filter((x) => x.at + x.dur >= position / rate - 1 || x.at >= at);
    const laid = { track, at, dur, by, ...(open ? { open } : {}) };
    list.push(laid);
    // (a key held: its length is its own once it is let go, for a turn after)
    open?.closers.push((d) => void (laid.dur = d));
    list.sort((a, b) => a.at - b.at);
    laidTracks.set(k, list);
    schedule(auto, key, placedAt(k, laid), at, dur);
    if (!kb) return;
    // (a turn made before this note was laid that falls inside it reaches it there, as it would have reached it ringing:
    // laid in chunks or whole, the note hears it alike, #1088)
    const inside = [...new Set(kb.factors.flatMap((f) => (turned.get(f) ?? []).map((x) => x.at)))].filter((t) => t > at).sort((a, b) => a - b);
    for (const t of inside) relayFrom(auto, key, kb, { track, at, dur, by }, t);
  }
  /** A note's track as the knobs stand at its start, and as far as its note moves it. */
  const placedAt = (k: string, x: { readonly track: ParamTrack; readonly at: number; readonly by: number }): ParamTrack => {
    const kb = knobbed.get(k);
    return followedBy(timed(k, kb ? scaledBy(x.track, kb, ratioOf(kb, x.at)) : x.track, x.at), x.by);
  };
  /** The rest of a note's points track laid again from a turn at `when`, at the knobs then. */
  function relayFrom(
    auto: Auto,
    key: Moved | Send['key'],
    kb: Knobbed,
    note: { readonly track: ParamTrack; readonly at: number; readonly dur: number; readonly by: number },
    when: number,
  ): void {
    if (note.track.kind !== 'points') return;
    const cut = (t: ParamTrack): ParamTrack =>
      t.kind !== 'points' ? t : { kind: 'points', points: [{ at: when, value: valueAt(t.points, when) }, ...t.points.filter((x) => x.at > when)] };
    const track: ParamTrack = { ...cut(note.track), ...(note.track.unit ? { unit: cut(note.track.unit) } : {}) };
    schedule(auto, key, followedBy(scaledBy(track, kb, ratioOf(kb, when)), note.by), when, Math.max(0, note.at + note.dur - when));
  }
  /** A points track's value at a time: held, or along a ramp to the next point. */
  const valueAt = (points: readonly { at: number; value: number; ramp?: boolean }[], t: number): number => {
    let i = 0;
    while (i + 1 < points.length && points[i + 1]!.at <= t) i++;
    const a = points[i]!;
    const b = points[i + 1];
    if (!b?.ramp || t <= a.at) return a.value;
    return a.value + ((b.value - a.value) * (t - a.at)) / Math.max(1e-9, b.at - a.at);
  };
  // (a takeover carries a knob turned (#1088) as it carries a held set: the same cell, its number written as it was
  // (the `from` line's argument, or its default: written anew, it is the text's again), held from the takeover on. Its
  // notes ringing are the voice's that goes on, or one retired, as they were; the notes laid from here are scaled by it)
  // A knob of a copy renamed (`&bass` → `&low`, its cell `low_cutoff`) is carried by what it moves: the knob whose
  // parameters are those of the voices and stages that go on from the ones the turned knob moved, its number written as
  // it was (#1092)
  /** A knob's parameters, each by the voice or stage it is on and the key: in this renderer's names, or the prior's. */
  const usesOf = (cell: string, names: (n: string) => string) =>
    (knobUses.get(cell) ?? [])
      .map((u) => `${names(u.target)}\u0000${u.key}`)
      .sort()
      .join('\u0001');
  if (prior) {
    const carried = new Set<string>();
    const turns = [...prior.turned()];
    for (const [cell, x] of turns) if (knobWritten.get(cell) === x.written) (turned.set(cell, [{ at: position / rate, value: x.value }]), carried.add(cell));
    for (const [cell, x] of turns) {
      if (carried.has(cell) || knobWritten.has(cell)) continue;
      const to = [...knobWritten].find(([c, w]) => w === x.written && !turned.has(c) && usesOf(c, (n) => renamed.get(n) ?? n) === x.uses);
      if (to) turned.set(to[0], [{ at: position / rate, value: x.value }]);
    }
  }

  // (a level's knob carried to a way made before the turns were known)
  for (const [cell, xs] of turned) {
    const d = dials.get(`${cell}\u0000${knobWritten.get(cell)}`);
    if (d && !d.turned) turnDial(d, xs[0]!.value / knobWritten.get(cell)!, xs[0]!.at, true);
  }

  /** Lay a knob's parameters again from a turn at `when`: the note in force there, if its track is points, and each after it. */
  const relay = (uses: NonNullable<ReturnType<typeof knobUses.get>>, when: number) => {
    for (const u of uses) {
      if (u.key === 'level') continue;
      // (an envelope's times: each note to come that it shapes, itself and its parameters)
      if (u.key === 'slots') {
        retimed(u.target, when);
        continue;
      }
      const { key } = u;
      const k = `${u.target}\u0000${key}`;
      const kb = knobbed.get(k)!;
      const t = u.voice ? voiceOf(u.target) : stageOf(u.target);
      const auto = !t ? undefined : key === 'delay' || key === 'room' ? t.sends.find((sd) => sd.key === key)?.level : t.autos[key];
      const list = laidTracks.get(k);
      if (!auto || !list?.length) continue;
      const inForce = [...list].reverse().find((x) => x.at <= when);
      // (each laid again as the note it is: a key's cuts are its own)
      const as = (x: { readonly open?: Open }, lay: () => void) => {
        Auto.by = x.open ?? null;
        try {
          lay();
        } finally {
          Auto.by = null;
        }
      };
      if (inForce) as(inForce, () => relayFrom(auto, key, kb, inForce, when));
      for (const x of list) if (x.at > when) as(x, () => schedule(auto, key, placedAt(k, x), x.at, x.dur));
    }
  };
  /** The notes to come after `when` that an envelope shapes laid again, and each parameter it moves for them. */
  const retimed = (cell: string, when: number) => {
    for (const v of voices.values()) for (const ch of v.chains) ch.notes = ch.notes.map((n) => (n.envCell === cell && n.at >= when && !n.press ? inTime(n) : n));
    for (const [k, list] of laidTracks) {
      const [target, key] = k.split('\u0000') as [string, Moved | Send['key']];
      const t = result.cells.get(target)?.voice ? voiceOf(target) : stageOf(target);
      const auto = !t ? undefined : key === 'delay' || key === 'room' ? t.sends.find((sd) => sd.key === key)?.level : t.autos[key];
      if (auto) for (const x of list) if (x.at >= when && !x.open && timedBy.get(k) === cell) schedule(auto, key, placedAt(k, x), x.at, x.dur);
    }
  };
  /** A note whose envelope's knobs stand elsewhere than where it was laid. */
  const inTime = (n: Note): Note => {
    const env = { ...n.env, ...slotsAt(n.envCell!, n.at) };
    return { ...n, env, end: n.gateEnd + env.release * 4 + 0.05 };
  };
  const knob = (cell: string, value: number, at: number): boolean => {
    const uses = knobUses.get(cell);
    if (!uses || !Number.isFinite(value) || !Number.isFinite(at)) return false;
    const when = Math.max(at, position / rate);
    const turns = [...(turned.get(cell) ?? []).filter((x) => x.at !== when), { at: when, value }].sort((a, b) => a.at - b.at);
    turned.set(cell, turns);
    // (this turn and each made before it for a later time, in order: turns are ordered by when they hold, not by when made)
    for (const x of turns) if (x.at >= when) relay(uses, x.at);
    const w = knobWritten.get(cell)!;
    // (from the start: as if it were written so)
    if (uses.some((u) => u.key === 'level')) turnDial(dialOf(cell), value / w, when, when === 0);
    return true;
  };

  /** The keys held, by id. */
  const keys = new Map<string, Open>();
  const release = (id: string, at: number): boolean => {
    const open = keys.get(id);
    if (!open || !Number.isFinite(at)) return false;
    keys.delete(id);
    const d = Math.max(0, Math.max(at, position / rate) - open.at);
    for (const close of open.closers) close(d);
    return true;
  };
  const press = (id: string, note: Played) => {
    if (keys.has(id)) release(id, note.at);
    const open: Open = { id, at: note.at, closers: [] };
    keys.set(id, open);
    add([note], note.held ? open : undefined, true);
  };
  // (a takeover carries the keys held on the voices that go on; those on a voice that changed are let go there)
  if (prior) {
    const now = position / rate;
    for (const [id, open] of prior.keys()) {
      if (open.voice && [...voices.values()].includes(open.voice)) keys.set(id, open);
      else for (const close of open.closers) close(Math.max(0, now - open.at));
    }
  }

  let spent = false;
  const live = (what: string) => {
    if (spent) throw new Error(`this renderer was taken over: ${what} the one that took it over`);
  };
  const renderer: Renderer = {
    sampleRate: rate,
    stems,
    live: [...controls.keys()],
    set: (free, value, at) => {
      live('set');
      return set(free, value, at);
    },
    held: () => new Map([...sets].map(([i, x]) => [i, x.value])),
    knobs: [...knobWritten.keys()],
    knob: (cell, value, at) => {
      live('turn a knob on');
      return knob(cell, value, at);
    },
    turned: () => new Map([...turned].map(([c, xs]) => [c, xs[xs.length - 1]!.value])),
    press: (id, note) => {
      live('press a key on');
      press(id, note);
    },
    release: (id, at) => {
      live('let a key go on');
      return release(id, at);
    },
    get pressed() {
      return [...keys.keys()];
    },
    hush: (at) => {
      live('pause');
      if (!Number.isFinite(at)) return;
      const t = Math.max(at, position / rate);
      for (const v of [...voices.values(), ...retired])
        for (const ch of v.chains)
          ch.notes = ch.notes.map((n) => (!n.press && n.gateEnd > t ? { ...n, gateEnd: Math.max(n.at, t), end: Math.max(n.at, t) + n.env.release * 4 + 0.05 } : n));
    },
    get soundTapes() {
      return [...tapes.keys()];
    },
    scrub: (tape, delays, at) => {
      live('lay a hand on');
      const t = tapes.get(tape);
      if (!t || !Number.isFinite(at)) return false;
      t.scrub(Math.max(position, Math.ceil(at * rate - 1e-6)), delays);
      return true;
    },
    get bodies() {
      return new Map([...bodies].map(([n, x]) => [n, x.res.exciters]));
    },
    touch: (body, h, at) => {
      live('lay a hand on');
      const res = bodies.get(body)?.res;
      if (!res || !Number.isFinite(at)) return false;
      const frame = Math.max(position, Math.ceil(at * rate - 1e-6));
      if (h.kind === 'damp') res.damp(frame, h.on);
      else if (h.kind === 'bow') res.bow(frame, h.amount === null || !Number.isFinite(h.amount) ? null : h.amount);
      else {
        if (!Number.isInteger(h.exciter) || h.exciter < 0 || h.exciter >= res.exciters || !Number.isFinite(h.x)) return false;
        res.strike(frame, h.exciter, h.x);
        options.onOnset?.({ frame, end: frame, voice: body, freq: res.pitchOf(h.exciter), level: 1, pressed: true });
      }
      return true;
    },
    speed: (speeds) => {
      live('move the tapes of');
      for (const t of speeds) tapes.get(t.tape)?.speed(t.points);
    },
    tapMixes: (names) => {
      if (tracks !== 'voices') throw new RangeError("a mix cell is tapped where the stems are voices ('voices')");
      const taken = names.filter((m) => !!result.cells.get(m)?.mix && !result.cells.get(m)!.sink);
      for (const m of tapped) if (!taken.includes(m)) stems.splice(stems.indexOf(TAP + m), 1);
      for (const m of taken) if (!tapped.has(m)) stems.push(TAP + m);
      tapped.clear();
      for (const m of taken) tapped.add(m);
      return taken;
    },
    move: (motions) => {
      live('move the rings of');
      for (const { cell, param, points } of motions) {
        if (param === 'tune') {
          if (!bodies.has(cell)) continue;
          const list = tuning.get(cell) ?? [];
          for (const p of points) {
            const frame = Math.round(p.at * rate);
            // (a point at or before one already given replaces those after it: windows may meet at their ends)
            while (list.length && list[list.length - 1]!.frame >= frame) list.pop();
            list.push({ frame, freq: p.value });
          }
          tuning.set(cell, list);
          continue;
        }
        const u = param === 'level' ? null : bodies.has(cell) ? voices.get(cell) : stageOf(cell);
        const auto = param === 'level' ? swells.get(cell) : param === 'delay' || param === 'room' ? u?.sends.find((sd) => sd.key === param)?.level : u?.autos[param as Moved];
        if (!auto || !points.length) continue;
        if (param === 'level') {
          auto.cancel(points[0]!.at);
          for (const p of points) auto.push({ at: p.at, value: p.value, kind: p.ramp ? 'lin' : 'target', tau: 0.004 });
        } else scheduled(cell, auto, param as Moved, { kind: 'points', points: [...points] }, points[0]!.at, points[points.length - 1]!.at - points[0]!.at);
      }
    },
    get position() {
      return position;
    },
    diagnostics,
    add: (events) => {
      live('add to');
      add(events);
    },
    render: (frames) => {
      live('render');
      return render(frames);
    },
  };
  STATE.set(renderer, {
    result,
    rate,
    tracks,
    spent: () => spent,
    spend: () => {
      spent = true;
    },
    position: () => position,
    voices: () => [...voices],
    voiceKey: (name) => soundKey(result, name, shifts),
    retired: () => retired,
    stages: () => [...stages],
    stageKey: (name) => stageKey(result, name),
    returns: () => [...returns],
    returnSig: (r) => returnSig.get(r) ?? '',
    spare: (r) => spare.has(r),
    places: () => places,
    sums: () => sums,
    bodies: () => [...bodies.values()],
    ringing: () => ringing,
    heads: () => heads,
    tapes: () => [...tapes.values()],
    tapped: () => [...tapped],
    dials: () => dials,
    sendLevels: () => [...sendLevels],
    sendRead: () => [...sendRead],
    keys: () => [...keys],
    held: () => {
      const out = new Map<string, { at: number; value: number; written: string }>();
      for (const [i, x] of sets) {
        const ctl = controls.get(i);
        if (ctl) out.set(`${ctl.cell}\u0000${ctl.param}`, { ...x, written: ctl.written });
      }
      return out;
    },
    turned: () => new Map([...turned].map(([c, xs]) => [c, { value: xs[xs.length - 1]!.value, written: knobWritten.get(c)!, uses: usesOf(c, (n) => n) }])),
  });
  return renderer;
}

/** A renderer's state, for the one that takes it over (#1079): module-private, so a host can't reach into it. */
interface Internal {
  readonly result: CompileResult;
  readonly rate: number;
  readonly tracks: Tracks;
  spent(): boolean;
  spend(): void;
  position(): number;
  voices(): [string, Voice][];
  voiceKey(name: string): string;
  retired(): Voice[];
  stages(): [string, Unit][];
  stageKey(name: string): string;
  returns(): [string, Return][];
  returnSig(r: Return): string;
  places(): ReadonlyMap<string, Place>;
  sums(): ReadonlyMap<string, Sum>;
  bodies(): readonly Body[];
  /** The resonators a takeover let go, ringing out. */
  ringing(): readonly Body[];
  heads(): readonly Head[];
  tapes(): SoundTape[];
  /** The mix cells tapped (#1165), which a takeover goes on tapping. */
  tapped(): string[];
  /** Its levels' knobs, by their cell and the number written. */
  dials(): ReadonlyMap<string, Dial>;
  spare(r: Return): boolean;
  sendLevels(): [Send, Float64Array][];
  sendRead(): [Send, number][];
  /** The keys held (decision 129), by id. */
  keys(): [string, Open][];
  /** What was set, by cell and parameter. */
  held(): Map<string, { at: number; value: number; written: string }>;
  /** Each knob's last turn, by its cell, with the number written for it and what it moves (`usesOf`, in its own names). */
  turned(): Map<string, { value: number; written: number; uses: string }>;
}
const STATE = new WeakMap<Renderer, Internal>();

/** Quieter than this (about −180 dB), a return a takeover left holds nothing worth hearing. */
const QUIET = 1e-9;

/**
 * What a voice sounds like, with no name in it (#1079): everything it is built from (its parameters, what moves them and
 * over which range, its pitch, and its waveform where its braid is one), its FM
 * modulator by what that sounds like. Two voices with one key are built alike, so a takeover goes on with the one it has.
 */
function soundKey(result: CompileResult, name: string, shifts: Shifts, depth = 0, tuned = true): string {
  const c = result.cells.get(name);
  if (!c) return '';
  const params: Record<string, number | string> = { ...c.params };
  if (typeof params.fm === 'string') params.fm = depth < 6 ? `&(${soundKey(result, params.fm, shifts, depth + 1)})` : '';
  const moves = Object.fromEntries(Object.entries(c.paramCells ?? {}).map(([k, m]) => [k, [m.range ?? null, (m as { to?: string }).to ?? null]]));
  const other = soundOf(c.params.s) !== null || inputOf(c.params.s) !== null;
  const src = c.params.s !== undefined && !other ? DOUGH_SOURCES[String(c.params.s)] : null;
  const braid = c.params.s === undefined || (!other && !src);
  return JSON.stringify([!!c.voice, params, moves, tuned ? c.freq : null, braid ? Array.from(waveform(result, name, shifts)) : null]);
}

/** The part of a recording a note plays (frames): its voice's, where begin= and end= move, as they stand at its start. */
function partOf({ sound, from, to }: NonNullable<Voice['sound']>, params: Played['params']): { from: number; to: number } {
  const n = sound.channels[0]!.length;
  const at = (k: 'begin' | 'end') => {
    const t = params?.[k];
    const v = t?.kind === 'points' ? t.points[0]?.value : t?.from;
    return v === undefined || Number.isNaN(v) ? null : Math.min(1, Math.max(0, v)) * n;
  };
  const [a, b] = [at('begin'), at('end')];
  return { from: a === null ? from : Math.floor(a), to: b === null ? to : Math.ceil(b) };
}

/** What a resonator is built from: what it sounds like as a voice, and its exciters (its braid, each with its own). */
function resonatorKey(result: CompileResult, name: string, shifts: Shifts): string {
  // (not its tuning: a resonator carried over at another is retuned in place)
  return JSON.stringify([soundKey(result, name, shifts, 0, false), result.cells.get(name)?.exciters ?? null]);
}

/** What an instrument's stage is built from, with no name in it: its parameters and what moves them. */
function stageKey(result: CompileResult, name: string): string {
  const c = result.cells.get(name);
  if (!c) return '';
  return JSON.stringify([c.params, Object.fromEntries(Object.entries(c.paramCells ?? {}).map(([k, m]) => [k, m.range ?? null]))]);
}

export { knobNumber } from './series';

/**
 * The notes under way at `at` (#1140): each begun before it and ending after it, struck there for the rest of its length,
 * as a drone is struck where play starts. Its envelope opens again at `at`; its pitch, level and moving parameters start
 * from what they hold there and go on as written; its `code` stays its onset, so what is drawn for it is drawn as it was.
 * A live player's seek adds them to the renderer that takes over, with the piece's notes from `at` on.
 */
export function struckAt(events: readonly Played[], at: number): Played[] {
  const out: Played[] = [];
  for (const e of events) {
    const end = e.at + e.dur;
    if (!(e.at < at && end > at)) continue;
    const c0 = pointAt(
      e.bends.map((b) => ({ at: b.at, value: b.cents, ...(b.ramp ? { ramp: true } : {}) })),
      at,
      e.at,
      0,
    );
    const l0 = pointAt(
      e.levels.map((l) => ({ at: l.at, value: l.level, ...(l.ramp ? { ramp: true } : {}) })),
      at,
      e.at,
      1,
    );
    const params = (ps: Played['params']) => ps && Object.fromEntries(Object.entries(ps).map(([k, t]) => [k, t.kind === 'points' ? fromPoints(t, at) : t]));
    out.push({
      ...e,
      at,
      dur: end - at,
      code: e.code ?? e.at,
      // (the pitch it has there is the one it is struck at, its bends after it measured from there)
      freq: e.freq * Math.pow(2, c0 / 1200),
      bends: e.bends.filter((b) => b.at > at).map((b) => ({ ...b, cents: b.cents - c0 })),
      levels: [{ at, level: l0 }, ...e.levels.filter((l) => l.at > at)],
      ...(e.params ? { params: params(e.params) } : {}),
      ...(e.through ? { through: e.through.map((x) => (x.params ? { ...x, params: params(x.params)! } : x)) } : {}),
      ...(e.ring?.params ? { ring: { ...e.ring, params: params(e.ring.params)! } } : {}),
      ...(e.legato
        ? {
            legato: {
              ...e.legato,
              notes: e.legato.notes.filter((n) => n.at + n.dur > at).map((n) => (n.at < at ? { ...n, at, dur: n.at + n.dur - at } : n)),
            },
          }
        : {}),
    });
  }
  return out;
}

/** A track of points from `at` on: what it holds there, then its points after it. */
function fromPoints<T extends Extract<ParamTrack, { kind: 'points' }>>(t: T, at: number): T {
  const v = pointAt(t.points, at, t.points[0]?.at ?? at, t.points[0]?.value ?? 0);
  return { ...t, points: [{ at, value: v }, ...t.points.filter((x) => x.at > at)], ...(t.unit?.kind === 'points' ? { unit: fromPoints(t.unit, at) } : {}) };
}

/** What points hold at `t`: the last at or before it, or a ramp to the next under way there; `start` from `since`. */
function pointAt(points: readonly { readonly at: number; readonly value: number; readonly ramp?: boolean }[], t: number, since: number, start: number): number {
  let a = { at: since, value: start };
  for (const x of points) {
    if (x.at <= t) {
      a = x;
      continue;
    }
    return x.ramp && x.at > a.at ? a.value + ((x.value - a.value) * (t - a.at)) / (x.at - a.at) : a.value;
  }
  return a.value;
}

/** A render's loudness: the RMS of its channels and its peak, in dB below full scale, and how many samples reached it. */
export function loudness(channels: readonly Float32Array[]): { rms: number; peak: number; clipped: number } {
  let sum = 0;
  let top = 0;
  let clipped = 0;
  let n = 0;
  for (const d of channels)
    for (let i = 0; i < d.length; i++) {
      const v = Math.abs(d[i]!);
      sum += v * v;
      if (v > top) top = v;
      if (v >= 0.999) clipped++;
      n++;
    }
  const db = (x: number) => (x > 0 ? 20 * Math.log10(x) : -Infinity);
  return { rms: db(Math.sqrt(sum / Math.max(1, n))), peak: db(top), clipped };
}
