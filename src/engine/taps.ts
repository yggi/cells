/**
 * Taps (decision 133, #1157, rung 5 of #1074): what the live player sounds, read back for a page's meters and live views,
 * so a frontend on the host shell (decision 124) draws what it hears with no `AnalyserNode` of its own. It reads what the
 * player renders (`Rendered`: the mix, and a stem a voice where the player renders voices) and gives a reading each
 * period, at most 30 a second.
 *
 * - **Clocked by frames, not a timer.** A period is `ceil(sampleRate / hz)` frames, its readings at the frames it ends on
 *   (counted from the player's first), so a render fed in chunks of any size reads as the render fed whole, to the bit.
 * - **A source** is the mix (`MIX`); a voice, a tape head or a resonator, by its name (`voice:<name>`, `voiceTap`: each has
 *   its stem); or a mix cell, its sum (`mix:<name>`, `mixTap`: the stem the player renders for it once asked, `tapMixes`). Each reading has its peak and RMS on each
 *   channel over the period; a source may also ask for its waveform (its last `wave` frames) and its spectrum (`spectrum`
 *   frames, in dB), both of the channels' mean, as an `AnalyserNode` downmixes them, and the spectrum read as it reads
 *   one (a Blackman window, `|X| / N`, `smoothing` over readings, then dB), so a frontend's views port one for one.
 * - A voice the piece doesn't sound now reads as silence: it is quiet, not gone.
 */
import { fft } from './time/fft';
import type { Rendered } from './render';

/** The most readings a second (and the number where none is given): a page's frame rate halved, plenty for a meter. */
export const TAP_HZ = 30;
/** The mix's source. */
export const MIX = 'mix';
/** A voice's source: `voice:` and its name. */
export const voiceTap = (name: string) => `voice:${name}`;
/** A mix cell's source (#1165): `mix:` and its name, the stem of that name where the player taps it (`tapMixes`). */
export const mixTap = (name: string) => `mix:${name}`;
/** A waveform's frames, fewest and most. */
export const WAVE = { fewest: 32, most: 8192 } as const;
/** A spectrum's frames, a power of two: an `AnalyserNode`'s `fftSize`, fewest and most. */
export const SPECTRUM = { fewest: 32, most: 32768 } as const;

/** What a source is read for besides its levels. */
export interface TapAsk {
  /** Its last frames as they sound (the channels' mean): `WAVE`'s fewest to most; none where left out. */
  readonly wave?: number;
  /** Its spectrum over its last frames, a power of two in `SPECTRUM`: half as many bins, in dB; none where left out. */
  readonly spectrum?: number;
  /** How much of a spectrum's last reading each holds, 0 to 1 (an `AnalyserNode`'s `smoothingTimeConstant`): 0 where left out. */
  readonly smoothing?: number;
}

/** A source read over a period. */
export interface TapReading {
  readonly source: string;
  /** The loudest sample on each channel, as a magnitude. */
  readonly peak: readonly [number, number];
  /** Each channel's RMS. */
  readonly rms: readonly [number, number];
  readonly wave?: Float32Array;
  /** dB, bin `k` at `k · sampleRate / spectrum` Hz; −Infinity where a bin is silent. */
  readonly spectrum?: Float32Array;
}

/** A period's readings, at the player's frame it ends on. */
export interface TapFrame {
  readonly frame: number;
  readonly readings: readonly TapReading[];
}

export interface TapsOptions {
  /** Hz, as the player renders. */
  readonly sampleRate: number;
  /** Readings a second, more than 0 and at most `TAP_HZ` (where left out). */
  readonly hz?: number;
}

export interface Taps {
  /** A period's frames. */
  readonly period: number;
  /** The sources read, in the order opened. */
  readonly sources: readonly string[];
  /** Read a source from the next frame fed (again: what it asks for anew, its levels going on). A RangeError says what is wrong. */
  open(source: string, ask?: TapAsk): void;
  /** Stop reading a source: false where it wasn't. */
  close(source: string): boolean;
  /** The frames the player rendered from its frame `at` (the frame after the last fed); the periods they end. */
  feed(rendered: Rendered, at: number): TapFrame[];
}

/** A Blackman window of `n` frames, as an `AnalyserNode` weighs its frames (the Web Audio API, α = 0.16). */
function blackman(n: number): Float64Array {
  const w = new Float64Array(n);
  for (let i = 0; i < n; i++) w[i] = 0.42 - 0.5 * Math.cos((2 * Math.PI * i) / n) + 0.08 * Math.cos((4 * Math.PI * i) / n);
  return w;
}

/** A source's state: its levels so far this period, and its last frames, where it asks for them. */
interface Source {
  readonly name: string;
  readonly wave: number;
  readonly spectrum: number;
  readonly smoothing: number;
  /** The channels' mean, its last `max(wave, spectrum)` frames, `head` the next to write. */
  readonly history: Float32Array;
  head: number;
  peak: [number, number];
  sum: [number, number];
  count: number;
  /** A spectrum's scratch and its last magnitudes, before dB. */
  readonly window?: Float64Array;
  readonly re?: Float64Array;
  readonly im?: Float64Array;
  readonly last?: Float64Array;
}

const isPow2 = (n: number) => Number.isInteger(n) && n > 0 && (n & (n - 1)) === 0;

export function createTaps(options: TapsOptions): Taps {
  const rate = options.sampleRate;
  const hz = options.hz ?? TAP_HZ;
  if (!(hz > 0 && hz <= TAP_HZ)) throw new RangeError(`taps read more than 0 and at most ${TAP_HZ} times a second, not ${hz}`);
  if (!(rate > 0)) throw new RangeError(`a tap's sample rate is more than 0 Hz, not ${rate}`);
  const period = Math.ceil(rate / hz);
  const sources: Source[] = [];
  let position = 0;

  const open = (name: string, ask: TapAsk = {}) => {
    if (name !== MIX && !name.startsWith('voice:') && !name.startsWith('mix:')) throw new RangeError(`a tap's source is '${MIX}', 'voice:<name>' or 'mix:<name>', not '${name}'`);
    const wave = ask.wave ?? 0;
    const spectrum = ask.spectrum ?? 0;
    const smoothing = ask.smoothing ?? 0;
    if (wave && !(Number.isInteger(wave) && wave >= WAVE.fewest && wave <= WAVE.most)) throw new RangeError(`a waveform is ${WAVE.fewest} to ${WAVE.most} frames, not ${wave}`);
    if (spectrum && !(isPow2(spectrum) && spectrum >= SPECTRUM.fewest && spectrum <= SPECTRUM.most))
      throw new RangeError(`a spectrum is a power of two from ${SPECTRUM.fewest} to ${SPECTRUM.most} frames, not ${spectrum}`);
    if (!(smoothing >= 0 && smoothing <= 1)) throw new RangeError(`a spectrum's smoothing is 0 to 1, not ${smoothing}`);
    const was = sources.findIndex((s) => s.name === name);
    const size = Math.max(wave, spectrum);
    const s: Source = {
      name,
      wave,
      spectrum,
      smoothing,
      history: new Float32Array(size),
      head: 0,
      peak: was >= 0 ? sources[was]!.peak : [0, 0],
      sum: was >= 0 ? sources[was]!.sum : [0, 0],
      count: was >= 0 ? sources[was]!.count : 0,
      ...(spectrum ? { window: blackman(spectrum), re: new Float64Array(spectrum), im: new Float64Array(spectrum), last: new Float64Array(spectrum / 2) } : {}),
    };
    if (was >= 0) sources[was] = s;
    else sources.push(s);
  };

  /** A source's frames [from, to) of what was rendered from `at`, taken in. */
  const take = (s: Source, ch: readonly [Float32Array, Float32Array] | undefined, from: number, to: number) => {
    s.count += to - from;
    if (!ch) {
      // (silence: its last frames are zeros)
      for (let i = from; i < to && s.history.length; i++) ((s.history[s.head] = 0), (s.head = (s.head + 1) % s.history.length));
      return;
    }
    const [l, r] = ch;
    for (let i = from; i < to; i++) {
      const a = l[i]!;
      const b = r[i]!;
      if (Math.abs(a) > s.peak[0]) s.peak[0] = Math.abs(a);
      if (Math.abs(b) > s.peak[1]) s.peak[1] = Math.abs(b);
      s.sum[0] += a * a;
      s.sum[1] += b * b;
      if (s.history.length) {
        s.history[s.head] = (a + b) / 2;
        s.head = (s.head + 1) % s.history.length;
      }
    }
  };

  /** A source read at a period's end, its levels begun again. */
  const read = (s: Source): TapReading => {
    const n = Math.max(1, s.count);
    const H = s.history.length;
    // (the last `k` frames, oldest first)
    const last = (k: number, into: (i: number, v: number) => void) => {
      for (let i = 0; i < k; i++) into(i, s.history[(s.head - k + i + H) % H]!);
    };
    let wave: Float32Array | undefined;
    if (s.wave) {
      const w = new Float32Array(s.wave);
      last(s.wave, (i, v) => (w[i] = v));
      wave = w;
    }
    let spectrum: Float32Array | undefined;
    if (s.spectrum) {
      const N = s.spectrum;
      const re = s.re!;
      const im = s.im!;
      const win = s.window!;
      last(N, (i, v) => ((re[i] = v * win[i]!), (im[i] = 0)));
      fft(re, im);
      spectrum = new Float32Array(N / 2);
      const prev = s.last!;
      for (let k = 0; k < N / 2; k++) {
        const m = s.smoothing * prev[k]! + (1 - s.smoothing) * (Math.hypot(re[k]!, im[k]!) / N);
        prev[k] = m;
        spectrum[k] = 20 * Math.log10(m);
      }
    }
    const reading: TapReading = {
      source: s.name,
      peak: [s.peak[0], s.peak[1]],
      rms: [Math.sqrt(s.sum[0] / n), Math.sqrt(s.sum[1] / n)],
      ...(wave ? { wave } : {}),
      ...(spectrum ? { spectrum } : {}),
    };
    s.peak = [0, 0];
    s.sum = [0, 0];
    s.count = 0;
    return reading;
  };

  const feed = (rendered: Rendered, at: number): TapFrame[] => {
    if (at !== position) throw new RangeError(`taps are fed what follows what they were fed: frame ${position}, not ${at}`);
    const n = rendered.mix[0].length;
    const frames: TapFrame[] = [];
    let i = 0;
    while (i < n) {
      const end = (Math.floor(position / period) + 1) * period;
      const to = Math.min(n, i + (end - position));
      for (const s of sources) take(s, s.name === MIX ? rendered.mix : rendered.stems.get(s.name.startsWith('mix:') ? s.name : s.name.slice('voice:'.length)), i, to);
      position += to - i;
      i = to;
      if (position === end) frames.push({ frame: end, readings: sources.map(read) });
    }
    return frames;
  };

  return {
    period,
    get sources() {
      return sources.map((s) => s.name);
    },
    open,
    close: (name) => {
      const i = sources.findIndex((s) => s.name === name);
      if (i < 0) return false;
      sources.splice(i, 1);
      return true;
    },
    feed,
  };
}
