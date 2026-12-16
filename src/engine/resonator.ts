/**
 * A resonator (`body=`, decision 062's stage R3, #494): its exciters, one body each, tuned by its braid and coupled
 * through a board they share; struck by notes, driven by sound (`excite=`), rung by a resonator it is coupled to
 * (`couple=`). Pure and run a sample at a time, so a render in chunks is the render whole.
 *
 * It sounds as Cell studio's resonator does (lifted from yggi/cell-studio src/audio/voice/resonator.ts @ 55e03c8, its
 * Web Audio graph written as the samples that graph computes):
 * - **A body of modes** (`BODIES`): a band-pass a mode, at the exciter's pitch times its ratio, its Q from how long it
 *   rings (`ring=` times the mode's share, 60 dB down: Q = π f T / 6.908, at least 1); its sound made up by its
 *   amplitude times Q times 12 (a narrow band catches little of a strike), its motion at its amplitude alone.
 * - **A spring**: ten all-passes (a chirp, high before low), round a loop of 45 ms through a dark low-pass, fed back
 *   by as much as loses 60 dB over `ring=` seconds (0.92 at most); its sound at 1.2.
 * - **The board** (`board=`, a box an octave below unless said, or `none`): each exciter's motion into it and its
 *   motion into each exciter, through 2 ms, at `coupling=` (0.08 unless said, 0.2 at most). What reaches the resonator
 *   from outside goes into the board, or with none into every exciter at 1/√n.
 * - **A strike**: a half-sine 0.3 ms long through a mallet's low-pass at 300 + hard² · 12000 Hz, into the exciter
 *   nearest the note's pitch; where it is struck (`x`, 0 to 1; a note strikes at .5) sets how strongly each mode
 *   takes it from then on, 0.15 + 0.85 |sin(π x (k + 1))|.
 * - **A delay in a loop** is one render quantum (128 frames) at least, as Web Audio's is: the board's 2 ms and a
 *   coupling's 3 ms are each read so.
 *
 * Left out of Cell studio's: the constant a millionth high it feeds every body to keep a browser's filters running
 * (a band-pass rejects it; here no filter stops), the bow and the damping hand (#1074 rung 4's hands), and its meter.
 */
import { Biquad } from './biquad';
import { BODIES, type Exciter } from './program';

/** Web Audio's render quantum: the least a delay in a loop delays (frames). */
const QUANTUM = 128;
/** The board's links (s). */
const BOARD_DELAY = 0.002;
/** A coupling's link between two resonators (s). */
const COUPLE_DELAY = 0.003;
/** A sound driving a body enters at a tenth: a bed under what drives it, not over it (Cell studio's `driveScale`). */
export const DRIVE = 0.1;
/** Coupled resonators' `coupling=` where a line doesn't say (Cell studio's wiring). */
export const COUPLING = 0.02;

/** A delay line: what was written `frames` frames ago. */
export class Delay {
  private readonly buf: Float64Array;
  private w = 0;
  constructor(readonly frames: number) {
    this.buf = new Float64Array(frames + 1);
  }
  read(): number {
    const i = this.w - this.frames;
    return this.buf[i < 0 ? i + this.buf.length : i]!;
  }
  write(x: number): void {
    this.buf[this.w] = x;
    this.w = this.w + 1 === this.buf.length ? 0 : this.w + 1;
  }
}

/** A delay of `seconds` in a loop, at `rate`: a render quantum at least, as Web Audio's. */
export const loopDelay = (seconds: number, rate: number) => new Delay(Math.max(QUANTUM, Math.round(seconds * rate)));

interface Mode {
  readonly bp: Biquad;
  /** Its ratio to its body's pitch, its share of the ring, and its amplitude (`BODIES`): what a retune reads. */
  readonly ratio: number;
  readonly t: number;
  readonly a: number;
  /** Its sound (a · q · 12) and its motion (a); both 0 where a retune puts it above 18 kHz. */
  sound: number;
  motion: number;
  /** How strongly it takes what excites it: set where it is struck. */
  take: number;
}

interface Spring {
  readonly chirp: Biquad[];
  readonly loop: Delay;
  readonly dark: Biquad;
  readonly feedback: number;
}

/** One body: an exciter, or the board. */
interface Body {
  readonly modes: Mode[];
  readonly spring: Spring | null;
  readonly hard: number;
  readonly shift: number;
  /** Its ring (s) and its pitch over the resonator's (a ratio: 2^(shift/12), or ½ for the board), for a retune. */
  readonly ring: number;
  readonly over: number;
  /** What excites it this frame, and its motion. */
  exc: number;
  own: number;
}

/** A strike under way: its mallet, the body it strikes, and how far into the burst it is. */
interface Strike {
  readonly body: Body;
  readonly mallet: Biquad;
  at: number;
}

/** A strike waiting for its frame. */
interface Waiting {
  readonly frame: number;
  readonly part: number;
  readonly x: number;
}

/** The longest a mallet's low-pass rings after its burst (frames): its tail is far below hearing by then. */
const MALLET_TAIL = 2048;

const num = (p: Readonly<Record<string, number | string>>, k: string): number | undefined => (typeof p[k] === 'number' ? (p[k] as number) : undefined);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** A resonator's cell as it needs it: its parameters, its pitch, its exciters. */
export interface ResonatorCell {
  readonly params: Readonly<Record<string, number | string>>;
  readonly freq: number;
  readonly exciters?: readonly Exciter[];
}

/** Is it a resonator: a voice whose `body=` is one of `BODIES`. */
export const isBody = (c: { readonly voice?: unknown; readonly params: Readonly<Record<string, number | string>> } | undefined): boolean =>
  !!c?.voice && typeof c.params.body === 'string' && !!BODIES[c.params.body];

export class Resonator {
  /** Its fundamental (Hz): as built, then as tuned (`tune`). */
  f0: number;
  private readonly parts: Body[];
  private readonly board: Body | null;
  private readonly k: number;
  private readonly spread: number;
  private readonly burst: Float64Array;
  private readonly toBoard: Delay | null;
  private readonly fromBoard: Delay | null;
  private waiting: Waiting[] = [];
  private strikes: Strike[] = [];
  /** Its motion this frame: what a resonator coupled to it feels. */
  motion = 0;
  /** Its motion as a coupled resonator reads it, a coupling's delay ago. */
  readonly coupled: Delay;

  constructor(
    c: ResonatorCell,
    private readonly rate: number,
  ) {
    const params = c.params;
    this.f0 = c.freq > 0 ? c.freq : 440;
    const type = params.body as string;
    const ring = num(params, 'ring') ?? 4;
    const hard = clamp01(num(params, 'hard') ?? 0.5);
    this.parts = (c.exciters ?? [{ shift: 0, params: {} }]).map((x) => {
      const t = typeof x.params.body === 'string' && BODIES[x.params.body] ? x.params.body : type;
      const own = (k: string) => num(x.params, k) ?? num(params, k);
      return this.body(t, Math.pow(2, x.shift / 12), own('ring') ?? ring, clamp01(own('hard') ?? hard), x.shift);
    });
    const boardType = typeof params.board === 'string' ? params.board : 'box';
    this.board = boardType !== 'none' && BODIES[boardType] ? this.body(boardType, 0.5, Math.max(0.3, ring * 0.15), hard, 0) : null;
    this.k = Math.min(0.2, Math.max(0, num(params, 'coupling') ?? 0.08));
    this.spread = this.board ? 1 : 1 / Math.sqrt(this.parts.length);
    this.toBoard = this.board ? loopDelay(BOARD_DELAY, rate) : null;
    this.fromBoard = this.board ? loopDelay(BOARD_DELAY, rate) : null;
    this.coupled = loopDelay(COUPLE_DELAY, rate);
    const n = Math.max(4, Math.round(rate * 0.0003));
    this.burst = Float64Array.from({ length: n }, (_, i) => Math.sin((Math.PI * (i + 0.5)) / n));
  }

  /**
   * Its fundamental moved while it rings (decision 130, the owner 2026-12-16: "retune it in place"): each mode set to its
   * place at the new pitch, its ring and its level as a body built there has them, what it rings kept. A mode built above
   * 18 kHz stays out; one a retune puts above it falls silent until it comes back down.
   */
  tune(f0: number): void {
    if (!(f0 > 0) || f0 === this.f0) return;
    this.f0 = f0;
    for (const b of [...this.parts, ...(this.board ? [this.board] : [])])
      for (const m of b.modes) {
        const fm = f0 * b.over * m.ratio;
        const q = Math.max(1, (Math.PI * fm * Math.max(0.05, b.ring * m.t)) / 6.908);
        m.bp.set(Math.min(fm, 18000), q, this.rate);
        m.sound = fm > 18000 ? 0 : m.a * q * 12;
        m.motion = fm > 18000 ? 0 : m.a;
      }
  }

  private body(type: string, over: number, ring: number, hard: number, shift: number): Body {
    const f = this.f0 * over;
    if (type === 'spring') {
      const chirp = Array.from({ length: 10 }, (_, i) => {
        const ap = new Biquad('allpass');
        ap.set(900 + i * 260, 0.7, this.rate);
        return ap;
      });
      const T = 0.045;
      const dark = new Biquad('lowpass');
      // (a low-pass's Q is its corner peak in dB: −6 dB has none, so the loop dies away)
      dark.set(3500 + hard * 3000, -6, this.rate);
      const spring: Spring = { chirp, loop: new Delay(Math.round(T * this.rate)), dark, feedback: Math.min(0.92, Math.pow(10, (-3 * T) / Math.max(0.2, ring))) };
      return { modes: [], spring, hard, shift, ring, over, exc: 0, own: 0 };
    }
    const modes: Mode[] = [];
    for (const [r, t, a] of BODIES[type]!) {
      const fm = f * r;
      if (fm > 18000) continue;
      const q = Math.max(1, (Math.PI * fm * Math.max(0.05, ring * t)) / 6.908);
      const bp = new Biquad('bandpass');
      bp.set(fm, q, this.rate);
      modes.push({ bp, ratio: r, t, a, sound: a * q * 12, motion: a, take: 1 });
    }
    return { modes, spring: null, hard, shift, ring, over, exc: 0, own: 0 };
  }

  /** The exciter a note of `freq` Hz plays: the nearest by pitch. */
  nearest(freq: number): number {
    const semis = 12 * Math.log2(Math.max(1e-6, freq) / this.f0);
    let best = 0;
    this.parts.forEach((p, i) => {
      if (Math.abs(p.shift - semis) < Math.abs(this.parts[best]!.shift - semis)) best = i;
    });
    return best;
  }

  /** Strike exciter `part` at frame `frame`, at `x` (0 to 1). Strikes may come in any order; each waits for its frame. */
  strike(frame: number, part: number, x: number): void {
    if (!this.parts[part]) return;
    let i = this.waiting.length;
    while (i > 0 && this.waiting[i - 1]!.frame > frame) i--;
    this.waiting.splice(i, 0, { frame, part, x: clamp01(x) });
  }

  /** Is it quiet with nothing to come: no strike waiting or under way (what it still rings is the caller's to judge). */
  get idle(): boolean {
    return !this.waiting.length && !this.strikes.length;
  }

  /** One frame: `ext` what drives it from outside (a mix, a resonator coupled to it); its sound, mono. */
  step(frame: number, ext: number): number {
    while (this.waiting[0] && this.waiting[0].frame <= frame) {
      const w = this.waiting.shift()!;
      const body = this.parts[w.part]!;
      body.modes.forEach((m, k) => (m.take = 0.15 + 0.85 * Math.abs(Math.sin(Math.PI * w.x * (k + 1)))));
      const mallet = new Biquad('lowpass');
      // (a BiquadFilterNode's Q is 1 unless set: 1 dB)
      mallet.set(300 + body.hard * body.hard * 12000, 1, this.rate);
      this.strikes.push({ body, mallet, at: 0 });
    }
    const outside = ext * this.spread;
    const board = this.board;
    if (board) {
      board.exc = outside + this.k * this.toBoard!.read();
      const back = this.k * this.fromBoard!.read();
      for (const p of this.parts) p.exc = back;
    } else for (const p of this.parts) p.exc = outside;
    if (this.strikes.length) {
      for (const s of this.strikes) s.body.exc += s.mallet.run(s.at < this.burst.length ? this.burst[s.at]! : 0, 0);
      for (const s of this.strikes) s.at++;
      this.strikes = this.strikes.filter((s) => s.at < this.burst.length + MALLET_TAIL);
    }
    let out = 0;
    let parts = 0;
    for (const p of this.parts) {
      out += this.run(p);
      parts += p.own;
    }
    let motion = parts;
    if (board) {
      out += this.run(board);
      motion += board.own;
      this.toBoard!.write(parts);
      this.fromBoard!.write(board.own);
    }
    this.motion = motion;
    this.coupled.write(motion);
    return out;
  }

  /** A body's sound this frame, its motion left in `own`. */
  private run(b: Body): number {
    if (b.spring) {
      const s = b.spring;
      let x = b.exc + s.feedback * s.dark.run(s.loop.read(), 0);
      for (const ap of s.chirp) x = ap.run(x, 0);
      s.loop.write(x);
      b.own = 1.2 * x;
      return 1.2 * x;
    }
    let out = 0;
    let own = 0;
    for (const m of b.modes) {
      const y = m.bp.run(m.take * b.exc, 0);
      out += m.sound * y;
      own += m.motion * y;
    }
    b.own = own;
    return out;
  }
}
