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
 * - **Hands** (decision 138, #1168): a strike where the finger lands; a damping hand, which moves every mode's Q to at
 *   most 2 and a spring's feedback to 0.1, one-poles of 20 ms on and 50 ms off, set at each 32-frame block; a bow, a
 *   white noise of 2 s from the cell's seed + 4, looped and read at the frame, into what reaches it from outside, its
 *   level a one-pole of 30 ms toward the hand's amount (0 to .6). Each falls on its frame, so chunks equal whole.
 *
 * - **Moved** (#1185): its ring (`setRing`, at a block: each mode's Q and its make-up, a spring's feedback, the board's
 *   ring) and its mallet (`setHard`, read at each strike through `hardAt`), as a body built so has them; Cell studio's
 *   resonator takes both as written.
 *
 * Left out of Cell studio's: the constant a millionth high it feeds every body to keep a browser's filters running
 * (a band-pass rejects it; here no filter stops), and its meter.
 */
import { Biquad } from './biquad';
import { BODIES, type Exciter } from './program';
import { seeded } from './seeded';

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
  /** Its frequency and Q undamped, as built or retuned. */
  f: number;
  q: number;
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
  /** Its feedback undamped (as its ring sets it), and as the damping hand leaves it now. */
  feedback: number;
  fb: number;
}

/** One body: an exciter, or the board. */
interface Body {
  readonly modes: Mode[];
  readonly spring: Spring | null;
  /** Its mallet (0 to 1) and its ring (s): as built, then as the cell's moving `hard=` and `ring=` set them (`setHard`, `setRing`). */
  hard: number;
  readonly shift: number;
  ring: number;
  /** Its pitch over the resonator's (a ratio: 2^(shift/12), or ½ for the board), for a retune. */
  readonly over: number;
  /** Whether its ring and its mallet are its own (an exciter's `ring=`, `hard=`): the cell's moving ones leave them. */
  readonly ownRing: boolean;
  readonly ownHard: boolean;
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
/** A spring's loop (s), and its feedback: as much as loses 60 dB over its ring, .92 at most. */
const SPRING_LOOP = 0.045;
const springFeedback = (ring: number) => Math.min(0.92, Math.pow(10, (-3 * SPRING_LOOP) / Math.max(0.2, ring)));
/** The board rings .15 of the resonator's ring, .3 s at least. */
const boardRing = (ring: number) => Math.max(0.3, ring * 0.15);

/** A damping hand's time constants (s): down, and lifted (Cell studio's). */
export const DAMP_ON = 0.02;
export const DAMP_OFF = 0.05;
/** What a damping hand leaves: each mode's Q at most this, a spring's feedback this. */
export const DAMPED_Q = 2;
export const DAMPED_FEEDBACK = 0.1;
/** A bow's level moves at this time constant (s), toward the hand's amount, at most `BOW_MAX`. */
export const BOW_TAU = 0.03;
export const BOW_MAX = 0.6;
/** A bow's noise loops after this long (s). */
const BOW_SECONDS = 2;
/** Q and a spring's feedback are set at each block of this many frames, counted from frame 0. */
const HAND_BLOCK = 32;

/** A hand waiting for its frame: a damp (1 down, 0 lifted) or a bow (its amount). */
interface Hand {
  readonly frame: number;
  readonly kind: 'damp' | 'bow';
  readonly value: number;
}

/** A resonator's cell as it needs it: its parameters, its pitch, its exciters, its seed (the bow's noise). */
export interface ResonatorCell {
  readonly params: Readonly<Record<string, number | string>>;
  readonly freq: number;
  readonly exciters?: readonly Exciter[];
  readonly seed?: number;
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
  private hands: Hand[] = [];
  /** The damping hand: how far down (0 to 1), where it is going, its per-frame pull there, and what Q was last set at. */
  private damping = 0;
  private dampTo = 0;
  private dampPull = 0;
  private dampSet = 0;
  /** The bow: its level, where it is going, its per-frame pull there, and its noise (made at the first bow). */
  private bowing = 0;
  private bowTo = 0;
  private readonly bowPull: number;
  private bowNoise: Float32Array | null = null;
  private readonly seed: number;
  /** Its ring (s) and its mallet (0 to 1), the cell's: as built, then as set (`setRing`, `setHard`). */
  private ring: number;
  private hard: number;
  /** Its mallet where a strike falls, read at the strike's frame (`hard=` moving, #1185): none, the one it has. */
  hardAt: ((frame: number) => number) | null = null;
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
    this.seed = c.seed ?? 0;
    this.bowPull = Math.exp(-1 / (BOW_TAU * rate));
    const type = params.body as string;
    const ring = num(params, 'ring') ?? 4;
    const hard = clamp01(num(params, 'hard') ?? 0.5);
    this.parts = (c.exciters ?? [{ shift: 0, params: {} }]).map((x) => {
      const t = typeof x.params.body === 'string' && BODIES[x.params.body] ? x.params.body : type;
      const own = (k: string) => num(x.params, k) ?? num(params, k);
      const b = this.body(t, Math.pow(2, x.shift / 12), own('ring') ?? ring, clamp01(own('hard') ?? hard), x.shift);
      return { ...b, ownRing: num(x.params, 'ring') !== undefined, ownHard: num(x.params, 'hard') !== undefined };
    });
    const boardType = typeof params.board === 'string' ? params.board : 'box';
    this.board = boardType !== 'none' && BODIES[boardType] ? this.body(boardType, 0.5, boardRing(ring), hard, 0) : null;
    this.ring = ring;
    this.hard = hard;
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
    for (const b of this.bodies()) this.place(b);
  }

  /**
   * How long it rings (s), moved while it rings (`ring=` moving, #1185): each mode's Q, and its sound made up by it, as a
   * body built with that ring has them (a spring's feedback too; the board rings .15 of it, .3 s at least); an exciter
   * with a ring of its own keeps it. Set at a block, as a knob turns.
   */
  setRing(ring: number): void {
    if (!(ring > 0) || ring === this.ring) return;
    this.ring = ring;
    for (const p of this.parts) if (!p.ownRing) this.ringAt(p, ring);
    if (this.board) this.ringAt(this.board, boardRing(ring));
  }

  /** Its mallet (0 felt to 1 steel), moved (`hard=` moving, #1185): what each strike from now on is struck with, and a spring's darkness; an exciter's own kept. */
  setHard(hard: number): void {
    const h = clamp01(hard);
    if (!Number.isFinite(hard) || h === this.hard) return;
    this.hard = h;
    for (const b of this.bodies())
      if (!b.ownHard) {
        b.hard = h;
        // (a low-pass's Q is its corner peak in dB: −6 dB has none)
        b.spring?.dark.set(3500 + h * 3000, -6, this.rate);
      }
  }

  private ringAt(b: Body, ring: number): void {
    b.ring = ring;
    if (b.spring) {
      b.spring.feedback = springFeedback(ring);
      b.spring.fb = b.spring.feedback + (DAMPED_FEEDBACK - b.spring.feedback) * this.dampSet;
    }
    this.place(b);
  }

  /** Each of a body's modes at its place for its fundamental and its ring: its frequency, its Q, its sound and its motion. */
  private place(b: Body): void {
    for (const m of b.modes) {
      const fm = this.f0 * b.over * m.ratio;
      const q = Math.max(1, (Math.PI * fm * Math.max(0.05, b.ring * m.t)) / 6.908);
      m.f = Math.min(fm, 18000);
      m.q = q;
      m.bp.set(m.f, this.damped(q), this.rate);
      m.sound = fm > 18000 ? 0 : m.a * q * 12;
      m.motion = fm > 18000 ? 0 : m.a;
    }
  }

  /** A mode's Q as the damping hand leaves it now (as Web Audio's Q moved by `setTargetAtTime`, its make-up kept). */
  private damped(q: number): number {
    return q + (Math.min(q, DAMPED_Q) - q) * this.dampSet;
  }

  /** Every mode's Q and every spring's feedback set to where the damping hand has them. */
  private setDamping(): void {
    this.dampSet = this.damping;
    for (const b of this.bodies()) {
      if (b.spring) b.spring.fb = b.spring.feedback + (DAMPED_FEEDBACK - b.spring.feedback) * this.damping;
      for (const m of b.modes) m.bp.set(m.f, this.damped(m.q), this.rate);
    }
  }

  private bodies(): Body[] {
    return this.board ? [...this.parts, this.board] : this.parts;
  }

  private body(type: string, over: number, ring: number, hard: number, shift: number): Body {
    const f = this.f0 * over;
    if (type === 'spring') {
      const chirp = Array.from({ length: 10 }, (_, i) => {
        const ap = new Biquad('allpass');
        ap.set(900 + i * 260, 0.7, this.rate);
        return ap;
      });
      const T = SPRING_LOOP;
      const dark = new Biquad('lowpass');
      // (a low-pass's Q is its corner peak in dB: −6 dB has none, so the loop dies away)
      dark.set(3500 + hard * 3000, -6, this.rate);
      const feedback = springFeedback(ring);
      const spring: Spring = { chirp, loop: new Delay(Math.round(T * this.rate)), dark, feedback, fb: feedback };
      return { modes: [], spring, hard, shift, ring, over, ownRing: false, ownHard: false, exc: 0, own: 0 };
    }
    const modes: Mode[] = [];
    for (const [r, t, a] of BODIES[type]!) {
      const fm = f * r;
      if (fm > 18000) continue;
      const q = Math.max(1, (Math.PI * fm * Math.max(0.05, ring * t)) / 6.908);
      const bp = new Biquad('bandpass');
      bp.set(fm, q, this.rate);
      modes.push({ bp, ratio: r, t, a, f: fm, q, sound: a * q * 12, motion: a, take: 1 });
    }
    return { modes, spring: null, hard, shift, ring, over, ownRing: false, ownHard: false, exc: 0, own: 0 };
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

  /** An exciter's pitch now (Hz): its fundamental's, shifted by its place in the braid. */
  pitchOf(part: number): number {
    return this.f0 * Math.pow(2, (this.parts[part]?.shift ?? 0) / 12);
  }

  /** The number of exciters it has: what a hand's `exciter` indexes. */
  get exciters(): number {
    return this.parts.length;
  }

  /** A damping hand down (`on`) or lifted at frame `frame`. Hands may come in any order; each waits for its frame. */
  damp(frame: number, on: boolean): void {
    this.hand({ frame, kind: 'damp', value: on ? 1 : 0 });
  }

  /** A bow at frame `frame`, its amount 0 to .6 (null lifts it). */
  bow(frame: number, amount: number | null): void {
    this.hand({ frame, kind: 'bow', value: amount === null ? 0 : Math.min(BOW_MAX, Math.max(0, amount)) });
  }

  /** Whether a hand holds it: down to damp it, or bowing (at any level not yet died away). */
  get held(): boolean {
    return this.dampTo > 0 || this.bowTo > 0 || this.bowing > 1e-6;
  }

  private hand(h: Hand): void {
    let i = this.hands.length;
    while (i > 0 && this.hands[i - 1]!.frame > h.frame) i--;
    this.hands.splice(i, 0, h);
  }

  /** Is it quiet with nothing to come: no strike or hand waiting or under way (what it still rings is the caller's to judge). */
  get idle(): boolean {
    return !this.waiting.length && !this.strikes.length && !this.hands.length && !this.held;
  }

  /** One frame: `ext` what drives it from outside (a mix, a resonator coupled to it); its sound, mono. */
  step(frame: number, ext: number): number {
    while (this.waiting[0] && this.waiting[0].frame <= frame) {
      const w = this.waiting.shift()!;
      if (this.hardAt) this.setHard(this.hardAt(w.frame));
      const body = this.parts[w.part]!;
      body.modes.forEach((m, k) => (m.take = 0.15 + 0.85 * Math.abs(Math.sin(Math.PI * w.x * (k + 1)))));
      const mallet = new Biquad('lowpass');
      // (a BiquadFilterNode's Q is 1 unless set: 1 dB)
      mallet.set(300 + body.hard * body.hard * 12000, 1, this.rate);
      this.strikes.push({ body, mallet, at: 0 });
    }
    while (this.hands[0] && this.hands[0].frame <= frame) {
      const h = this.hands.shift()!;
      if (h.kind === 'bow') this.bowTo = h.value;
      else if (h.value !== this.dampTo) {
        this.dampTo = h.value;
        this.dampPull = Math.exp(-1 / ((h.value ? DAMP_ON : DAMP_OFF) * this.rate));
      }
    }
    if (this.damping !== this.dampTo) {
      this.damping = this.dampTo + (this.damping - this.dampTo) * this.dampPull;
      if (Math.abs(this.damping - this.dampTo) < 1e-6) this.damping = this.dampTo;
    }
    if (frame % HAND_BLOCK === 0 && this.damping !== this.dampSet) this.setDamping();
    if (this.bowing !== this.bowTo) {
      this.bowing = this.bowTo + (this.bowing - this.bowTo) * this.bowPull;
      if (Math.abs(this.bowing - this.bowTo) < 1e-7) this.bowing = this.bowTo;
    }
    if (this.bowing > 0) {
      const noise = (this.bowNoise ??= this.noise());
      ext += this.bowing * noise[frame % noise.length]!;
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
      let x = b.exc + s.fb * s.dark.run(s.loop.read(), 0);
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

  /** The bow's noise: white, from the cell's seed + 4, as Cell studio's is. */
  private noise(): Float32Array {
    const random = seeded(this.seed + 4);
    return Float32Array.from({ length: Math.round(BOW_SECONDS * this.rate) }, () => random() * 2 - 1);
  }
}
