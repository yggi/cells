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
 * (`resonator.ts`) and the sound tapes (`tape.ts`). A head's processors are left out (decision 116), and a diagnostic
 * names them.
 */
import { DOUGH_SOURCES } from './dough-params';
import { Biquad } from './biquad';
import type { FreeSpec } from './ast';
import { inputOf, soundOf, type Sound } from './sounds';
import type { LiveInput } from './inputs';
import { filterModel, LIVE_KNOBS } from './attributes';
import { cellId } from './ids';
import { grainKeyOf, grainOffset, noise, NOISE_SECONDS } from './noise';
import { DEFAULT_FREQ, noteFrequency, type AudioTape, type CompileResult, type MixLevels, type Output, type ResolvedCell, type Shifts } from './program';
import { HELD, liveGains, outputSounds, returnGains, type Played } from './realize';
import { flows, type Flow } from './flows';
import { COUPLING, DRIVE, isBody, Resonator } from './resonator';
import { SoundTape, STRIP_REACH } from './tape';
import type { BodyTuning, TapeSpeed } from './schedule';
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
   * A renderer this one takes over from, at its position (#1079): its voices, instruments, returns and buses whose sound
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
   * Resonators' fundamentals moved by cells (`bodyTunings`, a window's `tunings`), at seconds of the render: each body
   * retuned in place from the frame of each point (decision 130; the owner, 2026-12-16: "retune it in place").
   */
  tune(tunings: readonly BodyTuning[]): void;
  /**
   * The mix cells to tap (#1165), by name, where the stems are voices: each a stem `mix:<name>`, its sum (each voice, read
   * head and resonator it plays, at its level there, through the instruments in it), from the notes laid from now on. A
   * name that is no mix cell of the piece is left out; the list replaces the one before. Returns the names taken.
   */
  tapMixes(names: readonly string[]): string[];
}

/** A filter's parameters, which move per note on the voice's filter. */
const FILTER = ['lpf', 'lpq', 'hpf', 'hpq', 'bpf', 'bpq'] as const;
/** A moving parameter a knob multiplies: its range's bottom, its factors, and whether a knob written 0 is one (its notes' `unit`). */
interface Knobbed {
  readonly lo: number;
  readonly factors: readonly string[];
  readonly unit: boolean;
}
type FilterKey = (typeof FILTER)[number];
/** A resonator's moving parameters (#1185): how long it rings, set at a block; its mallet, read at each strike. */
const RES = ['ring', 'hard'] as const;
type ResKey = (typeof RES)[number];
/** What moves on a voice or a stage's automation: its filters' parameters, and a resonator's own. */
type Moved = FilterKey | ResKey;
/**
 * A cell's filters, in the order its sound goes through them (decision 074, superdough's): each its cutoff's key, its
 * Q's, its Web Audio type, and where it sits when it has no cutoff written but moves (a low-pass from 2 kHz …).
 */
const FILTERS = [
  { key: 'lpf', q: 'lpq', type: 'lowpass', from: 2000 },
  { key: 'hpf', q: 'hpq', type: 'highpass', from: 200 },
  { key: 'bpf', q: 'bpq', type: 'bandpass', from: 1000 },
] as const;
type Filter = (typeof FILTERS)[number]['key'];
const QOF: Readonly<Record<Filter, 'lpq' | 'hpq' | 'bpq'>> = { lpf: 'lpq', hpf: 'hpq', bpf: 'bpq' };
/** A ladder's drive where `drive=` gives none: superdough's (decision 074 §5). */
const LADDER_DRIVE = 0.69;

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
    private readonly initial: number,
    readonly own = initial,
  ) {
    this.start = initial;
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
        const v0 = e ? e.value : this.initial;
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
   * A key let go (decision 129): what its note `me`, laid from `from` with its end open (HELD on), laid there, laid where its
   * true length `d` puts it; where another note's laying cut it since (`since`, its cuts), as that cut would have: what
   * falls before the cut kept, a ramp across it ending there. `min` is the shortest its envelope holds (attack and
   * decay); a points track (`min` null) loses what it laid past its end.
   */
  close(me: unknown, since: number, from: number, d: number, min: number | null): void {
    const cut = Math.min(Infinity, ...this.cuts.slice(since).flatMap((c) => (c.by !== me && c.at > from ? [c.at] : [])));
    const end = from + d;
    if (min === null) {
      this.events = this.events.filter((e) => !(e.at > end && e.at < cut));
    } else {
      const open = from + HELD;
      let i = -1;
      this.events.forEach((e, k) => {
        if (e.kind === 'set' && Math.abs(e.at - open) < 1e-6) i = k;
      });
      if (i < 0) return;
      const next = this.events[i + 1];
      const far = [this.events[i]!, ...(next && (next.kind === 'lin' || next.kind === 'exp') && next.at > open ? [next] : [])];
      const by = open - (from + Math.max(d, min));
      this.events = this.events.filter((e) => !far.includes(e));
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
      const before = this.j < 0 && next.kind !== 'set' ? this.initial : this.segment(next.at);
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
 * Its cutoff and resonance are read once a block, as a filter's coefficients are (superdough reads them once a quantum).
 */
class Ladder {
  private cutoff = 0;
  private k = 0;
  private makeup = 1;
  private readonly drive: number;
  private readonly p = [new Float64Array(7), new Float64Array(7)];
  constructor(drive: number) {
    this.drive = Math.min(2000, Math.max(0.1, Math.exp(drive)));
  }
  /** Let through, its cutoff not set (decision 143, #1252): as if the voice had no low-pass. */
  private through = false;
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
const SHARED_ECHO = { time: 0.375, feedback: 0.35 } as const;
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
  /** Its return's stem. */
  readonly name: string;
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
  private readonly line: [Float64Array, Float64Array];
  private readonly whole: number;
  private readonly frac: number;
  private n = 0;
  constructor(
    /** Its return's stem: `echo`, the shared one, or `echo:<voice>`. */
    readonly name: string,
    time: number,
    private readonly feedback: number,
    rate: number,
  ) {
    const d = Math.max(QUANTUM, time * rate);
    this.whole = Math.floor(d);
    this.frac = d - this.whole;
    const size = this.whole + 2;
    this.line = [new Float64Array(size), new Float64Array(size)];
    this.memory = size;
  }
  readonly memory: number;
  /** Frames [from, to) of the block starting at `blockStart`: what it gives back, written to `out`, its input cleared. */
  run(from: number, to: number, blockStart: number, out: [Float64Array, Float64Array]): void {
    const size = this.whole + 2;
    for (let f = from; f < to; f++) {
      const i = f - blockStart;
      const a = (this.n - this.whole + size * 2) % size;
      const b = (a - 1 + size) % size;
      for (const ch of [0, 1] as const) {
        const z = this.line[ch];
        const y = z[a]! * (1 - this.frac) + z[b]! * this.frac;
        z[this.n] = this.input[ch][i]! + this.feedback * y;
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
  private readonly sides: [Network, Network];
  private readonly pre: [Float64Array, Float64Array];
  private n = 0;
  constructor(
    readonly name: string,
    rate: number,
  ) {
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
    // its own impulse's energy, measured once, then the scale that gives the convolver's (its tail past 30 τ is below 10⁻²⁶)
    let energy = 0;
    const frames = Math.ceil(30 * tau * rate);
    for (let f = 0; f < frames; f++) {
      const y = this.step(f === 0 ? 1 : 0);
      energy += y * y;
    }
    for (const l of this.lines) l.fill(0);
    this.at.fill(0);
    this.scale = Math.sqrt(wet / energy);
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
 * A wave shaper's curve, applied as Web Audio's WaveShaperNode applies one (the spec's): the input from −1 to 1 laid
 * across the curve's points and read between the two it falls between; past either end, that end's point.
 */
class Shaper {
  constructor(private readonly curve: Float32Array) {}
  run(x: number): number {
    const c = this.curve;
    const v = ((c.length - 1) / 2) * (x + 1);
    if (!(v > 0)) return c[0]!;
    if (v >= c.length - 1) return c[c.length - 1]!;
    const k = Math.floor(v);
    const f = v - k;
    return (1 - f) * c[k]! + f * c[k + 1]!;
  }
}

/**
 * `distort=`: Tone's Distortion, as Cell studio's voices play it (`voice/voice.ts` @ 420e9d6), its curve Tone's
 * (`setMap`, 1024 points): (3 + k) · x · 20° / (π + k · |x|), k = 100 · amount, and 0 within .001 of silence. Tone
 * oversamples it twice there; here it is read at the render's rate, which moves its loudness by less than its aliasing.
 */
function distortion(amount: number): Shaper {
  const k = amount * 100;
  const deg = Math.PI / 180;
  const curve = new Float32Array(1024);
  for (let i = 0; i < curve.length; i++) {
    const x = (i / (curve.length - 1)) * 2 - 1;
    curve[i] = Math.abs(x) < 0.001 ? 0 : ((3 + k) * x * 20 * deg) / (Math.PI + k * Math.abs(x));
  }
  return new Shaper(curve);
}

/** `crush=`: fewer bits, as Cell studio's voices play it: each sample rounded to 2^(bits − 1) levels a side, a curve of 4096 points. */
function crusher(bits: number): Shaper {
  const levels = Math.pow(2, Math.round(bits) - 1);
  const curve = new Float32Array(4096);
  for (let i = 0; i < curve.length; i++) curve[i] = Math.round(((i / (curve.length - 1)) * 2 - 1) * levels) / levels;
  return new Shaper(curve);
}

/** A cell's grit, in the order its sound goes through it (`keep` the parameters it plays itself): fewer bits, then distortion, as Cell studio's chain has them. */
function gritOf(params: Readonly<Record<string, number | string>>, keep: (k: string) => boolean): Shaper[] {
  const out: Shaper[] = [];
  const crush = params.crush;
  if (keep('crush') && typeof crush === 'number' && crush >= 1 && crush < 16) out.push(crusher(crush));
  const distort = params.distort;
  if (keep('distort') && typeof distort === 'number' && distort > 0) out.push(distortion(distort));
  return out;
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

export const COMPRESSOR_DEFAULTS: Omit<CompressorSettings, 'threshold'> = { ratio: 12, knee: 30, attack: 0.003, release: 0.25 };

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
  private readonly attack: number;
  private readonly release: number;
  /**
   * Its make-up gain, dB: Web Audio's (the DynamicsCompressorNode's, superdough's), the curve's cut at full scale
   * given back to the power .6, `(1 / curve(1))^0.6`; 0 where full scale is under the knee, and the voice is as it was.
   */
  readonly makeup: number;
  constructor(
    private readonly s: CompressorSettings,
    rate: number,
  ) {
    this.attack = s.attack > 0 ? Math.exp(-1 / (s.attack * rate)) : 0;
    this.release = s.release > 0 ? Math.exp(-1 / (s.release * rate)) : 0;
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
    const g = this.curve(this.level > 1e-9 ? 20 * Math.log10(this.level) : -180) + this.makeup;
    return g === 0 ? 1 : Math.pow(10, g / 20);
  }
}

/** A cell's compressor, from its parameters, or none: `compressor=` its threshold turns it on. */
function compressorOf(params: Readonly<Record<string, number | string>>, keep: (k: string) => boolean): CompressorSettings | null {
  const n = (k: string, d: number) => (keep(k) && typeof params[k] === 'number' ? (params[k] as number) : d);
  if (!keep('compressor') || typeof params.compressor !== 'number') return null;
  return {
    threshold: params.compressor,
    ratio: Math.min(20, Math.max(1, n('compressorRatio', COMPRESSOR_DEFAULTS.ratio))),
    knee: Math.min(40, Math.max(0, n('compressorKnee', COMPRESSOR_DEFAULTS.knee))),
    attack: Math.min(1, Math.max(0, n('compressorAttack', COMPRESSOR_DEFAULTS.attack))),
    release: Math.min(1, Math.max(0, n('compressorRelease', COMPRESSOR_DEFAULTS.release))),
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
}

/** A cell's filters, from its parameters (`keep` the ones it plays itself): which it has, and their parameters' tracks. */
function filtersOf(
  c: { readonly params: Readonly<Record<string, number | string>>; readonly paramCells?: Readonly<Record<string, { readonly range: readonly [number, number] | null }>> },
  keep: (k: string) => boolean,
) {
  const moves = c.paramCells ?? {};
  const start = (k: string, d: number) => (!keep(k) ? d : typeof c.params[k] === 'number' ? (c.params[k] as number) : (moves[k]?.range?.[0] ?? d));
  const autos: Partial<Record<Moved, Auto>> = {};
  const has = Object.fromEntries(FILTERS.map(({ key }) => [key, keep(key) && (typeof c.params[key] === 'number' || !!moves[key])])) as Record<Filter, boolean>;
  for (const { key, q, from } of FILTERS)
    if (has[key]) {
      // (where a line moving it rests, its own: the cutoff not set, the filter let through, and the Q's default)
      autos[key] = new Auto(start(key, from), NaN);
      autos[q] = new Auto(start(q, 1), 1);
    }
  // (its model: 24db two stages; a ladder its low-pass, driven by drive=, its high- and band-pass biquads)
  const model = keep('ftype') ? filterModel(c.params.ftype) : '12db';
  const drive = keep('drive') && typeof c.params.drive === 'number' ? c.params.drive : LADDER_DRIVE;
  return { has, autos, stages: model === '24db' ? 2 : 1, ladder: model === 'ladder' && has.lpf ? drive : null };
}

/** The stem a chain goes to: its key's first part. */
const stemKey = (ch: { readonly key: string }) => ch.key.split('\u0000')[0]!;
/** A mix cell's tap's stem (#1165): `mix:` and its name; its chains and buses sound in it alone. */
const TAP = 'mix:';

interface Voice {
  readonly name: string;
  readonly seed: number;
  readonly wave: Wave | null;
  /** A blend of two built-in waves (`s=tri..square * &x`, #411): each note plays the share it starts on. */
  readonly blend: { readonly from: Builtin; readonly to: Builtin } | null;
  readonly noise: Float32Array | null;
  /** A recording it plays (`s=sound(…)`, decision 115), the part `begin=` to `end=` (frames), at `root` Hz as recorded. */
  readonly sound: { readonly sound: Sound; readonly from: number; readonly to: number; readonly root: number } | null;
  /** The live input it plays (`s=input(…)`, decision 118), by name: read at the frame heard, whatever the note's pitch. */
  readonly input: string | null;
  /** Its grit (`crush=`, `distort=`), on its notes' sum, before its filters. */
  readonly grit: readonly Shaper[];
  /** Its compressor's settings (`compressor=`, #1055), after its own filters; each chain runs one of its own. */
  readonly compressor: CompressorSettings | null;
  /** Which filters it has; their parameters move for all its chains alike. */
  readonly has: Readonly<Record<Filter, boolean>>;
  /** How many biquads each of its filters is: 1, or 2 under `ftype=24db` (decision 074). */
  readonly stages: number;
  /** Under `ftype=ladder`, its low-pass is a ladder at this drive (decision 074 §5); null otherwise. */
  readonly ladder: number | null;
  readonly autos: Partial<Record<Moved, Auto>>;
  /** Its sends to an echo (`delay=`) and the reverb (`room=`), after its filters, each at the level it moves to. */
  readonly sends: readonly Send[];
  /** Its sound on its way to each stem: one chain, or one for each entry of the card it is heard through. */
  readonly chains: Chain[];
}

/**
 * An instrument's filters (decision 067): a module after its voices, in series after each voice's own. Its parameters
 * move for every voice through it alike, each note through it scheduling them, as a voice's do for its notes; a stage
 * on each voice's chain is the stage on their sum, since a filter is linear, and keeps a voice's stem its own.
 */
interface Stage {
  readonly name: string;
  readonly has: Readonly<Record<Filter, boolean>>;
  /** How many biquads each of its filters is: 1, or 2 under `ftype=24db` (decision 074). */
  readonly stages: number;
  /** Under `ftype=ladder`, its low-pass is a ladder at this drive (decision 074 §5); null otherwise. */
  readonly ladder: number | null;
  readonly autos: Partial<Record<Moved, Auto>>;
  /** Its sends, for its voices' sum: each voice through it sends, as a filter of the sum is one on each (#452). */
  readonly sends: readonly Send[];
  /** Its grit, on its voices' sum (decision 067): not linear, so its voices' chains meet in a bus first. */
  readonly grit: readonly Shaper[];
}

/**
 * Where the voices through an instrument with grit meet (decision 067, #452): their chains up to it summed, at the level
 * they leave their voices, then its grit, its filters, the filters of the instruments around it, and the sends of each;
 * one a stem (an entry's, or by voice the instrument's own, which then holds what its voices play through it).
 */
interface Bus {
  readonly key: string;
  /** The stem it goes to: '' (the instrument's own) or an entry's key. */
  readonly stem: string;
  /** Its instrument, then those around it, each with its filters for this bus. */
  readonly stages: readonly { readonly stage: Stage; readonly filters: Partial<Record<Filter, (Biquad | Ladder)[]>> }[];
  readonly input: [Float64Array, Float64Array];
}

/** A voice's notes going to one stem, through filters of their own (so a stem by entry is filtered as the mix is). */
interface Chain {
  /** The stem it goes to: '' (the voice's own), or an entry's key; then the instruments it goes through. */
  readonly key: string;
  readonly filters: Partial<Record<Filter, (Biquad | Ladder)[]>>;
  /** Its voice's compressor, its state this chain's, after the voice's filters and before the instruments' stages. */
  readonly compressor: Compressor | null;
  /** The instruments' stages after its own filters, the innermost first, each with its filters for this chain. */
  readonly stages: readonly { readonly stage: Stage; readonly filters: Partial<Record<Filter, (Biquad | Ladder)[]>> }[];
  /** Its notes sounding or to come, in order of their start. */
  notes: Note[];
  /** Its sound before its filters, this block. */
  readonly dry: [Float64Array, Float64Array];
  /** The bus it plays into, where an instrument it goes through has grit: its stages are those inside that one. */
  readonly bus: Bus | null;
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
  /** Its gain on each channel: where it is panned, times the share of it that goes to its chain's stem. */
  readonly left: number;
  readonly right: number;
  /** Where it is panned (−1 to 1), and the share of it that goes to its chain's stem on each side: a stereo recording's. */
  readonly pan: number;
  readonly share: readonly [number, number];
  readonly env: { readonly attack: number; readonly decay: number; readonly sustain: number; readonly release: number };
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
  /** A noise note: where in the noise it starts (frames). */
  readonly grain: number;
  /** Its modulator (`fm=`), swinging its frequency, and the modulator's own, each started with the note; none without. */
  readonly fm: Mod | null;
  phase: number;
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
  const freq = key === 'lpf' || key === 'hpf' || key === 'bpf';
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
function heardVoices(result: CompileResult, muted: ReadonlySet<string>): Set<string> {
  const off = (name: string) => muted.has(cellId(name));
  return new Set(
    result.outputs
      .filter((o) => !o.silent && outputSounds(result, o, muted))
      .flatMap((o) => (o.kit ? [o.voice, ...[...(result.cells.get(o.voice)?.children.keys() ?? [])].filter((m) => !off(m))] : [o.voice])),
  );
}

/**
 * How a piece's resonators are wired (stage R3, #494), as Cell studio's wiring makes them (yggi/cell-studio
 * src/audio/wiring.ts @ 55e03c8): each resonator's level per channel, of every output that strikes it and every mix it
 * rings in alone; the pairs coupled (`couple=`, at `coupling=`); the voices whose sound drives one (`excite=`, at their
 * gain in the mix that drives it). A link is made only while its ends, and every cell on the flows it carries, are on.
 */
export interface ResonatorWiring {
  readonly bodies: readonly string[];
  readonly levels: ReadonlyMap<string, readonly [number, number]>;
  /** Each resonator's outputs and mixes it rings in, for its shares of a card's entries. */
  readonly parts: ReadonlyMap<string, Output['parts']>;
  readonly couples: readonly { readonly a: string; readonly b: string; readonly k: number }[];
  /** By the voice that drives: the resonators it drives, each at its gain. */
  readonly excites: ReadonlyMap<string, readonly { readonly to: string; readonly gain: number }[]>;
  /** The sound tapes threaded (those on: an off tape records nothing and its heads give nothing). */
  readonly tapes: readonly AudioTape[];
  /** By the voice (a resonator too) that records: the tapes it records onto, each at its gain in the mix written. */
  readonly records: ReadonlyMap<string, readonly { readonly tape: string; readonly gain: number }[]>;
  /** Read heads back to the card: each at its gains, left and right, and through which mixes and cards (its shares). */
  readonly returns: readonly { readonly head: string; readonly tape: string; readonly gains: readonly [number, number]; readonly parts: Output['parts'] }[];
  /** Read heads that drive a resonator, from a mix it is excited by: each at its gain there. */
  readonly heads: readonly { readonly head: string; readonly tape: string; readonly to: string; readonly gain: number }[];
  /** Each resonator's and read head's level at the mix cells it goes through (its outputs' and its own), for their taps (#1165). */
  readonly mixes: ReadonlyMap<string, ReadonlyMap<string, readonly [number, number]>>;
}

/** A resonator's gains from its level, left and right: their mean, panned by their balance, as a mono sound is. */
function panned([l, r]: readonly [number, number]): readonly [number, number] {
  const pan = l + r > 0 ? Math.min(1, Math.max(-1, (r - l) / (l + r))) : 0;
  const x = ((pan + 1) / 2) * (Math.PI / 2);
  return [((l + r) / 2) * Math.cos(x), ((l + r) / 2) * Math.sin(x)];
}

/** Levels at mix cells added up, by mix cell. */
function addMixes(into: Map<string, Map<string, readonly [number, number]>>, name: string, levels: MixLevels | undefined): void {
  if (!levels?.length) return;
  const by = into.get(name) ?? into.set(name, new Map()).get(name)!;
  for (const m of levels) {
    const g = by.get(m.mix) ?? [0, 0];
    by.set(m.mix, [g[0] + m.gains[0], g[1] + m.gains[1]]);
  }
}

/** How the resonators and sound tapes are wired, with what `muted` turns off: what the renderer sounds them by, and what S1 hears a tape by (`sameness.ts`). */
export function resonatorWiring(result: CompileResult, muted: ReadonlySet<string>): ResonatorWiring {
  const off = (name: string) => muted.has(cellId(name));
  const bodies = [...result.cells.values()].filter((c) => isBody(c)).map((c) => c.name);
  const levels = new Map<string, readonly [number, number]>();
  const parts = new Map<string, Output['parts']>();
  const mixes = new Map<string, Map<string, readonly [number, number]>>();
  const none = { tapes: [], records: new Map(), returns: [], heads: [], mixes };
  if (!bodies.length && !result.tapes.length) return { bodies, levels, parts, couples: [], excites: new Map(), ...none };
  const fl = flows(result);
  const on = (fs: readonly Flow[]) => fs.every((f) => !off(f.from) && !off(f.to));
  const into = (name: string, kind: Flow['kind']) => (fl.to.get(name) ?? []).filter((f) => f.kind === kind);
  const couples: { a: string; b: string; k: number }[] = [];
  const excites = new Map<string, { to: string; gain: number }[]>();
  for (const name of bodies) {
    const c = result.cells.get(name)!;
    let l = 0;
    let r = 0;
    const mine: Output['parts'][number][] = [];
    for (const o of off(name) ? [] : result.outputs) {
      if (o.silent || !outputSounds(result, o, muted)) continue;
      const kit = o.kit ? result.cells.get(o.voice) : undefined;
      if (o.voice === name || (kit && kit.children.has(name))) {
        const g = liveGains(o, muted);
        ((l += g[0]), (r += g[1]));
        mine.push(...o.parts);
        addMixes(mixes, name, o.mixes);
      }
    }
    for (const x of off(name) ? [] : result.resonances)
      if (x.cell === name) {
        const g = returnGains(x, muted);
        ((l += g[0]), (r += g[1]));
        if (!x.through.some((t) => off(t))) mine.push(...x.parts);
        addMixes(mixes, name, x.mixes);
      }
    levels.set(name, [l, r]);
    parts.set(name, mine);
    if (off(name)) continue;
    // (coupled once, from the line that says so)
    for (const f of fl.from.get(name) ?? [])
      if (f.kind === 'couple' && !f.back && isBody(result.cells.get(f.to))) {
        const back = fl.from.get(f.to)?.find((g) => g.kind === 'couple' && g.back && g.to === name);
        if (back && on([f, back])) couples.push({ a: name, b: f.to, k: typeof c.params.coupling === 'number' ? Math.min(0.2, Math.max(0, c.params.coupling)) : COUPLING });
      }
    // (a mix's voices drive it, not itself, nor another resonator)
    for (const e of into(name, 'excite'))
      for (const m of into(e.from, 'mix')) {
        const v = result.cells.get(m.from);
        if (!v?.voice || m.from === name || isBody(v) || !on([m, e])) continue;
        const list = excites.get(m.from) ?? excites.set(m.from, []).get(m.from)!;
        list.push({ to: name, gain: m.gain ?? 1 });
      }
  }
  // sound tapes: threaded where on; what a mix's voices record onto one; its heads back to the card; its heads driving a resonator
  const tapes = result.tapes.filter((t) => !off(t.name));
  const threaded = new Set(tapes.map((t) => t.name));
  const headOf = (name: string) => {
    const play = result.cells.get(name)?.params.play;
    return typeof play === 'string' && threaded.has(play) ? fl.from.get(play)?.find((f) => f.kind === 'play' && f.to === name) : undefined;
  };
  const records = new Map<string, { tape: string; gain: number }[]>();
  for (const t of tapes) {
    const w = into(t.name, 'write').find((f) => f.from === t.source);
    if (w)
      for (const m of into(t.source, 'mix'))
        if (result.cells.get(m.from)?.voice && on([m, w])) (records.get(m.from) ?? records.set(m.from, []).get(m.from)!).push({ tape: t.name, gain: m.gain ?? 1 });
  }
  const returns: { head: string; tape: string; gains: readonly [number, number]; parts: Output['parts'] }[] = [];
  for (const r of result.returns) {
    const p = headOf(r.head);
    const gains = returnGains(r, muted);
    if (p && p.from === r.tape && !off(r.head) && on([p]) && (gains[0] !== 0 || gains[1] !== 0)) {
      returns.push({ head: r.head, tape: r.tape, gains, parts: r.through.some(off) ? [] : r.parts });
      addMixes(mixes, r.head, r.mixes);
    }
  }
  const heads: { head: string; tape: string; to: string; gain: number }[] = [];
  for (const name of bodies) {
    if (off(name)) continue;
    for (const e of into(name, 'excite'))
      for (const m of into(e.from, 'mix')) {
        const p = headOf(m.from);
        if (p && !off(m.from) && on([m, e, p])) heads.push({ head: m.from, tape: p.from, to: name, gain: m.gain ?? 1 });
      }
  }
  return { bodies, levels, parts, couples, excites, tapes, records, returns, heads, mixes };
}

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
  const wired = resonatorWiring(result, muted);
  // the sound card's master: postgain= on the (first) sound card, linear, at the card's scale, and the piece's trim (#1215);
  // below 0 it inverts what the card plays
  const card = [...result.cells.values()].find((c) => c.sink);
  // (where a noise note starts in its noise is keyed on the seed its voice writes, else on its place among the noise voices, not on
  // its name: a text renamed or respelled starts every noise where it did, and an edit that adds a noise voice leaves the others',
  // #481, #932; S1 hears a noise by its colour and level, not its samples, decision 070)
  const grainKey = grainKeyOf(result);
  const master = (typeof card?.params.postgain === 'number' ? card.params.postgain : 1) * CARD_SCALE * (result.trim ?? 1);
  const diagnostics: RenderDiagnostic[] = [];
  const said = new Set<string>();
  const say = (voice: string, param: string, message: string) => {
    const key = `${voice}\u0000${param}`;
    if (said.has(key)) return;
    said.add(key);
    diagnostics.push({ voice, param, message });
  };
  for (const t of wired.tapes)
    for (const h of t.heads)
      for (const k of Object.keys(h.processors)) say(h.head, k, `&${h.head}'s ${k}= colours a head's read, which a render doesn't sound yet: read without it`);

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
    // (not what it takes from an instrument: that instrument's stage plays it, after the voice's own)
    const { has, autos, stages, ladder } = filtersOf(c, (k) => !c.inherited?.[k]);
    let sends = sendsOf(name, c, (k) => !c.inherited?.[k]);
    if (isBody(c)) {
      // (a resonator, #1185: its ring and mallet move as its filters do; and since it sounds between its notes, each moving
      // parameter stands where its knobs hold it until a note lays its own, not at its range's bottom)
      for (const k of RES) if (c.paramCells?.[k] && !c.inherited?.[k]) autos[k] = new Auto(k === 'ring' ? 4 : 0.5);
      for (const k of Object.keys(autos) as Moved[]) {
        const at = standing(c, k);
        if (at !== undefined) autos[k] = new Auto(k === 'lpf' || k === 'hpf' || k === 'bpf' ? Math.max(1, at) : at, autos[k]!.own);
      }
      sends = sends.map((sd) => {
        const at = standing(c, sd.key);
        return at === undefined ? sd : { ...sd, level: new Auto(at, sd.level.own) };
      });
    }
    const v: Voice = {
      name,
      seed: c.seed,
      wave,
      blend,
      noise: isNoise ? noise(src, rate) : null,
      sound: recording,
      input: live !== null && options.inputs ? live : null,
      grit: gritOf(c.params, (k) => !c.inherited?.[k]),
      compressor: compressorOf(c.params, (k) => !c.inherited?.[k]),
      has,
      autos,
      stages,
      ladder,
      sends,
      chains: [],
    };
    voices.set(name, v);
    options.onBuild?.(name);
    return v;
  };

  /** Where a cell's moving parameter stands when every factor is a knob, at the numbers written: undefined otherwise. */
  const standing = (c: ResolvedCell, k: string): number | undefined => {
    const pc = c.paramCells?.[k];
    if (!pc || c.inherited?.[k] || !pc.factors.length) return undefined;
    let product = 1;
    for (const f of pc.factors) {
      const w = knobNumber(result, f);
      if (w === null) return undefined;
      product *= w;
    }
    return pc.range ? pc.range[0] + (pc.range[1] - pc.range[0]) * product : product;
  };

  /**
   * A note's modulator chain: the modulator `of` names (fm=), at `carrier` Hz times its ratio=, swung by its own, five deep
   * at most; a modulator's wave its own (a noise one's, as an oscillator given none, a sine). `index`: the carrier's
   * moving index= over the note, the first modulator's only, as Cell studio schedules it.
   */
  const fmOf = (of: string, carrier: number, depth: number, index: ParamTrack | undefined, at: number, dur: number, open?: Open): Mod | null => {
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
      opened(open, m, index, () => schedule(m, 'index', index, at, dur));
    }
    return { wave: mv?.wave ?? builtinWave('sine'), freq, index: fixed, moving, inner: fmOf(name, freq, depth + 1, undefined, at, dur), phase: 0 };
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
  const echoOf = (name: string, time: number, feedback: number) => returnOf(name, () => new Echo(name, time, feedback, rate), `${time}|${feedback}`);

  /**
   * A cell's sends (`keep` the parameters it plays itself): to its own echo where it gives delaytime=, else to the shared
   * one where it sends (delay=, fixed or moving); to the reverb where it gives room=, fixed or moving.
   */
  const sendsOf = (
    name: string,
    c: { readonly params: Readonly<Record<string, number | string>>; readonly paramCells?: Readonly<Record<string, { readonly range: readonly [number, number] | null }>> },
    keep: (k: string) => boolean,
  ): Send[] => {
    const out: Send[] = [];
    const start = (k: 'delay' | 'room') => (keep(k) && typeof c.params[k] === 'number' ? (c.params[k] as number) : keep(k) ? c.paramCells?.[k]?.range?.[0] : undefined);
    const own = typeof c.params.delaytime === 'number' && keep('delaytime');
    if (own || ((typeof c.params.delay === 'number' || !!c.paramCells?.delay) && keep('delay'))) {
      const feedback = typeof c.params.delayfeedback === 'number' && keep('delayfeedback') ? c.params.delayfeedback : SHARED_ECHO.feedback;
      const to = own ? echoOf(`echo:${name}`, c.params.delaytime as number, feedback) : echoOf('echo', SHARED_ECHO.time, SHARED_ECHO.feedback);
      out.push({ key: 'delay', to, level: new Auto(start('delay') ?? (own ? OWN_ECHO_SEND : 0), own ? OWN_ECHO_SEND : 0) });
    }
    if ((typeof c.params.room === 'number' || !!c.paramCells?.room) && keep('room'))
      out.push({ key: 'room', to: returnOf('reverb', () => new Reverb('reverb', rate)), level: new Auto(start('room') ?? 0, 0) });
    return out;
  };

  const stages = new Map<string, Stage>();
  /** An instrument's stage, made when a note first plays through it: its filters (decision 067). */
  const stageOf = (name: string): Stage | null => {
    const known = stages.get(name);
    if (known) return known;
    const c = result.cells.get(name);
    if (!c) return null;
    const st: Stage = { name, ...filtersOf(c, () => true), sends: sendsOf(name, c, () => true), grit: gritOf(c.params, () => true) };
    stages.set(name, st);
    options.onBuild?.(name);
    return st;
  };
  const biquads = (has: { readonly has: Voice['has']; readonly stages: number; readonly ladder: number | null }): Chain['filters'] => ({
    ...Object.fromEntries(
      FILTERS.filter(({ key }) => has.has[key]).map(({ key, type }) => [
        key,
        key === 'lpf' && has.ladder !== null ? [new Ladder(has.ladder)] : Array.from({ length: has.stages }, () => new Biquad(type)),
      ]),
    ),
  });

  /** A voice's chain to a stem through its instruments' stages, made when a note first goes there. */
  /** The buses, in the order they are first played into. */
  const buses = new Map<string, Bus>();
  const busOf = (stem: string, through: readonly Stage[]): Bus => {
    const key = [stem, ...through.map((st) => st.name)].join('\u0000');
    let b = buses.get(key);
    // (a bus of that name through instruments since made again, after a takeover: it rings out under another key)
    if (b && (b.stages.length !== through.length || b.stages.some((x, i) => x.stage !== through[i]))) {
      buses.delete(key);
      buses.set(`${key}\u0000spare${buses.size}`, b);
      b = undefined;
    }
    if (!b) {
      b = { key, stem, stages: through.map((stage) => ({ stage, filters: biquads(stage) })), input: [new Float64Array(BLOCK), new Float64Array(BLOCK)] };
      buses.set(key, b);
      if (tracks === 'voices' && !stem.startsWith(TAP) && !stems.includes(through[0]!.name)) stems.push(through[0]!.name);
    }
    return b;
  };
  const chainOf = (v: Voice, stem: string, through: readonly Stage[]): Chain => {
    const key = [stem, ...through.map((st) => st.name)].join('\u0000');
    // (by its instruments themselves, not their names alone: after a takeover one may be made again under its name)
    const gritty0 = through.findIndex((st) => st.grit.length > 0 || st.ladder !== null);
    const inside0 = gritty0 < 0 ? through : through.slice(0, gritty0);
    let ch = v.chains.find(
      (x) =>
        x.key === key &&
        x.stages.length === inside0.length &&
        x.stages.every((y, i) => y.stage === inside0[i]) &&
        (gritty0 < 0 ? !x.bus : !!x.bus && x.bus.stages.length === through.length - gritty0 && x.bus.stages.every((y, i) => y.stage === through[gritty0 + i])),
    );
    if (!ch) {
      // (up to the first instrument with grit its own; from there on, a bus its voices share)
      const gritty = through.findIndex((st) => st.grit.length > 0 || st.ladder !== null);
      const inside = gritty < 0 ? through : through.slice(0, gritty);
      ch = {
        key,
        filters: biquads(v),
        compressor: v.compressor ? new Compressor(v.compressor, rate) : null,
        stages: inside.map((stage) => ({ stage, filters: biquads(stage) })),
        notes: [],
        dry: [new Float64Array(BLOCK), new Float64Array(BLOCK)],
        bus: gritty < 0 ? null : busOf(stem, through.slice(gritty)),
      };
      // (chains in the order of their stems, so a voice's chains are summed alike however its notes came)
      v.chains.push(ch);
      v.chains.sort((a, b) => (entryOrder.get(stemKey(a)) ?? -1) - (entryOrder.get(stemKey(b)) ?? -1) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    }
    return ch;
  };

  // the card's entries, by key (card, channel, place), in the card's order, each with its stem's name
  const sinks = [...result.cells.values()].filter((c) => c.sink).map((c) => c.name);
  const entries = new Map<string, { sink: string; channel: number; index: number; label: string }>();
  for (const o of result.outputs)
    if (heard.has(o.voice) || o.kit) for (const p of o.parts) if (p.entry) entries.set(`${p.sink}|${p.entry.channel}|${p.entry.index}`, { sink: p.sink, ...p.entry });
  const entryKeys = [...entries.keys()].sort((a, b) => {
    const x = entries.get(a)!;
    const y = entries.get(b)!;
    return sinks.indexOf(x.sink) - sinks.indexOf(y.sink) || x.channel - y.channel || x.index - y.index;
  });
  const entryOrder = new Map(entryKeys.map((k, i) => [k, i]));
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
  /** A note's share of each entry it is heard through, per channel (`'entries'`); null where it names no output. */
  const sharesOf = (e: Played): { key: string; left: number; right: number }[] | null => {
    const o = e.output ? outputsById.get(e.output) : undefined;
    return o ? sharesOfParts(o.parts) : null;
  };
  /** How a sound reaching the card through `parts` shares itself among the card's entries, per channel. */
  const sharesOfParts = (parts: Output['parts']): { key: string; left: number; right: number }[] => {
    const by = new Map<string, [number, number]>();
    for (const p of parts) {
      if (!p.entry || muted.has(cellId(p.mix)) || muted.has(cellId(p.sink))) continue;
      const key = `${p.sink}|${p.entry.channel}|${p.entry.index}`;
      const g = by.get(key) ?? [0, 0];
      g[0] += p.gains[0];
      g[1] += p.gains[1];
      by.set(key, g);
    }
    const total = [...by.values()].reduce((t, g) => [t[0] + g[0], t[1] + g[1]], [0, 0]);
    return [...by].map(([key, g]) => ({ key, left: total[0] ? g[0] / total[0] : 0, right: total[1] ? g[1] / total[1] : 0 }));
  };
  const UNROUTED = 'unrouted';

  // ---- resonators (stage R3, #494): built once, each struck, driven and coupled a frame at a time ----
  /** Does a resonator reach the card: a stem of its own where the stems are voices. */
  const ringing = (name: string) => {
    const g = wired.levels.get(name);
    return !!g && (g[0] !== 0 || g[1] !== 0);
  };
  /** Its resonators, by name, each with what it is built from: a takeover goes on with one built alike. */
  const resonators = new Map<string, BuiltResonator>();
  /** What drives each resonator over the block (excite=). */
  const driven = new Map<string, Float64Array>();
  /** Each resonator's tunings to come (`tune`): the frame it takes each from, in order. */
  const tuning = new Map<string, { frame: number; freq: number }[]>();
  /** Resonators a takeover let go: they ring out into the mix alone, at the gains they had, and go once quiet. */
  let retiredRes: RetiredResonator[] = [];
  /** A resonator's gains: its level the mean of its channels', its place their balance, panned as a mono sound is. */
  const resGains = new Map(wired.bodies.map((name) => [name, panned(wired.levels.get(name)!)] as const));
  /** Each resonator's way out (#1185): its voice's filters and sends, and its instruments'. */
  const resFx = new Map<string, ResFx>();
  const fxOf = (name: string): ResFx | null => {
    const v = voiceOf(name);
    if (!v) return null;
    const through = [...new Set(result.outputs.filter((o) => o.voice === name).flatMap((o) => o.through))]
      .map((x) => stageOf(x))
      .filter((st): st is Stage => !!st && (FILTERS.some(({ key }) => st.has[key]) || st.sends.length > 0 || st.grit.length > 0));
    const sig = JSON.stringify([v.has, v.stages, v.ladder, !!v.compressor, through.map((st) => [st.name, st.has, st.stages, st.ladder, st.grit.length])]);
    const was = prior?.resFx(name);
    if (was && was.sig === sig) return { ...was, voice: v, stages: was.stages.map((x, i) => ({ ...x, stage: through[i]! })) };
    return {
      voice: v,
      filters: biquads(v),
      compressor: v.compressor ? new Compressor(v.compressor, rate) : null,
      stages: through.map((stage) => ({ stage, grit: gritOf(result.cells.get(stage.name)!.params, () => true), filters: biquads(stage) })),
      sig,
    };
  };

  // ---- sound tapes (stage R3, #1059): built once, written and read a frame at a time ----
  /** Its sound tapes, by name: a takeover goes on with one built alike (what is on it stays). */
  const tapes = new Map<string, SoundTape>();
  /** By the voice that records: the tapes it records onto, each at its gain. */
  const recordsOf = new Map<string, { tape: SoundTape; gain: number }[]>();

  /** The mix cells tapped (`tapMixes`, #1165): a note laid from then on sounds in each it goes through, at its level there. */
  const tapped = new Set<string>((options.from ? (STATE.get(options.from)?.tapped() ?? []) : []).filter((m) => !!result.cells.get(m)?.mix && !result.cells.get(m)!.sink));
  const stems =
    tracks === 'voices'
      ? [...[...result.cells.values()].filter((c) => c.voice && (heard.has(c.name) || ringing(c.name))).map((c) => c.name), ...new Set(wired.returns.map((r) => r.head))]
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
    const taken = new Set<Stage>();
    // (likewise: its own name's first, then one renamed)
    const through = [...new Set(result.outputs.flatMap((o) => o.through))].filter((name) => result.cells.has(name)).map((name) => ({ name, key: stageKey(result, name) }));
    const take = (name: string, from: string, st: Stage) => {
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
    for (const [k, b] of prior.buses()) buses.set(k, b);
    for (const [k, x] of prior.sendLevels()) sendLevels.set(k, x);
    for (const [k, x] of prior.sendRead()) sendRead.set(k, x);
    // (the rest from the renderer built ahead, if any: their sends rebound to this one's returns, by name and make)
    if (ahead) {
      ahead.spend();
      const rebind = (sends: readonly Send[]) => sends.map((sd) => ({ ...sd, to: returnOf(sd.to.name, () => sd.to, ahead.returnSig(sd.to)) }));
      for (const [name, st] of ahead.stages())
        if (!stages.has(name)) {
          const own: Stage = { ...st, sends: rebind(st.sends) };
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
    // (each its own name's, where built alike; else the one built ahead; else made now)
    const was = prior?.resonators() ?? [];
    const made = ahead?.resonators() ?? [];
    for (const name of wired.bodies) {
      const key = resonatorKey(result, name, shifts);
      const got =
        was.find(([n, x]) => n === name && x.key === key)?.[1] ??
        made.find(([n, x]) => n === name && x.key === key)?.[1] ??
        (options.onBuild?.(name), { res: new Resonator(result.cells.get(name)!, rate), key });
      // (one carried over at another tuning is retuned in place, where the new piece takes over: a set on its free())
      const c = result.cells.get(name)!;
      got.res.tune(c.freq > 0 ? c.freq : 440);
      resonators.set(name, got);
      driven.set(name, new Float64Array(BLOCK));
      const fx = fxOf(name);
      if (fx) resFx.set(name, fx);
      // (its mallet as it stands at each strike: read there, so a strike is struck with the note's own)
      const hard = fx?.voice.autos.hard;
      got.res.hardAt = hard ? (frame) => hard.at(frame / rate) : null;
    }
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
    const pink = wired.tapes.some((t) => t.hiss > 0) ? noise('pink', rate) : new Float32Array(1);
    for (const t of wired.tapes) {
      const key = JSON.stringify(t);
      const got =
        tapesWere.find((x) => x.name === t.name && x.key === key) ??
        tapesMade.find((x) => x.name === t.name && x.key === key) ??
        (options.onBuild?.(t.name), new SoundTape(t, rate, BLOCK, pink, stripOf(t)));
      tapes.set(t.name, got);
    }
    for (const [voice, list] of wired.records)
      recordsOf.set(
        voice,
        list.map((r) => ({ tape: tapes.get(r.tape)!, gain: r.gain })),
      );
    const kept = new Set(resonators.values());
    if (prior) {
      const gone = was.filter(([, x]) => !kept.has(x));
      // (a hand on one that changed is let go where the new piece takes over: decision 138 item 6)
      for (const [, x] of gone) {
        x.res.damp(position, false);
        x.res.bow(position, null);
      }
      retiredRes = [...prior.retiredRes(), ...gone.map(([n, x]) => ({ res: x.res, gains: prior.resGains(n) ?? ([0, 0] as const), fx: prior.resFx(n) ?? null }))];
    }
  }

  /** A key's note laid on a parameter's points, its end open: closed where it is let go (`Auto.close`). */
  const opened = (open: Open | undefined, auto: Auto, track: ParamTrack | null, lay: () => void) => {
    if (!open) return lay();
    const since = auto.cuts.length;
    Auto.by = open;
    try {
      lay();
    } finally {
      Auto.by = null;
    }
    const min = track && track.kind !== 'points' ? track.attack + track.decay + 0.003 : null;
    open.closers.push((d) => auto.close(open, since, open.at, d, min));
  };

  /**
   * A note's moving parameters laid on its voice's automation (its filters, its sends, a resonator's ring and mallet),
   * and on each instrument's it plays through; those instruments' stages, after the voice's own filters.
   */
  const lay = (e: Played, v: Voice, c: ResolvedCell, dur: number, open?: Open): Stage[] => {
    const params = e.params ?? {};
    for (const k of [...FILTER, ...RES]) {
      const track = params[k];
      const auto = v.autos[k];
      if (track && auto && !c.inherited?.[k]) opened(open, auto, track, () => scheduled(e.voice, auto, k, track, e.at, dur, open));
    }
    for (const sd of v.sends)
      if (params[sd.key] && !c.inherited?.[sd.key]) opened(open, sd.level, params[sd.key]!, () => scheduled(e.voice, sd.level, sd.key, params[sd.key]!, e.at, dur, open));
    // the instruments it plays through, each a stage after the voice's own filters, its parameters moved by this note
    const through: Stage[] = [];
    for (const x of e.through ?? []) {
      const st = stageOf(x.instrument);
      if (!st || (!FILTERS.some(({ key }) => st.has[key]) && !st.sends.length && !st.grit.length)) continue;
      for (const k of FILTER) {
        const track = x.params?.[k];
        const auto = st.autos[k];
        if (track && auto) opened(open, auto, track, () => scheduled(x.instrument, auto, k, track, e.at, dur, open));
      }
      for (const sd of st.sends)
        if (x.params?.[sd.key]) opened(open, sd.level, x.params[sd.key]!, () => scheduled(x.instrument, sd.level, sd.key, x.params![sd.key]!, e.at, dur, open));
      through.push(st);
    }
    return through;
  };

  const add = (events: readonly Played[], open?: Open, pressing = false) => {
    const sorted = [...events].sort((a, b) => a.at - b.at || (a.voice < b.voice ? -1 : a.voice > b.voice ? 1 : 0) || a.freq - b.freq || a.dur - b.dur);
    for (const e of sorted) {
      // (a key is pressed into any voice of the piece, one no card hears included: decision 129)
      // (a voice whose sound drives a resonator plays, heard or not: excite=)
      if (e.unheard || (!pressing && !heard.has(e.voice) && !wired.excites.has(e.voice) && !wired.records.has(e.voice))) continue;
      if (pressing) heard.add(e.voice);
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
        const res = resonators.get(e.voice)?.res;
        const frame = Math.ceil(e.at * rate - NOTE_SLACK);
        lay(e, v, c, Math.max(0.02, e.held ? e.dur : e.dur * ARTICULATION), open);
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
      const [g0, g1] = e.gains;
      const size = Math.max(Math.abs(g0), Math.abs(g1));
      if (!(size > 0)) continue;
      const level = g0 + g1 < 0 ? -size : size;
      // its place, from the balance of its two gains, panned as Web Audio's stereo panner pans a mono note
      const pan = (4 / Math.PI) * Math.atan2(Math.abs(g1), Math.abs(g0)) - 1;
      const x = ((pan + 1) / 2) * (Math.PI / 2);
      const env = e.env ?? (v.sound || v.input ? SOUND_ENV : DEFAULT_ENV);
      // (a recording's note lasts its step as any voice's, its part from begin= to end= at most; under oneshot=1 it plays
      // that part through, a hit (decision 068). Its ratio, the note's pitch over its root at the start and the
      // recording's rate over the render's, sets how long the part is)
      const ratio = v.sound ? (e.freq / v.sound.root) * (v.sound.sound.rate / rate) : 1;
      const part = v.sound ? (v.sound.to - v.sound.from) / ratio / rate : Infinity;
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
      const semis = () => {
        if (!params.pitch) return null;
        const a = new Auto(0);
        opened(open, a, params.pitch, () => pitchShape(params.pitch!, e.at, dur, a));
        return a;
      };
      // (a blend's share where the note starts: the wave it plays through)
      // (not set there, decision 143: the voice's own wave, the first)
      const first = params.s?.kind === 'points' ? params.s.points[0]?.value : undefined;
      const shareOf = first !== undefined && Number.isNaN(first) ? 0 : first;
      const blended = v.blend && shareOf !== undefined ? blendWave(v.blend.from, v.blend.to, shareOf) : undefined;
      const through = lay(e, v, c, dur, open);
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
      let shares: { key: string; left: number; right: number }[] = [{ key: '', left: 1, right: 1 }];
      if (tracks === 'entries') {
        const found = sharesOf(e);
        if (!found) {
          say(e.voice, 'output', `a note of &${e.voice} names no output, so no entry of the card: it goes to the stem "${UNROUTED}" (render the events of eventsBetween(…, true))`);
          if (!stems.includes(UNROUTED)) stems.push(UNROUTED);
        }
        shares = found ?? [{ key: UNROUTED, left: 1, right: 1 }];
      }
      // (each share at the note's own level and place; and, for each mix cell tapped that it goes through, a note at its
      // level there, which sounds only in that tap: #1165)
      const renditions: { key: string; left: number; right: number; level: number; x: number; pan: number }[] = shares.map((sh) => ({ ...sh, level, x, pan }));
      if (tapped.size && e.output)
        for (const m of outputsById.get(e.output)?.mixes ?? []) {
          if (!tapped.has(m.mix)) continue;
          const [m0, m1] = m.gains;
          const mSize = Math.max(Math.abs(m0), Math.abs(m1));
          if (!(mSize > 0)) continue;
          const mPan = (4 / Math.PI) * Math.atan2(Math.abs(m1), Math.abs(m0)) - 1;
          renditions.push({ key: TAP + m.mix, left: 1, right: 1, level: m0 + m1 < 0 ? -mSize : mSize, x: ((mPan + 1) / 2) * (Math.PI / 2), pan: mPan });
        }
      for (const share of renditions) {
        if (!share.left && !share.right) continue;
        const start = Math.max(0, Math.ceil(e.at * rate - NOTE_SLACK));
        const note: Note = {
          start,
          at: e.at,
          held: !!e.held || !!e.lasting,
          ...(open ? { press: open.id } : {}),
          end,
          gateEnd,
          peak: (v.sound || v.input ? SOUND_PEAK : NOTE_PEAK) * share.level * (v.noise ? NOISE_PEAK : 1),
          left: Math.cos(share.x) * share.left,
          right: Math.sin(share.x) * share.right,
          pan: share.pan,
          share: [share.left, share.right],
          env,
          ...(blended ? { wave: blended } : {}),
          level: lvl(),
          freq: e.freq,
          semis: semis(),
          cents: cents(),
          grain: v.noise ? Math.floor(grainOffset(grainKey(e.voice).seed, grainKey(e.voice).place, e.code ?? e.at, NOISE_SECONDS) * rate) : 0,
          fm: v.noise || v.sound || v.input ? null : fmOf(e.voice, e.freq, 0, params.index, e.at, end - e.at, open),
          phase: 0,
          // (where the note starts between two frames, it starts as far into the recording)
          pos: v.sound ? v.sound.from + (start - e.at * rate) * ratio : 0,
          ratio,
        };
        const chain = chainOf(v, share.key, through);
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
          const { sound: rec, from: lo, to: hi } = v.sound;
          let amp = envelopeAt(n, t);
          if (n.level) amp *= n.level.at(t);
          const l = readAt(rec.channels[0]!, n.pos, lo, hi) * amp;
          if (rec.channels.length > 1) {
            // (stereo through Web Audio's stereo panner: at its centre each side as it was, panned the far side folded in)
            const r = readAt(rec.channels[1]!, n.pos, lo, hi) * amp;
            const p = n.pan;
            const [gl, gr] = p <= 0 ? [Math.cos(((p + 1) * Math.PI) / 2), Math.sin(((p + 1) * Math.PI) / 2)] : [Math.cos((p * Math.PI) / 2), Math.sin((p * Math.PI) / 2)];
            dl[f - blockStart]! += (p <= 0 ? l + r * gl : l * gl) * n.share[0];
            dr[f - blockStart]! += (p <= 0 ? r * gr : r + l * gr) * n.share[1];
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
          const l = (inp?.read(f, 0) ?? 0) * amp;
          if (inp && inp.channels > 1) {
            const r = inp.read(f, 1) * amp;
            const p = n.pan;
            const [gl, gr] = p <= 0 ? [Math.cos(((p + 1) * Math.PI) / 2), Math.sin(((p + 1) * Math.PI) / 2)] : [Math.cos((p * Math.PI) / 2), Math.sin((p * Math.PI) / 2)];
            dl[f - blockStart]! += (p <= 0 ? l + r * gl : l * gl) * n.share[0];
            dr[f - blockStart]! += (p <= 0 ? r * gr : r + l * gr) * n.share[1];
          } else {
            dl[f - blockStart]! += l * n.left;
            dr[f - blockStart]! += l * n.right;
          }
          continue;
        }
        if (v.noise) s = v.noise[(n.grain + (f - n.start)) % v.noise.length]!;
        else {
          let hz = n.freq;
          if (n.semis) hz *= Math.pow(2, n.semis.at(t) / 12);
          if (n.fm) hz += swing(n.fm, t, rate);
          if (n.cents) hz *= Math.pow(2, n.cents.at(t) / 1200);
          const table = tableFor(n.wave ?? v.wave!, hz, rate);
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

  /** A chain's filters over the frames, their coefficients the voice's, then each stage's the instrument's, from the block's first frame. */
  const filter = (v: Voice, ch: Chain, from: number, to: number, blockStart: number) => {
    const t = blockStart / rate;
    const steps = [[ch.filters, v.autos] as const, ...ch.stages.map((s) => [s.filters, s.stage.autos] as const)];
    steps.forEach(([filters, autos], j) => {
      // (the voice's compressor after its own filters, before the instruments': its level as it leaves into the mix)
      if (j === 1 && ch.compressor) compress(ch, from, to, blockStart);
      for (const { key: k } of FILTERS) {
        const q = QOF[k];
        // (each stage of it in turn, at one cutoff and Q: two under ftype=24db, decision 074)
        for (const bq of filters[k] ?? []) {
          bq.set(autos[k]!.at(t), autos[q]!.at(t), rate);
          for (let f = from; f < to; f++) {
            const i = f - blockStart;
            ch.dry[0][i] = bq.run(ch.dry[0][i]!, 0);
            ch.dry[1][i] = bq.run(ch.dry[1][i]!, 1);
          }
        }
      }
    });
    if (steps.length === 1 && ch.compressor) compress(ch, from, to, blockStart);
  };

  /** A chain's compressor over the frames: one gain a frame, from its louder channel at the level it leaves its voice. */
  const compress = (ch: Chain, from: number, to: number, blockStart: number) => {
    const c = ch.compressor!;
    for (let f = from; f < to; f++) {
      const i = f - blockStart;
      const g = c.next(Math.max(Math.abs(ch.dry[0][i]!), Math.abs(ch.dry[1][i]!)) * VOICE_GAIN);
      ch.dry[0][i]! *= g;
      ch.dry[1][i]! *= g;
    }
  };

  /** A resonator's sound this frame through its way out (#1185): its voice's grit, filters and compressor, then its instruments'. */
  const outOf = (fx: ResFx, x: number): number => {
    let y = x;
    for (const g of fx.voice.grit) y = g.run(y);
    for (const { key } of FILTERS) for (const bq of fx.filters[key] ?? []) y = bq.run(y, 0);
    if (fx.compressor) y *= fx.compressor.next(Math.abs(y) * VOICE_GAIN);
    for (const st of fx.stages) {
      for (const g of st.grit) y = g.run(y);
      for (const { key } of FILTERS) for (const bq of st.filters[key] ?? []) y = bq.run(y, 0);
    }
    return y;
  };

  /**
   * Stage R3 over frames [from, to) of the block at `blockStart`, a frame at a time: each tape's heads read (what was
   * written a frame or more before), each back to the card and into the resonators they drive; each resonator driven,
   * coupled, struck, and into the tapes it records onto; then each tape written.
   */
  const resonatorBlock = (
    from: number,
    to: number,
    blockStart: number,
    mix: [Float32Array, Float32Array],
    stemOut: Map<string, [Float32Array, Float32Array]>,
    levels: (send: Send, from: number, to: number, blockStart: number) => void,
  ) => {
    const list = [...resonators];
    // (each one's way out: its filters set at the block, as a voice's are; its ring there; its sends' levels read)
    const t = blockStart / rate;
    const fxs = list.map(([n]) => resFx.get(n) ?? null);
    const setFx = (fx: ResFx) => {
      const steps = [[fx.filters, fx.voice.autos] as const, ...fx.stages.map((x) => [x.filters, x.stage.autos] as const)];
      for (const [filters, autos] of steps) for (const { key: k } of FILTERS) for (const bq of filters[k] ?? []) bq.set(autos[k]!.at(t), autos[QOF[k]]!.at(t), rate);
    };
    const sendsOut = fxs.map((fx) => (fx ? [...fx.voice.sends, ...fx.stages.flatMap((x) => x.stage.sends)] : []));
    list.forEach(([, x], j) => {
      const fx = fxs[j];
      if (!fx) return;
      setFx(fx);
      const ring = fx.voice.autos.ring;
      if (ring) x.res.setRing(ring.at(t));
      for (const sd of sendsOut[j]!) levels(sd, from, to, blockStart);
    });
    for (const x of retiredRes) if (x.fx) setFx(x.fx);
    const index = new Map(list.map(([n], j) => [n, j]));
    const ext = new Float64Array(list.length);
    const gains = list.map(([n]) => resGains.get(n)!);
    const ins = list.map(([n]) => driven.get(n)!);
    const recording = list.map(([n]) => recordsOf.get(n) ?? []);
    const voiceStems = list.map(([n]) => (tracks === 'voices' ? stemOut.get(n) : undefined));
    const entryStems = (parts: Output['parts']) => sharesOfParts(parts).map((sh) => ({ ...sh, stem: stemOut.get(entryName.get(sh.key) ?? '') }));
    const resEntries = tracks === 'entries' ? list.map(([n]) => entryStems(wired.parts.get(n) ?? [])) : null;
    const links = wired.couples.map((c) => ({ a: index.get(c.a)!, b: index.get(c.b)!, k: c.k }));
    const allTapes = [...tapes.values()];
    // (each one's share of the mix cells tapped: their stems, at its level there)
    const tapsOf = (name: string) =>
      [...(wired.mixes.get(name) ?? [])].flatMap(([m, g]) => {
        const stem = tapped.has(m) ? stemOut.get(TAP + m) : undefined;
        return stem ? [{ stem, g }] : [];
      });
    // (a resonator at its level there panned as it is to the card)
    const resTaps = list.map(([n]) => tapsOf(n).map((t) => ({ ...t, g: panned(t.g) })));
    const headOut = (tape: string, head: string) => tapes.get(tape)?.heads.find((h) => h.name === head)?.out;
    const returns = wired.returns.flatMap((r) => {
      const out = headOut(r.tape, r.head);
      return out
        ? [{ out, gains: r.gains, stem: tracks === 'voices' ? stemOut.get(r.head) : undefined, entries: tracks === 'entries' ? entryStems(r.parts) : null, taps: tapsOf(r.head) }]
        : [];
    });
    const heads = wired.heads.flatMap((h) => {
      const out = headOut(h.tape, h.head);
      const j = index.get(h.to);
      return out && j !== undefined ? [{ out, j, gain: h.gain * DRIVE }] : [];
    });
    const tunes = list.map(([n]) => tuning.get(n));
    const loud = retiredRes.map(() => 0);
    /** A sound at `k` into the mix: its stem by voice or head, its shares of the card's entries, or the mix alone. */
    const into = (k: number, l: number, r: number, stem: [Float32Array, Float32Array] | undefined, entries: ReturnType<typeof entryStems> | null) => {
      if (entries) {
        for (const sh of entries)
          if (sh.stem) {
            sh.stem[0][k]! += l * sh.left;
            sh.stem[1][k]! += r * sh.right;
          }
        return;
      }
      if (stem) {
        stem[0][k]! += l;
        stem[1][k]! += r;
      }
      mix[0][k]! += Math.fround(l);
      mix[1][k]! += Math.fround(r);
    };
    for (let f = from; f < to; f++) {
      const i = f - blockStart;
      const k = f - position;
      for (const t of allTapes) t.read(f);
      // (a head back to the card: both its channels as one, at its gains left and right, as a channel merger takes them)
      for (const r of returns) {
        const m = ((r.out[0] + r.out[1]) / 2) * master;
        into(k, m * r.gains[0], m * r.gains[1], r.stem, r.entries);
        for (const t of r.taps) {
          t.stem[0][k]! += m * t.g[0];
          t.stem[1][k]! += m * t.g[1];
        }
      }
      for (let j = 0; j < list.length; j++) ext[j] = ins[j]![i]!;
      for (const h of heads) ext[h.j]! += ((h.out[0] + h.out[1]) / 2) * h.gain;
      // (each feels the other's motion a coupling's delay ago, read before either moves this frame)
      for (const c of links) {
        const a = list[c.a]![1].res.coupled.read();
        const b = list[c.b]![1].res.coupled.read();
        ext[c.b]! += c.k * a;
        ext[c.a]! += c.k * b;
      }
      for (let j = 0; j < list.length; j++) {
        const tn = tunes[j];
        while (tn?.length && tn[0]!.frame <= f) list[j]![1].res.tune(tn.shift()!.freq);
        const fx = fxs[j];
        const y = fx ? outOf(fx, list[j]![1].res.step(f, ext[j]!)) : list[j]![1].res.step(f, ext[j]!);
        const l = y * gains[j]![0] * VOICE_GAIN;
        const r = y * gains[j]![1] * VOICE_GAIN;
        for (const sd of sendsOut[j]!) {
          const g = sendLevels.get(sd)![i]!;
          sd.to.input[0][i]! += l * master * g;
          sd.to.input[1][i]! += r * master * g;
        }
        for (const rec of recording[j]!) {
          rec.tape.input[0][i]! += l * rec.gain;
          rec.tape.input[1][i]! += r * rec.gain;
        }
        into(k, l * master, r * master, voiceStems[j], resEntries ? resEntries[j]! : null);
        for (const t of resTaps[j]!) {
          t.stem[0][k]! += y * t.g[0] * VOICE_GAIN * master;
          t.stem[1][k]! += y * t.g[1] * VOICE_GAIN * master;
        }
      }
      retiredRes.forEach((x, j) => {
        const y = x.fx ? outOf(x.fx, x.res.step(f, 0)) : x.res.step(f, 0);
        loud[j] = Math.max(loud[j]!, Math.abs(y));
        if (tracks === 'entries') return;
        mix[0][k]! += Math.fround(y * x.gains[0] * VOICE_GAIN * master);
        mix[1][k]! += Math.fround(y * x.gains[1] * VOICE_GAIN * master);
      });
      for (const t of allTapes) t.write(f, i);
    }
    // (one let go goes once a whole block of it is quiet, with nothing struck to come: judged where a block is rendered
    // in one call, which a block is however the chunks fall, its last part a call of its own)
    if (from === blockStart && to === blockStart + BLOCK) retiredRes = retiredRes.filter((x, j) => loud[j]! >= QUIET || !x.res.idle);
  };

  const render = (frames: number): Rendered => {
    Auto.slack = NOTE_SLACK / rate;
    const n = Math.max(0, Math.floor(frames));
    const mix: [Float32Array, Float32Array] = [new Float32Array(n), new Float32Array(n)];
    const stemOut = new Map<string, [Float32Array, Float32Array]>(stems.map((s) => [s, [new Float32Array(n), new Float32Array(n)]]));
    const stemOf = (ch: Chain, voice: string) =>
      tracks === 'voices' ? stemOut.get(voice) : tracks === 'entries' ? stemOut.get(stemKey(ch) === UNROUTED ? UNROUTED : (entryName.get(stemKey(ch)) ?? '')) : undefined;
    // (each voice's sum, in the text's order, so the mix is the stems added in that order)
    const order = [...result.cells.values()].filter((c) => c.voice && (heard.has(c.name) || wired.excites.has(c.name) || wired.records.has(c.name))).map((c) => c.name);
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
    /** A voice's chains over frames [from, to) of the block at `blockStart`: `own`, a voice of this piece (its stem); else one a takeover retired, into the mix alone. */
    const voiceBlock = (v: Voice, name: string, own: boolean, from: number, to: number, blockStart: number) => {
      // (its sends' levels over the block, and each instrument's it goes through: read once a block for all its chains)
      for (const sd of v.sends) levels(sd, from, to, blockStart);
      for (const ch of v.chains) {
        for (const { stage } of ch.stages) for (const sd of stage.sends) levels(sd, from, to, blockStart);
        if (!ch.notes.length && !FILTERS.some(({ key }) => ch.filters[key]?.length) && !ch.stages.length && !ch.compressor) continue;
        sound(v, ch, from, to, blockStart);
        for (const g of v.grit)
          for (let f = from; f < to; f++) {
            const i = f - blockStart;
            ch.dry[0][i] = g.run(ch.dry[0][i]!);
            ch.dry[1][i] = g.run(ch.dry[1][i]!);
          }
        filter(v, ch, from, to, blockStart);
        // (a mix cell's tap: the chain sounds in its stem alone, through a bus where its instrument has grit, and drives,
        // records and sends nothing)
        const tap = stemKey(ch).startsWith(TAP) ? stemKey(ch) : null;
        if (tap) {
          const into = own ? stemOut.get(tap) : undefined;
          for (let f = from; f < to; f++) {
            const i = f - blockStart;
            if (ch.bus) {
              ch.bus.input[0][i]! += ch.dry[0][i]! * VOICE_GAIN;
              ch.bus.input[1][i]! += ch.dry[1][i]! * VOICE_GAIN;
            } else if (into) {
              into[0][f - position]! += ch.dry[0][i]! * VOICE_GAIN * master;
              into[1][f - position]! += ch.dry[1][i]! * VOICE_GAIN * master;
            }
          }
          continue;
        }
        const stem = own ? stemOf(ch, name) : undefined;
        // (what it drives: a resonator hears its sound, both channels as one, as it leaves the voice; excite=)
        const drives = own ? wired.excites.get(name) : undefined;
        // (what it records: a tape hears it as it leaves the voice, at its gain in the mix written; write=)
        const records = own ? recordsOf.get(name) : undefined;
        const sounds = !own || heard.has(name);
        for (let f = from; f < to; f++) {
          const i = f - blockStart;
          if (drives) {
            const m = ((ch.dry[0][i]! + ch.dry[1][i]!) / 2) * VOICE_GAIN * DRIVE;
            for (const d of drives) driven.get(d.to)![i]! += m * d.gain;
          }
          if (records)
            for (const r of records) {
              r.tape.input[0][i]! += ch.dry[0][i]! * VOICE_GAIN * r.gain;
              r.tape.input[1][i]! += ch.dry[1][i]! * VOICE_GAIN * r.gain;
            }
          if (!sounds) continue;
          const l = ch.dry[0][i]! * VOICE_GAIN * master;
          const r = ch.dry[1][i]! * VOICE_GAIN * master;
          if (ch.bus) {
            // (into the bus at the level it leaves its voice, the card's master after the bus's grit)
            ch.bus.input[0][i]! += ch.dry[0][i]! * VOICE_GAIN;
            ch.bus.input[1][i]! += ch.dry[1][i]! * VOICE_GAIN;
            for (const sd of v.sends) {
              const g = sendLevels.get(sd)![i]!;
              sd.to.input[0][i]! += l * g;
              sd.to.input[1][i]! += r * g;
            }
            for (const { stage } of ch.stages)
              for (const sd of stage.sends) {
                const g = sendLevels.get(sd)![i]!;
                sd.to.input[0][i]! += l * g;
                sd.to.input[1][i]! += r * g;
              }
            continue;
          }
          for (const sd of v.sends) {
            const g = sendLevels.get(sd)![i]!;
            sd.to.input[0][i]! += l * g;
            sd.to.input[1][i]! += r * g;
          }
          for (const { stage } of ch.stages)
            for (const sd of stage.sends) {
              const g = sendLevels.get(sd)![i]!;
              sd.to.input[0][i]! += l * g;
              sd.to.input[1][i]! += r * g;
            }
          if (tracks === 'entries') {
            // (an entry's stem gathers its voices; the mix is the entries added below)
            if (stem) {
              stem[0][f - position]! += l;
              stem[1][f - position]! += r;
            }
          } else if (stem) {
            stem[0][f - position] = l;
            stem[1][f - position] = r;
            mix[0][f - position]! += stem[0][f - position]!;
            mix[1][f - position]! += stem[1][f - position]!;
          } else {
            mix[0][f - position]! += Math.fround(l);
            mix[1][f - position]! += Math.fround(r);
          }
        }
      }
    };
    for (let from = position; from < end;) {
      const blockStart = Math.floor(from / BLOCK) * BLOCK;
      const to = Math.min(end, blockStart + BLOCK);
      for (const d of driven.values()) d.fill(0, from - blockStart, to - blockStart);
      for (const name of order) {
        const v = voices.get(name);
        if (!v) continue;
        voiceBlock(v, name, true, from, to, blockStart);
      }
      // (the voices a takeover retired, after this piece's own: they ring out their notes, and go)
      for (const v of retired) voiceBlock(v, '', false, from, to, blockStart);
      if (resonators.size || retiredRes.length || tapes.size) resonatorBlock(from, to, blockStart, mix, stemOut, levels);
      // the buses, after every voice: their instrument's grit on its voices' sum, then the filters and sends of each stage
      for (const b of buses.values()) {
        const t = blockStart / rate;
        for (const { stage } of b.stages) for (const sd of stage.sends) levels(sd, from, to, blockStart);
        const [x0, x1] = b.input;
        b.stages.forEach(({ stage, filters }, j) => {
          if (j === 0)
            for (const g of stage.grit)
              for (let f = from; f < to; f++) {
                const i = f - blockStart;
                x0[i] = g.run(x0[i]!);
                x1[i] = g.run(x1[i]!);
              }
          for (const { key: k } of FILTERS) {
            for (const bq of filters[k] ?? []) {
              bq.set(stage.autos[k]!.at(t), stage.autos[QOF[k]]!.at(t), rate);
              for (let f = from; f < to; f++) {
                const i = f - blockStart;
                x0[i] = bq.run(x0[i]!, 0);
                x1[i] = bq.run(x1[i]!, 1);
              }
            }
          }
        });
        const tap = b.stem.startsWith(TAP) ? stemOut.get(b.stem) : null;
        const stem = tracks === 'voices' ? stemOut.get(b.stages[0]!.stage.name) : tracks === 'entries' ? stemOut.get(entryName.get(b.stem) ?? '') : undefined;
        for (let f = from; f < to; f++) {
          const i = f - blockStart;
          const l = x0[i]! * master;
          const r = x1[i]! * master;
          x0[i] = 0;
          x1[i] = 0;
          // (a mix cell's tap's bus: into its stem alone)
          if (tap !== null) {
            if (tap) {
              tap[0][f - position]! += l;
              tap[1][f - position]! += r;
            }
            continue;
          }
          for (const { stage } of b.stages)
            for (const sd of stage.sends) {
              const g = sendLevels.get(sd)![i]!;
              sd.to.input[0][i]! += l * g;
              sd.to.input[1][i]! += r * g;
            }
          if (tracks === 'entries') {
            if (stem) {
              stem[0][f - position]! += l;
              stem[1][f - position]! += r;
            }
          } else if (stem) {
            stem[0][f - position]! += l;
            stem[1][f - position]! += r;
            mix[0][f - position]! += Math.fround(l);
            mix[1][f - position]! += Math.fround(r);
          } else {
            mix[0][f - position]! += Math.fround(l);
            mix[1][f - position]! += Math.fround(r);
          }
        }
      }
      // the returns, after every voice: each a stem of its own, added to the mix as a voice's is
      for (const ret of returns.values()) {
        ret.run(from, to, blockStart, wet);
        const stem = spare.has(ret) ? undefined : stemOut.get(ret.name);
        if (spare.has(ret)) for (let i = from - blockStart; i < to - blockStart; i++) loudest.set(ret, Math.max(loudest.get(ret) ?? 0, Math.abs(wet[0][i]!), Math.abs(wet[1][i]!)));
        for (let f = from; f < to; f++) {
          const i = f - blockStart;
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
    return { mix, stems: stemOut };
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
      if (c.inherited?.[k] || typeof c.params[k] !== 'number') return;
      const filter = FILTERS.find(({ key, q }) => key === k || q === k);
      // (a Q moves only a filter the cell has; a send only where it sends, as sendsOf makes one)
      const ok = filter ? typeof c.params[filter.key] === 'number' || !!c.paramCells?.[filter.key] : k === 'delay' || k === 'room';
      if (ok) controls.set(i, { cell: name, param: k as FilterKey | Send['key'], lo: f.lo, hi: f.hi, voice: !!c.voice, written: `${f.value}\u0000${f.lo}\u0000${f.hi}` });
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
    auto.push({ at: when, value: ctl.param === 'lpf' || ctl.param === 'hpf' || ctl.param === 'bpf' ? Math.max(1, v) : v, kind: 'set' });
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
    for (const name of heard) {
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
  const knobUses = new Map<string, { readonly target: string; readonly voice: boolean; readonly key: Moved | Send['key'] }[]>();
  /** Each moving parameter a knob multiplies: its range's bottom and its factors, by `target\0key`. */
  const knobbed = new Map<string, Knobbed>();
  for (const c of result.cells.values())
    for (const [k, pc] of Object.entries(c.paramCells ?? {})) {
      if (!pc.range || c.inherited?.[k] || !LIVE_KNOBS.has(k)) continue;
      for (const f of pc.factors) {
        const w = knobNumber(result, f);
        if (w === null) continue;
        knobWritten.set(f, w);
        knobUses.set(f, [...(knobUses.get(f) ?? []), { target: c.name, voice: !!c.voice, key: k as Moved | Send['key'] }]);
        // (a knob written 0 multiplies a note's track laid with it at 1, `unit`, from 0: so it stays live, #1096)
        const unit = pc.factors.some((x) => knobNumber(result, x) === 0);
        knobbed.set(`${c.name}\u0000${k}`, { lo: pc.range[0], factors: pc.factors, unit });
      }
    }
  /** Each knob's turns, by time. */
  const turned = new Map<string, { at: number; value: number }[]>();
  /** The tracks laid on each knobbed parameter, by time (the one in force and those after it: older ones are dropped). */
  const laidTracks = new Map<string, { readonly track: ParamTrack; readonly at: number; dur: number; readonly open?: Open }[]>();
  /**
   * What a parameter's knobs multiply its track by at a time: each one's value then (turned, or as written) over the
   * number the track was laid with: the one written, or 1 for a knob written 0 (its track's `unit`).
   */
  const ratioOf = (kb: Knobbed, t: number) =>
    kb.factors.reduce((r, f) => {
      const w = knobWritten.get(f);
      if (w === undefined) return r;
      const then = [...(turned.get(f) ?? [])].reverse().find((x) => x.at <= t + 1e-9);
      const value = then ? then.value : w;
      const laid = kb.unit ? (w === 0 ? 1 : w) : w;
      return value === laid ? r : (r * value) / laid;
    }, 1);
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
  /** A note's track laid on a parameter, a knob turned on it applied (and kept, for a turn while it rings). */
  function scheduled(target: string, auto: Auto, key: Moved | Send['key'], track: ParamTrack, at: number, dur: number, open?: Open): void {
    const k = `${target}\u0000${key}`;
    const kb = knobbed.get(k);
    if (!kb) return schedule(auto, key, track, at, dur);
    const list = (laidTracks.get(k) ?? []).filter((x) => x.at + x.dur >= position / rate - 1 || x.at >= at);
    const laid = { track, at, dur, ...(open ? { open } : {}) };
    list.push(laid);
    // (a key held: its length is its own once it is let go, for a turn after)
    open?.closers.push((d) => void (laid.dur = d));
    list.sort((a, b) => a.at - b.at);
    laidTracks.set(k, list);
    schedule(auto, key, scaledBy(track, kb, ratioOf(kb, at)), at, dur);
    // (a turn made before this note was laid that falls inside it reaches it there, as it would have reached it ringing:
    // laid in chunks or whole, the note hears it alike, #1088)
    const inside = [...new Set(kb.factors.flatMap((f) => (turned.get(f) ?? []).map((x) => x.at)))].filter((t) => t > at).sort((a, b) => a - b);
    for (const t of inside) relayFrom(auto, key, kb, { track, at, dur }, t);
  }
  /** The rest of a note's points track laid again from a turn at `when`, at the knobs then. */
  function relayFrom(auto: Auto, key: Moved | Send['key'], kb: Knobbed, note: { readonly track: ParamTrack; readonly at: number; readonly dur: number }, when: number): void {
    if (note.track.kind !== 'points') return;
    const cut = (t: ParamTrack): ParamTrack =>
      t.kind !== 'points' ? t : { kind: 'points', points: [{ at: when, value: valueAt(t.points, when) }, ...t.points.filter((x) => x.at > when)] };
    const track: ParamTrack = { ...cut(note.track), ...(note.track.unit ? { unit: cut(note.track.unit) } : {}) };
    schedule(auto, key, scaledBy(track, kb, ratioOf(kb, when)), when, Math.max(0, note.at + note.dur - when));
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

  /** Lay a knob's parameters again from a turn at `when`: the note in force there, if its track is points, and each after it. */
  const relay = (uses: NonNullable<ReturnType<typeof knobUses.get>>, when: number) => {
    for (const u of uses) {
      const k = `${u.target}\u0000${u.key}`;
      const kb = knobbed.get(k)!;
      const t = u.voice ? voiceOf(u.target) : stageOf(u.target);
      const auto = !t ? undefined : u.key === 'delay' || u.key === 'room' ? t.sends.find((sd) => sd.key === u.key)?.level : t.autos[u.key];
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
      if (inForce) as(inForce, () => relayFrom(auto, u.key, kb, inForce, when));
      for (const x of list) if (x.at > when) as(x, () => schedule(auto, u.key, scaledBy(x.track, kb, ratioOf(kb, x.at)), x.at, x.dur));
    }
  };
  const knob = (cell: string, value: number, at: number): boolean => {
    const uses = knobUses.get(cell);
    if (!uses || !Number.isFinite(value) || !Number.isFinite(at)) return false;
    const when = Math.max(at, position / rate);
    const turns = [...(turned.get(cell) ?? []).filter((x) => x.at !== when), { at: when, value }].sort((a, b) => a.at - b.at);
    turned.set(cell, turns);
    // (this turn and each made before it for a later time, in order: turns are ordered by when they hold, not by when made)
    for (const x of turns) if (x.at >= when) relay(uses, x.at);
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
      return new Map([...resonators].map(([n, x]) => [n, x.res.exciters]));
    },
    touch: (body, h, at) => {
      live('lay a hand on');
      const res = resonators.get(body)?.res;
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
    tune: (tunings) => {
      live('retune the resonators of');
      for (const t of tunings) {
        if (!resonators.has(t.body)) continue;
        const list = tuning.get(t.body) ?? [];
        for (const p of t.points) {
          const frame = Math.round(p.at * rate);
          // (a point at or before one already given replaces those after it: windows may meet at their ends)
          while (list.length && list[list.length - 1]!.frame >= frame) list.pop();
          list.push({ frame, freq: p.freq });
        }
        tuning.set(t.body, list);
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
    buses: () => [...buses],
    resonators: () => [...resonators],
    tapes: () => [...tapes.values()],
    resGains: (name) => resGains.get(name),
    retiredRes: () => retiredRes,
    resFx: (name) => resFx.get(name),
    tapped: () => [...tapped],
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
  stages(): [string, Stage][];
  stageKey(name: string): string;
  returns(): [string, Return][];
  returnSig(r: Return): string;
  resonators(): [string, BuiltResonator][];
  tapes(): SoundTape[];
  resGains(name: string): readonly [number, number] | undefined;
  /** The mix cells tapped (#1165), which a takeover goes on tapping. */
  tapped(): string[];
  retiredRes(): RetiredResonator[];
  /** A resonator's way out, by its name. */
  resFx(name: string): ResFx | undefined;
  spare(r: Return): boolean;
  buses(): [string, Bus][];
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
 * over which range, what it takes from an instrument, its pitch, and its waveform where its braid is one), its FM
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
  return JSON.stringify([!!c.voice, params, moves, c.inherited ?? null, tuned ? c.freq : null, braid ? Array.from(waveform(result, name, shifts)) : null]);
}

/** What a resonator is built from: what it sounds like as a voice, and its exciters (its braid, each with its own). */
function resonatorKey(result: CompileResult, name: string, shifts: Shifts): string {
  // (not its tuning: a resonator carried over at another is retuned in place)
  return JSON.stringify([soundKey(result, name, shifts, 0, false), result.cells.get(name)?.exciters ?? null]);
}

/** A resonator built, with what it is built from (`resonatorKey`). */
interface BuiltResonator {
  readonly res: Resonator;
  readonly key: string;
}

/** A resonator a takeover let go, ringing out at the gains it had, through the filters it had (into the mix alone). */
interface RetiredResonator {
  readonly res: Resonator;
  readonly gains: readonly [number, number];
  readonly fx: ResFx | null;
}

/**
 * A resonator's sound on its way out (#1185), as a voice's chain takes its notes: its voice's grit, filters and
 * compressor, then each instrument's it plays through (its grit, its filters), and the sends of each. Mono, a frame at a
 * time (a resonator sounds one channel, panned after): an instrument's grit on its own, not on a bus its other voices share.
 */
interface ResFx {
  readonly voice: Voice;
  readonly filters: Chain['filters'];
  readonly compressor: Compressor | null;
  readonly stages: readonly { readonly stage: Stage; readonly grit: readonly Shaper[]; readonly filters: Chain['filters'] }[];
  /** What it is built as, so a takeover that builds it alike goes on with its filters' state. */
  readonly sig: string;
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
