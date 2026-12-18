/**
 * A sound tape (`write=&mix`, decision 062's stage R3, #1059): a strip that a mix is written onto and heads read back,
 * looping where it has a `length=`. Pure and run a frame at a time, so a render in chunks is the render whole.
 *
 * It sounds as Cell studio's tape does (lifted from yggi/cell-studio src/audio/voice/tape.ts @ 55e03c8, its Web Audio
 * graph written as the samples it computes): what is written goes onto a bus with the tape's hiss (`hiss=`, pink noise,
 * each channel its own);
 * a loop of its length takes the bus back round through its wear, a low-pass at `tone=` (no corner: −6 dB), a
 * saturation that never adds gain (tanh(k x) / k, k = 1 + 4 · `drive=`, as a 2048-point curve), and what erasing leaves
 * (1 − `erase=`). Each head reads the bus `at=` seconds behind, its print-through `print=` as loud `printgap=` before it,
 * a flying head's place swinging by `wander=` at `wanderhz=`; dropouts (`dropout=` a second) dip every head to .08.
 * Every distance is divided by the tape's speed (`tapeSpeeds`), ramped from one point to the next as Web Audio ramps a
 * delay, read between two frames where it falls between them. Both channels, as a stereo bus carries them.
 *
 * Its strip may start full (decision 117): recordings laid end to end just behind the write head, a head at one as far
 * behind as its start.
 *
 * All of the bus a head can reach is kept: four times its longest distance and a second (`maxDelay`), 179 s at most, as
 * Cell studio's delays are bounded.
 *
 * A hand on its reel (decision 138, `scrub`): each read (a head, and its print-through) goes in 15 ms to the distance
 * the hand puts it at, then that distance grows with time, so a still hand is silence and a hand moved back faster than
 * time runs reads backwards. Let go, each read plays on at the distance it was left at until fresh tape reaches it (its
 * own distance on), then splices back to where the tape's speed puts it in 20 ms. A flying head doesn't wander while a
 * hand holds it. Left out of Cell studio's: a head's processors (decision 116, said by the renderer).
 */
import { Biquad } from './biquad';
import type { AudioTape } from './program';
import type { Sound } from './sounds';

/** The longest a head reaches back (s): Cell studio's delays' bound. */
export const TAPE_REACH = 179;
/** The longest strip a tape holds when play begins (s, decision 117): 180 s of stereo; a longer one is not laid. */
export const STRIP_REACH = 180;
/** Web Audio's render quantum: the least a delay in a loop delays (frames). */
const QUANTUM = 128;
/** A head's least distance (s). */
const NEAREST = 0.001;
/** A WaveShaper curve's points (Tone's default). */
const CURVE = 2048;

/** A delay's time over time: ramped linearly from one point to the next, held before the first and after the last. */
class Ramp {
  private points: { at: number; value: number }[] = [];
  private i = 0;
  constructor(private readonly value0: number) {}
  push(at: number, value: number): void {
    // (a point at or before one already given replaces those after it: windows may meet at their ends)
    while (this.points.length && this.points[this.points.length - 1]!.at >= at) this.points.pop();
    this.points.push({ at, value });
    if (this.i > this.points.length - 1) this.i = Math.max(0, this.points.length - 1);
  }
  at(t: number): number {
    const p = this.points;
    if (!p.length || t < p[0]!.at) return this.value0;
    while (this.i + 1 < p.length && p[this.i + 1]!.at <= t) this.i++;
    // (what is behind is dropped: times only grow)
    if (this.i > 64) {
      this.points = p.slice(this.i);
      this.i = 0;
    }
    const a = this.points[this.i]!;
    const b = this.points[this.i + 1];
    return b ? a.value + ((b.value - a.value) * (t - a.at)) / (b.at - a.at) : a.value;
  }
}

/** A gain moved by `setTargetAtTime`: toward each target from its time, by its time constant, a frame at a time. */
class Target {
  private events: { at: number; target: number; tau: number }[] = [];
  private now = { target: 1, tau: 1 };
  value = 1;
  set(at: number, target: number, tau: number): void {
    let i = this.events.length;
    while (i > 0 && this.events[i - 1]!.at > at) i--;
    this.events.splice(i, 0, { at, target, tau });
  }
  step(t: number, rate: number): number {
    while (this.events[0] && this.events[0].at <= t) this.now = this.events.shift()!;
    if (this.value !== this.now.target) {
      this.value += (this.now.target - this.value) * (1 - Math.exp(-1 / (this.now.tau * rate)));
      if (Math.abs(this.value - this.now.target) < 1e-12) this.value = this.now.target;
    }
    return this.value;
  }
}

/** A hand's ramp to its distance (s). */
export const SCRUB_RAMP = 0.015;
/** A read let go splices back in this long (s). */
export const SPLICE = 0.02;

/** A hand on one read: from `t0` it goes from `d0` to `d1` in `SCRUB_RAMP`, then grows; let go at `free`, held to `join`. */
interface Held {
  readonly t0: number;
  readonly d0: number;
  readonly d1: number;
  free?: { readonly d: number; readonly join: number };
}

/** A read of the bus: its distance as written (s), and a hand on it, if any. */
interface Read {
  readonly at: number;
  held: Held | null;
}

/** A hand waiting for its frame: where each read's distance goes (by its distance as written), or null to let go. */
interface Scrub {
  readonly frame: number;
  readonly delays: ((at: number) => number) | null;
}

interface Head {
  readonly name: string;
  readonly at: number;
  readonly wander: number;
  readonly wanderhz: number;
  readonly delay: Ramp;
  readonly print: Ramp | null;
  readonly gain: Target;
  /** Its read, and its print-through's: what a hand moves. */
  readonly read: Read;
  readonly printRead: Read | null;
  /** Its read this frame, each channel. */
  readonly out: [number, number];
}

/** A tape built from its settings (`AudioTape`); `key` says what it is built from, for a takeover to go on with it. */
export class SoundTape {
  readonly key: string;
  readonly name: string;
  readonly heads: readonly Head[];
  /** What is written to it this block, each channel (summed from the voices that record onto it). */
  readonly input: [Float64Array, Float64Array];
  private readonly bus: [Float32Array, Float32Array];
  private readonly size: number;
  private w = 0;
  private readonly loop: { readonly delay: Ramp; readonly loss: Biquad; readonly keep: number; readonly curve: Float32Array } | null;
  private readonly maxDelay: number;
  private readonly hiss: { readonly level: number; readonly noise: Float32Array } | null;
  /** Hiss stops on a tape let go, so it can ring out and go quiet. */
  hissing = true;
  /** How long its strip is, laid (frames; decision 117): 0 for a blank tape. */
  readonly stripFrames: number;

  /**
   * `strip`: the recordings its strip holds (`tp.strip`, decision 117), each the host's or undefined where none was handed
   * in (laid as nothing); at most `STRIP_REACH` seconds of them, or none is laid.
   */
  constructor(
    private readonly tp: AudioTape,
    private readonly rate: number,
    block: number,
    pink: Float32Array,
    strip: readonly (Sound | undefined)[] = [],
  ) {
    this.key = JSON.stringify(tp);
    this.name = tp.name;
    this.input = [new Float64Array(block), new Float64Array(block)];
    // (the strip, laid end to end just behind the write head: each recording at its frames from the strip's start)
    const laid = strip.map((x) => (x && x.channels.length ? framesAt(x, rate) : null));
    const starts: number[] = [];
    let whole = 0;
    for (const l of laid) {
      starts.push(whole);
      whole += l ? l[0].length : 0;
    }
    if (whole > STRIP_REACH * rate) {
      laid.fill(null);
      starts.fill(0);
      whole = 0;
    }
    this.stripFrames = whole;
    // (a head at a recording sits as far behind the write head as that recording's start)
    const ats = tp.heads.map((h) => {
      const i = h.start === undefined ? -1 : (tp.strip ?? []).indexOf(h.start);
      return i < 0 ? h.at : (whole - starts[i]!) / rate;
    });
    this.maxDelay = Math.max(Math.min(TAPE_REACH, Math.max(tp.length, ...ats, 0.05) * 4 + 1), whole / rate + 1);
    this.size = Math.ceil(this.maxDelay * rate) + 2;
    this.bus = [new Float32Array(this.size), new Float32Array(this.size)];
    laid.forEach((l, i) => {
      if (l) for (const ch of [0, 1] as const) this.bus[ch].set(l[ch], this.size - whole + starts[i]!);
    });
    this.hiss = tp.hiss > 0 ? { level: tp.hiss, noise: pink } : null;
    if (tp.length > 0) {
      const k = 1 + 4 * Math.max(0, tp.drive);
      const curve = Float32Array.from({ length: CURVE }, (_, i) => Math.tanh(((i / (CURVE - 1)) * 2 - 1) * k) / k);
      // (flat: a resonant corner would lift the loop's gain above what erasing leaves)
      const loss = new Biquad('lowpass');
      loss.set(tp.tone, -6, rate);
      this.loop = { delay: new Ramp(tp.length), loss, keep: 1 - tp.erase, curve };
    } else this.loop = null;
    this.heads = tp.heads.map((h, i) => ({
      name: h.head,
      at: Math.max(NEAREST, ats[i]!),
      wander: h.wander,
      wanderhz: h.wanderhz,
      delay: new Ramp(Math.max(NEAREST, ats[i]!)),
      print: tp.print > 0 && ats[i]! > tp.printgap ? new Ramp(ats[i]! - tp.printgap) : null,
      gain: new Target(),
      read: { at: Math.max(NEAREST, ats[i]!), held: null },
      printRead: tp.print > 0 && ats[i]! > tp.printgap ? { at: ats[i]! - tp.printgap, held: null } : null,
      out: [0, 0],
    }));
  }

  private clamp(v: number): number {
    return Math.min(this.maxDelay - 0.01, Math.max(NEAREST, v));
  }

  /** Its speed at these points (player seconds): every distance divided by it, ramped to there; dropouts where they fall. */
  speed(points: readonly { readonly at: number; readonly speed: number }[]): void {
    const hash = (k: number) => {
      const x = Math.sin(k * 127.1 + this.name.length * 311.7) * 43758.5453;
      return x - Math.floor(x);
    };
    for (const p of points) {
      if (!Number.isFinite(p.at) || !Number.isFinite(p.speed)) continue;
      const speed = Math.max(0.02, p.speed);
      if (this.loop) this.loop.delay.push(p.at, this.clamp(this.tp.length / speed));
      for (const h of this.heads) {
        if (h.wander > 0) h.delay.push(p.at, this.clamp((h.at + h.wander * Math.sin(2 * Math.PI * h.wanderhz * p.at)) / speed));
        else h.delay.push(p.at, this.clamp(h.at / speed));
        if (h.print) h.print.push(p.at, this.clamp((h.at - this.tp.printgap) / speed));
      }
      if (this.tp.dropout > 0 && hash(Math.floor(p.at * 20)) < this.tp.dropout / 20)
        for (const h of this.heads) {
          h.gain.set(p.at, 0.08, 0.005);
          h.gain.set(p.at + 0.03 + hash(Math.floor(p.at * 20) + 7) * 0.05, 1, 0.01);
        }
    }
  }

  /** The bus `seconds` ago on channel `ch`, read between two frames where it falls between them. */
  private at(ch: 0 | 1, seconds: number, least: number): number {
    const exact = seconds * this.rate;
    // (a distance a whole number of frames but for rounding reads that frame: a head at a recording reads it as laid)
    const d = Math.max(least, Math.abs(exact - Math.round(exact)) < 1e-6 ? Math.round(exact) : exact);
    const whole = Math.floor(d);
    const frac = d - whole;
    const z = this.bus[ch];
    const a = (((this.w - whole) % this.size) + this.size) % this.size;
    const b = (a - 1 + this.size) % this.size;
    return z[a]! * (1 - frac) + z[b]! * frac;
  }

  private scrubs: Scrub[] = [];

  /**
   * A hand on its reel at frame `frame` (decision 138): `delays` gives each read's distance (s) by its distance as
   * written, where the hand holds the tape then; null lets go. Hands may come in any order; each waits for its frame.
   */
  scrub(frame: number, delays: ((at: number) => number) | null): void {
    let i = this.scrubs.length;
    while (i > 0 && this.scrubs[i - 1]!.frame > frame) i--;
    this.scrubs.splice(i, 0, { frame, delays });
  }

  /** Whether a hand holds it, or a read it let go hasn't spliced back yet. */
  get held(): boolean {
    return this.heads.some((h) => !!h.read.held || !!h.printRead?.held);
  }

  /** A read's distance at `t`: the hand's where one holds it, else `normal`. */
  private distance(r: Read, t: number, normal: number): number {
    const h = r.held;
    if (!h) return normal;
    if (h.free) {
      if (t < h.free.join) return h.free.d;
      if (t < h.free.join + SPLICE) return h.free.d + ((normal - h.free.d) * (t - h.free.join)) / SPLICE;
      r.held = null;
      return normal;
    }
    if (t < h.t0 + SCRUB_RAMP) return h.d0 + ((h.d1 - h.d0) * (t - h.t0)) / SCRUB_RAMP;
    return this.clamp(h.d1 + (t - h.t0 - SCRUB_RAMP));
  }

  private hand(r: Read, t: number, now: number, delays: ((at: number) => number) | null): void {
    if (delays) r.held = { t0: t, d0: now, d1: this.clamp(delays(r.at)) };
    else if (r.held && !r.held.free) r.held.free = { d: now, join: t + (now > r.at ? r.at : 0) };
  }

  /** Each head's read at `frame` (`heads[].out`): what was written at least a frame before. */
  read(frame: number): void {
    const t = frame / this.rate;
    while (this.scrubs[0] && this.scrubs[0].frame <= frame) {
      const sc = this.scrubs.shift()!;
      for (const h of this.heads) {
        this.hand(h.read, t, this.distance(h.read, t, h.delay.at(t)), sc.delays);
        if (h.printRead && h.print) this.hand(h.printRead, t, this.distance(h.printRead, t, h.print.at(t)), sc.delays);
      }
    }
    for (const h of this.heads) {
      const g = h.gain.step(t, this.rate);
      const d = this.distance(h.read, t, h.delay.at(t));
      const p = h.print && h.printRead ? this.distance(h.printRead, t, h.print.at(t)) : undefined;
      for (const ch of [0, 1] as const) h.out[ch] = g * (this.at(ch, d, 1) + (p !== undefined ? this.tp.print * this.at(ch, p, 1) : 0));
    }
  }

  /** Write `frame`, `i` its place in the block: what is recorded (`input`), the hiss, and the loop come round. */
  write(frame: number, i: number): void {
    const t = frame / this.rate;
    // (a channel's hiss its own, as a stereo noise source's: the right reads the noise half its length on)
    const h = this.hiss && this.hissing ? this.hiss : null;
    for (const ch of [0, 1] as const) {
      let x = this.input[ch][i]! + (h ? h.level * h.noise[(frame + (ch ? h.noise.length >> 1 : 0)) % h.noise.length]! : 0);
      this.input[ch][i] = 0;
      const loop = this.loop;
      // (round the loop: a delay in a cycle, a render quantum at least)
      if (loop) x += loop.keep * shape(loop.curve, loop.loss.run(this.at(ch, loop.delay.at(t), QUANTUM), ch));
      this.bus[ch][this.w] = x;
    }
    this.w = (this.w + 1) % this.size;
  }
}

/** A WaveShaper's curve read as Web Audio reads it: between its points, its ends beyond them. */
function shape(curve: Float32Array, x: number): number {
  const n = curve.length;
  const v = ((n - 1) / 2) * (x + 1);
  if (v <= 0) return curve[0]!;
  if (v >= n - 1) return curve[n - 1]!;
  const k = Math.floor(v);
  const f = v - k;
  return (1 - f) * curve[k]! + f * curve[k + 1]!;
}

/**
 * A recording's frames at the render's rate, both channels (a mono one on each, as recorded): as it is where its rate is
 * the render's, else read at the ratio of the two, cubic (Catmull-Rom) through the four nearest frames, as a sampler
 * voice reads one (decision 115).
 */
function framesAt(sound: Sound, rate: number): [Float32Array, Float32Array] {
  const chans = sound.channels;
  const one = (c: Float32Array): Float32Array => {
    if (sound.rate === rate) return c;
    const n = Math.round((c.length * rate) / sound.rate);
    const ratio = sound.rate / rate;
    const at = (k: number) => c[Math.min(c.length - 1, Math.max(0, k))]!;
    return Float32Array.from({ length: n }, (_, i) => {
      const x = i * ratio;
      const k = Math.floor(x);
      const f = x - k;
      const [a, b, cc, d] = [at(k - 1), at(k), at(k + 1), at(k + 2)];
      return b + 0.5 * f * (cc - a + f * (2 * a - 5 * b + 4 * cc - d + f * (3 * (b - cc) + d - a)));
    });
  };
  const left = one(chans[0]!);
  return [left, chans[1] ? one(chans[1]) : left];
}
