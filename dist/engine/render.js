import { DOUGH_SOURCES } from "./dough-params.js";
import { Biquad } from "./biquad.js";
import { inputOf, soundOf } from "./sounds.js";
import { filterModel, LIVE_KNOBS, PARAMS } from "./attributes.js";
import { cellId } from "./ids.js";
import { grainKeyOf, grainOffset, noise, NOISE_SECONDS } from "./noise.js";
import { DEFAULT_FREQ, noteFrequency } from "./program.js";
import { HELD, heardGains, outputSounds } from "./realize.js";
import { readIn, readersOf } from "./places.js";
import { DRIVE, isBody, Resonator } from "./resonator.js";
import { SoundTape, STRIP_REACH } from "./tape.js";
import { ringId } from "./schedule.js";
import { asWritten, heldWith, knobbedSlots, knobsIn, laidAt } from "./knobs.js";
import { knobNumber } from "./series.js";
import { harmonics, waveform } from "./wave.js";
export const DEFAULT_RATE = 48000;
export const RATES = { lowest: 8000, highest: 192000 };
const RES = ['ring', 'hard'];
const PLAIN = {
    crush: 16,
    distort: 0,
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
};
const FILTERS = [
    { key: 'lpf', q: 'lpq', follows: 'lpkey', type: 'lowpass', from: 2000 },
    { key: 'hpf', q: 'hpq', follows: 'hpkey', type: 'highpass', from: 200 },
    { key: 'bpf', q: 'bpq', follows: 'bpkey', type: 'bandpass', from: 1000 },
];
const BANDS = [
    { key: 'low', hz: 'lowf', q: null, type: 'lowshelf' },
    { key: 'mid', hz: 'midf', q: 'midq', type: 'peaking' },
    { key: 'high', hz: 'highf', q: null, type: 'highshelf' },
];
const IN_HZ = new Set(['lpf', 'hpf', 'bpf', 'lowf', 'midf', 'highf']);
const BLOCK = 32;
const NOTE_PEAK = 0.35;
const NOISE_PEAK = 2.8;
const VOICE_GAIN = 0.4;
export const CARD_SCALE = 2.5;
const ARTICULATION = 0.9;
const DEFAULT_ENV = { attack: 0.005, decay: 0.1, sustain: 1, release: 0.05 };
const SOUND_ENV = { attack: 0, decay: 0, sustain: 1, release: 0.05 };
const SOUND_PEAK = 1 / VOICE_GAIN;
function rootOf(root, own) {
    if (typeof root === 'number' && root > 0)
        return root;
    if (typeof root === 'string')
        return noteFrequency(root) ?? own;
    return own;
}
function readAt(x, pos, from, to) {
    const i = Math.floor(pos);
    const f = pos - i;
    const at = (k) => (k >= from && k < to ? x[k] : 0);
    const y0 = at(i - 1);
    const y1 = at(i);
    const y2 = at(i + 1);
    const y3 = at(i + 2);
    return y1 + 0.5 * f * (y2 - y0 + f * (2 * y0 - 5 * y1 + 4 * y2 - y3 + f * (3 * (y1 - y2) + y3 - y0)));
}
const NOTE_SLACK = 1e-6;
class Auto {
    written;
    own;
    events = [];
    j = -1;
    start;
    constructor(written, own = written) {
        this.written = written;
        this.own = own;
        this.start = written;
    }
    cancel(at) {
        this.cuts.push({ at, by: Auto.by });
        const k = this.events.findIndex((e) => e.at >= at);
        if (k >= 0) {
            const n = this.events[k];
            const e = this.events[k - 1];
            if ((n.kind === 'lin' || n.kind === 'exp') && n.at >= at) {
                const t0 = e ? e.at : 0;
                const v0 = e ? e.value : this.written;
                const x = n.at > t0 ? Math.min(1, Math.max(0, (at - t0) / (n.at - t0))) : 1;
                const v = n.kind === 'exp' && v0 > 0 && n.value > 0 ? v0 * Math.pow(n.value / v0, x) : v0 + (n.value - v0) * x;
                this.events = [...this.events.slice(0, k), { at, value: v, kind: n.kind }];
            }
            else
                this.events = this.events.slice(0, k);
        }
        if (this.j >= this.events.length)
            this.j = this.events.length - 1;
    }
    push(e) {
        let i = this.events.length;
        while (i > 0 && this.events[i - 1].at > e.at)
            i--;
        this.events.splice(i, 0, e);
    }
    static by = null;
    cuts = [];
    close(me, since, from, laid, d, min, points = false) {
        const cut = Math.min(Infinity, ...this.cuts.slice(since).flatMap((c) => (c.by !== me && c.at > from ? [c.at] : [])));
        const end = from + d;
        if (min === null) {
            this.events = this.events.filter((e) => !(e.at > end && e.at < cut));
        }
        else {
            const open = from + laid;
            let i = -1;
            this.events.forEach((e, k) => {
                if (e.kind === 'set' && Math.abs(e.at - open) < 1e-6)
                    i = k;
            });
            if (i < 0)
                return;
            const next = this.events[i + 1];
            let far = [this.events[i], ...(next && (next.kind === 'lin' || next.kind === 'exp') && next.at > open ? [next] : [])];
            const by = open - (from + Math.max(d, min));
            this.events = this.events.filter((e) => !far.includes(e) && !(points && e.at > open - by && e.at < Math.min(cut, open)));
            if (points) {
                const fall = this.peek(open - by) - far[0].value;
                far = far.map((e) => ({ ...e, value: e.value + fall }));
            }
            let prev = null;
            for (const f of far) {
                const e = { ...f, at: f.at - by };
                if (e.at < cut)
                    this.push(e);
                else {
                    if (prev && prev.at < cut && f.kind !== 'set' && e.at > prev.at) {
                        const x = (cut - prev.at) / (e.at - prev.at);
                        const v = e.kind === 'exp' && prev.value > 0 && e.value > 0 ? prev.value * Math.pow(e.value / prev.value, x) : prev.value + (e.value - prev.value) * x;
                        const k = this.events.findIndex((y) => y.at >= cut);
                        this.events.splice(k < 0 ? this.events.length : k, 0, { at: cut, value: v, kind: e.kind });
                    }
                    break;
                }
                prev = e;
            }
        }
        if (this.j >= this.events.length)
            this.j = this.events.length - 1;
    }
    peek(t) {
        const was = [this.j, this.start];
        [this.j, this.start] = [-1, this.written];
        const v = this.at(t);
        [this.j, this.start] = was;
        return v;
    }
    segment(t) {
        const e = this.events[this.j];
        const n = this.events[this.j + 1];
        const t0 = e ? e.at : 0;
        if (n && (n.kind === 'lin' || n.kind === 'exp') && n.at > t0) {
            const x = Math.min(1, Math.max(0, (t - t0) / (n.at - t0)));
            if (n.kind === 'exp' && this.start > 0 && n.value > 0)
                return this.start * Math.pow(n.value / this.start, x);
            return this.start + (n.value - this.start) * x;
        }
        if (e?.kind === 'target')
            return e.value + (this.start - e.value) * Math.exp(-(t - e.at) / Math.max(1e-6, e.tau ?? 0));
        return this.start;
    }
    static slack = NOTE_SLACK / 48000;
    at(t) {
        while (this.j + 1 < this.events.length && this.events[this.j + 1].at <= t + Auto.slack) {
            const next = this.events[this.j + 1];
            const before = this.j < 0 && next.kind !== 'set' ? this.written : this.segment(next.at);
            this.j++;
            this.start = next.kind === 'target' ? before : next.value;
        }
        return this.segment(t);
    }
}
const TABLE = 2048;
const MOST_HARMONICS = TABLE / 2 - 1;
const SINES = (() => {
    const s = new Float64Array(TABLE);
    for (let i = 0; i < TABLE; i++)
        s[i] = Math.sin((2 * Math.PI * i) / TABLE);
    return s;
})();
function waveOf(real, imag) {
    const top = Math.max(1, Math.min(MOST_HARMONICS, Math.max(real.length, imag.length) - 1));
    const levels = Math.ceil(Math.log2(top)) + 1;
    const raw = [];
    for (let l = 0; l < levels; l++) {
        const most = Math.min(top, 2 ** l);
        const t = new Float64Array(TABLE);
        for (let k = 1; k <= most; k++) {
            const a = real[k] ?? 0;
            const b = imag[k] ?? 0;
            if (!a && !b)
                continue;
            for (let i = 0; i < TABLE; i++) {
                const p = (k * i) % TABLE;
                t[i] += a * SINES[(p + TABLE / 4) % TABLE] + b * SINES[p];
            }
        }
        raw.push(t);
    }
    const full = raw[raw.length - 1];
    let peak = 0;
    for (let i = 0; i < TABLE; i++)
        peak = Math.max(peak, Math.abs(full[i]));
    const scale = peak > 0 ? 1 / peak : 0;
    return { tables: raw.map((t) => Float32Array.from(t, (v) => v * scale)) };
}
function builtin(type) {
    return waveOf(new Float64Array(MOST_HARMONICS + 1), builtinTerms(type));
}
function builtinTerms(type) {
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
const BUILTIN = new Map();
const builtinWave = (type) => {
    let w = BUILTIN.get(type);
    if (!w)
        BUILTIN.set(type, (w = builtin(type)));
    return w;
};
const BLEND_STEPS = 100;
const BLENDS = new Map();
function blendWave(a, b, w) {
    const share = Math.round(Math.min(1, Math.max(0, w)) * BLEND_STEPS);
    const key = `${a}|${b}|${share}`;
    let wave = BLENDS.get(key);
    if (!wave) {
        const x = builtinTerms(a);
        const y = builtinTerms(b);
        const [px, py] = [peakOf(a), peakOf(b)];
        const n = Math.max(x.length, y.length);
        const imag = new Float64Array(n);
        for (let k = 0; k < n; k++)
            imag[k] = ((1 - share / BLEND_STEPS) * (x[k] ?? 0)) / px + ((share / BLEND_STEPS) * (y[k] ?? 0)) / py;
        BLENDS.set(key, (wave = waveOf(new Float64Array(n), imag)));
    }
    return wave;
}
const PEAKS = new Map();
const peakOf = (type) => {
    let p = PEAKS.get(type);
    if (p === undefined)
        PEAKS.set(type, (p = peakTerms(builtinTerms(type))));
    return p;
};
function peakTerms(imag) {
    let peak = 0;
    for (let i = 0; i < TABLE; i++) {
        let v = 0;
        for (let k = 1; k < imag.length; k++)
            if (imag[k])
                v += imag[k] * SINES[(k * i) % TABLE];
        peak = Math.max(peak, Math.abs(v));
    }
    return peak || 1;
}
function tableFor(w, freq, rate) {
    const allowed = Math.floor(rate / 2 / Math.abs(freq));
    if (!(allowed >= 1))
        return null;
    const l = Math.min(w.tables.length - 1, Math.floor(Math.log2(allowed)));
    return w.tables[l];
}
const fastTanh = (x) => {
    const x2 = x * x;
    return (x * (27 + x2)) / (27 + 9 * x2);
};
class Ladder {
    cutoff = 0;
    k = 0;
    makeup = 1;
    drive = 1;
    p = [new Float64Array(7), new Float64Array(7)];
    through = false;
    push(drive) {
        this.drive = Math.min(2000, Math.max(0.1, Math.exp(drive)));
    }
    set(freq, q, rate) {
        this.through = Number.isNaN(freq);
        this.cutoff = Math.min(1, (freq * 2 * Math.PI) / rate);
        this.k = Math.min(8, q * 0.13);
        this.makeup = (1 / this.drive) * Math.min(1.75, 1 + this.k);
    }
    run(x, ch) {
        if (this.through)
            return x;
        const p = this.p[ch];
        const out = p[3] * 0.360891 + p[4] * 0.41729 + p[5] * 0.177896 + p[6] * 0.0439725;
        p[6] = p[5];
        p[5] = p[4];
        p[4] = p[3];
        p[0] += (fastTanh(x * this.drive - this.k * out) - fastTanh(p[0])) * this.cutoff;
        p[1] += (fastTanh(p[0]) - fastTanh(p[1])) * this.cutoff;
        p[2] += (fastTanh(p[1]) - fastTanh(p[2])) * this.cutoff;
        p[3] += (fastTanh(p[2]) - fastTanh(p[3])) * this.cutoff;
        return out * this.makeup;
    }
}
const SHARED_ECHO = { time: PLAIN.delaytime, feedback: PLAIN.delayfeedback };
const OWN_ECHO_SEND = 0.3;
const QUANTUM = 128;
class Echo {
    name;
    rate;
    card;
    input = [new Float64Array(BLOCK), new Float64Array(BLOCK)];
    line;
    n = 0;
    now;
    constructor(name, time, feedback, rate, card = 0, of) {
        this.name = name;
        this.rate = rate;
        this.card = card;
        const delay = Math.max(QUANTUM, time * rate);
        this.now = of?.now ?? { was: delay, delay, feedback, at: -1 };
        this.line = [new Float64Array(2), new Float64Array(2)];
        this.reach();
    }
    get memory() {
        return this.line[0].length;
    }
    on(card) {
        return new Echo(`${this.name}@${card + 1}`, 0, 0, this.rate, card, this);
    }
    set(time, feedback, blockStart) {
        const { now } = this;
        if (now.at === blockStart)
            return;
        now.at = blockStart;
        now.feedback = feedback;
        now.was = now.delay;
        now.delay = Math.max(QUANTUM, time * this.rate);
    }
    reach() {
        const size = this.line[0].length;
        const needs = Math.floor(this.now.delay) + 2;
        if (needs <= size)
            return;
        const longer = (z) => {
            const out = new Float64Array(needs);
            out.set(z.subarray(this.n));
            out.set(z.subarray(0, this.n), size - this.n);
            return out;
        };
        this.line = [longer(this.line[0]), longer(this.line[1])];
        this.n = size;
    }
    run(from, to, blockStart, out) {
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
            for (const ch of [0, 1]) {
                const z = this.line[ch];
                const y = z[a] * (1 - frac) + z[b] * frac;
                z[this.n] = this.input[ch][i] + feedback * y;
                out[ch][i] = y;
                this.input[ch][i] = 0;
            }
            this.n = (this.n + 1) % size;
        }
    }
}
const SHARED_ROOM = { preDelay: 0.01, tau: Math.log(2.8 + 1) / Math.log(200), seconds: 2.81 };
const ROOM_LINES = [
    [29.7, 37.1, 41.1, 43.7, 53.3, 59.3, 61.7, 71.9],
    [31.3, 35.9, 39.7, 47.1, 51.7, 57.1, 67.3, 73.3],
];
class Reverb {
    name;
    card;
    input = [new Float64Array(BLOCK), new Float64Array(BLOCK)];
    memory;
    on;
    sides;
    pre;
    n = 0;
    constructor(name, rate, card = 0) {
        this.name = name;
        this.card = card;
        this.on = (n) => new Reverb(`${name}@${n + 1}`, rate, n);
        const size = Math.max(1, Math.round(SHARED_ROOM.preDelay * rate));
        this.pre = [new Float64Array(size), new Float64Array(size)];
        this.memory = size + Math.ceil((Math.max(...ROOM_LINES.flat()) / 1000) * rate);
        const wet = SHARED_ROOM.seconds * rate * Math.pow(10, -5.8) * Math.pow(44100 / rate, 2);
        this.sides = [new Network(ROOM_LINES[0], SHARED_ROOM.tau, rate, wet), new Network(ROOM_LINES[1], SHARED_ROOM.tau, rate, wet)];
    }
    run(from, to, blockStart, out) {
        const size = this.pre[0].length;
        for (let f = from; f < to; f++) {
            const i = f - blockStart;
            for (const ch of [0, 1]) {
                const x = this.pre[ch][this.n];
                this.pre[ch][this.n] = this.input[ch][i];
                this.input[ch][i] = 0;
                out[ch][i] = this.sides[ch].step(x);
            }
            this.n = (this.n + 1) % size;
        }
    }
}
const ENERGIES = new Map();
class Network {
    lines;
    at;
    gains;
    outs = new Float64Array(8);
    scale;
    constructor(ms, tau, rate, wet) {
        const lengths = ms.map((m) => Math.max(1, Math.round((m / 1000) * rate)));
        this.lines = lengths.map((l) => new Float64Array(l));
        this.at = lengths.map(() => 0);
        this.gains = lengths.map((l) => Math.exp(-l / (tau * rate)));
        this.scale = 1;
        const known = `${ms.join(' ')}|${tau}|${rate}`;
        let energy = ENERGIES.get(known);
        if (energy === undefined)
            ENERGIES.set(known, (energy = this.energy(tau, rate)));
        this.scale = Math.sqrt(wet / energy);
    }
    energy(tau, rate) {
        let energy = 0;
        const frames = Math.ceil(30 * tau * rate);
        for (let f = 0; f < frames; f++) {
            const y = this.step(f === 0 ? 1 : 0);
            energy += y * y;
        }
        for (const l of this.lines)
            l.fill(0);
        this.at.fill(0);
        return energy;
    }
    step(x) {
        const o = this.outs;
        for (let k = 0; k < 8; k++)
            o[k] = this.lines[k][this.at[k]] * this.gains[k];
        for (let h = 1; h < 8; h *= 2)
            for (let i = 0; i < 8; i += 2 * h)
                for (let j = i; j < i + h; j++) {
                    const a = o[j];
                    const b = o[j + h];
                    o[j] = a + b;
                    o[j + h] = a - b;
                }
        let y = 0;
        for (let k = 0; k < 8; k++) {
            const line = this.lines[k];
            const out = line[this.at[k]] * this.gains[k];
            y += k % 2 ? -out : out;
            line[this.at[k]] = x + o[k] / Math.SQRT2 / 2;
            this.at[k] = (this.at[k] + 1) % line.length;
        }
        return y * this.scale;
    }
}
class Shaper {
    at;
    points;
    amount = 0;
    constructor(n, at) {
        this.at = at;
        this.points = new Float32Array(n).fill(NaN);
    }
    run(x, a, b, amount) {
        if (amount !== this.amount)
            this.points.fill(NaN);
        this.amount = amount;
        const end = this.points.length - 1;
        for (let j = a; j < b; j++) {
            const v = (end / 2) * (x[j] + 1);
            const i = !(v > 0) ? 0 : v >= end ? end : Math.floor(v);
            const f = i < end && v > 0 ? v - i : 0;
            x[j] = f ? (1 - f) * this.point(i) + f * this.point(i + 1) : this.point(i);
        }
    }
    point(i) {
        const p = this.points[i];
        return p === p ? p : (this.points[i] = Math.fround(this.at((i / (this.points.length - 1)) * 2 - 1, this.amount)));
    }
}
class Grit {
    levels = 0;
    k = 0;
    crushed = new Shaper(4096, (x, levels) => Math.round(x * levels) / levels);
    distorted = new Shaper(1024, (x, k) => (Math.abs(x) < 0.001 ? 0 : ((3 + k) * x * 20 * (Math.PI / 180)) / (Math.PI + k * Math.abs(x))));
    set(crush, distort) {
        this.levels = crush >= 1 && crush < 16 ? Math.pow(2, Math.round(crush) - 1) : 0;
        this.k = distort > 0 ? distort * 100 : 0;
    }
    run(x, a, b) {
        if (this.levels)
            this.crushed.run(x, a, b, this.levels);
        if (this.k)
            this.distorted.run(x, a, b, this.k);
    }
}
export const COMPRESSOR_DEFAULTS = {
    ratio: PLAIN.compressorRatio,
    knee: PLAIN.compressorKnee,
    attack: PLAIN.compressorAttack,
    release: PLAIN.compressorRelease,
};
export class Compressor {
    s;
    rate;
    held = 0;
    level = 0;
    attack = 0;
    release = 0;
    makeup = 0;
    constructor(s, rate) {
        this.s = s;
        this.rate = rate;
        this.set(s);
    }
    set(s) {
        this.s = s;
        this.attack = s.attack > 0 ? Math.exp(-1 / (s.attack * this.rate)) : 0;
        this.release = s.release > 0 ? Math.exp(-1 / (s.release * this.rate)) : 0;
        this.makeup = -0.6 * this.curve(0) + 0;
    }
    curve(db) {
        const { threshold: t, ratio: r, knee: w } = this.s;
        const over = db - t;
        if (2 * over < -w)
            return 0;
        if (w > 0 && 2 * Math.abs(over) <= w)
            return ((1 / r - 1) * (over + w / 2) ** 2) / (2 * w);
        return t + over / r - db;
    }
    next(peak) {
        this.held = Math.max(peak, this.release * this.held + (1 - this.release) * peak);
        this.level = this.attack * this.level + (1 - this.attack) * this.held;
        if (Number.isNaN(this.s.threshold))
            return 1;
        const g = this.curve(this.level > 1e-9 ? 20 * Math.log10(this.level) : -180) + this.makeup;
        return g === 0 ? 1 : Math.pow(10, g / 20);
    }
}
function settingsAt(autos, t) {
    const at = (k, lo, hi) => Math.min(hi, Math.max(lo, autos[k].at(t)));
    return {
        threshold: autos.compressor.at(t),
        ratio: at('compressorRatio', 1, 20),
        knee: at('compressorKnee', 0, 40),
        attack: at('compressorAttack', 0, 1),
        release: at('compressorRelease', 0, 1),
    };
}
function swing(m, t, rate) {
    const hz = m.freq + (m.inner ? swing(m.inner, t, rate) : 0);
    const table = tableFor(m.wave, Math.abs(hz), rate);
    let y = 0;
    if (table) {
        const p = m.phase * TABLE;
        const i = Math.floor(p);
        const frac = p - i;
        const s0 = table[((i % TABLE) + TABLE) % TABLE];
        const s1 = table[(((i + 1) % TABLE) + TABLE) % TABLE];
        y = s0 + (s1 - s0) * frac;
    }
    m.phase += hz / rate;
    m.phase -= Math.floor(m.phase);
    return y * m.freq * (m.moving ? m.moving.at(t) : m.index);
}
function stagesIn(c) {
    const moves = c.paramCells ?? {};
    const start = (k, d) => (typeof c.params[k] === 'number' ? c.params[k] : (moves[k]?.range?.[0] ?? d));
    const given = (k) => typeof c.params[k] === 'number' || !!moves[k];
    const autos = {};
    const has = Object.fromEntries(FILTERS.map(({ key }) => [key, given(key)]));
    for (const { key, q, from } of FILTERS)
        if (has[key]) {
            autos[key] = new Auto(start(key, from), NaN);
            autos[q] = new Auto(start(q, 1), 1);
        }
    const plain = (...keys) => {
        for (const k of keys)
            autos[k] = new Auto(start(k, PLAIN[k]), PLAIN[k]);
    };
    const model = filterModel(c.params.ftype);
    const ladder = model === 'ladder' && has.lpf;
    if (ladder)
        plain('drive');
    const bands = new Set();
    for (const { key, hz, q } of BANDS)
        if (given(key)) {
            bands.add(key);
            plain(key, hz, ...(q ? [q] : []));
        }
    const follows = {};
    for (const { key, follows: k } of FILTERS)
        if (has[key] && typeof c.params[k] === 'number' && c.params[k] !== 0)
            follows[key] = c.params[k];
    const grit = given('crush') || given('distort');
    if (grit)
        plain('crush', 'distort');
    const compressor = given('compressor');
    if (compressor)
        plain('compressor', 'compressorRatio', 'compressorKnee', 'compressorAttack', 'compressorRelease');
    if (given('delaytime'))
        plain('delaytime', 'delayfeedback');
    return { has, autos, bands, follows, stages: model === '24db' ? 2 : 1, ladder, grit, compressor };
}
const TAP = 'mix:';
const stereo = () => [new Float64Array(BLOCK), new Float64Array(BLOCK)];
const DIAL_TAU = 0.004;
function readWave(table, phase) {
    if (!table)
        return 0;
    const p = phase * TABLE;
    const i = Math.floor(p);
    const s0 = table[i % TABLE];
    return s0 + (table[(i + 1) % TABLE] - s0) * (p - i);
}
function multipliedBy(n, k, t, rate) {
    if (n.noise)
        return n.noise[(n.grain + k) % n.noise.length];
    let hz = n.freq;
    if (n.semis)
        hz *= Math.pow(2, n.semis.at(t) / 12);
    if (n.fm)
        hz += swing(n.fm, t, rate);
    if (n.cents)
        hz *= Math.pow(2, n.cents.at(t) / 1200);
    const y = readWave(tableFor(n.wave, hz, rate / 2), n.phase);
    n.phase += hz / rate;
    n.phase -= Math.floor(n.phase);
    return y;
}
const finite = (x) => Number.isFinite(x);
function envelopeAt(n, t) {
    const { attack, decay, sustain } = n.env;
    const open = (w) => {
        if (w < -Auto.slack)
            return 0;
        const u = Math.max(0, w);
        if (u < attack)
            return (n.peak * u) / attack;
        const s = n.peak * sustain;
        return decay > 0 ? s + (n.peak - s) * Math.exp(-(u - attack) / (decay / 3)) : s;
    };
    if (t < n.gateEnd)
        return open(t - n.at);
    return open(n.gateEnd - n.at) * Math.exp(-(t - n.gateEnd) / (Math.max(n.env.release, 0.005) / 3));
}
function schedule(auto, key, track, time, dur) {
    const freq = IN_HZ.has(key);
    const v = (x) => (freq ? Math.max(1, x) : x);
    const ramp = freq ? 'exp' : 'lin';
    auto.cancel(time);
    if (track.kind === 'points') {
        track.points.forEach((x, i) => {
            if (!finite(x.at))
                return;
            if (Number.isNaN(x.value))
                return void auto.push({ at: Math.max(time, x.at), value: auto.own, kind: 'set' });
            if (!finite(x.value))
                return;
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
const FOLLOWED = new WeakMap();
function followed(auto, at, change) {
    const f = FOLLOWED.get(auto) ?? { base: [{ at: -Infinity, value: auto.written }], by: [{ at: -Infinity, value: 1 }] };
    FOLLOWED.set(auto, f);
    const into = (xs, value) => value === undefined ? xs : [...xs.filter((x) => x.at < at).slice(-FOLLOWED_KEPT), { at, value }, ...xs.filter((x) => x.at > at)];
    f.base = into(f.base, change.base);
    f.by = into(f.by, change.by);
    const then = (xs, t) => xs.reduce((v, x) => (x.at <= t ? x.value : v), xs[0].value);
    auto.cancel(at);
    for (const t of [...new Set([at, ...f.base.map((x) => x.at), ...f.by.map((x) => x.at)])].filter((x) => x >= at).sort((a, b) => a - b))
        auto.push({ at: t, value: Math.max(1, then(f.base, t) * then(f.by, t)), kind: 'set' });
}
const FOLLOWED_KEPT = 64;
function pitchShape(track, time, dur, a = new Auto(0)) {
    if (track.kind === 'points') {
        track.points.forEach((x, i) => {
            if (finite(x.at) && Number.isNaN(x.value))
                a.push({ at: Math.max(time, x.at), value: 0, kind: 'set' });
            else if (finite(x.at) && finite(x.value))
                a.push({ at: Math.max(time, x.at), value: x.value, kind: i > 0 && x.ramp ? 'lin' : 'set' });
        });
        return a;
    }
    const { from, peak, attack, decay, sustain, release } = track;
    const hold = from + (peak - from) * sustain;
    if (attack > 0) {
        a.push({ at: time, value: from, kind: 'set' });
        a.push({ at: time + attack, value: peak, kind: 'lin' });
    }
    else
        a.push({ at: time, value: peak, kind: 'set' });
    a.push({ at: time + Math.max(0.002, attack + decay), value: hold, kind: 'lin' });
    const end = time + Math.max(dur, attack + decay + 0.003);
    a.push({ at: end, value: hold, kind: 'set' });
    if (hold !== from)
        a.push({ at: end + Math.max(0.005, release), value: from, kind: 'lin' });
    return a;
}
function heardVoices(result, muted, silent = false) {
    const off = (name) => muted.has(cellId(name));
    return new Set(result.outputs
        .filter((o) => (silent || !o.silent) && outputSounds(result, o, muted))
        .flatMap((o) => (o.kit ? [o.voice, ...[...(result.cells.get(o.voice)?.children.keys() ?? [])].filter((m) => !off(m))] : [o.voice])));
}
const howRead = (key, range) => ({ signed: !!PARAMS[key]?.signed, share: !!range });
function panned([l, r]) {
    const pan = l + r > 0 ? Math.min(1, Math.max(-1, (r - l) / (l + r))) : 0;
    const x = ((pan + 1) / 2) * (Math.PI / 2);
    return [((l + r) / 2) * Math.cos(x), ((l + r) / 2) * Math.sin(x)];
}
function placed([g0, g1]) {
    const size = Math.max(Math.abs(g0), Math.abs(g1));
    const pan = (4 / Math.PI) * Math.atan2(Math.abs(g1), Math.abs(g0)) - 1;
    return { level: g0 + g1 < 0 ? -size : size, x: ((pan + 1) / 2) * (Math.PI / 2), pan };
}
function edge(g) {
    const { level, x } = placed(g);
    return [level * Math.SQRT2 * Math.cos(x), level * Math.SQRT2 * Math.sin(x)];
}
const plus = (a, b) => [a[0] + b[0], a[1] + b[1]];
const times = (a, b) => (typeof b === 'number' ? [a[0] * b, a[1] * b] : [a[0] * b[0], a[1] * b[1]]);
const some = (g) => g[0] !== 0 || g[1] !== 0;
export const cardsOf = (result) => [...result.cells.values()].filter((c) => c.sink).map((c) => c.name);
export function createRenderer(result, shifts, options = {}) {
    const rate = options.sampleRate ?? DEFAULT_RATE;
    if (!(rate >= RATES.lowest && rate <= RATES.highest))
        throw new RangeError(`a render's sample rate is ${RATES.lowest} to ${RATES.highest} Hz, not ${rate}`);
    const muted = options.muted ?? result.off;
    const tracks = options.tracks ?? 'mix';
    const prior = options.from ? STATE.get(options.from) : undefined;
    if (options.from) {
        if (!prior)
            throw new Error('a renderer takes over only from a renderer cells made');
        if (prior.spent())
            throw new Error('that renderer was taken over already');
        if (prior.rate !== rate || prior.tracks !== tracks)
            throw new RangeError(`a renderer takes over one of its rate and tracks (${prior.rate} Hz, ${prior.tracks})`);
        if (tracks === 'entries')
            throw new RangeError("a renderer by entry ('entries') isn't taken over: render the mix or the voices");
    }
    const ahead = options.built ? STATE.get(options.built) : undefined;
    const beside = options.ready && options.besides ? STATE.get(options.besides) : undefined;
    if (options.built && (!ahead || ahead.result !== result || ahead.rate !== rate || ahead.tracks !== tracks || ahead.position() !== 0))
        throw new Error('a renderer built ahead is one of this compiled piece, at its rate and tracks, never played');
    const heard = heardVoices(result, muted);
    const playing = heardVoices(result, muted, true);
    const readers = readersOf(result, muted);
    const on = (name) => !muted.has(cellId(name));
    const cardNames = cardsOf(result);
    const grainKey = grainKeyOf(result);
    const masters = cardNames.map((n) => {
        const own = result.cells.get(n).params.postgain;
        return (typeof own === 'number' ? own : 1) * CARD_SCALE * (result.trim ?? 1);
    });
    const master = masters[0] ?? CARD_SCALE * (result.trim ?? 1);
    if (options.cards && tracks === 'entries')
        throw new RangeError("the cards are rendered apart with the mix or with stems by voice, not by entry ('entries': each entry is its card's own)");
    const apart = cardNames.length > 1 && (!!options.cards || masters.some((m) => m !== master));
    const diagnostics = [];
    const said = new Set();
    const say = (voice, param, message) => {
        const key = `${voice}\u0000${param}`;
        if (said.has(key))
            return;
        said.add(key);
        diagnostics.push({ voice, param, message });
    };
    const turned = new Map();
    const voices = new Map();
    const voiceOf = (name) => {
        const known = voices.get(name);
        if (known)
            return known;
        const c = result.cells.get(name);
        if (!c?.voice)
            return null;
        const ref = soundOf(c.params.s);
        const live = inputOf(c.params.s);
        const src = c.params.s !== undefined && ref === null && live === null ? DOUGH_SOURCES[String(c.params.s)] : null;
        const isNoise = src === 'white' || src === 'pink' || src === 'brown';
        let wave = null;
        const to = c.paramCells?.s?.to !== undefined ? DOUGH_SOURCES[c.paramCells.s.to] : undefined;
        const blend = src && !isNoise && to && to !== 'white' && to !== 'pink' && to !== 'brown' ? { from: src, to } : null;
        let recording = null;
        if (ref !== null) {
            const got = options.sounds?.get(ref);
            if (got && got.channels.length && got.channels[0].length) {
                const n = got.channels[0].length;
                const at = (k, d) => (typeof c.params[k] === 'number' ? Math.min(1, Math.max(0, c.params[k])) : d);
                const root = rootOf(c.params.root, c.freq || DEFAULT_FREQ);
                recording = { sound: got, from: Math.floor(at('begin', 0) * n), to: Math.ceil(at('end', 1) * n), root };
            }
            else
                say(name, 's', `&${name} plays sound(${ref}), which the host hasn't handed in: silent`);
        }
        else if (live !== null) {
            if (!options.inputs)
                say(name, 's', `&${name} plays input(${live}), a live input, which a render offline doesn't hear: silent (a take kept plays it, s=sound(…))`);
        }
        else if (src && !isNoise)
            wave = builtinWave(src);
        else if (!src) {
            const { real, imag } = harmonics(waveform(result, name, shifts));
            wave = waveOf(real, imag);
        }
        const { autos, ...unit } = unitOf(c);
        let { sends } = unit;
        if (isBody(c)) {
            for (const k of RES)
                if (c.paramCells?.[k])
                    autos[k] = new Auto(k === 'ring' ? 4 : 0.5);
            for (const k of Object.keys(autos)) {
                const at = standing(c, k);
                if (at !== undefined)
                    autos[k] = new Auto(IN_HZ.has(k) ? Math.max(1, at) : at, autos[k].own);
            }
            sends = sends.map((sd) => {
                const at = standing(c, sd.key);
                return at === undefined ? sd : { ...sd, level: new Auto(at, sd.level.own) };
            });
        }
        const v = {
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
    const standing = (c, k) => {
        const pc = c.paramCells?.[k];
        if (!pc || !pc.factors.length)
            return undefined;
        const held = pc.factors.map((f) => asWritten(result, f, howRead(k, pc.range)));
        return held.some((w) => w === null) ? undefined : laidAt(pc.range, held);
    };
    const fmOf = (of, carrier, depth, index, e, dur, open) => {
        const c = result.cells.get(of);
        const name = c?.params.fm;
        if (typeof name !== 'string' || depth > 5)
            return null;
        const m = result.cells.get(name);
        if (!m?.voice)
            return null;
        const mv = voiceOf(name);
        const freq = carrier * (typeof m.params.ratio === 'number' ? m.params.ratio : 1);
        const fixed = typeof c.params.index === 'number' ? c.params.index : 1;
        let moving = null;
        if (index) {
            const m = (moving = new Auto(fixed));
            opened(open, m, index, e, dur, () => schedule(m, 'index', index, e.at, dur));
        }
        return { wave: mv?.wave ?? builtinWave('sine'), freq, index: fixed, moving, inner: fmOf(name, freq, depth + 1, undefined, e, dur), phase: 0 };
    };
    const returns = new Map();
    const returnSig = new Map();
    const spare = new Set();
    const returnOf = (name, make, sig = '') => {
        let e = returns.get(name);
        if (e && returnSig.get(e) !== sig) {
            returns.delete(name);
            returns.set(`${name}\u0000spare${spare.size}\u0000${returns.size}`, e);
            spare.add(e);
            e = undefined;
        }
        if (!e) {
            const kept = beside?.returns().find(([n, r]) => n === name && beside.returnSig(r) === sig)?.[1];
            e = kept ?? make();
            returns.set(name, e);
            returnSig.set(e, sig);
            if (tracks !== 'mix' && !stems.includes(name))
                stems.push(name);
        }
        return e;
    };
    const returnOn = (to, at) => (at === to.card ? to : returnOf(`${to.name}@${at + 1}`, () => to.on(at), returnSig.get(to)));
    const echoOf = (name, time, feedback, sig = `${time}|${feedback}`) => returnOf(name, () => new Echo(name, time, feedback, rate), sig);
    const sendsOf = (name, c, autos) => {
        const out = [];
        const start = (k) => (typeof c.params[k] === 'number' ? c.params[k] : c.paramCells?.[k]?.range?.[0]);
        const own = !!autos.delaytime;
        if (own || typeof c.params.delay === 'number' || !!c.paramCells?.delay) {
            const [time, feedback] = [autos.delaytime, autos.delayfeedback];
            const moved = c.paramCells?.delaytime || c.paramCells?.delayfeedback;
            const to = own ? echoOf(`echo:${name}`, time.at(-1), feedback.at(-1), moved ? 'moves' : undefined) : echoOf('echo', SHARED_ECHO.time, SHARED_ECHO.feedback);
            out.push({
                key: 'delay',
                to,
                level: new Auto(start('delay') ?? (own ? OWN_ECHO_SEND : 0), own ? OWN_ECHO_SEND : 0),
                ...(own ? { echo: { to: to, time: time, feedback: feedback } } : {}),
            });
        }
        if (typeof c.params.room === 'number' || !!c.paramCells?.room)
            out.push({ key: 'room', to: returnOf('reverb', () => new Reverb('reverb', rate)), level: new Auto(start('room') ?? 0, 0) });
        return out;
    };
    const unitOf = (c) => {
        const stages = stagesIn(c);
        return {
            name: c.name,
            ...stages,
            key: typeof c.params.compressorkey === 'string' && readers.mixes.has(c.params.compressorkey) ? c.params.compressorkey : null,
            sends: sendsOf(c.name, c, stages.autos),
        };
    };
    const stages = new Map();
    const stageOf = (name) => {
        let u = stages.get(name);
        if (!u) {
            const c = result.cells.get(name);
            if (!c)
                return null;
            stages.set(name, (u = unitOf(c)));
            options.onBuild?.(name);
        }
        return FILTERS.some(({ key }) => u.has[key]) || u.sends.length || u.grit || u.bands.size || u.compressor ? u : null;
    };
    const unitsOf = (through) => [...through].reverse().flatMap((n) => stageOf(n) ?? []);
    const sums = new Map(prior?.sums());
    const sumOf = (mix) => sums.get(mix) ?? sums.set(mix, { mix, x: stereo() }).get(mix);
    const work = (unit, level, was) => ({
        unit,
        grit: unit.grit ? new Grit() : null,
        filters: FILTERS.filter(({ key }) => unit.has[key]).flatMap(({ key, q, type }, i) => Array.from({ length: key === 'lpf' && unit.ladder ? 1 : unit.stages }, (_, j) => ({
            f: was?.filters[i * unit.stages + j]?.f ?? (key === 'lpf' && unit.ladder ? new Ladder() : new Biquad(type)),
            hz: unit.autos[key],
            q: unit.autos[q],
        }))),
        bands: BANDS.filter(({ key }) => unit.bands.has(key)).map(({ key, hz, q, type }, i) => ({
            f: was?.bands[i]?.f ?? new Biquad(type),
            gain: unit.autos[key],
            hz: unit.autos[hz],
            q: q && unit.autos[q],
        })),
        compressor: unit.compressor ? (was?.compressor ?? new Compressor(settingsAt(unit.autos, -1), rate)) : null,
        level,
        key: unit.key === null ? null : sumOf(unit.key),
    });
    const dials = new Map(prior?.dials());
    const dialOf = (cell) => {
        const w = knobNumber(result, cell);
        const key = `${cell}\u0000${w}`;
        let d = dials.get(key);
        if (!d) {
            dials.set(key, (d = { auto: new Auto(1), turned: false, x: new Float64Array(BLOCK), read: -1 }));
            for (const x of turned.get(cell) ?? [])
                turnDial(d, x.value / w, x.at, x.at * rate <= position);
        }
        return d;
    };
    const turnDial = (d, value, at, now = false) => {
        d.turned = true;
        d.auto.push(now ? { at, value, kind: 'set' } : { at, value, kind: 'target', tau: DIAL_TAU });
    };
    const dialsOf = (x, k) => ('voice' in x ? (x.dials?.[k] ?? []).filter((c) => knobNumber(result, c)) : []);
    const wayOn = (x, k, units, entry, carry) => {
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
    const cardOf = (x, after, entry) => {
        if ('silent' in x && x.silent)
            return [0, 0];
        const parts = x.parts.filter((p) => on(p.mix) && on(p.sink));
        if (!x.parts.length && 'voice' in x)
            return (x.places ?? []).reduce((g, p) => [g[0] / (p.gains[0] || 1), g[1] / (p.gains[1] || 1)], heardGains(x, muted));
        return parts.filter((p) => entry === null || legOf(p) === entry).reduce((g, p) => plus(g, after ? (p.last ?? [0, 0]) : p.gains), [0, 0]);
    };
    const settle = ({ units, place, out, card, aside, reads, mixes, dials }, law, stem, from, was) => ({
        works: units.map((u, i) => work(u, 1, was?.works[i])),
        place: place && { to: place.to, gains: law(place.gains) },
        out,
        card: law(card),
        aside: place ? times(law(place.gains), aside) : law(card),
        sends: [from, ...units].flatMap((u) => u.sends.map((x) => (returnOn(x.to, out), x))),
        reads: reads.map((r) => ({ ...r, gains: law(r.gains) })),
        mixes: mixes.map((m) => ({ ...m, gains: law(m.gains) })),
        stem,
        level: null,
        dials: dials.map(dialOf),
    });
    const dialKeys = (ways) => ways.flatMap((w, i) => w.map((c) => `${i}:${c}:${knobNumber(result, c)}`));
    const places = new Map(prior?.places());
    const leaving = new Set(places.values());
    let meeting = null;
    function placeOf(x, k, units, entry, carry) {
        const ahead = (x.mixes ?? []).filter((m) => (m.after ?? 0) > k);
        const key = JSON.stringify([
            entry,
            units.map((u) => u.name),
            x.places.slice(k + 1),
            cardOf(x, 1, entry),
            carry && ahead,
            ...[dialKeys(('voice' in x ? (x.dials ?? []) : []).slice(k + 1).map((_, i) => dialsOf(x, k + 1 + i)))].filter((d) => d.length),
        ]);
        let p = places.get(key);
        if (p && !p.units.every((u, i) => u === units[i])) {
            places.delete(key);
            places.set(`${key}\u0000${places.size}`, p);
            p = undefined;
        }
        if (!p) {
            const stem = tracks === 'entries' ? entry : units[0].name;
            const way = settle(wayOn(x, k + 1, units.slice(1), entry, carry), edge, stem, units[0]);
            p = { key, units, x: stereo(), way: { ...way, works: [work(units[0], 1), ...way.works] } };
            places.set(key, p);
            meeting = null;
            if (tracks === 'voices' && some(way.card) && !stems.includes(stem))
                stems.push(stem);
        }
        leaving.delete(p);
        return p;
    }
    const chainOf = (v, stem, exit) => {
        const key = [
            stem,
            ...exit.units.map((u) => u.name),
            exit.place?.to.key,
            exit.out,
            ...exit.reads.map((x) => `${x.sum.mix}:${x.gains.map((g) => +g.toPrecision(9)).join()}`),
            some(exit.card),
            ...dialKeys([exit.dials]),
        ].join('\u0000');
        let ch = v.chains.find((x) => x.key === key && x.way.place?.to === exit.place?.to && exit.units.every((u, i) => x.way.works[i + 1].unit === u));
        if (!ch) {
            const way = settle(exit, (g) => times(g, VOICE_GAIN), stem, v);
            ch = { key, way: { ...way, works: [work(v, VOICE_GAIN), ...way.works] }, notes: [], dry: stereo() };
            v.chains.push(ch);
            const rank = (x) => entryOrder.get(x.way.stem) ?? -1;
            v.chains.sort((a, b) => rank(a) - rank(b) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
        }
        return ch;
    };
    const entryOf = (p) => p.entry && `${p.sink}|${p.entry.channel}|${p.entry.index}`;
    const legOf = (p) => (tracks === 'entries' ? entryOf(p) : apart ? String(cardNames.indexOf(p.sink)) : null);
    const outOf = (leg) => (leg === null ? 0 : tracks === 'entries' ? Math.max(0, cardNames.indexOf(entries.get(leg)?.sink ?? '')) : Number(leg));
    const entries = new Map();
    for (const o of result.outputs)
        if (heard.has(o.voice) || o.kit)
            for (const p of o.parts)
                if (p.entry)
                    entries.set(entryOf(p), { sink: p.sink, ...p.entry });
    const entryKeys = [...entries.keys()].sort((a, b) => {
        const x = entries.get(a);
        const y = entries.get(b);
        return cardNames.indexOf(x.sink) - cardNames.indexOf(y.sink) || x.channel - y.channel || x.index - y.index;
    });
    const entryOrder = new Map(entryKeys.map((k, i) => [k, i]));
    const entryName = new Map();
    {
        const stereo = new Set([...entries.values()].filter((e) => e.channel > 0).map((e) => e.sink));
        const taken = new Map();
        for (const k of entryKeys) {
            const e = entries.get(k);
            const base = `${e.label}${stereo.has(e.sink) ? (e.channel ? ':right' : ':left') : ''}`;
            const n = (taken.get(base) ?? 0) + 1;
            taken.set(base, n);
            entryName.set(k, n > 1 ? `${base}#${n}` : base);
        }
    }
    const outputsById = new Map(result.outputs.map((o) => [o.id, o]));
    const sharesOfParts = (parts) => {
        const by = new Map();
        for (const p of parts) {
            const key = legOf(p);
            if (!key || muted.has(cellId(p.mix)) || muted.has(cellId(p.sink)))
                continue;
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
    const NOWHERE = tracks === 'entries' ? UNROUTED : null;
    const READ = 'read:';
    const playsOn = (o, voice) => (o.kit ? !!result.cells.get(o.voice)?.children.has(voice) : o.voice === voice);
    const tuning = new Map();
    let ringing = [];
    const tapes = new Map();
    const rings = result.rings.filter((r) => on(r.cell) && r.through.every(on));
    const bodies = new Map();
    const heads = [];
    const swells = new Map();
    const waysOf = (name, xs, law, from, was) => {
        const by = new Map();
        for (const x of xs) {
            const id = !('voice' in x) && x.levels.length ? ringId(x) : null;
            if (id && !swells.has(id))
                swells.set(id, new Auto(1));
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
                        place: exit.place && { to: exit.place.to, gains: plus(had.place.gains, exit.place.gains) },
                        reads: [...had.reads, ...exit.reads],
                        mixes: [...had.mixes, ...exit.mixes],
                    };
                by.set(key, { exit: exit.place ? all : { ...all, aside: all.card }, stem: tracks === 'entries' ? entry : name, level: id ? swells.get(id) : null });
            }
        }
        return [...by].map(([key, { exit, stem, level }]) => {
            const sig = JSON.stringify([key, exit.units.map((u) => [u.has, u.stages, u.ladder, [...u.bands], u.compressor])]);
            return {
                ...settle(exit, law, stem, from, was?.ways.find((w) => w.sig === sig)),
                level,
                sig,
                x: stereo(),
            };
        });
    };
    const heardAlone = (x) => !x.places?.length && some(cardOf(x, 0, null));
    const tapped = new Set((options.from ? (STATE.get(options.from)?.tapped() ?? []) : []).filter((m) => !!result.cells.get(m)?.mix && !result.cells.get(m).sink));
    const stems = tracks === 'voices'
        ? [
            ...[...result.cells.values()]
                .filter((c) => c.voice && (isBody(c) ? rings.some((x) => x.cell === c.name && heardAlone(x)) || heard.has(c.name) : heard.has(c.name)))
                .map((c) => c.name),
            ...new Set(rings.filter((x) => x.tape && heardAlone(x)).map((x) => x.cell)),
        ]
        : tracks === 'entries'
            ? entryKeys.map((k) => entryName.get(k))
            : [];
    for (const m of tapped)
        stems.push(TAP + m);
    let position = 0;
    const sendLevels = new Map();
    const sendRead = new Map();
    let retired = [];
    const loudest = new Map();
    const quietFor = new Map();
    const claimedVoices = new Set();
    const claimedStages = new Set();
    const renamed = new Map();
    if (prior) {
        prior.spend();
        position = prior.position();
        const was = prior.voices();
        const claimed = new Set();
        const mine = [...result.cells.values()].filter((c) => c.voice).map((c) => ({ name: c.name, key: soundKey(result, c.name, shifts) }));
        const claim = (name, from, v) => {
            voices.set(name, v);
            renamed.set(name, from);
            claimed.add(v);
            claimedVoices.add(name);
        };
        for (const { name, key } of mine) {
            const same = was.find(([n]) => n === name);
            if (same && !claimed.has(same[1]) && prior.voiceKey(same[0]) === key)
                claim(name, same[0], same[1]);
        }
        for (const { name, key } of mine) {
            if (claimedVoices.has(name))
                continue;
            const other = was.find(([n, v]) => !claimed.has(v) && prior.voiceKey(n) === key);
            if (other)
                claim(name, other[0], other[1]);
        }
        retired = [...was.filter(([, v]) => !claimed.has(v) && v.chains.some((ch) => ch.notes.length)).map(([, v]) => v), ...prior.retired()];
        const stagesWere = prior.stages();
        const taken = new Set();
        const through = [...new Set([...result.outputs.flatMap((o) => o.through), ...rings.flatMap((x) => [...x.through, ...(x.tape ? [x.cell] : [])])])]
            .filter((name) => result.cells.has(name))
            .map((name) => ({ name, key: stageKey(result, name) }));
        const take = (name, from, st) => {
            stages.set(name, st);
            renamed.set(name, from);
            taken.add(st);
            claimedStages.add(name);
        };
        for (const { name, key } of through) {
            const same = stagesWere.find(([n]) => n === name);
            if (same && !taken.has(same[1]) && prior.stageKey(same[0]) === key)
                take(name, same[0], same[1]);
        }
        for (const { name, key } of through) {
            if (claimedStages.has(name))
                continue;
            const other = stagesWere.find(([n, st]) => !taken.has(st) && prior.stageKey(n) === key);
            if (other)
                take(name, other[0], other[1]);
        }
        for (const [k, r] of prior.returns()) {
            returns.set(k, r);
            returnSig.set(r, prior.returnSig(r));
            if (prior.spare(r))
                spare.add(r);
            else if (tracks !== 'mix' && !stems.includes(r.name))
                stems.push(r.name);
        }
        for (const [k, x] of prior.sendLevels())
            sendLevels.set(k, x);
        for (const [k, x] of prior.sendRead())
            sendRead.set(k, x);
        if (ahead) {
            ahead.spend();
            const rebind = (sends) => sends.map((sd) => ({ ...sd, to: returnOf(sd.to.name, () => sd.to, ahead.returnSig(sd.to)) }));
            for (const [name, st] of ahead.stages())
                if (!stages.has(name)) {
                    const own = { ...st, sends: rebind(st.sends) };
                    stages.set(name, own);
                }
            for (const [name, v] of ahead.voices())
                if (!voices.has(name))
                    voices.set(name, { ...v, sends: rebind(v.sends), chains: [] });
        }
        const now = position / rate;
        const names = new Map([...was.map(([n, v]) => [v, n]), ...[...voices].map(([n, v]) => [v, n])]);
        const kept = (v, n) => !options.seek && voices.get(names.get(v) ?? '') === v && (options.keep ?? []).some((k) => k.voice === names.get(v) && Math.abs(1200 * Math.log2(k.freq / n.freq)) < 1);
        for (const v of [...voices.values(), ...retired])
            for (const ch of v.chains)
                ch.notes = ch.notes.map((n) => {
                    if (!((n.held || options.seek) && !n.press && n.gateEnd > now) || kept(v, n))
                        return n;
                    if (n.held && !n.press)
                        options.onRelease?.({ frame: position, voice: names.get(v) ?? '', freq: n.freq });
                    return { ...n, gateEnd: Math.max(n.at, now), end: Math.max(n.at, now) + n.env.release * 4 + 0.05 };
                });
    }
    {
        const stripOf = (t) => {
            const got = (t.strip ?? []).map((ref) => {
                const x = options.sounds?.get(ref);
                if (!x || !x.channels.length)
                    say(t.name, 'strip', `&${t.name}'s strip holds sound(${ref}), which the host hasn't handed in: blank there`);
                return x && x.channels.length ? x : undefined;
            });
            const seconds = got.reduce((a, x) => a + (x ? x.channels[0].length / x.rate : 0), 0);
            if (seconds > STRIP_REACH)
                say(t.name, 'strip', `&${t.name}'s strip is ${seconds.toFixed(1)} s: a tape holds ${STRIP_REACH} s at most, so none of it is laid`);
            else if (t.length > 0 && seconds > t.length)
                say(t.name, 'strip', `&${t.name}'s strip is ${seconds.toFixed(1)} s, longer than its loop (length=${t.length}): the heads read it once, and only its last ${t.length} s come round`);
            return got;
        };
        const tapesWere = prior?.tapes() ?? [];
        const tapesMade = ahead?.tapes() ?? [];
        const pink = readers.tapes.some((t) => t.hiss > 0) ? noise('pink', rate) : new Float32Array(1);
        for (const t of readers.tapes) {
            const key = JSON.stringify(t);
            const got = tapesWere.find((x) => x.name === t.name && x.key === key) ??
                tapesMade.find((x) => x.name === t.name && x.key === key) ??
                (options.onBuild?.(t.name), new SoundTape(t, rate, BLOCK, pink, stripOf(t)));
            tapes.set(t.name, got);
        }
        const was = prior?.bodies() ?? [];
        for (const name of readers.bodies) {
            const c = result.cells.get(name);
            const key = resonatorKey(result, name, shifts);
            const alike = (x) => x.name === name && x.key === key;
            const got = was.find(alike);
            const res = (got ?? ahead?.bodies().find(alike))?.res ?? (options.onBuild?.(name), new Resonator(c, rate));
            res.tune(c.freq > 0 ? c.freq : 440);
            const v = voiceOf(name) ?? unitOf(c);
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
            const read = tapes.get(xs[0].tape).heads.find((h) => h.name === name)?.out;
            const got = headsWere.find((h) => h.name === name);
            const unit = stageOf(name) ?? stages.get(name);
            if (read)
                heads.push({ name, read, own: work(unit, 1, stages.get(name) === got?.own.unit ? got?.own : undefined), ways: waysOf(name, xs, (g) => g, unit, got), x: stereo() });
        }
        if (prior) {
            const kept = new Set([...bodies.values()].map((x) => x.res));
            const gone = was.filter((x) => !kept.has(x.res));
            for (const x of gone) {
                x.res.damp(position, false);
                x.res.bow(position, null);
            }
            ringing = [...prior.ringing(), ...gone.map((x) => ({ ...x, excite: null, ext: 0 }))];
        }
    }
    const opened = (open, auto, track, e, dur, lay) => {
        const holds = track?.kind === 'points' ? track.holds : track && track.attack + track.decay;
        const points = track?.kind === 'points';
        if (!open && !(points && holds !== undefined))
            return lay();
        const since = auto.cuts.length;
        const me = open ?? e;
        Auto.by = me;
        try {
            lay();
        }
        finally {
            Auto.by = null;
        }
        const min = holds == null ? null : holds + 0.003;
        if (open)
            open.closers.push((d) => auto.close(me, since, open.at, HELD, d, min, points));
        else
            auto.close(me, since, e.at, Math.max(e.dur, min), dur, min, points);
    };
    const lay = (e, v, o, dur, open) => {
        const own = (unit, name, params, key) => {
            for (const [k, auto] of Object.entries(unit.autos)) {
                const track = params[k];
                const share = unit.follows[k];
                const by = share ? key ** share : 1;
                if (track)
                    opened(open, auto, track, e, dur, () => scheduled(name, auto, k, track, e.at, dur, open, by));
                else if (share)
                    followed(auto, e.at, { by });
            }
        };
        const key = e.freq / (result.cells.get(e.voice).freq || DEFAULT_FREQ);
        own(v, e.voice, e.params ?? {}, key);
        const params = e.params ?? {};
        for (const sd of v.sends)
            if (params[sd.key])
                opened(open, sd.level, params[sd.key], e, dur, () => scheduled(e.voice, sd.level, sd.key, params[sd.key], e.at, dur, open));
        const through = [];
        for (const x of e.through ?? []) {
            const st = stageOf(x.instrument);
            if (!st)
                continue;
            own(st, x.instrument, x.params ?? {}, key * (o?.keyed?.[x.instrument] ?? 1));
            for (const sd of st.sends)
                if (x.params?.[sd.key])
                    opened(open, sd.level, x.params[sd.key], e, dur, () => scheduled(x.instrument, sd.level, sd.key, x.params[sd.key], e.at, dur, open));
            through.push(st);
        }
        return through;
    };
    const renditions = (e, v, o, units) => {
        const out = [];
        const go = (stem, exit, gains, share = [1, 1]) => {
            if (some(gains) && some(share))
                out.push({ chain: chainOf(v, stem, exit), gains, share });
        };
        const to = (extra = {}) => ({ units, place: null, out: 0, card: [0, 0], aside: [0, 0], reads: [], mixes: [], dials: o ? dialsOf(o, 0) : [], ...extra });
        const alone = (x) => ({ ...x, place: x.place && { ...x.place, gains: [1, 1] } });
        const h = o ? heardGains(o, muted) : [1, 1];
        const own = e.own ?? [h[0] ? e.gains[0] / h[0] : 1, h[1] ? e.gains[1] / h[1] : 1];
        const entries = tracks === 'entries';
        if (entries && !(e.output && o))
            say(e.voice, 'output', `a note of &${e.voice} names no output, so no entry of the card: it goes to the stem "${UNROUTED}" (render the events of eventsBetween(…, true))`);
        const whole = { key: NOWHERE, left: 1, right: 1 };
        const legs = split && o && (e.output || !entries) ? sharesOfParts(o.parts) : [whole];
        if (entries && legs.includes(whole) && !stems.includes(UNROUTED))
            stems.push(UNROUTED);
        const first = o?.places?.[0];
        const base = first ? times(own, first.gains) : e.gains;
        const reads = (o ? readIn(o, readers) : []).filter((m) => !m.after).map((m) => ({ sum: sumOf(m.mix), gains: times(own, m.gains) }));
        const beside = (g) => !entries &&
            legs.length < 2 &&
            some(base) &&
            !!(first || !o?.silent) &&
            Math.abs(g[0] * base[1] - g[1] * base[0]) <= 1e-9 * Math.abs(base[0] || base[1]) * Math.abs(g[0] || g[1]);
        const along = reads
            .filter((x) => beside(x.gains))
            .map((x) => ({ sum: x.sum, gains: base[0] ? [x.gains[0] / base[0], x.gains[0] / base[0]] : [x.gains[1] / base[1], x.gains[1] / base[1]] }));
        if (first && o)
            for (const [i, x] of (legs.length ? legs : [whole]).entries())
                go(entries ? x.key : '', { ...alone(wayOn(o, 0, units, x.key, i === 0)), reads: along, mixes: [] }, base);
        else if (!o?.silent)
            for (const x of legs)
                go(entries ? x.key : '', to({ out: outOf(x.key), card: [1, 1], aside: [1, 1], reads: along }), base, [x.left, x.right]);
        for (const x of reads)
            if (!beside(x.gains))
                go(READ, to({ reads: [{ sum: x.sum, gains: [1, 1] }] }), x.gains);
        if (tapped.size)
            for (const m of o?.mixes ?? [])
                if (!m.after && tapped.has(m.mix))
                    go(TAP + m.mix, to(first
                        ? {
                            units: units.slice(0, units.findIndex((u) => u.name === first.mix)),
                        }
                        : {}), times(own, m.gains));
        return out;
    };
    const add = (events, open, pressing = false) => {
        const sorted = [...events].sort((a, b) => a.at - b.at || (a.voice < b.voice ? -1 : a.voice > b.voice ? 1 : 0) || a.freq - b.freq || a.dur - b.dur);
        for (const e of sorted) {
            const o = e.output ? outputsById.get(e.output) : result.outputs.find((x) => playsOn(x, e.voice) && !x.silent);
            if (e.unheard || (!pressing && !playing.has(e.voice)))
                continue;
            if (pressing)
                playing.add(e.voice);
            if (!finite(e.at) || !finite(e.dur) || !finite(e.freq))
                continue;
            const v = voiceOf(e.voice);
            if (!v)
                continue;
            if (open)
                open.voice = v;
            if (!v.sound && !v.wave && !v.noise && !v.input)
                continue;
            const c = result.cells.get(e.voice);
            if (typeof c.params.body === 'string') {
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
                        ...(pressing ? { pressed: true } : {}),
                    });
                }
                continue;
            }
            const size = Math.max(Math.abs(e.gains[0]), Math.abs(e.gains[1]));
            const given = e.env ?? (v.sound || v.input ? SOUND_ENV : DEFAULT_ENV);
            const envCell = envelopeOf(e, o);
            const env = envCell !== undefined && turned.size ? { ...given, ...slotsAt(envCell, e.at) } : given;
            const cut = v.sound && partOf(v.sound, e.params);
            const ratio = v.sound ? (e.freq / v.sound.root) * (v.sound.sound.rate / rate) : 1;
            const part = cut ? (cut.to - cut.from) / ratio / rate : Infinity;
            const dur = v.sound && c.oneshot ? part : Math.min(part, Math.max(0.02, e.held ? e.dur : e.dur * ARTICULATION));
            const gateEnd = e.at + dur;
            const end = gateEnd + env.release * 4 + 0.05;
            const levels = e.levels.filter((l) => finite(l.at) && finite(l.level));
            const lvl = () => {
                if (!(levels.length > 1 || (levels[0] && levels[0].level !== 1)))
                    return null;
                const a = new Auto(1);
                a.push({ at: e.at, value: levels[0]?.level ?? 1, kind: 'set' });
                for (const l of levels.slice(1))
                    a.push(l.ramp ? { at: l.at, value: l.level, kind: 'lin' } : { at: l.at, value: l.level, kind: 'target', tau: 0.004 });
                return a;
            };
            const bends = e.bends.filter((b) => finite(b.at) && finite(b.cents));
            const cents = () => {
                if (!bends.length)
                    return null;
                const a = new Auto(0);
                a.push({ at: e.at, value: 0, kind: 'set' });
                for (const b of bends)
                    a.push({ at: b.at, value: b.cents, kind: b.ramp ? 'lin' : 'set' });
                return a;
            };
            const params = e.params ?? {};
            const semis = (pitch = params.pitch ?? null) => {
                if (!pitch)
                    return null;
                const a = new Auto(0);
                opened(open, a, pitch, e, dur, () => pitchShape(pitch, e.at, dur, a));
                return a;
            };
            const blendOf = ({ blend }, s) => {
                const first = s?.kind === 'points' ? s.points[0]?.value : undefined;
                const share = first !== undefined && Number.isNaN(first) ? 0 : first;
                return blend && share !== undefined ? blendWave(blend.from, blend.to, share) : undefined;
            };
            const blended = blendOf(v, params.s);
            const grainOf = (name) => Math.floor(grainOffset(grainKey(name).seed, grainKey(name).place, e.code ?? e.at, NOISE_SECONDS) * rate);
            const other = e.ring && voiceOf(e.ring.voice);
            const ring = () => {
                if (!e.ring || !other || !(other.wave || other.noise))
                    return undefined;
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
            if (!goes.length)
                continue;
            if (options.onOnset) {
                const frame = Math.max(position, Math.ceil(e.at * rate - NOTE_SLACK));
                if (Math.ceil(end * rate) > frame)
                    options.onOnset({
                        frame,
                        end: open && e.held ? null : Math.max(frame, Math.ceil(gateEnd * rate - NOTE_SLACK)),
                        voice: e.voice,
                        freq: e.freq,
                        level: size * (levels[0]?.level ?? 1),
                        ...(pressing ? { pressed: true } : {}),
                    });
            }
            for (const { chain, gains, share } of goes) {
                const { level, x, pan } = placed(gains);
                const start = Math.max(0, Math.ceil(e.at * rate - NOTE_SLACK));
                const note = {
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
                    pos: cut ? cut.from + (start - e.at * rate) * ratio : 0,
                    ...(cut ? { cut } : {}),
                    ratio,
                    ...(other ? { ring: ring() } : {}),
                };
                let i = chain.notes.length;
                while (i > 0 && chain.notes[i - 1].at > note.at)
                    i--;
                chain.notes.splice(i, 0, note);
                if (open)
                    open.closers.push((d) => {
                        const gate = e.at + Math.min(part, Math.max(0.02, d));
                        chain.notes = chain.notes.map((n) => (n.press === open.id && n.at === e.at ? { ...n, gateEnd: gate, end: gate + env.release * 4 + 0.05 } : n));
                    });
            }
        }
    };
    const sound = (v, ch, from, to, blockStart) => {
        const [dl, dr] = ch.dry;
        dl.fill(0, from - blockStart, to - blockStart);
        dr.fill(0, from - blockStart, to - blockStart);
        const inp = v.input ? (options.inputs?.get(v.input) ?? null) : null;
        const stereo = (n, i, l, r) => {
            const p = n.pan;
            const [gl, gr] = p <= 0 ? [Math.cos(((p + 1) * Math.PI) / 2), Math.sin(((p + 1) * Math.PI) / 2)] : [Math.cos((p * Math.PI) / 2), Math.sin((p * Math.PI) / 2)];
            dl[i] += (p <= 0 ? l + r * gl : l * gl) * n.share[0];
            dr[i] += (p <= 0 ? r * gr : r + l * gr) * n.share[1];
        };
        for (const n of ch.notes) {
            if (n.start >= to)
                break;
            const lastFrame = Math.ceil(n.end * rate);
            const a = Math.max(from, n.start);
            const b = Math.min(to, lastFrame);
            for (let f = a; f < b; f++) {
                const t = f / rate;
                if (f === n.start)
                    n.phase = 0;
                let s;
                if (v.sound) {
                    const { sound: rec } = v.sound;
                    const { from: lo, to: hi } = n.cut;
                    let amp = envelopeAt(n, t);
                    if (n.level)
                        amp *= n.level.at(t);
                    const l = readAt(rec.channels[0], n.pos, lo, hi) * amp;
                    if (rec.channels.length > 1) {
                        stereo(n, f - blockStart, l, readAt(rec.channels[1], n.pos, lo, hi) * amp);
                    }
                    else {
                        dl[f - blockStart] += l * n.left;
                        dr[f - blockStart] += l * n.right;
                    }
                    let k = n.ratio;
                    if (n.semis)
                        k *= Math.pow(2, n.semis.at(t) / 12);
                    if (n.cents)
                        k *= Math.pow(2, n.cents.at(t) / 1200);
                    n.pos += k;
                    continue;
                }
                if (v.input) {
                    let amp = envelopeAt(n, t);
                    if (n.level)
                        amp *= n.level.at(t);
                    stereo(n, f - blockStart, (inp?.read(f, 0) ?? 0) * amp, (inp?.read(f, 1) ?? 0) * amp);
                    continue;
                }
                if (v.noise)
                    s = v.noise[(n.grain + (f - n.start)) % v.noise.length];
                else {
                    let hz = n.freq;
                    if (n.semis)
                        hz *= Math.pow(2, n.semis.at(t) / 12);
                    if (n.fm)
                        hz += swing(n.fm, t, rate);
                    if (n.cents)
                        hz *= Math.pow(2, n.cents.at(t) / 1200);
                    const table = tableFor(n.wave ?? v.wave, hz, n.ring ? rate / 2 : rate);
                    if (table) {
                        const p = n.phase * TABLE;
                        const i = Math.floor(p);
                        const frac = p - i;
                        const s0 = table[i % TABLE];
                        const s1 = table[(i + 1) % TABLE];
                        s = s0 + (s1 - s0) * frac;
                    }
                    else
                        s = 0;
                    n.phase += hz / rate;
                    n.phase -= Math.floor(n.phase);
                }
                if (n.ring)
                    s *= multipliedBy(n.ring, f - n.start, t, rate);
                let amp = envelopeAt(n, t);
                if (n.level)
                    amp *= n.level.at(t);
                const y = s * amp;
                dl[f - blockStart] += y * n.left;
                dr[f - blockStart] += y * n.right;
            }
        }
        const done = Math.ceil;
        ch.notes = ch.notes.filter((n) => done(n.end * rate) > to);
    };
    const ordered = () => {
        const all = [...places.values(), ...bodies.values(), ...ringing];
        const waysFrom = (x) => ('res' in x ? x.ways : [x.way]);
        const readsOf = (x) => ('res' in x ? [x.excite] : x.way.works.map((w) => w.key));
        const out = [];
        const seen = new Set();
        const visit = (x) => {
            if (seen.has(x))
                return;
            seen.add(x);
            for (const w of waysFrom(x)) {
                if (w.place)
                    visit(w.place.to);
                for (const { sum } of w.reads)
                    for (const y of all)
                        if (readsOf(y).includes(sum))
                            visit(y);
            }
            out.unshift(x);
        };
        for (const x of all.reverse())
            visit(x);
        return out;
    };
    const setWorks = (works, blockStart) => {
        const t = blockStart / rate;
        for (const { unit, grit, filters, bands, compressor } of works) {
            const { autos } = unit;
            if (grit)
                grit.set(autos.crush.at(t), autos.distort.at(t));
            for (const { f, hz, q } of filters) {
                if (f instanceof Ladder)
                    f.push(autos.drive.at(t));
                f.set(hz.at(t), q.at(t), rate);
            }
            for (const { f, gain, hz, q } of bands)
                f.set(hz.at(t), q ? q.at(t) : 1, rate, gain.at(t));
            if (compressor)
                compressor.set(settingsAt(autos, t));
        }
    };
    const run = (works, [l, r], a, b) => {
        for (const w of works) {
            w.grit?.run(l, a, b);
            w.grit?.run(r, a, b);
            for (const { f } of w.filters)
                for (let i = a; i < b; i++) {
                    l[i] = f.run(l[i], 0);
                    r[i] = f.run(r[i], 1);
                }
            for (const { f } of w.bands)
                for (let i = a; i < b; i++) {
                    l[i] = f.run(l[i], 0);
                    r[i] = f.run(r[i], 1);
                }
            if (w.compressor)
                for (let i = a; i < b; i++) {
                    const g = w.compressor.next(w.key ? Math.max(Math.abs(w.key.x[0][i]), Math.abs(w.key.x[1][i])) : Math.max(Math.abs(l[i]), Math.abs(r[i])) * w.level);
                    l[i] *= g;
                    r[i] *= g;
                }
        }
    };
    const render = (frames) => {
        Auto.slack = NOTE_SLACK / rate;
        const n = Math.max(0, Math.floor(frames));
        const mix = [new Float32Array(n), new Float32Array(n)];
        const cards = options.cards ? Array.from({ length: options.cards }, () => [new Float32Array(n), new Float32Array(n)]) : undefined;
        const stemOut = new Map(stems.map((s) => [s, [new Float32Array(n), new Float32Array(n)]]));
        const stemOf = (name) => stemOut.get(tracks === 'entries' ? (entryName.get(name) ?? (name === UNROUTED ? name : '')) : name);
        const order = [...result.cells.values()].filter((c) => c.voice && playing.has(c.name)).map((c) => c.name);
        const end = position + n;
        const wet = [new Float64Array(BLOCK), new Float64Array(BLOCK)];
        const levels = (send, from, to, blockStart) => {
            if (sendRead.get(send) === from)
                return;
            sendRead.set(send, from);
            let a = sendLevels.get(send);
            if (!a)
                sendLevels.set(send, (a = new Float64Array(BLOCK)));
            for (let f = from; f < to; f++)
                a[f - blockStart] = send.level.at(f / rate);
        };
        const send = (way, x, own, from, to, blockStart, voice = '', lines = 0) => {
            const [a, b] = [from - blockStart, to - blockStart];
            const at = from - position;
            const [l, r] = x;
            if (way.dials.some((d) => d.turned)) {
                run(way.works.slice(0, lines), x, a, b);
                for (const d of way.dials) {
                    if (!d.turned)
                        continue;
                    if (d.read !== blockStart + a) {
                        d.read = blockStart + a;
                        for (let i = a; i < b; i++)
                            d.x[i] = d.auto.at((blockStart + i) / rate);
                    }
                    for (let i = a; i < b; i++) {
                        l[i] *= d.x[i];
                        r[i] *= d.x[i];
                    }
                }
                run(way.works.slice(lines), x, a, b);
            }
            else
                run(way.works, x, a, b);
            if (way.level)
                for (let i = a; i < b; i++) {
                    const g = way.level.at((blockStart + i) / rate);
                    l[i] *= g;
                    r[i] *= g;
                }
            const into = ([y0, y1], [g0, g1], shift = 0) => {
                for (let i = a; i < b; i++) {
                    y0[i + shift] += l[i] * g0;
                    y1[i + shift] += r[i] * g1;
                }
            };
            if (way.place)
                into(way.place.to.x, way.place.gains);
            for (const m of way.reads)
                into(m.sum.x, m.gains);
            if (tapped.size && own)
                for (const m of way.mixes) {
                    const stem = tapped.has(m.mix) ? stemOut.get(TAP + m.mix) : undefined;
                    if (stem)
                        into(stem, times(m.gains, master), at - a);
                }
            if (way.stem.startsWith(TAP)) {
                const stem = own ? stemOut.get(way.stem) : undefined;
                if (stem)
                    into(stem, [VOICE_GAIN * master, VOICE_GAIN * master], at - a);
                return;
            }
            const volume = masters[way.out] ?? master;
            for (const sd of some(way.aside) ? way.sends : []) {
                const levels = sendLevels.get(sd);
                const { input } = returnOn(sd.to, way.out);
                for (let i = a; i < b; i++) {
                    const g = levels[i] * volume;
                    input[0][i] += l[i] * way.aside[0] * g;
                    input[1][i] += r[i] * way.aside[1] * g;
                }
            }
            if (!some(way.card))
                return;
            const [g0, g1] = times(way.card, volume);
            const stem = own && tracks !== 'mix' ? stemOf(way.stem || voice) : undefined;
            if (stem)
                into(stem, [g0, g1], at - a);
            if (tracks === 'entries')
                return;
            const card = cards?.[way.out];
            if (card)
                into(card, [g0, g1], at - a);
            for (let i = a; i < b; i++) {
                mix[0][at - a + i] += Math.fround(l[i] * g0);
                mix[1][at - a + i] += Math.fround(r[i] * g1);
            }
        };
        const ready = (works, from, to, blockStart) => {
            setWorks(works, blockStart);
            for (const w of works)
                for (const sd of w.unit.sends) {
                    levels(sd, from, to, blockStart);
                    sd.echo?.to.set(sd.echo.time.at(blockStart / rate), sd.echo.feedback.at(blockStart / rate), blockStart);
                }
        };
        const voiceBlock = (v, name, own, from, to, blockStart) => {
            for (const ch of v.chains) {
                if (!ch.notes.length && !ch.way.works.some((w) => w.filters.length || w.bands.length || w.compressor))
                    continue;
                ready(ch.way.works, from, to, blockStart);
                sound(v, ch, from, to, blockStart);
                send(ch.way, ch.dry, own, from, to, blockStart, name);
            }
        };
        const meet = (from, to, blockStart) => {
            const nodes = (meeting ??= ordered());
            const old = new Set([...leaving, ...ringing]);
            const all = [...bodies.values(), ...ringing];
            const reels = [...tapes.values()];
            const loud = new Map();
            for (const x of [...heads, ...all]) {
                ready([x.own], from, to, blockStart);
                for (const w of x.ways)
                    ready(w.works, from, to, blockStart);
                const ring = x.own.unit.autos.ring;
                if (ring && 'res' in x)
                    x.res.setRing(ring.at(blockStart / rate));
            }
            for (const p of places.values())
                ready(p.way.works, from, to, blockStart);
            const links = readers.couples.map((c) => ({ a: bodies.get(c.a), b: bodies.get(c.b), k: c.k }));
            const inputs = readers.tapes.map((t) => ({ to: tapes.get(t.name).input, from: sumOf(t.source).x }));
            const step = reels.length || all.length ? 1 : to - from;
            const later = (x) => x.ways.every((w) => !w.place && !w.reads.length && !w.works.some((u) => u.key));
            const held = new Set([...heads, ...all].filter(later));
            const give = (x, y, own, f) => {
                const i = f - blockStart;
                x.x[0][i] = x.x[1][i] = y;
                run([x.own], x.x, i, i + 1);
                for (const w of x.ways) {
                    w.x[0][i] = w.x[1][i] = x.x[0][i];
                    if (!held.has(x))
                        send(w, w.x, own, f, f + 1, blockStart);
                }
                return Math.abs(x.x[0][i]);
            };
            for (let f = from; f < to; f += step) {
                const i = f - blockStart;
                for (const t of reels)
                    t.read(f);
                for (const h of heads)
                    give(h, (h.read[0] + h.read[1]) / 2, true, f);
                for (const c of links) {
                    const [a, b] = [c.a.res.coupled.read(), c.b.res.coupled.read()];
                    c.b.ext += c.k * a;
                    c.a.ext += c.k * b;
                }
                for (const x of nodes) {
                    const own = !old.has(x);
                    if (!('res' in x)) {
                        send(x.way, x.x, own, f, f + step, blockStart, '', 1);
                        if (!own)
                            for (let j = i; j < i + step; j++)
                                loud.set(x, Math.max(loud.get(x) ?? 0, Math.abs(x.x[0][j]), Math.abs(x.x[1][j])));
                        x.x[0].fill(0, i, i + step);
                        x.x[1].fill(0, i, i + step);
                        continue;
                    }
                    const tunes = own ? tuning.get(x.name) : undefined;
                    while (tunes?.length && tunes[0].frame <= f)
                        x.res.tune(tunes.shift().freq);
                    const e = x.excite?.x;
                    const y = x.res.step(f, x.ext + (e ? ((e[0][i] + e[1][i]) / 2) * DRIVE : 0));
                    x.ext = 0;
                    const heardAt = give(x, y, own, f);
                    if (!own)
                        loud.set(x, Math.max(loud.get(x) ?? 0, heardAt));
                }
                for (const t of inputs)
                    for (let j = i; j < i + step; j++) {
                        t.to[0][j] += t.from[0][j];
                        t.to[1][j] += t.from[1][j];
                    }
                for (const t of reels)
                    t.write(f, i);
            }
            for (const x of held)
                for (const w of x.ways)
                    send(w, w.x, !old.has(x), from, to, blockStart);
            if (!old.size || from !== blockStart || to !== blockStart + BLOCK)
                return;
            const quiet = (x) => (loud.get(x) ?? 0) < QUIET;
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
                if (!v)
                    continue;
                voiceBlock(v, name, true, from, to, blockStart);
            }
            for (const v of retired)
                voiceBlock(v, '', false, from, to, blockStart);
            if (places.size || bodies.size || ringing.length || tapes.size)
                meet(from, to, blockStart);
            for (const { x } of sums.values())
                for (const ch of x)
                    ch.fill(0, from - blockStart, to - blockStart);
            for (const ret of returns.values()) {
                ret.run(from, to, blockStart, wet);
                const stem = spare.has(ret) ? undefined : stemOut.get(ret.name);
                if (spare.has(ret))
                    for (let i = from - blockStart; i < to - blockStart; i++)
                        loudest.set(ret, Math.max(loudest.get(ret) ?? 0, Math.abs(wet[0][i]), Math.abs(wet[1][i])));
                const card = cards?.[ret.card];
                for (let f = from; f < to; f++) {
                    const i = f - blockStart;
                    if (card) {
                        card[0][f - position] += wet[0][i];
                        card[1][f - position] += wet[1][i];
                    }
                    if (tracks === 'entries') {
                        stem[0][f - position] = wet[0][i];
                        stem[1][f - position] = wet[1][i];
                    }
                    else if (stem) {
                        stem[0][f - position] = wet[0][i];
                        stem[1][f - position] = wet[1][i];
                        mix[0][f - position] += stem[0][f - position];
                        mix[1][f - position] += stem[1][f - position];
                    }
                    else {
                        mix[0][f - position] += Math.fround(wet[0][i]);
                        mix[1][f - position] += Math.fround(wet[1][i]);
                    }
                }
            }
            if (to === blockStart + BLOCK) {
                if (retired.length)
                    retired = retired.filter((v) => v.chains.some((ch) => ch.notes.length));
                for (const [key, ret] of [...returns]) {
                    if (!spare.has(ret))
                        continue;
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
        if (tracks === 'entries')
            for (const s of stems) {
                const [l, r] = stemOut.get(s);
                for (let i = 0; i < n; i++) {
                    mix[0][i] += l[i];
                    mix[1][i] += r[i];
                }
            }
        position = end;
        return { mix, stems: stemOut, ...(cards ? { cards } : {}) };
    };
    const controls = new Map();
    {
        const frees = [...result.cells.values()].flatMap((c) => c.frees.map((f) => [f, c.name]));
        frees.sort(([a], [b]) => a.span.line - b.span.line || a.span.col - b.span.col);
        frees.forEach(([f, name], i) => {
            if (!f.played || f.key !== 'param' || f.param === undefined)
                return;
            const c = result.cells.get(name);
            const k = f.param;
            if (typeof c.params[k] !== 'number')
                return;
            const filter = FILTERS.find(({ key, q }) => key === k || q === k);
            const band = BANDS.find(({ key, hz, q }) => key === k || hz === k || q === k);
            const has = (x) => typeof c.params[x] === 'number' || !!c.paramCells?.[x];
            const ok = filter ? has(filter.key) : band ? has(band.key) : k === 'delay' || k === 'room';
            if (ok)
                controls.set(i, { cell: name, param: k, lo: f.lo, hi: f.hi, voice: !!c.voice, written: `${f.value}\u0000${f.lo}\u0000${f.hi}` });
        });
    }
    const sets = new Map();
    const set = (free, value, at) => {
        const ctl = controls.get(free);
        if (!ctl || !Number.isFinite(value) || !Number.isFinite(at))
            return false;
        const target = ctl.voice ? voiceOf(ctl.cell) : stageOf(ctl.cell);
        if (!target)
            return false;
        const auto = ctl.param === 'delay' || ctl.param === 'room' ? target.sends.find((sd) => sd.key === ctl.param)?.level : target.autos[ctl.param];
        if (!auto)
            return false;
        const v = Math.min(ctl.hi, Math.max(ctl.lo, value));
        const when = Math.max(at, position / rate);
        const hz = IN_HZ.has(ctl.param);
        if (FOLLOWED.has(auto))
            followed(auto, when, { base: v });
        else
            auto.push({ at: when, value: hz ? Math.max(1, v) : v, kind: 'set' });
        const last = sets.get(free);
        if (!last || when >= last.at)
            sets.set(free, { at: when, value: v });
        return true;
    };
    if (prior)
        for (const [i, ctl] of controls) {
            const x = prior.held().get(`${ctl.cell}\u0000${ctl.param}`);
            if (!x || x.written !== ctl.written)
                continue;
            const goesOn = ctl.voice ? claimedVoices.has(ctl.cell) : claimedStages.has(ctl.cell);
            if (goesOn)
                sets.set(i, { at: x.at, value: x.value });
            else
                set(i, x.value, position / rate);
        }
    if (options.ready) {
        const has = beside;
        const count = (keys) => keys.reduce((m, k) => m.set(k, (m.get(k) ?? 0) + 1), new Map());
        const voiceKeys = count(has ? has.voices().map(([n]) => has.voiceKey(n)) : []);
        const stageKeys = count(has ? has.stages().map(([n]) => has.stageKey(n)) : []);
        const goesOn = (keys, key) => {
            const n = keys.get(key) ?? 0;
            if (n)
                keys.set(key, n - 1);
            return n > 0;
        };
        const voicesHeard = new Set();
        for (const name of [...heard, ...result.outputs.flatMap((o) => (o.ring !== undefined && heard.has(o.voice) ? [o.ring] : []))]) {
            voicesHeard.add(name);
            for (let m = result.cells.get(name)?.params.fm, depth = 0; typeof m === 'string' && depth <= 5 && result.cells.get(m)?.voice; m = result.cells.get(m)?.params.fm, depth++)
                voicesHeard.add(m);
        }
        for (const name of voicesHeard)
            if (!goesOn(voiceKeys, soundKey(result, name, shifts)))
                voiceOf(name);
        for (const name of new Set(result.outputs.filter((o) => heard.has(o.voice)).flatMap((o) => o.through)))
            if (result.cells.has(name) && !goesOn(stageKeys, stageKey(result, name)))
                stageOf(name);
    }
    const knobWritten = new Map();
    const knobUses = new Map();
    const used = (cell, use) => {
        knobWritten.set(cell, knobNumber(result, cell));
        knobUses.set(cell, [...(knobUses.get(cell) ?? []), use]);
    };
    const knobbed = new Map();
    for (const c of result.cells.values())
        for (const [k, pc] of Object.entries(c.paramCells ?? {})) {
            if (!LIVE_KNOBS.has(k))
                continue;
            const how = howRead(k, pc.range);
            const held = pc.factors.filter((f) => asWritten(result, f, how) !== null);
            for (const f of new Set(held.flatMap((x) => knobsIn(result, x)))) {
                used(f, { target: c.name, voice: !!c.voice, key: k });
                const unit = held.some((x) => asWritten(result, x, how) === 0 && knobsIn(result, x).length > 0);
                knobbed.set(`${c.name}\u0000${k}`, { lo: pc.range?.[0] ?? 0, how, factors: held, unit });
            }
        }
    for (const o of result.outputs)
        for (const f of new Set((o.dials ?? []).flat()))
            if (knobNumber(result, f) && !o.fixed?.includes(f))
                used(f, { target: o.voice, voice: true, key: 'level' });
    for (const c of result.cells.values())
        for (const s of knobbedSlots(result, c.name))
            for (const f of new Set(s.factors.flatMap((x) => knobsIn(result, x))))
                used(f, { target: c.name, voice: false, key: 'slots' });
    const laidTracks = new Map();
    const ratioOf = (kb, t) => kb.factors.reduce((r, f) => {
        const w = asWritten(result, f, kb.how);
        const value = heldWith(result, f, (k) => turnedAt(k, t), kb.how);
        const laid = kb.unit && w === 0 ? 1 : w;
        return value === laid ? r : (r * value) / laid;
    }, 1);
    const turnedAt = (knob, t) => turned.get(knob)?.reduce((v, x) => (x.at <= t + 1e-9 ? x.value : v), undefined) ?? knobNumber(result, knob);
    const slotsAt = (cell, t) => Object.fromEntries(knobbedSlots(result, cell).map(({ slot, range, factors }) => {
        const v = Math.max(0, laidAt(range, factors.map((f) => heldWith(result, f, (k) => turnedAt(k, t), { share: !!range }))));
        return [slot, slot === 'sustain' ? Math.min(1, v) : v];
    }));
    const timedCells = new Set([...result.cells.keys()].filter((n) => knobbedSlots(result, n).length));
    const timedBy = new Map(timedCells.size
        ? [...result.cells.values()].flatMap((c) => Object.entries(c.paramCells ?? {}).flatMap(([k, pc]) => pc.factors.filter((f) => timedCells.has(f)).map((f) => [`${c.name}\u0000${k}`, f])))
        : []);
    const envelopeOf = (e, o) => {
        const cell = e.env && (o?.envelope ? o.envelopeCell : result.cells.get(e.voice)?.env);
        return cell && timedCells.has(cell) ? cell : undefined;
    };
    const timed = (k, track, at) => {
        const cell = track.kind === 'env' && turned.size ? timedBy.get(k) : undefined;
        return cell === undefined ? track : { ...track, ...slotsAt(cell, at) };
    };
    const scaledBy = (given, kb, r) => {
        const lo = kb.lo;
        const track = kb.unit ? (given.unit ?? given) : given;
        if (kb.unit && !given.unit)
            return given;
        return r === 1
            ? track
            : track.kind === 'points'
                ? { kind: 'points', points: track.points.map((x) => ({ ...x, value: lo + (x.value - lo) * r })) }
                : { ...track, peak: lo + (track.peak - lo) * r };
    };
    const followedBy = (track, by) => by === 1
        ? track
        : track.kind === 'points'
            ? { ...track, points: track.points.map((x) => ({ ...x, value: x.value * by })) }
            : { ...track, from: track.from * by, peak: track.peak * by };
    function scheduled(target, auto, key, track, at, dur, open, by = 1) {
        const k = `${target}\u0000${key}`;
        const kb = knobbed.get(k);
        if (!kb && !timedBy.has(k))
            return schedule(auto, key, followedBy(track, by), at, dur);
        const list = (laidTracks.get(k) ?? []).filter((x) => x.at + x.dur >= position / rate - 1 || x.at >= at);
        const laid = { track, at, dur, by, ...(open ? { open } : {}) };
        list.push(laid);
        open?.closers.push((d) => void (laid.dur = d));
        list.sort((a, b) => a.at - b.at);
        laidTracks.set(k, list);
        schedule(auto, key, placedAt(k, laid), at, dur);
        if (!kb)
            return;
        const inside = [...new Set(kb.factors.flatMap((f) => (turned.get(f) ?? []).map((x) => x.at)))].filter((t) => t > at).sort((a, b) => a - b);
        for (const t of inside)
            relayFrom(auto, key, kb, { track, at, dur, by }, t);
    }
    const placedAt = (k, x) => {
        const kb = knobbed.get(k);
        return followedBy(timed(k, kb ? scaledBy(x.track, kb, ratioOf(kb, x.at)) : x.track, x.at), x.by);
    };
    function relayFrom(auto, key, kb, note, when) {
        if (note.track.kind !== 'points')
            return;
        const cut = (t) => t.kind !== 'points' ? t : { kind: 'points', points: [{ at: when, value: valueAt(t.points, when) }, ...t.points.filter((x) => x.at > when)] };
        const track = { ...cut(note.track), ...(note.track.unit ? { unit: cut(note.track.unit) } : {}) };
        schedule(auto, key, followedBy(scaledBy(track, kb, ratioOf(kb, when)), note.by), when, Math.max(0, note.at + note.dur - when));
    }
    const valueAt = (points, t) => {
        let i = 0;
        while (i + 1 < points.length && points[i + 1].at <= t)
            i++;
        const a = points[i];
        const b = points[i + 1];
        if (!b?.ramp || t <= a.at)
            return a.value;
        return a.value + ((b.value - a.value) * (t - a.at)) / Math.max(1e-9, b.at - a.at);
    };
    const usesOf = (cell, names) => (knobUses.get(cell) ?? [])
        .map((u) => `${names(u.target)}\u0000${u.key}`)
        .sort()
        .join('\u0001');
    if (prior) {
        const carried = new Set();
        const turns = [...prior.turned()];
        for (const [cell, x] of turns)
            if (knobWritten.get(cell) === x.written)
                (turned.set(cell, [{ at: position / rate, value: x.value }]), carried.add(cell));
        for (const [cell, x] of turns) {
            if (carried.has(cell) || knobWritten.has(cell))
                continue;
            const to = [...knobWritten].find(([c, w]) => w === x.written && !turned.has(c) && usesOf(c, (n) => renamed.get(n) ?? n) === x.uses);
            if (to)
                turned.set(to[0], [{ at: position / rate, value: x.value }]);
        }
    }
    for (const [cell, xs] of turned) {
        const d = dials.get(`${cell}\u0000${knobWritten.get(cell)}`);
        if (d && !d.turned)
            turnDial(d, xs[0].value / knobWritten.get(cell), xs[0].at, true);
    }
    const relay = (uses, when) => {
        for (const u of uses) {
            if (u.key === 'level')
                continue;
            if (u.key === 'slots') {
                retimed(u.target, when);
                continue;
            }
            const { key } = u;
            const k = `${u.target}\u0000${key}`;
            const kb = knobbed.get(k);
            const t = u.voice ? voiceOf(u.target) : stageOf(u.target);
            const auto = !t ? undefined : key === 'delay' || key === 'room' ? t.sends.find((sd) => sd.key === key)?.level : t.autos[key];
            const list = laidTracks.get(k);
            if (!auto || !list?.length)
                continue;
            const inForce = [...list].reverse().find((x) => x.at <= when);
            const as = (x, lay) => {
                Auto.by = x.open ?? null;
                try {
                    lay();
                }
                finally {
                    Auto.by = null;
                }
            };
            if (inForce)
                as(inForce, () => relayFrom(auto, key, kb, inForce, when));
            for (const x of list)
                if (x.at > when)
                    as(x, () => schedule(auto, key, placedAt(k, x), x.at, x.dur));
        }
    };
    const retimed = (cell, when) => {
        for (const v of voices.values())
            for (const ch of v.chains)
                ch.notes = ch.notes.map((n) => (n.envCell === cell && n.at >= when && !n.press ? inTime(n) : n));
        for (const [k, list] of laidTracks) {
            const [target, key] = k.split('\u0000');
            const t = result.cells.get(target)?.voice ? voiceOf(target) : stageOf(target);
            const auto = !t ? undefined : key === 'delay' || key === 'room' ? t.sends.find((sd) => sd.key === key)?.level : t.autos[key];
            if (auto)
                for (const x of list)
                    if (x.at >= when && !x.open && timedBy.get(k) === cell)
                        schedule(auto, key, placedAt(k, x), x.at, x.dur);
        }
    };
    const inTime = (n) => {
        const env = { ...n.env, ...slotsAt(n.envCell, n.at) };
        return { ...n, env, end: n.gateEnd + env.release * 4 + 0.05 };
    };
    const knob = (cell, value, at) => {
        const uses = knobUses.get(cell);
        if (!uses || !Number.isFinite(value) || !Number.isFinite(at))
            return false;
        const when = Math.max(at, position / rate);
        const turns = [...(turned.get(cell) ?? []).filter((x) => x.at !== when), { at: when, value }].sort((a, b) => a.at - b.at);
        turned.set(cell, turns);
        for (const x of turns)
            if (x.at >= when)
                relay(uses, x.at);
        const w = knobWritten.get(cell);
        if (uses.some((u) => u.key === 'level'))
            turnDial(dialOf(cell), value / w, when, when === 0);
        return true;
    };
    const keys = new Map();
    const release = (id, at) => {
        const open = keys.get(id);
        if (!open || !Number.isFinite(at))
            return false;
        keys.delete(id);
        const d = Math.max(0, Math.max(at, position / rate) - open.at);
        for (const close of open.closers)
            close(d);
        return true;
    };
    const press = (id, note) => {
        if (keys.has(id))
            release(id, note.at);
        const open = { id, at: note.at, closers: [] };
        keys.set(id, open);
        add([note], note.held ? open : undefined, true);
    };
    if (prior) {
        const now = position / rate;
        for (const [id, open] of prior.keys()) {
            if (open.voice && [...voices.values()].includes(open.voice))
                keys.set(id, open);
            else
                for (const close of open.closers)
                    close(Math.max(0, now - open.at));
        }
    }
    let spent = false;
    const live = (what) => {
        if (spent)
            throw new Error(`this renderer was taken over: ${what} the one that took it over`);
    };
    const renderer = {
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
        turned: () => new Map([...turned].map(([c, xs]) => [c, xs[xs.length - 1].value])),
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
            if (!Number.isFinite(at))
                return;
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
            if (!t || !Number.isFinite(at))
                return false;
            t.scrub(Math.max(position, Math.ceil(at * rate - 1e-6)), delays);
            return true;
        },
        get bodies() {
            return new Map([...bodies].map(([n, x]) => [n, x.res.exciters]));
        },
        touch: (body, h, at) => {
            live('lay a hand on');
            const res = bodies.get(body)?.res;
            if (!res || !Number.isFinite(at))
                return false;
            const frame = Math.max(position, Math.ceil(at * rate - 1e-6));
            if (h.kind === 'damp')
                res.damp(frame, h.on);
            else if (h.kind === 'bow')
                res.bow(frame, h.amount === null || !Number.isFinite(h.amount) ? null : h.amount);
            else {
                if (!Number.isInteger(h.exciter) || h.exciter < 0 || h.exciter >= res.exciters || !Number.isFinite(h.x))
                    return false;
                res.strike(frame, h.exciter, h.x);
                options.onOnset?.({ frame, end: frame, voice: body, freq: res.pitchOf(h.exciter), level: 1, pressed: true });
            }
            return true;
        },
        speed: (speeds) => {
            live('move the tapes of');
            for (const t of speeds)
                tapes.get(t.tape)?.speed(t.points);
        },
        tapMixes: (names) => {
            if (tracks !== 'voices')
                throw new RangeError("a mix cell is tapped where the stems are voices ('voices')");
            const taken = names.filter((m) => !!result.cells.get(m)?.mix && !result.cells.get(m).sink);
            for (const m of tapped)
                if (!taken.includes(m))
                    stems.splice(stems.indexOf(TAP + m), 1);
            for (const m of taken)
                if (!tapped.has(m))
                    stems.push(TAP + m);
            tapped.clear();
            for (const m of taken)
                tapped.add(m);
            return taken;
        },
        move: (motions) => {
            live('move the rings of');
            for (const { cell, param, points } of motions) {
                if (param === 'tune') {
                    if (!bodies.has(cell))
                        continue;
                    const list = tuning.get(cell) ?? [];
                    for (const p of points) {
                        const frame = Math.round(p.at * rate);
                        while (list.length && list[list.length - 1].frame >= frame)
                            list.pop();
                        list.push({ frame, freq: p.value });
                    }
                    tuning.set(cell, list);
                    continue;
                }
                const u = param === 'level' ? null : bodies.has(cell) ? voices.get(cell) : stageOf(cell);
                const auto = param === 'level' ? swells.get(cell) : param === 'delay' || param === 'room' ? u?.sends.find((sd) => sd.key === param)?.level : u?.autos[param];
                if (!auto || !points.length)
                    continue;
                if (param === 'level') {
                    auto.cancel(points[0].at);
                    for (const p of points)
                        auto.push({ at: p.at, value: p.value, kind: p.ramp ? 'lin' : 'target', tau: 0.004 });
                }
                else
                    scheduled(cell, auto, param, { kind: 'points', points: [...points] }, points[0].at, points[points.length - 1].at - points[0].at);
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
            const out = new Map();
            for (const [i, x] of sets) {
                const ctl = controls.get(i);
                if (ctl)
                    out.set(`${ctl.cell}\u0000${ctl.param}`, { ...x, written: ctl.written });
            }
            return out;
        },
        turned: () => new Map([...turned].map(([c, xs]) => [c, { value: xs[xs.length - 1].value, written: knobWritten.get(c), uses: usesOf(c, (n) => n) }])),
    });
    return renderer;
}
const STATE = new WeakMap();
const QUIET = 1e-9;
function soundKey(result, name, shifts, depth = 0, tuned = true) {
    const c = result.cells.get(name);
    if (!c)
        return '';
    const params = { ...c.params };
    if (typeof params.fm === 'string')
        params.fm = depth < 6 ? `&(${soundKey(result, params.fm, shifts, depth + 1)})` : '';
    const moves = Object.fromEntries(Object.entries(c.paramCells ?? {}).map(([k, m]) => [k, [m.range ?? null, m.to ?? null]]));
    const other = soundOf(c.params.s) !== null || inputOf(c.params.s) !== null;
    const src = c.params.s !== undefined && !other ? DOUGH_SOURCES[String(c.params.s)] : null;
    const braid = c.params.s === undefined || (!other && !src);
    return JSON.stringify([!!c.voice, params, moves, tuned ? c.freq : null, braid ? Array.from(waveform(result, name, shifts)) : null]);
}
function partOf({ sound, from, to }, params) {
    const n = sound.channels[0].length;
    const at = (k) => {
        const t = params?.[k];
        const v = t?.kind === 'points' ? t.points[0]?.value : t?.from;
        return v === undefined || Number.isNaN(v) ? null : Math.min(1, Math.max(0, v)) * n;
    };
    const [a, b] = [at('begin'), at('end')];
    return { from: a === null ? from : Math.floor(a), to: b === null ? to : Math.ceil(b) };
}
function resonatorKey(result, name, shifts) {
    return JSON.stringify([soundKey(result, name, shifts, 0, false), result.cells.get(name)?.exciters ?? null]);
}
function stageKey(result, name) {
    const c = result.cells.get(name);
    if (!c)
        return '';
    return JSON.stringify([c.params, Object.fromEntries(Object.entries(c.paramCells ?? {}).map(([k, m]) => [k, m.range ?? null]))]);
}
export { knobNumber } from "./series.js";
export function struckAt(events, at) {
    const out = [];
    for (const e of events) {
        const end = e.at + e.dur;
        if (!(e.at < at && end > at))
            continue;
        const c0 = pointAt(e.bends.map((b) => ({ at: b.at, value: b.cents, ...(b.ramp ? { ramp: true } : {}) })), at, e.at, 0);
        const l0 = pointAt(e.levels.map((l) => ({ at: l.at, value: l.level, ...(l.ramp ? { ramp: true } : {}) })), at, e.at, 1);
        const params = (ps) => ps && Object.fromEntries(Object.entries(ps).map(([k, t]) => [k, t.kind === 'points' ? fromPoints(t, at) : t]));
        out.push({
            ...e,
            at,
            dur: end - at,
            code: e.code ?? e.at,
            freq: e.freq * Math.pow(2, c0 / 1200),
            bends: e.bends.filter((b) => b.at > at).map((b) => ({ ...b, cents: b.cents - c0 })),
            levels: [{ at, level: l0 }, ...e.levels.filter((l) => l.at > at)],
            ...(e.params ? { params: params(e.params) } : {}),
            ...(e.through ? { through: e.through.map((x) => (x.params ? { ...x, params: params(x.params) } : x)) } : {}),
            ...(e.ring?.params ? { ring: { ...e.ring, params: params(e.ring.params) } } : {}),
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
function fromPoints(t, at) {
    const v = pointAt(t.points, at, t.points[0]?.at ?? at, t.points[0]?.value ?? 0);
    return { ...t, points: [{ at, value: v }, ...t.points.filter((x) => x.at > at)], ...(t.unit?.kind === 'points' ? { unit: fromPoints(t.unit, at) } : {}) };
}
function pointAt(points, t, since, start) {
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
export function loudness(channels) {
    let sum = 0;
    let top = 0;
    let clipped = 0;
    let n = 0;
    for (const d of channels)
        for (let i = 0; i < d.length; i++) {
            const v = Math.abs(d[i]);
            sum += v * v;
            if (v > top)
                top = v;
            if (v >= 0.999)
                clipped++;
            n++;
        }
    const db = (x) => (x > 0 ? 20 * Math.log10(x) : -Infinity);
    return { rms: db(Math.sqrt(sum / Math.max(1, n))), peak: db(top), clipped };
}
