import { DOUGH_SOURCES } from "./dough-params.js";
import { Biquad } from "./biquad.js";
import { inputOf, soundOf } from "./sounds.js";
import { filterModel, LIVE_KNOBS } from "./attributes.js";
import { cellId } from "./ids.js";
import { grainKeyOf, grainOffset, noise, NOISE_SECONDS } from "./noise.js";
import { DEFAULT_FREQ, noteFrequency } from "./program.js";
import { HELD, liveGains, outputSounds, returnGains } from "./realize.js";
import { flows } from "./flows.js";
import { COUPLING, DRIVE, isBody, Resonator } from "./resonator.js";
import { SoundTape, STRIP_REACH } from "./tape.js";
import { knobNumber } from "./series.js";
import { harmonics, waveform } from "./wave.js";
export const DEFAULT_RATE = 48000;
export const RATES = { lowest: 8000, highest: 192000 };
const FILTER = ['lpf', 'lpq', 'hpf', 'hpq', 'bpf', 'bpq'];
const RES = ['ring', 'hard'];
const FILTERS = [
    { key: 'lpf', q: 'lpq', type: 'lowpass', from: 2000 },
    { key: 'hpf', q: 'hpq', type: 'highpass', from: 200 },
    { key: 'bpf', q: 'bpq', type: 'bandpass', from: 1000 },
];
const QOF = { lpf: 'lpq', hpf: 'hpq', bpf: 'bpq' };
const LADDER_DRIVE = 0.69;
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
    initial;
    own;
    events = [];
    j = -1;
    start;
    constructor(initial, own = initial) {
        this.initial = initial;
        this.own = own;
        this.start = initial;
    }
    cancel(at) {
        this.cuts.push({ at, by: Auto.by });
        const k = this.events.findIndex((e) => e.at >= at);
        if (k >= 0) {
            const n = this.events[k];
            const e = this.events[k - 1];
            if ((n.kind === 'lin' || n.kind === 'exp') && n.at >= at) {
                const t0 = e ? e.at : 0;
                const v0 = e ? e.value : this.initial;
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
    close(me, since, from, d, min) {
        const cut = Math.min(Infinity, ...this.cuts.slice(since).flatMap((c) => (c.by !== me && c.at > from ? [c.at] : [])));
        const end = from + d;
        if (min === null) {
            this.events = this.events.filter((e) => !(e.at > end && e.at < cut));
        }
        else {
            const open = from + HELD;
            let i = -1;
            this.events.forEach((e, k) => {
                if (e.kind === 'set' && Math.abs(e.at - open) < 1e-6)
                    i = k;
            });
            if (i < 0)
                return;
            const next = this.events[i + 1];
            const far = [this.events[i], ...(next && (next.kind === 'lin' || next.kind === 'exp') && next.at > open ? [next] : [])];
            const by = open - (from + Math.max(d, min));
            this.events = this.events.filter((e) => !far.includes(e));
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
            const before = this.j < 0 && next.kind !== 'set' ? this.initial : this.segment(next.at);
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
    drive;
    p = [new Float64Array(7), new Float64Array(7)];
    constructor(drive) {
        this.drive = Math.min(2000, Math.max(0.1, Math.exp(drive)));
    }
    through = false;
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
const SHARED_ECHO = { time: 0.375, feedback: 0.35 };
const OWN_ECHO_SEND = 0.3;
const QUANTUM = 128;
class Echo {
    name;
    feedback;
    input = [new Float64Array(BLOCK), new Float64Array(BLOCK)];
    line;
    whole;
    frac;
    n = 0;
    constructor(name, time, feedback, rate) {
        this.name = name;
        this.feedback = feedback;
        const d = Math.max(QUANTUM, time * rate);
        this.whole = Math.floor(d);
        this.frac = d - this.whole;
        const size = this.whole + 2;
        this.line = [new Float64Array(size), new Float64Array(size)];
        this.memory = size;
    }
    memory;
    run(from, to, blockStart, out) {
        const size = this.whole + 2;
        for (let f = from; f < to; f++) {
            const i = f - blockStart;
            const a = (this.n - this.whole + size * 2) % size;
            const b = (a - 1 + size) % size;
            for (const ch of [0, 1]) {
                const z = this.line[ch];
                const y = z[a] * (1 - this.frac) + z[b] * this.frac;
                z[this.n] = this.input[ch][i] + this.feedback * y;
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
    input = [new Float64Array(BLOCK), new Float64Array(BLOCK)];
    memory;
    sides;
    pre;
    n = 0;
    constructor(name, rate) {
        this.name = name;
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
        let energy = 0;
        const frames = Math.ceil(30 * tau * rate);
        for (let f = 0; f < frames; f++) {
            const y = this.step(f === 0 ? 1 : 0);
            energy += y * y;
        }
        for (const l of this.lines)
            l.fill(0);
        this.at.fill(0);
        this.scale = Math.sqrt(wet / energy);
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
    curve;
    constructor(curve) {
        this.curve = curve;
    }
    run(x) {
        const c = this.curve;
        const v = ((c.length - 1) / 2) * (x + 1);
        if (!(v > 0))
            return c[0];
        if (v >= c.length - 1)
            return c[c.length - 1];
        const k = Math.floor(v);
        const f = v - k;
        return (1 - f) * c[k] + f * c[k + 1];
    }
}
function distortion(amount) {
    const k = amount * 100;
    const deg = Math.PI / 180;
    const curve = new Float32Array(1024);
    for (let i = 0; i < curve.length; i++) {
        const x = (i / (curve.length - 1)) * 2 - 1;
        curve[i] = Math.abs(x) < 0.001 ? 0 : ((3 + k) * x * 20 * deg) / (Math.PI + k * Math.abs(x));
    }
    return new Shaper(curve);
}
function crusher(bits) {
    const levels = Math.pow(2, Math.round(bits) - 1);
    const curve = new Float32Array(4096);
    for (let i = 0; i < curve.length; i++)
        curve[i] = Math.round(((i / (curve.length - 1)) * 2 - 1) * levels) / levels;
    return new Shaper(curve);
}
function gritOf(params, keep) {
    const out = [];
    const crush = params.crush;
    if (keep('crush') && typeof crush === 'number' && crush >= 1 && crush < 16)
        out.push(crusher(crush));
    const distort = params.distort;
    if (keep('distort') && typeof distort === 'number' && distort > 0)
        out.push(distortion(distort));
    return out;
}
export const COMPRESSOR_DEFAULTS = { ratio: 12, knee: 30, attack: 0.003, release: 0.25 };
export class Compressor {
    s;
    held = 0;
    level = 0;
    attack;
    release;
    makeup;
    constructor(s, rate) {
        this.s = s;
        this.attack = s.attack > 0 ? Math.exp(-1 / (s.attack * rate)) : 0;
        this.release = s.release > 0 ? Math.exp(-1 / (s.release * rate)) : 0;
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
        const g = this.curve(this.level > 1e-9 ? 20 * Math.log10(this.level) : -180) + this.makeup;
        return g === 0 ? 1 : Math.pow(10, g / 20);
    }
}
function compressorOf(params, keep) {
    const n = (k, d) => (keep(k) && typeof params[k] === 'number' ? params[k] : d);
    if (!keep('compressor') || typeof params.compressor !== 'number')
        return null;
    return {
        threshold: params.compressor,
        ratio: Math.min(20, Math.max(1, n('compressorRatio', COMPRESSOR_DEFAULTS.ratio))),
        knee: Math.min(40, Math.max(0, n('compressorKnee', COMPRESSOR_DEFAULTS.knee))),
        attack: Math.min(1, Math.max(0, n('compressorAttack', COMPRESSOR_DEFAULTS.attack))),
        release: Math.min(1, Math.max(0, n('compressorRelease', COMPRESSOR_DEFAULTS.release))),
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
function filtersOf(c, keep) {
    const moves = c.paramCells ?? {};
    const start = (k, d) => (!keep(k) ? d : typeof c.params[k] === 'number' ? c.params[k] : (moves[k]?.range?.[0] ?? d));
    const autos = {};
    const has = Object.fromEntries(FILTERS.map(({ key }) => [key, keep(key) && (typeof c.params[key] === 'number' || !!moves[key])]));
    for (const { key, q, from } of FILTERS)
        if (has[key]) {
            autos[key] = new Auto(start(key, from), NaN);
            autos[q] = new Auto(start(q, 1), 1);
        }
    const model = keep('ftype') ? filterModel(c.params.ftype) : '12db';
    const drive = keep('drive') && typeof c.params.drive === 'number' ? c.params.drive : LADDER_DRIVE;
    return { has, autos, stages: model === '24db' ? 2 : 1, ladder: model === 'ladder' && has.lpf ? drive : null };
}
const stemKey = (ch) => ch.key.split('\u0000')[0];
const TAP = 'mix:';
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
    const freq = key === 'lpf' || key === 'hpf' || key === 'bpf';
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
function heardVoices(result, muted) {
    const off = (name) => muted.has(cellId(name));
    return new Set(result.outputs
        .filter((o) => !o.silent && outputSounds(result, o, muted))
        .flatMap((o) => (o.kit ? [o.voice, ...[...(result.cells.get(o.voice)?.children.keys() ?? [])].filter((m) => !off(m))] : [o.voice])));
}
function panned([l, r]) {
    const pan = l + r > 0 ? Math.min(1, Math.max(-1, (r - l) / (l + r))) : 0;
    const x = ((pan + 1) / 2) * (Math.PI / 2);
    return [((l + r) / 2) * Math.cos(x), ((l + r) / 2) * Math.sin(x)];
}
function addMixes(into, name, levels) {
    if (!levels?.length)
        return;
    const by = into.get(name) ?? into.set(name, new Map()).get(name);
    for (const m of levels) {
        const g = by.get(m.mix) ?? [0, 0];
        by.set(m.mix, [g[0] + m.gains[0], g[1] + m.gains[1]]);
    }
}
export function resonatorWiring(result, muted) {
    const off = (name) => muted.has(cellId(name));
    const bodies = [...result.cells.values()].filter((c) => isBody(c)).map((c) => c.name);
    const levels = new Map();
    const parts = new Map();
    const mixes = new Map();
    const none = { tapes: [], records: new Map(), returns: [], heads: [], mixes };
    if (!bodies.length && !result.tapes.length)
        return { bodies, levels, parts, couples: [], excites: new Map(), ...none };
    const fl = flows(result);
    const on = (fs) => fs.every((f) => !off(f.from) && !off(f.to));
    const into = (name, kind) => (fl.to.get(name) ?? []).filter((f) => f.kind === kind);
    const couples = [];
    const excites = new Map();
    for (const name of bodies) {
        const c = result.cells.get(name);
        let l = 0;
        let r = 0;
        const mine = [];
        for (const o of off(name) ? [] : result.outputs) {
            if (o.silent || !outputSounds(result, o, muted))
                continue;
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
                if (!x.through.some((t) => off(t)))
                    mine.push(...x.parts);
                addMixes(mixes, name, x.mixes);
            }
        levels.set(name, [l, r]);
        parts.set(name, mine);
        if (off(name))
            continue;
        for (const f of fl.from.get(name) ?? [])
            if (f.kind === 'couple' && !f.back && isBody(result.cells.get(f.to))) {
                const back = fl.from.get(f.to)?.find((g) => g.kind === 'couple' && g.back && g.to === name);
                if (back && on([f, back]))
                    couples.push({ a: name, b: f.to, k: typeof c.params.coupling === 'number' ? Math.min(0.2, Math.max(0, c.params.coupling)) : COUPLING });
            }
        for (const e of into(name, 'excite'))
            for (const m of into(e.from, 'mix')) {
                const v = result.cells.get(m.from);
                if (!v?.voice || m.from === name || isBody(v) || !on([m, e]))
                    continue;
                const list = excites.get(m.from) ?? excites.set(m.from, []).get(m.from);
                list.push({ to: name, gain: m.gain ?? 1 });
            }
    }
    const tapes = result.tapes.filter((t) => !off(t.name));
    const threaded = new Set(tapes.map((t) => t.name));
    const headOf = (name) => {
        const play = result.cells.get(name)?.params.play;
        return typeof play === 'string' && threaded.has(play) ? fl.from.get(play)?.find((f) => f.kind === 'play' && f.to === name) : undefined;
    };
    const records = new Map();
    for (const t of tapes) {
        const w = into(t.name, 'write').find((f) => f.from === t.source);
        if (w)
            for (const m of into(t.source, 'mix'))
                if (result.cells.get(m.from)?.voice && on([m, w]))
                    (records.get(m.from) ?? records.set(m.from, []).get(m.from)).push({ tape: t.name, gain: m.gain ?? 1 });
    }
    const returns = [];
    for (const r of result.returns) {
        const p = headOf(r.head);
        const gains = returnGains(r, muted);
        if (p && p.from === r.tape && !off(r.head) && on([p]) && (gains[0] !== 0 || gains[1] !== 0)) {
            returns.push({ head: r.head, tape: r.tape, gains, parts: r.through.some(off) ? [] : r.parts });
            addMixes(mixes, r.head, r.mixes);
        }
    }
    const heads = [];
    for (const name of bodies) {
        if (off(name))
            continue;
        for (const e of into(name, 'excite'))
            for (const m of into(e.from, 'mix')) {
                const p = headOf(m.from);
                if (p && !off(m.from) && on([m, e, p]))
                    heads.push({ head: m.from, tape: p.from, to: name, gain: m.gain ?? 1 });
            }
    }
    return { bodies, levels, parts, couples, excites, tapes, records, returns, heads, mixes };
}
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
    const wired = resonatorWiring(result, muted);
    const card = [...result.cells.values()].find((c) => c.sink);
    const grainKey = grainKeyOf(result);
    const master = (typeof card?.params.postgain === 'number' ? card.params.postgain : 1) * CARD_SCALE * (result.trim ?? 1);
    const diagnostics = [];
    const said = new Set();
    const say = (voice, param, message) => {
        const key = `${voice}\u0000${param}`;
        if (said.has(key))
            return;
        said.add(key);
        diagnostics.push({ voice, param, message });
    };
    for (const t of wired.tapes)
        for (const h of t.heads)
            for (const k of Object.keys(h.processors))
                say(h.head, k, `&${h.head}'s ${k}= colours a head's read, which a render doesn't sound yet: read without it`);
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
        const { has, autos, stages, ladder } = filtersOf(c, (k) => !c.inherited?.[k]);
        let sends = sendsOf(name, c, (k) => !c.inherited?.[k]);
        if (isBody(c)) {
            for (const k of RES)
                if (c.paramCells?.[k] && !c.inherited?.[k])
                    autos[k] = new Auto(k === 'ring' ? 4 : 0.5);
            for (const k of Object.keys(autos)) {
                const at = standing(c, k);
                if (at !== undefined)
                    autos[k] = new Auto(k === 'lpf' || k === 'hpf' || k === 'bpf' ? Math.max(1, at) : at, autos[k].own);
            }
            sends = sends.map((sd) => {
                const at = standing(c, sd.key);
                return at === undefined ? sd : { ...sd, level: new Auto(at, sd.level.own) };
            });
        }
        const v = {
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
    const standing = (c, k) => {
        const pc = c.paramCells?.[k];
        if (!pc || c.inherited?.[k] || !pc.factors.length)
            return undefined;
        let product = 1;
        for (const f of pc.factors) {
            const w = knobNumber(result, f);
            if (w === null)
                return undefined;
            product *= w;
        }
        return pc.range ? pc.range[0] + (pc.range[1] - pc.range[0]) * product : product;
    };
    const fmOf = (of, carrier, depth, index, at, dur, open) => {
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
            opened(open, m, index, () => schedule(m, 'index', index, at, dur));
        }
        return { wave: mv?.wave ?? builtinWave('sine'), freq, index: fixed, moving, inner: fmOf(name, freq, depth + 1, undefined, at, dur), phase: 0 };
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
    const echoOf = (name, time, feedback) => returnOf(name, () => new Echo(name, time, feedback, rate), `${time}|${feedback}`);
    const sendsOf = (name, c, keep) => {
        const out = [];
        const start = (k) => (keep(k) && typeof c.params[k] === 'number' ? c.params[k] : keep(k) ? c.paramCells?.[k]?.range?.[0] : undefined);
        const own = typeof c.params.delaytime === 'number' && keep('delaytime');
        if (own || ((typeof c.params.delay === 'number' || !!c.paramCells?.delay) && keep('delay'))) {
            const feedback = typeof c.params.delayfeedback === 'number' && keep('delayfeedback') ? c.params.delayfeedback : SHARED_ECHO.feedback;
            const to = own ? echoOf(`echo:${name}`, c.params.delaytime, feedback) : echoOf('echo', SHARED_ECHO.time, SHARED_ECHO.feedback);
            out.push({ key: 'delay', to, level: new Auto(start('delay') ?? (own ? OWN_ECHO_SEND : 0), own ? OWN_ECHO_SEND : 0) });
        }
        if ((typeof c.params.room === 'number' || !!c.paramCells?.room) && keep('room'))
            out.push({ key: 'room', to: returnOf('reverb', () => new Reverb('reverb', rate)), level: new Auto(start('room') ?? 0, 0) });
        return out;
    };
    const stages = new Map();
    const stageOf = (name) => {
        const known = stages.get(name);
        if (known)
            return known;
        const c = result.cells.get(name);
        if (!c)
            return null;
        const st = { name, ...filtersOf(c, () => true), sends: sendsOf(name, c, () => true), grit: gritOf(c.params, () => true) };
        stages.set(name, st);
        options.onBuild?.(name);
        return st;
    };
    const biquads = (has) => ({
        ...Object.fromEntries(FILTERS.filter(({ key }) => has.has[key]).map(({ key, type }) => [
            key,
            key === 'lpf' && has.ladder !== null ? [new Ladder(has.ladder)] : Array.from({ length: has.stages }, () => new Biquad(type)),
        ])),
    });
    const buses = new Map();
    const busOf = (stem, through) => {
        const key = [stem, ...through.map((st) => st.name)].join('\u0000');
        let b = buses.get(key);
        if (b && (b.stages.length !== through.length || b.stages.some((x, i) => x.stage !== through[i]))) {
            buses.delete(key);
            buses.set(`${key}\u0000spare${buses.size}`, b);
            b = undefined;
        }
        if (!b) {
            b = { key, stem, stages: through.map((stage) => ({ stage, filters: biquads(stage) })), input: [new Float64Array(BLOCK), new Float64Array(BLOCK)] };
            buses.set(key, b);
            if (tracks === 'voices' && !stem.startsWith(TAP) && !stems.includes(through[0].name))
                stems.push(through[0].name);
        }
        return b;
    };
    const chainOf = (v, stem, through) => {
        const key = [stem, ...through.map((st) => st.name)].join('\u0000');
        const gritty0 = through.findIndex((st) => st.grit.length > 0 || st.ladder !== null);
        const inside0 = gritty0 < 0 ? through : through.slice(0, gritty0);
        let ch = v.chains.find((x) => x.key === key &&
            x.stages.length === inside0.length &&
            x.stages.every((y, i) => y.stage === inside0[i]) &&
            (gritty0 < 0 ? !x.bus : !!x.bus && x.bus.stages.length === through.length - gritty0 && x.bus.stages.every((y, i) => y.stage === through[gritty0 + i])));
        if (!ch) {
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
            v.chains.push(ch);
            v.chains.sort((a, b) => (entryOrder.get(stemKey(a)) ?? -1) - (entryOrder.get(stemKey(b)) ?? -1) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
        }
        return ch;
    };
    const sinks = [...result.cells.values()].filter((c) => c.sink).map((c) => c.name);
    const entries = new Map();
    for (const o of result.outputs)
        if (heard.has(o.voice) || o.kit)
            for (const p of o.parts)
                if (p.entry)
                    entries.set(`${p.sink}|${p.entry.channel}|${p.entry.index}`, { sink: p.sink, ...p.entry });
    const entryKeys = [...entries.keys()].sort((a, b) => {
        const x = entries.get(a);
        const y = entries.get(b);
        return sinks.indexOf(x.sink) - sinks.indexOf(y.sink) || x.channel - y.channel || x.index - y.index;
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
    const sharesOf = (e) => {
        const o = e.output ? outputsById.get(e.output) : undefined;
        return o ? sharesOfParts(o.parts) : null;
    };
    const sharesOfParts = (parts) => {
        const by = new Map();
        for (const p of parts) {
            if (!p.entry || muted.has(cellId(p.mix)) || muted.has(cellId(p.sink)))
                continue;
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
    const ringing = (name) => {
        const g = wired.levels.get(name);
        return !!g && (g[0] !== 0 || g[1] !== 0);
    };
    const resonators = new Map();
    const driven = new Map();
    const tuning = new Map();
    let retiredRes = [];
    const resGains = new Map(wired.bodies.map((name) => [name, panned(wired.levels.get(name))]));
    const resFx = new Map();
    const fxOf = (name) => {
        const v = voiceOf(name);
        if (!v)
            return null;
        const through = [...new Set(result.outputs.filter((o) => o.voice === name).flatMap((o) => o.through))]
            .map((x) => stageOf(x))
            .filter((st) => !!st && (FILTERS.some(({ key }) => st.has[key]) || st.sends.length > 0 || st.grit.length > 0));
        const sig = JSON.stringify([v.has, v.stages, v.ladder, !!v.compressor, through.map((st) => [st.name, st.has, st.stages, st.ladder, st.grit.length])]);
        const was = prior?.resFx(name);
        if (was && was.sig === sig)
            return { ...was, voice: v, stages: was.stages.map((x, i) => ({ ...x, stage: through[i] })) };
        return {
            voice: v,
            filters: biquads(v),
            compressor: v.compressor ? new Compressor(v.compressor, rate) : null,
            stages: through.map((stage) => ({ stage, grit: gritOf(result.cells.get(stage.name).params, () => true), filters: biquads(stage) })),
            sig,
        };
    };
    const tapes = new Map();
    const recordsOf = new Map();
    const tapped = new Set((options.from ? (STATE.get(options.from)?.tapped() ?? []) : []).filter((m) => !!result.cells.get(m)?.mix && !result.cells.get(m).sink));
    const stems = tracks === 'voices'
        ? [...[...result.cells.values()].filter((c) => c.voice && (heard.has(c.name) || ringing(c.name))).map((c) => c.name), ...new Set(wired.returns.map((r) => r.head))]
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
        const through = [...new Set(result.outputs.flatMap((o) => o.through))].filter((name) => result.cells.has(name)).map((name) => ({ name, key: stageKey(result, name) }));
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
        for (const [k, b] of prior.buses())
            buses.set(k, b);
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
        const was = prior?.resonators() ?? [];
        const made = ahead?.resonators() ?? [];
        for (const name of wired.bodies) {
            const key = resonatorKey(result, name, shifts);
            const got = was.find(([n, x]) => n === name && x.key === key)?.[1] ??
                made.find(([n, x]) => n === name && x.key === key)?.[1] ??
                (options.onBuild?.(name), { res: new Resonator(result.cells.get(name), rate), key });
            const c = result.cells.get(name);
            got.res.tune(c.freq > 0 ? c.freq : 440);
            resonators.set(name, got);
            driven.set(name, new Float64Array(BLOCK));
            const fx = fxOf(name);
            if (fx)
                resFx.set(name, fx);
            const hard = fx?.voice.autos.hard;
            got.res.hardAt = hard ? (frame) => hard.at(frame / rate) : null;
        }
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
        const pink = wired.tapes.some((t) => t.hiss > 0) ? noise('pink', rate) : new Float32Array(1);
        for (const t of wired.tapes) {
            const key = JSON.stringify(t);
            const got = tapesWere.find((x) => x.name === t.name && x.key === key) ??
                tapesMade.find((x) => x.name === t.name && x.key === key) ??
                (options.onBuild?.(t.name), new SoundTape(t, rate, BLOCK, pink, stripOf(t)));
            tapes.set(t.name, got);
        }
        for (const [voice, list] of wired.records)
            recordsOf.set(voice, list.map((r) => ({ tape: tapes.get(r.tape), gain: r.gain })));
        const kept = new Set(resonators.values());
        if (prior) {
            const gone = was.filter(([, x]) => !kept.has(x));
            for (const [, x] of gone) {
                x.res.damp(position, false);
                x.res.bow(position, null);
            }
            retiredRes = [...prior.retiredRes(), ...gone.map(([n, x]) => ({ res: x.res, gains: prior.resGains(n) ?? [0, 0], fx: prior.resFx(n) ?? null }))];
        }
    }
    const opened = (open, auto, track, lay) => {
        if (!open)
            return lay();
        const since = auto.cuts.length;
        Auto.by = open;
        try {
            lay();
        }
        finally {
            Auto.by = null;
        }
        const min = track && track.kind !== 'points' ? track.attack + track.decay + 0.003 : null;
        open.closers.push((d) => auto.close(open, since, open.at, d, min));
    };
    const lay = (e, v, c, dur, open) => {
        const params = e.params ?? {};
        for (const k of [...FILTER, ...RES]) {
            const track = params[k];
            const auto = v.autos[k];
            if (track && auto && !c.inherited?.[k])
                opened(open, auto, track, () => scheduled(e.voice, auto, k, track, e.at, dur, open));
        }
        for (const sd of v.sends)
            if (params[sd.key] && !c.inherited?.[sd.key])
                opened(open, sd.level, params[sd.key], () => scheduled(e.voice, sd.level, sd.key, params[sd.key], e.at, dur, open));
        const through = [];
        for (const x of e.through ?? []) {
            const st = stageOf(x.instrument);
            if (!st || (!FILTERS.some(({ key }) => st.has[key]) && !st.sends.length && !st.grit.length))
                continue;
            for (const k of FILTER) {
                const track = x.params?.[k];
                const auto = st.autos[k];
                if (track && auto)
                    opened(open, auto, track, () => scheduled(x.instrument, auto, k, track, e.at, dur, open));
            }
            for (const sd of st.sends)
                if (x.params?.[sd.key])
                    opened(open, sd.level, x.params[sd.key], () => scheduled(x.instrument, sd.level, sd.key, x.params[sd.key], e.at, dur, open));
            through.push(st);
        }
        return through;
    };
    const add = (events, open, pressing = false) => {
        const sorted = [...events].sort((a, b) => a.at - b.at || (a.voice < b.voice ? -1 : a.voice > b.voice ? 1 : 0) || a.freq - b.freq || a.dur - b.dur);
        for (const e of sorted) {
            if (e.unheard || (!pressing && !heard.has(e.voice) && !wired.excites.has(e.voice) && !wired.records.has(e.voice)))
                continue;
            if (pressing)
                heard.add(e.voice);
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
                        ...(pressing ? { pressed: true } : {}),
                    });
                }
                continue;
            }
            const [g0, g1] = e.gains;
            const size = Math.max(Math.abs(g0), Math.abs(g1));
            if (!(size > 0))
                continue;
            const level = g0 + g1 < 0 ? -size : size;
            const pan = (4 / Math.PI) * Math.atan2(Math.abs(g1), Math.abs(g0)) - 1;
            const x = ((pan + 1) / 2) * (Math.PI / 2);
            const env = e.env ?? (v.sound || v.input ? SOUND_ENV : DEFAULT_ENV);
            const ratio = v.sound ? (e.freq / v.sound.root) * (v.sound.sound.rate / rate) : 1;
            const part = v.sound ? (v.sound.to - v.sound.from) / ratio / rate : Infinity;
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
            const semis = () => {
                if (!params.pitch)
                    return null;
                const a = new Auto(0);
                opened(open, a, params.pitch, () => pitchShape(params.pitch, e.at, dur, a));
                return a;
            };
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
                        ...(pressing ? { pressed: true } : {}),
                    });
            }
            let shares = [{ key: '', left: 1, right: 1 }];
            if (tracks === 'entries') {
                const found = sharesOf(e);
                if (!found) {
                    say(e.voice, 'output', `a note of &${e.voice} names no output, so no entry of the card: it goes to the stem "${UNROUTED}" (render the events of eventsBetween(…, true))`);
                    if (!stems.includes(UNROUTED))
                        stems.push(UNROUTED);
                }
                shares = found ?? [{ key: UNROUTED, left: 1, right: 1 }];
            }
            const renditions = shares.map((sh) => ({ ...sh, level, x, pan }));
            if (tapped.size && e.output)
                for (const m of outputsById.get(e.output)?.mixes ?? []) {
                    if (!tapped.has(m.mix))
                        continue;
                    const [m0, m1] = m.gains;
                    const mSize = Math.max(Math.abs(m0), Math.abs(m1));
                    if (!(mSize > 0))
                        continue;
                    const mPan = (4 / Math.PI) * Math.atan2(Math.abs(m1), Math.abs(m0)) - 1;
                    renditions.push({ key: TAP + m.mix, left: 1, right: 1, level: m0 + m1 < 0 ? -mSize : mSize, x: ((mPan + 1) / 2) * (Math.PI / 2), pan: mPan });
                }
            for (const share of renditions) {
                if (!share.left && !share.right)
                    continue;
                const start = Math.max(0, Math.ceil(e.at * rate - NOTE_SLACK));
                const note = {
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
                    pos: v.sound ? v.sound.from + (start - e.at * rate) * ratio : 0,
                    ratio,
                };
                const chain = chainOf(v, share.key, through);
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
                    const { sound: rec, from: lo, to: hi } = v.sound;
                    let amp = envelopeAt(n, t);
                    if (n.level)
                        amp *= n.level.at(t);
                    const l = readAt(rec.channels[0], n.pos, lo, hi) * amp;
                    if (rec.channels.length > 1) {
                        const r = readAt(rec.channels[1], n.pos, lo, hi) * amp;
                        const p = n.pan;
                        const [gl, gr] = p <= 0 ? [Math.cos(((p + 1) * Math.PI) / 2), Math.sin(((p + 1) * Math.PI) / 2)] : [Math.cos((p * Math.PI) / 2), Math.sin((p * Math.PI) / 2)];
                        dl[f - blockStart] += (p <= 0 ? l + r * gl : l * gl) * n.share[0];
                        dr[f - blockStart] += (p <= 0 ? r * gr : r + l * gr) * n.share[1];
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
                    const l = (inp?.read(f, 0) ?? 0) * amp;
                    if (inp && inp.channels > 1) {
                        const r = inp.read(f, 1) * amp;
                        const p = n.pan;
                        const [gl, gr] = p <= 0 ? [Math.cos(((p + 1) * Math.PI) / 2), Math.sin(((p + 1) * Math.PI) / 2)] : [Math.cos((p * Math.PI) / 2), Math.sin((p * Math.PI) / 2)];
                        dl[f - blockStart] += (p <= 0 ? l + r * gl : l * gl) * n.share[0];
                        dr[f - blockStart] += (p <= 0 ? r * gr : r + l * gr) * n.share[1];
                    }
                    else {
                        dl[f - blockStart] += l * n.left;
                        dr[f - blockStart] += l * n.right;
                    }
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
                    const table = tableFor(n.wave ?? v.wave, hz, rate);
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
    const filter = (v, ch, from, to, blockStart) => {
        const t = blockStart / rate;
        const steps = [[ch.filters, v.autos], ...ch.stages.map((s) => [s.filters, s.stage.autos])];
        steps.forEach(([filters, autos], j) => {
            if (j === 1 && ch.compressor)
                compress(ch, from, to, blockStart);
            for (const { key: k } of FILTERS) {
                const q = QOF[k];
                for (const bq of filters[k] ?? []) {
                    bq.set(autos[k].at(t), autos[q].at(t), rate);
                    for (let f = from; f < to; f++) {
                        const i = f - blockStart;
                        ch.dry[0][i] = bq.run(ch.dry[0][i], 0);
                        ch.dry[1][i] = bq.run(ch.dry[1][i], 1);
                    }
                }
            }
        });
        if (steps.length === 1 && ch.compressor)
            compress(ch, from, to, blockStart);
    };
    const compress = (ch, from, to, blockStart) => {
        const c = ch.compressor;
        for (let f = from; f < to; f++) {
            const i = f - blockStart;
            const g = c.next(Math.max(Math.abs(ch.dry[0][i]), Math.abs(ch.dry[1][i])) * VOICE_GAIN);
            ch.dry[0][i] *= g;
            ch.dry[1][i] *= g;
        }
    };
    const outOf = (fx, x) => {
        let y = x;
        for (const g of fx.voice.grit)
            y = g.run(y);
        for (const { key } of FILTERS)
            for (const bq of fx.filters[key] ?? [])
                y = bq.run(y, 0);
        if (fx.compressor)
            y *= fx.compressor.next(Math.abs(y) * VOICE_GAIN);
        for (const st of fx.stages) {
            for (const g of st.grit)
                y = g.run(y);
            for (const { key } of FILTERS)
                for (const bq of st.filters[key] ?? [])
                    y = bq.run(y, 0);
        }
        return y;
    };
    const resonatorBlock = (from, to, blockStart, mix, stemOut, levels) => {
        const list = [...resonators];
        const t = blockStart / rate;
        const fxs = list.map(([n]) => resFx.get(n) ?? null);
        const setFx = (fx) => {
            const steps = [[fx.filters, fx.voice.autos], ...fx.stages.map((x) => [x.filters, x.stage.autos])];
            for (const [filters, autos] of steps)
                for (const { key: k } of FILTERS)
                    for (const bq of filters[k] ?? [])
                        bq.set(autos[k].at(t), autos[QOF[k]].at(t), rate);
        };
        const sendsOut = fxs.map((fx) => (fx ? [...fx.voice.sends, ...fx.stages.flatMap((x) => x.stage.sends)] : []));
        list.forEach(([, x], j) => {
            const fx = fxs[j];
            if (!fx)
                return;
            setFx(fx);
            const ring = fx.voice.autos.ring;
            if (ring)
                x.res.setRing(ring.at(t));
            for (const sd of sendsOut[j])
                levels(sd, from, to, blockStart);
        });
        for (const x of retiredRes)
            if (x.fx)
                setFx(x.fx);
        const index = new Map(list.map(([n], j) => [n, j]));
        const ext = new Float64Array(list.length);
        const gains = list.map(([n]) => resGains.get(n));
        const ins = list.map(([n]) => driven.get(n));
        const recording = list.map(([n]) => recordsOf.get(n) ?? []);
        const voiceStems = list.map(([n]) => (tracks === 'voices' ? stemOut.get(n) : undefined));
        const entryStems = (parts) => sharesOfParts(parts).map((sh) => ({ ...sh, stem: stemOut.get(entryName.get(sh.key) ?? '') }));
        const resEntries = tracks === 'entries' ? list.map(([n]) => entryStems(wired.parts.get(n) ?? [])) : null;
        const links = wired.couples.map((c) => ({ a: index.get(c.a), b: index.get(c.b), k: c.k }));
        const allTapes = [...tapes.values()];
        const tapsOf = (name) => [...(wired.mixes.get(name) ?? [])].flatMap(([m, g]) => {
            const stem = tapped.has(m) ? stemOut.get(TAP + m) : undefined;
            return stem ? [{ stem, g }] : [];
        });
        const resTaps = list.map(([n]) => tapsOf(n).map((t) => ({ ...t, g: panned(t.g) })));
        const headOut = (tape, head) => tapes.get(tape)?.heads.find((h) => h.name === head)?.out;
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
        const into = (k, l, r, stem, entries) => {
            if (entries) {
                for (const sh of entries)
                    if (sh.stem) {
                        sh.stem[0][k] += l * sh.left;
                        sh.stem[1][k] += r * sh.right;
                    }
                return;
            }
            if (stem) {
                stem[0][k] += l;
                stem[1][k] += r;
            }
            mix[0][k] += Math.fround(l);
            mix[1][k] += Math.fround(r);
        };
        for (let f = from; f < to; f++) {
            const i = f - blockStart;
            const k = f - position;
            for (const t of allTapes)
                t.read(f);
            for (const r of returns) {
                const m = ((r.out[0] + r.out[1]) / 2) * master;
                into(k, m * r.gains[0], m * r.gains[1], r.stem, r.entries);
                for (const t of r.taps) {
                    t.stem[0][k] += m * t.g[0];
                    t.stem[1][k] += m * t.g[1];
                }
            }
            for (let j = 0; j < list.length; j++)
                ext[j] = ins[j][i];
            for (const h of heads)
                ext[h.j] += ((h.out[0] + h.out[1]) / 2) * h.gain;
            for (const c of links) {
                const a = list[c.a][1].res.coupled.read();
                const b = list[c.b][1].res.coupled.read();
                ext[c.b] += c.k * a;
                ext[c.a] += c.k * b;
            }
            for (let j = 0; j < list.length; j++) {
                const tn = tunes[j];
                while (tn?.length && tn[0].frame <= f)
                    list[j][1].res.tune(tn.shift().freq);
                const fx = fxs[j];
                const y = fx ? outOf(fx, list[j][1].res.step(f, ext[j])) : list[j][1].res.step(f, ext[j]);
                const l = y * gains[j][0] * VOICE_GAIN;
                const r = y * gains[j][1] * VOICE_GAIN;
                for (const sd of sendsOut[j]) {
                    const g = sendLevels.get(sd)[i];
                    sd.to.input[0][i] += l * master * g;
                    sd.to.input[1][i] += r * master * g;
                }
                for (const rec of recording[j]) {
                    rec.tape.input[0][i] += l * rec.gain;
                    rec.tape.input[1][i] += r * rec.gain;
                }
                into(k, l * master, r * master, voiceStems[j], resEntries ? resEntries[j] : null);
                for (const t of resTaps[j]) {
                    t.stem[0][k] += y * t.g[0] * VOICE_GAIN * master;
                    t.stem[1][k] += y * t.g[1] * VOICE_GAIN * master;
                }
            }
            retiredRes.forEach((x, j) => {
                const y = x.fx ? outOf(x.fx, x.res.step(f, 0)) : x.res.step(f, 0);
                loud[j] = Math.max(loud[j], Math.abs(y));
                if (tracks === 'entries')
                    return;
                mix[0][k] += Math.fround(y * x.gains[0] * VOICE_GAIN * master);
                mix[1][k] += Math.fround(y * x.gains[1] * VOICE_GAIN * master);
            });
            for (const t of allTapes)
                t.write(f, i);
        }
        if (from === blockStart && to === blockStart + BLOCK)
            retiredRes = retiredRes.filter((x, j) => loud[j] >= QUIET || !x.res.idle);
    };
    const render = (frames) => {
        Auto.slack = NOTE_SLACK / rate;
        const n = Math.max(0, Math.floor(frames));
        const mix = [new Float32Array(n), new Float32Array(n)];
        const stemOut = new Map(stems.map((s) => [s, [new Float32Array(n), new Float32Array(n)]]));
        const stemOf = (ch, voice) => tracks === 'voices' ? stemOut.get(voice) : tracks === 'entries' ? stemOut.get(stemKey(ch) === UNROUTED ? UNROUTED : (entryName.get(stemKey(ch)) ?? '')) : undefined;
        const order = [...result.cells.values()].filter((c) => c.voice && (heard.has(c.name) || wired.excites.has(c.name) || wired.records.has(c.name))).map((c) => c.name);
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
        const voiceBlock = (v, name, own, from, to, blockStart) => {
            for (const sd of v.sends)
                levels(sd, from, to, blockStart);
            for (const ch of v.chains) {
                for (const { stage } of ch.stages)
                    for (const sd of stage.sends)
                        levels(sd, from, to, blockStart);
                if (!ch.notes.length && !FILTERS.some(({ key }) => ch.filters[key]?.length) && !ch.stages.length && !ch.compressor)
                    continue;
                sound(v, ch, from, to, blockStart);
                for (const g of v.grit)
                    for (let f = from; f < to; f++) {
                        const i = f - blockStart;
                        ch.dry[0][i] = g.run(ch.dry[0][i]);
                        ch.dry[1][i] = g.run(ch.dry[1][i]);
                    }
                filter(v, ch, from, to, blockStart);
                const tap = stemKey(ch).startsWith(TAP) ? stemKey(ch) : null;
                if (tap) {
                    const into = own ? stemOut.get(tap) : undefined;
                    for (let f = from; f < to; f++) {
                        const i = f - blockStart;
                        if (ch.bus) {
                            ch.bus.input[0][i] += ch.dry[0][i] * VOICE_GAIN;
                            ch.bus.input[1][i] += ch.dry[1][i] * VOICE_GAIN;
                        }
                        else if (into) {
                            into[0][f - position] += ch.dry[0][i] * VOICE_GAIN * master;
                            into[1][f - position] += ch.dry[1][i] * VOICE_GAIN * master;
                        }
                    }
                    continue;
                }
                const stem = own ? stemOf(ch, name) : undefined;
                const drives = own ? wired.excites.get(name) : undefined;
                const records = own ? recordsOf.get(name) : undefined;
                const sounds = !own || heard.has(name);
                for (let f = from; f < to; f++) {
                    const i = f - blockStart;
                    if (drives) {
                        const m = ((ch.dry[0][i] + ch.dry[1][i]) / 2) * VOICE_GAIN * DRIVE;
                        for (const d of drives)
                            driven.get(d.to)[i] += m * d.gain;
                    }
                    if (records)
                        for (const r of records) {
                            r.tape.input[0][i] += ch.dry[0][i] * VOICE_GAIN * r.gain;
                            r.tape.input[1][i] += ch.dry[1][i] * VOICE_GAIN * r.gain;
                        }
                    if (!sounds)
                        continue;
                    const l = ch.dry[0][i] * VOICE_GAIN * master;
                    const r = ch.dry[1][i] * VOICE_GAIN * master;
                    if (ch.bus) {
                        ch.bus.input[0][i] += ch.dry[0][i] * VOICE_GAIN;
                        ch.bus.input[1][i] += ch.dry[1][i] * VOICE_GAIN;
                        for (const sd of v.sends) {
                            const g = sendLevels.get(sd)[i];
                            sd.to.input[0][i] += l * g;
                            sd.to.input[1][i] += r * g;
                        }
                        for (const { stage } of ch.stages)
                            for (const sd of stage.sends) {
                                const g = sendLevels.get(sd)[i];
                                sd.to.input[0][i] += l * g;
                                sd.to.input[1][i] += r * g;
                            }
                        continue;
                    }
                    for (const sd of v.sends) {
                        const g = sendLevels.get(sd)[i];
                        sd.to.input[0][i] += l * g;
                        sd.to.input[1][i] += r * g;
                    }
                    for (const { stage } of ch.stages)
                        for (const sd of stage.sends) {
                            const g = sendLevels.get(sd)[i];
                            sd.to.input[0][i] += l * g;
                            sd.to.input[1][i] += r * g;
                        }
                    if (tracks === 'entries') {
                        if (stem) {
                            stem[0][f - position] += l;
                            stem[1][f - position] += r;
                        }
                    }
                    else if (stem) {
                        stem[0][f - position] = l;
                        stem[1][f - position] = r;
                        mix[0][f - position] += stem[0][f - position];
                        mix[1][f - position] += stem[1][f - position];
                    }
                    else {
                        mix[0][f - position] += Math.fround(l);
                        mix[1][f - position] += Math.fround(r);
                    }
                }
            }
        };
        for (let from = position; from < end;) {
            const blockStart = Math.floor(from / BLOCK) * BLOCK;
            const to = Math.min(end, blockStart + BLOCK);
            for (const d of driven.values())
                d.fill(0, from - blockStart, to - blockStart);
            for (const name of order) {
                const v = voices.get(name);
                if (!v)
                    continue;
                voiceBlock(v, name, true, from, to, blockStart);
            }
            for (const v of retired)
                voiceBlock(v, '', false, from, to, blockStart);
            if (resonators.size || retiredRes.length || tapes.size)
                resonatorBlock(from, to, blockStart, mix, stemOut, levels);
            for (const b of buses.values()) {
                const t = blockStart / rate;
                for (const { stage } of b.stages)
                    for (const sd of stage.sends)
                        levels(sd, from, to, blockStart);
                const [x0, x1] = b.input;
                b.stages.forEach(({ stage, filters }, j) => {
                    if (j === 0)
                        for (const g of stage.grit)
                            for (let f = from; f < to; f++) {
                                const i = f - blockStart;
                                x0[i] = g.run(x0[i]);
                                x1[i] = g.run(x1[i]);
                            }
                    for (const { key: k } of FILTERS) {
                        for (const bq of filters[k] ?? []) {
                            bq.set(stage.autos[k].at(t), stage.autos[QOF[k]].at(t), rate);
                            for (let f = from; f < to; f++) {
                                const i = f - blockStart;
                                x0[i] = bq.run(x0[i], 0);
                                x1[i] = bq.run(x1[i], 1);
                            }
                        }
                    }
                });
                const tap = b.stem.startsWith(TAP) ? stemOut.get(b.stem) : null;
                const stem = tracks === 'voices' ? stemOut.get(b.stages[0].stage.name) : tracks === 'entries' ? stemOut.get(entryName.get(b.stem) ?? '') : undefined;
                for (let f = from; f < to; f++) {
                    const i = f - blockStart;
                    const l = x0[i] * master;
                    const r = x1[i] * master;
                    x0[i] = 0;
                    x1[i] = 0;
                    if (tap !== null) {
                        if (tap) {
                            tap[0][f - position] += l;
                            tap[1][f - position] += r;
                        }
                        continue;
                    }
                    for (const { stage } of b.stages)
                        for (const sd of stage.sends) {
                            const g = sendLevels.get(sd)[i];
                            sd.to.input[0][i] += l * g;
                            sd.to.input[1][i] += r * g;
                        }
                    if (tracks === 'entries') {
                        if (stem) {
                            stem[0][f - position] += l;
                            stem[1][f - position] += r;
                        }
                    }
                    else if (stem) {
                        stem[0][f - position] += l;
                        stem[1][f - position] += r;
                        mix[0][f - position] += Math.fround(l);
                        mix[1][f - position] += Math.fround(r);
                    }
                    else {
                        mix[0][f - position] += Math.fround(l);
                        mix[1][f - position] += Math.fround(r);
                    }
                }
            }
            for (const ret of returns.values()) {
                ret.run(from, to, blockStart, wet);
                const stem = spare.has(ret) ? undefined : stemOut.get(ret.name);
                if (spare.has(ret))
                    for (let i = from - blockStart; i < to - blockStart; i++)
                        loudest.set(ret, Math.max(loudest.get(ret) ?? 0, Math.abs(wet[0][i]), Math.abs(wet[1][i])));
                for (let f = from; f < to; f++) {
                    const i = f - blockStart;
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
        return { mix, stems: stemOut };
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
            if (c.inherited?.[k] || typeof c.params[k] !== 'number')
                return;
            const filter = FILTERS.find(({ key, q }) => key === k || q === k);
            const ok = filter ? typeof c.params[filter.key] === 'number' || !!c.paramCells?.[filter.key] : k === 'delay' || k === 'room';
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
        auto.push({ at: when, value: ctl.param === 'lpf' || ctl.param === 'hpf' || ctl.param === 'bpf' ? Math.max(1, v) : v, kind: 'set' });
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
        for (const name of heard) {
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
    const knobbed = new Map();
    for (const c of result.cells.values())
        for (const [k, pc] of Object.entries(c.paramCells ?? {})) {
            if (!pc.range || c.inherited?.[k] || !LIVE_KNOBS.has(k))
                continue;
            for (const f of pc.factors) {
                const w = knobNumber(result, f);
                if (w === null)
                    continue;
                knobWritten.set(f, w);
                knobUses.set(f, [...(knobUses.get(f) ?? []), { target: c.name, voice: !!c.voice, key: k }]);
                const unit = pc.factors.some((x) => knobNumber(result, x) === 0);
                knobbed.set(`${c.name}\u0000${k}`, { lo: pc.range[0], factors: pc.factors, unit });
            }
        }
    const turned = new Map();
    const laidTracks = new Map();
    const ratioOf = (kb, t) => kb.factors.reduce((r, f) => {
        const w = knobWritten.get(f);
        if (w === undefined)
            return r;
        const then = [...(turned.get(f) ?? [])].reverse().find((x) => x.at <= t + 1e-9);
        const value = then ? then.value : w;
        const laid = kb.unit ? (w === 0 ? 1 : w) : w;
        return value === laid ? r : (r * value) / laid;
    }, 1);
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
    function scheduled(target, auto, key, track, at, dur, open) {
        const k = `${target}\u0000${key}`;
        const kb = knobbed.get(k);
        if (!kb)
            return schedule(auto, key, track, at, dur);
        const list = (laidTracks.get(k) ?? []).filter((x) => x.at + x.dur >= position / rate - 1 || x.at >= at);
        const laid = { track, at, dur, ...(open ? { open } : {}) };
        list.push(laid);
        open?.closers.push((d) => void (laid.dur = d));
        list.sort((a, b) => a.at - b.at);
        laidTracks.set(k, list);
        schedule(auto, key, scaledBy(track, kb, ratioOf(kb, at)), at, dur);
        const inside = [...new Set(kb.factors.flatMap((f) => (turned.get(f) ?? []).map((x) => x.at)))].filter((t) => t > at).sort((a, b) => a - b);
        for (const t of inside)
            relayFrom(auto, key, kb, { track, at, dur }, t);
    }
    function relayFrom(auto, key, kb, note, when) {
        if (note.track.kind !== 'points')
            return;
        const cut = (t) => t.kind !== 'points' ? t : { kind: 'points', points: [{ at: when, value: valueAt(t.points, when) }, ...t.points.filter((x) => x.at > when)] };
        const track = { ...cut(note.track), ...(note.track.unit ? { unit: cut(note.track.unit) } : {}) };
        schedule(auto, key, scaledBy(track, kb, ratioOf(kb, when)), when, Math.max(0, note.at + note.dur - when));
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
    const relay = (uses, when) => {
        for (const u of uses) {
            const k = `${u.target}\u0000${u.key}`;
            const kb = knobbed.get(k);
            const t = u.voice ? voiceOf(u.target) : stageOf(u.target);
            const auto = !t ? undefined : u.key === 'delay' || u.key === 'room' ? t.sends.find((sd) => sd.key === u.key)?.level : t.autos[u.key];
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
                as(inForce, () => relayFrom(auto, u.key, kb, inForce, when));
            for (const x of list)
                if (x.at > when)
                    as(x, () => schedule(auto, u.key, scaledBy(x.track, kb, ratioOf(kb, x.at)), x.at, x.dur));
        }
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
            return new Map([...resonators].map(([n, x]) => [n, x.res.exciters]));
        },
        touch: (body, h, at) => {
            live('lay a hand on');
            const res = resonators.get(body)?.res;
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
        tune: (tunings) => {
            live('retune the resonators of');
            for (const t of tunings) {
                if (!resonators.has(t.body))
                    continue;
                const list = tuning.get(t.body) ?? [];
                for (const p of t.points) {
                    const frame = Math.round(p.at * rate);
                    while (list.length && list[list.length - 1].frame >= frame)
                        list.pop();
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
    return JSON.stringify([!!c.voice, params, moves, c.inherited ?? null, tuned ? c.freq : null, braid ? Array.from(waveform(result, name, shifts)) : null]);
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
