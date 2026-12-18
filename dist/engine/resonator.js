import { Biquad } from "./biquad.js";
import { BODIES } from "./program.js";
import { seeded } from "./seeded.js";
const QUANTUM = 128;
const BOARD_DELAY = 0.002;
const COUPLE_DELAY = 0.003;
export const DRIVE = 0.1;
export const COUPLING = 0.02;
export class Delay {
    frames;
    buf;
    w = 0;
    constructor(frames) {
        this.frames = frames;
        this.buf = new Float64Array(frames + 1);
    }
    read() {
        const i = this.w - this.frames;
        return this.buf[i < 0 ? i + this.buf.length : i];
    }
    write(x) {
        this.buf[this.w] = x;
        this.w = this.w + 1 === this.buf.length ? 0 : this.w + 1;
    }
}
export const loopDelay = (seconds, rate) => new Delay(Math.max(QUANTUM, Math.round(seconds * rate)));
const MALLET_TAIL = 2048;
const num = (p, k) => (typeof p[k] === 'number' ? p[k] : undefined);
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const SPRING_LOOP = 0.045;
const springFeedback = (ring) => Math.min(0.92, Math.pow(10, (-3 * SPRING_LOOP) / Math.max(0.2, ring)));
const boardRing = (ring) => Math.max(0.3, ring * 0.15);
export const DAMP_ON = 0.02;
export const DAMP_OFF = 0.05;
export const DAMPED_Q = 2;
export const DAMPED_FEEDBACK = 0.1;
export const BOW_TAU = 0.03;
export const BOW_MAX = 0.6;
const BOW_SECONDS = 2;
const HAND_BLOCK = 32;
export const isBody = (c) => !!c?.voice && typeof c.params.body === 'string' && !!BODIES[c.params.body];
export class Resonator {
    rate;
    f0;
    parts;
    board;
    k;
    spread;
    burst;
    toBoard;
    fromBoard;
    waiting = [];
    strikes = [];
    hands = [];
    damping = 0;
    dampTo = 0;
    dampPull = 0;
    dampSet = 0;
    bowing = 0;
    bowTo = 0;
    bowPull;
    bowNoise = null;
    seed;
    ring;
    hard;
    hardAt = null;
    motion = 0;
    coupled;
    constructor(c, rate) {
        this.rate = rate;
        const params = c.params;
        this.f0 = c.freq > 0 ? c.freq : 440;
        this.seed = c.seed ?? 0;
        this.bowPull = Math.exp(-1 / (BOW_TAU * rate));
        const type = params.body;
        const ring = num(params, 'ring') ?? 4;
        const hard = clamp01(num(params, 'hard') ?? 0.5);
        this.parts = (c.exciters ?? [{ shift: 0, params: {} }]).map((x) => {
            const t = typeof x.params.body === 'string' && BODIES[x.params.body] ? x.params.body : type;
            const own = (k) => num(x.params, k) ?? num(params, k);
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
    tune(f0) {
        if (!(f0 > 0) || f0 === this.f0)
            return;
        this.f0 = f0;
        for (const b of this.bodies())
            this.place(b);
    }
    setRing(ring) {
        if (!(ring > 0) || ring === this.ring)
            return;
        this.ring = ring;
        for (const p of this.parts)
            if (!p.ownRing)
                this.ringAt(p, ring);
        if (this.board)
            this.ringAt(this.board, boardRing(ring));
    }
    setHard(hard) {
        const h = clamp01(hard);
        if (!Number.isFinite(hard) || h === this.hard)
            return;
        this.hard = h;
        for (const b of this.bodies())
            if (!b.ownHard) {
                b.hard = h;
                b.spring?.dark.set(3500 + h * 3000, -6, this.rate);
            }
    }
    ringAt(b, ring) {
        b.ring = ring;
        if (b.spring) {
            b.spring.feedback = springFeedback(ring);
            b.spring.fb = b.spring.feedback + (DAMPED_FEEDBACK - b.spring.feedback) * this.dampSet;
        }
        this.place(b);
    }
    place(b) {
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
    damped(q) {
        return q + (Math.min(q, DAMPED_Q) - q) * this.dampSet;
    }
    setDamping() {
        this.dampSet = this.damping;
        for (const b of this.bodies()) {
            if (b.spring)
                b.spring.fb = b.spring.feedback + (DAMPED_FEEDBACK - b.spring.feedback) * this.damping;
            for (const m of b.modes)
                m.bp.set(m.f, this.damped(m.q), this.rate);
        }
    }
    bodies() {
        return this.board ? [...this.parts, this.board] : this.parts;
    }
    body(type, over, ring, hard, shift) {
        const f = this.f0 * over;
        if (type === 'spring') {
            const chirp = Array.from({ length: 10 }, (_, i) => {
                const ap = new Biquad('allpass');
                ap.set(900 + i * 260, 0.7, this.rate);
                return ap;
            });
            const T = SPRING_LOOP;
            const dark = new Biquad('lowpass');
            dark.set(3500 + hard * 3000, -6, this.rate);
            const feedback = springFeedback(ring);
            const spring = { chirp, loop: new Delay(Math.round(T * this.rate)), dark, feedback, fb: feedback };
            return { modes: [], spring, hard, shift, ring, over, ownRing: false, ownHard: false, exc: 0, own: 0 };
        }
        const modes = [];
        for (const [r, t, a] of BODIES[type]) {
            const fm = f * r;
            if (fm > 18000)
                continue;
            const q = Math.max(1, (Math.PI * fm * Math.max(0.05, ring * t)) / 6.908);
            const bp = new Biquad('bandpass');
            bp.set(fm, q, this.rate);
            modes.push({ bp, ratio: r, t, a, f: fm, q, sound: a * q * 12, motion: a, take: 1 });
        }
        return { modes, spring: null, hard, shift, ring, over, ownRing: false, ownHard: false, exc: 0, own: 0 };
    }
    nearest(freq) {
        const semis = 12 * Math.log2(Math.max(1e-6, freq) / this.f0);
        let best = 0;
        this.parts.forEach((p, i) => {
            if (Math.abs(p.shift - semis) < Math.abs(this.parts[best].shift - semis))
                best = i;
        });
        return best;
    }
    strike(frame, part, x) {
        if (!this.parts[part])
            return;
        let i = this.waiting.length;
        while (i > 0 && this.waiting[i - 1].frame > frame)
            i--;
        this.waiting.splice(i, 0, { frame, part, x: clamp01(x) });
    }
    pitchOf(part) {
        return this.f0 * Math.pow(2, (this.parts[part]?.shift ?? 0) / 12);
    }
    get exciters() {
        return this.parts.length;
    }
    damp(frame, on) {
        this.hand({ frame, kind: 'damp', value: on ? 1 : 0 });
    }
    bow(frame, amount) {
        this.hand({ frame, kind: 'bow', value: amount === null ? 0 : Math.min(BOW_MAX, Math.max(0, amount)) });
    }
    get held() {
        return this.dampTo > 0 || this.bowTo > 0 || this.bowing > 1e-6;
    }
    hand(h) {
        let i = this.hands.length;
        while (i > 0 && this.hands[i - 1].frame > h.frame)
            i--;
        this.hands.splice(i, 0, h);
    }
    get idle() {
        return !this.waiting.length && !this.strikes.length && !this.hands.length && !this.held;
    }
    step(frame, ext) {
        while (this.waiting[0] && this.waiting[0].frame <= frame) {
            const w = this.waiting.shift();
            if (this.hardAt)
                this.setHard(this.hardAt(w.frame));
            const body = this.parts[w.part];
            body.modes.forEach((m, k) => (m.take = 0.15 + 0.85 * Math.abs(Math.sin(Math.PI * w.x * (k + 1)))));
            const mallet = new Biquad('lowpass');
            mallet.set(300 + body.hard * body.hard * 12000, 1, this.rate);
            this.strikes.push({ body, mallet, at: 0 });
        }
        while (this.hands[0] && this.hands[0].frame <= frame) {
            const h = this.hands.shift();
            if (h.kind === 'bow')
                this.bowTo = h.value;
            else if (h.value !== this.dampTo) {
                this.dampTo = h.value;
                this.dampPull = Math.exp(-1 / ((h.value ? DAMP_ON : DAMP_OFF) * this.rate));
            }
        }
        if (this.damping !== this.dampTo) {
            this.damping = this.dampTo + (this.damping - this.dampTo) * this.dampPull;
            if (Math.abs(this.damping - this.dampTo) < 1e-6)
                this.damping = this.dampTo;
        }
        if (frame % HAND_BLOCK === 0 && this.damping !== this.dampSet)
            this.setDamping();
        if (this.bowing !== this.bowTo) {
            this.bowing = this.bowTo + (this.bowing - this.bowTo) * this.bowPull;
            if (Math.abs(this.bowing - this.bowTo) < 1e-7)
                this.bowing = this.bowTo;
        }
        if (this.bowing > 0) {
            const noise = (this.bowNoise ??= this.noise());
            ext += this.bowing * noise[frame % noise.length];
        }
        const outside = ext * this.spread;
        const board = this.board;
        if (board) {
            board.exc = outside + this.k * this.toBoard.read();
            const back = this.k * this.fromBoard.read();
            for (const p of this.parts)
                p.exc = back;
        }
        else
            for (const p of this.parts)
                p.exc = outside;
        if (this.strikes.length) {
            for (const s of this.strikes)
                s.body.exc += s.mallet.run(s.at < this.burst.length ? this.burst[s.at] : 0, 0);
            for (const s of this.strikes)
                s.at++;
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
            this.toBoard.write(parts);
            this.fromBoard.write(board.own);
        }
        this.motion = motion;
        this.coupled.write(motion);
        return out;
    }
    run(b) {
        if (b.spring) {
            const s = b.spring;
            let x = b.exc + s.fb * s.dark.run(s.loop.read(), 0);
            for (const ap of s.chirp)
                x = ap.run(x, 0);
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
    noise() {
        const random = seeded(this.seed + 4);
        return Float32Array.from({ length: Math.round(BOW_SECONDS * this.rate) }, () => random() * 2 - 1);
    }
}
