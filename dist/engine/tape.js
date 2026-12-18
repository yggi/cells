import { Biquad } from "./biquad.js";
export const TAPE_REACH = 179;
export const STRIP_REACH = 180;
const QUANTUM = 128;
const NEAREST = 0.001;
const CURVE = 2048;
class Ramp {
    value0;
    points = [];
    i = 0;
    constructor(value0) {
        this.value0 = value0;
    }
    push(at, value) {
        while (this.points.length && this.points[this.points.length - 1].at >= at)
            this.points.pop();
        this.points.push({ at, value });
        if (this.i > this.points.length - 1)
            this.i = Math.max(0, this.points.length - 1);
    }
    at(t) {
        const p = this.points;
        if (!p.length || t < p[0].at)
            return this.value0;
        while (this.i + 1 < p.length && p[this.i + 1].at <= t)
            this.i++;
        if (this.i > 64) {
            this.points = p.slice(this.i);
            this.i = 0;
        }
        const a = this.points[this.i];
        const b = this.points[this.i + 1];
        return b ? a.value + ((b.value - a.value) * (t - a.at)) / (b.at - a.at) : a.value;
    }
}
class Target {
    events = [];
    now = { target: 1, tau: 1 };
    value = 1;
    set(at, target, tau) {
        let i = this.events.length;
        while (i > 0 && this.events[i - 1].at > at)
            i--;
        this.events.splice(i, 0, { at, target, tau });
    }
    step(t, rate) {
        while (this.events[0] && this.events[0].at <= t)
            this.now = this.events.shift();
        if (this.value !== this.now.target) {
            this.value += (this.now.target - this.value) * (1 - Math.exp(-1 / (this.now.tau * rate)));
            if (Math.abs(this.value - this.now.target) < 1e-12)
                this.value = this.now.target;
        }
        return this.value;
    }
}
export const SCRUB_RAMP = 0.015;
export const SPLICE = 0.02;
export class SoundTape {
    tp;
    rate;
    key;
    name;
    heads;
    input;
    bus;
    size;
    w = 0;
    loop;
    maxDelay;
    hiss;
    hissing = true;
    stripFrames;
    constructor(tp, rate, block, pink, strip = []) {
        this.tp = tp;
        this.rate = rate;
        this.key = JSON.stringify(tp);
        this.name = tp.name;
        this.input = [new Float64Array(block), new Float64Array(block)];
        const laid = strip.map((x) => (x && x.channels.length ? framesAt(x, rate) : null));
        const starts = [];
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
        const ats = tp.heads.map((h) => {
            const i = h.start === undefined ? -1 : (tp.strip ?? []).indexOf(h.start);
            return i < 0 ? h.at : (whole - starts[i]) / rate;
        });
        this.maxDelay = Math.max(Math.min(TAPE_REACH, Math.max(tp.length, ...ats, 0.05) * 4 + 1), whole / rate + 1);
        this.size = Math.ceil(this.maxDelay * rate) + 2;
        this.bus = [new Float32Array(this.size), new Float32Array(this.size)];
        laid.forEach((l, i) => {
            if (l)
                for (const ch of [0, 1])
                    this.bus[ch].set(l[ch], this.size - whole + starts[i]);
        });
        this.hiss = tp.hiss > 0 ? { level: tp.hiss, noise: pink } : null;
        if (tp.length > 0) {
            const k = 1 + 4 * Math.max(0, tp.drive);
            const curve = Float32Array.from({ length: CURVE }, (_, i) => Math.tanh(((i / (CURVE - 1)) * 2 - 1) * k) / k);
            const loss = new Biquad('lowpass');
            loss.set(tp.tone, -6, rate);
            this.loop = { delay: new Ramp(tp.length), loss, keep: 1 - tp.erase, curve };
        }
        else
            this.loop = null;
        this.heads = tp.heads.map((h, i) => ({
            name: h.head,
            at: Math.max(NEAREST, ats[i]),
            wander: h.wander,
            wanderhz: h.wanderhz,
            delay: new Ramp(Math.max(NEAREST, ats[i])),
            print: tp.print > 0 && ats[i] > tp.printgap ? new Ramp(ats[i] - tp.printgap) : null,
            gain: new Target(),
            read: { at: Math.max(NEAREST, ats[i]), held: null },
            printRead: tp.print > 0 && ats[i] > tp.printgap ? { at: ats[i] - tp.printgap, held: null } : null,
            out: [0, 0],
        }));
    }
    clamp(v) {
        return Math.min(this.maxDelay - 0.01, Math.max(NEAREST, v));
    }
    speed(points) {
        const hash = (k) => {
            const x = Math.sin(k * 127.1 + this.name.length * 311.7) * 43758.5453;
            return x - Math.floor(x);
        };
        for (const p of points) {
            if (!Number.isFinite(p.at) || !Number.isFinite(p.speed))
                continue;
            const speed = Math.max(0.02, p.speed);
            if (this.loop)
                this.loop.delay.push(p.at, this.clamp(this.tp.length / speed));
            for (const h of this.heads) {
                if (h.wander > 0)
                    h.delay.push(p.at, this.clamp((h.at + h.wander * Math.sin(2 * Math.PI * h.wanderhz * p.at)) / speed));
                else
                    h.delay.push(p.at, this.clamp(h.at / speed));
                if (h.print)
                    h.print.push(p.at, this.clamp((h.at - this.tp.printgap) / speed));
            }
            if (this.tp.dropout > 0 && hash(Math.floor(p.at * 20)) < this.tp.dropout / 20)
                for (const h of this.heads) {
                    h.gain.set(p.at, 0.08, 0.005);
                    h.gain.set(p.at + 0.03 + hash(Math.floor(p.at * 20) + 7) * 0.05, 1, 0.01);
                }
        }
    }
    at(ch, seconds, least) {
        const exact = seconds * this.rate;
        const d = Math.max(least, Math.abs(exact - Math.round(exact)) < 1e-6 ? Math.round(exact) : exact);
        const whole = Math.floor(d);
        const frac = d - whole;
        const z = this.bus[ch];
        const a = (((this.w - whole) % this.size) + this.size) % this.size;
        const b = (a - 1 + this.size) % this.size;
        return z[a] * (1 - frac) + z[b] * frac;
    }
    scrubs = [];
    scrub(frame, delays) {
        let i = this.scrubs.length;
        while (i > 0 && this.scrubs[i - 1].frame > frame)
            i--;
        this.scrubs.splice(i, 0, { frame, delays });
    }
    get held() {
        return this.heads.some((h) => !!h.read.held || !!h.printRead?.held);
    }
    distance(r, t, normal) {
        const h = r.held;
        if (!h)
            return normal;
        if (h.free) {
            if (t < h.free.join)
                return h.free.d;
            if (t < h.free.join + SPLICE)
                return h.free.d + ((normal - h.free.d) * (t - h.free.join)) / SPLICE;
            r.held = null;
            return normal;
        }
        if (t < h.t0 + SCRUB_RAMP)
            return h.d0 + ((h.d1 - h.d0) * (t - h.t0)) / SCRUB_RAMP;
        return this.clamp(h.d1 + (t - h.t0 - SCRUB_RAMP));
    }
    hand(r, t, now, delays) {
        if (delays)
            r.held = { t0: t, d0: now, d1: this.clamp(delays(r.at)) };
        else if (r.held && !r.held.free)
            r.held.free = { d: now, join: t + (now > r.at ? r.at : 0) };
    }
    read(frame) {
        const t = frame / this.rate;
        while (this.scrubs[0] && this.scrubs[0].frame <= frame) {
            const sc = this.scrubs.shift();
            for (const h of this.heads) {
                this.hand(h.read, t, this.distance(h.read, t, h.delay.at(t)), sc.delays);
                if (h.printRead && h.print)
                    this.hand(h.printRead, t, this.distance(h.printRead, t, h.print.at(t)), sc.delays);
            }
        }
        for (const h of this.heads) {
            const g = h.gain.step(t, this.rate);
            const d = this.distance(h.read, t, h.delay.at(t));
            const p = h.print && h.printRead ? this.distance(h.printRead, t, h.print.at(t)) : undefined;
            for (const ch of [0, 1])
                h.out[ch] = g * (this.at(ch, d, 1) + (p !== undefined ? this.tp.print * this.at(ch, p, 1) : 0));
        }
    }
    write(frame, i) {
        const t = frame / this.rate;
        const h = this.hiss && this.hissing ? this.hiss : null;
        for (const ch of [0, 1]) {
            let x = this.input[ch][i] + (h ? h.level * h.noise[(frame + (ch ? h.noise.length >> 1 : 0)) % h.noise.length] : 0);
            this.input[ch][i] = 0;
            const loop = this.loop;
            if (loop)
                x += loop.keep * shape(loop.curve, loop.loss.run(this.at(ch, loop.delay.at(t), QUANTUM), ch));
            this.bus[ch][this.w] = x;
        }
        this.w = (this.w + 1) % this.size;
    }
}
function shape(curve, x) {
    const n = curve.length;
    const v = ((n - 1) / 2) * (x + 1);
    if (v <= 0)
        return curve[0];
    if (v >= n - 1)
        return curve[n - 1];
    const k = Math.floor(v);
    const f = v - k;
    return (1 - f) * curve[k] + f * curve[k + 1];
}
function framesAt(sound, rate) {
    const chans = sound.channels;
    const one = (c) => {
        if (sound.rate === rate)
            return c;
        const n = Math.round((c.length * rate) / sound.rate);
        const ratio = sound.rate / rate;
        const at = (k) => c[Math.min(c.length - 1, Math.max(0, k))];
        return Float32Array.from({ length: n }, (_, i) => {
            const x = i * ratio;
            const k = Math.floor(x);
            const f = x - k;
            const [a, b, cc, d] = [at(k - 1), at(k), at(k + 1), at(k + 2)];
            return b + 0.5 * f * (cc - a + f * (2 * a - 5 * b + 4 * cc - d + f * (3 * (b - cc) + d - a)));
        });
    };
    const left = one(chans[0]);
    return [left, chans[1] ? one(chans[1]) : left];
}
