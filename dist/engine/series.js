import { chordAt, chordEntry, strikesIn } from "./chordline.js";
import { entries, isPlayed, isStacks, resolveIn, resolvePitch, restsAt, semitones, struckTurn } from "./helix.js";
import { clocking, EPS, playing, shiftsAt } from "./clocking.js";
import { sectionTime } from "./sectiontime.js";
import { tapped } from "./flatten.js";
import { soundsOnce } from "./subseq.js";
import { holdsGate } from "./valuesum.js";
import { SENT_PARAMS } from "./attributes.js";
import { along, curveOf } from "./knobs.js";
function unrolled(p, m, from, to) {
    if (!m.ratcheted || !m.clock)
        return m;
    const lapAt = (at) => {
        const c = stepIn(p, m, at);
        return Number.isFinite(c) ? Math.floor(c / m.period) : 0;
    };
    const first = lapAt(from) - 1;
    const laps = Math.max(first + 1, lapAt(to)) - first + 2;
    const events = [];
    for (let k = 0; k < laps; k++)
        for (const e of m.ratcheted(first + k, m.base)) {
            const d = drawnOf(m, e, first + k);
            if (!d)
                continue;
            const { laps: _laps, chosen: _chosen, chance: _chance, chanceReads: _reads, options: _options, ...rest } = d;
            events.push({ ...rest, step: k * m.period + d.step });
        }
    const { ratcheted: _, drawn: _drawn, ...rest } = m;
    return { ...rest, events: events.sort((a, b) => a.step - b.step), period: laps * m.period, base: (m.base ?? 0) + first * m.period };
}
const drawnOf = (m, e, lap) => (m.drawn ? m.drawn(e, lap, m.base) : e);
function inTime(p, m, at) {
    const s = m.section ? sectionTime(p.result, p.statics, m.section, at) : null;
    return s ? { m: { ...m, section: undefined, base: s.base * m.rate }, at: s.at } : { m, at };
}
function playingAt(p, of, when) {
    const { m, at } = inTime(p, of, when);
    return { m: unrolled(p, m, at, at), at };
}
function overSections(p, m, from, to, read) {
    const out = [];
    for (let t = from;;) {
        const s = sectionTime(p.result, p.statics, m.section, t);
        const own = { ...m, section: undefined, base: (s?.base ?? 0) * m.rate };
        const end = Math.min(to, s?.until ?? Infinity);
        out.push(...(s && !s.on
            ? read(own, s.at, s.at, true)
                .slice(0, 1)
                .map((x) => ({ at: t, value: x.value }))
            : read(own, t, end, false)));
        if (end >= to - EPS || end <= t)
            return out;
        t = end;
    }
}
const stepIn = (p, m, at) => clocking(p.result, p.statics).map(m.clock).stepAt(Math.max(0, at)) * m.rate - (m.base ?? 0);
export function knobNumber(result, cell) {
    const c = result.cells.get(cell);
    if (!c || c.voice || c.rate !== 0 || c.units?.length !== 1)
        return null;
    const a = c.units[0].atom;
    return a.kind === 'note' && typeof a.value === 'number' && Number.isFinite(a.value) && !a.alter ? a.value : null;
}
const envelopeIn = (p, m, at) => {
    const inner = (x) => envelopeIn(p, x, at);
    if (!m.env)
        return Math.max(-1, ...(m.sum?.terms ?? []).flatMap((t) => t.factors.map(inner)), ...[...(m.reads?.values() ?? [])].map(inner));
    const { attack, decay } = envelopeAt(p, m.envCell, m.env, at);
    return attack + decay;
};
export function envelopeAt(p, cell, env, at) {
    const slots = env && cell ? p.envParams.get(cell) : undefined;
    if (!slots)
        return env;
    const out = { ...env };
    for (const [k, prm] of Object.entries(slots)) {
        const v = paramAt(p, prm, at);
        if (k === 'attack' || k === 'decay' || k === 'release')
            out[k] = Math.max(0, v);
        else if (k === 'sustain')
            out.sustain = Math.min(1, Math.max(0, v));
    }
    return out;
}
function shaped({ attack, decay, sustain, release }, from, to) {
    const held = Math.max(to, from + attack + decay + 0.003);
    return [
        { at: from, value: attack > 0 ? 0 : 1 },
        ...(attack > 0 ? [{ at: from + attack, value: 1, ramp: true }] : []),
        { at: from + Math.max(0.002, attack + decay), value: sustain, ramp: true },
        { at: held, value: sustain },
        { at: held + Math.max(0.005, release), value: 0, ramp: true },
    ];
}
const lengthAt = (p, { clock, seconds }, at) => +(seconds * clocking(p.result, p.statics).pace(clock, at)).toFixed(6);
const lengthOver = (p, of, from, to) => [from, ...clocking(p.result, p.statics).turns(of.clock, from, to)].map((at) => ({ at, value: lengthAt(p, of, at) }));
export function paramAt(p, prm, at, unset = false) {
    if (prm.length)
        return lengthAt(p, prm.length, at);
    return laidOn(prm, prm.series.reduce((a, m) => a * valueThen(levelSeries(p, m, at, at + 1, undefined, !!prm.signed, unset), at), 1));
}
export function pointsOver(p, prm, from, to) {
    if (prm.length)
        return lengthOver(p, prm.length, from, to);
    const series = prm.series.map((m) => levelSeries(p, m, from, to, undefined, !!prm.signed, true));
    return joined(prm.env ? [...series, shaped(envelopeAt(p, prm.envCell, prm.env, from), from, to)] : series, (xs) => laidOn(prm, product(xs)), from);
}
const laidOn = ({ range }, x) => (range ? range[0] + (range[1] - range[0]) * x : x);
export function paramTracks(p, voice, at, dur, sent = false) {
    const vp = p.voiceParams.get(voice);
    if (!vp || Object.keys(vp).length === 0)
        return undefined;
    const out = {};
    for (const [key, prm] of Object.entries(vp)) {
        if (key === 'pan' || key === 'gain' || key === 'glide')
            continue;
        if (SENT_PARAMS.has(key) !== sent)
            continue;
        if (prm.length) {
            out[key] = { kind: 'points', points: lengthOver(p, prm.length, at, at + dur) };
            continue;
        }
        const series = prm.series.map((m) => levelSeries(p, m, at, at + dur, undefined, !!prm.signed, true));
        const track = (ones) => {
            const of = (xs) => laidOn(prm, xs.reduce((a, x, i) => (ones.has(i) ? a : a * x), 1));
            if (prm.env && prm.range)
                return { kind: 'env', from: prm.range[0], peak: of(series.map((s) => valueThen(s, at))), ...envelopeAt(p, prm.envCell, prm.env, at) };
            const holds = Math.max(-1, ...prm.series.map((m) => envelopeIn(p, m, at)));
            return { kind: 'points', points: joined(series, of, at), ...(holds >= 0 ? { holds } : {}) };
        };
        out[key] = prm.zero?.length ? { ...track(new Set()), unit: track(new Set(prm.zero)) } : track(new Set());
    }
    return Object.keys(out).length ? out : undefined;
}
export function pitchOf(p, e, at, nth = 0) {
    const r = placeOf(p, e, at, ownNote(p, e, at, nth));
    if (!r)
        return NaN;
    const semis = semitones(p.result, r.root, r.position);
    return e.plus ? semis + addedTo(p, e, at, e.words?.each ? Math.floor(nth / eachOf(p, e, at)) : nth) : semis;
}
export const ownNote = (p, e, at, nth) => (!e.plus ? nth : e.words?.each ? nth % eachOf(p, e, at) : 0);
function heldBy(p, t, at) {
    const m = p.seriesOf(t.cell, null, t.shift);
    const held = m.lin || m.sum || p.result.cells.get(t.cell)?.loops
        ? modulation(p, m, at, at)
            .slice(0, 1)
            .map((x) => x.value)
        : chordAt(p, t.cell, at, 0, t.shift).tones.map((x) => x.semis);
    return held.length ? held.map((x) => t.sign * x) : [0];
}
function addedTo(p, e, at, nth) {
    let semis = 0;
    for (const { terms, constant } of e.plus ?? []) {
        semis += constant;
        for (const t of terms) {
            const held = heldBy(p, t, at);
            semis += held[nth % held.length];
            nth = Math.floor(nth / held.length);
        }
    }
    return semis;
}
export function placeOf(p, e, at, nth = 0) {
    const now = shiftsAt(p.result, p.statics, at + EPS);
    const own = p.played.has(e.cell) ? playing(now, p.statics, e.cell) : now;
    const reader = p.result.cells.get(e.cell);
    if (reader?.gaps && (isPlayed(p.result, e.table) ? !e.tableShift && chordAt(p, e.table, at).rests : restsAt(p.result, e.table, own(e.table) + e.tableShift)))
        return null;
    const read = reader?.figure ? { value: figureIndex(p, e, reader, own, at), alter: 0 } : tapped(p.result, e, own);
    if (!Number.isFinite(read.value))
        return null;
    const on = onOf(p, e);
    const from = on ? degreeOn(p, e, on, own, nth, at) : 0;
    if (!Number.isFinite(from))
        return null;
    const t = from ? { ...read, value: read.value + from } : read;
    const found = resolveIn(p.result, e.table, e.tableShift, t.value, t.alter, own, (line, x, turns, alter) => chordEntry(p, line, at, x, turns, alter));
    return e.transpose ? { ...found, position: found.position + e.transpose } : found;
}
export function lockedPitch(p, o, parts, at) {
    const locks = o.locks ?? [];
    const by = new Array(locks.length + 1).fill(0);
    for (const x of parts)
        by[Math.min(x.depth, locks.length)] += x.semis;
    let v = 0;
    for (let d = locks.length; d >= 1; d--)
        v = snapTo(p, locks[d - 1], v + by[d] + locks[d - 1].offset, at);
    return v + by[0] + o.offset - locks.reduce((a, l) => a + l.offset, 0);
}
export function snapTo(p, lock, x, at) {
    const read = lock.snapFrom ? p.amountAt?.(lock.snapFrom, at) : lock.snap;
    const snap = read === null || read === undefined ? 3 : Math.round(read);
    if (!(snap === 0 || snap === 1 || snap === 2) || !Number.isFinite(x))
        return x;
    const now = shiftsAt(p.result, p.statics, at + EPS);
    const pitch = (d) => {
        const r = resolveIn(p.result, lock.table, lock.tableShift, d, 0, now);
        return semitones(p.result, r.root, r.position);
    };
    let d = 0;
    let lo = pitch(0);
    if (!Number.isFinite(lo))
        return x;
    while (lo > x + EPS) {
        const q = pitch(d - 1);
        if (!(q < lo))
            break;
        d--;
        lo = q;
    }
    for (;;) {
        const q = pitch(d + 1);
        if (!(q > lo) || q > x + EPS)
            break;
        d++;
        lo = q;
    }
    if (Math.abs(x - lo) <= EPS || lo > x)
        return lo;
    const hi = pitch(d + 1);
    if (!(hi > lo))
        return lo;
    return snap === 1 ? lo : snap === 2 ? hi : x - lo <= hi - x + EPS ? lo : hi;
}
const ON_REACH = 70;
function heldOn(p, on, own, at) {
    const c = p.result.cells.get(on);
    if (isPlayed(p.result, on) || (c?.clock && c.step && !isStacks(p.result, on))) {
        const now = chordAt(p, on, at);
        return now.rests ? [] : [...new Set(now.tones.map((t) => t.semis))].sort((a, b) => a - b);
    }
    if (restsAt(p.result, on, own(on)))
        return [];
    const pitch = (r) => semitones(p.result, r.root, r.position);
    const held = entries(p.result, on, own(on), true).map((x) => pitch(resolvePitch(p.result, on, x.value, x.alter, own)));
    if (held.some((x) => !Number.isFinite(x)))
        return [];
    return [...new Set(held)].sort((a, b) => a - b);
}
const onOf = (p, e) => p.result.cells.get(e.cell)?.on ?? e.on;
export function chordsOn(p, e, at) {
    const added = (e.plus ?? []).flatMap((x) => x.terms).reduce((n, t) => n * heldBy(p, t, at).length, 1);
    return added * (e.words?.each ? eachOf(p, e, at) : 1);
}
function eachOf(p, e, at) {
    const on = onOf(p, e);
    if (!on)
        return 1;
    const now = shiftsAt(p.result, p.statics, at + EPS);
    const own = p.played.has(e.cell) ? playing(now, p.statics, e.cell) : now;
    return Math.max(1, heldOn(p, on, own, at).length);
}
function degreeOn(p, e, on, own, nth, at) {
    const held = heldOn(p, on, own, at);
    if (!held.length)
        return NaN;
    const pitch = (r) => semitones(p.result, r.root, r.position);
    const lowest = held[Math.min(nth, held.length - 1)];
    const key = `${lowest}|${e.tableShift}${turnsUnder(p.result, e.table, own)}`;
    let cache = degreeCache.get(p.result);
    if (!cache)
        degreeCache.set(p.result, (cache = new Map()));
    const kept = cache.get(key);
    if (kept !== undefined)
        return kept;
    let best = 0;
    let gap = Infinity;
    for (let d = -ON_REACH; d <= ON_REACH; d++) {
        const g = Math.abs(pitch(resolveIn(p.result, e.table, e.tableShift, d, 0, own)) - lowest);
        if (g < gap - EPS) {
            best = d;
            gap = g;
        }
    }
    if (cache.size >= DEGREE_CACHE)
        cache.delete(cache.keys().next().value);
    cache.set(key, best);
    return best;
}
const DEGREE_CACHE = 512;
const degreeCache = new WeakMap();
function turnsUnder(result, table, own) {
    let out = '';
    let at = table;
    for (let guard = 0; guard < 64; guard++) {
        const c = result.cells.get(at);
        out += `|${at}:${c ? own(at) : ''}`;
        if (!c || c.root)
            break;
        at = c.over ?? c.context;
    }
    return out;
}
const FIGURE_WALK = 64;
const FIGURE_REACH = 4096;
function figureIndex(p, e, reader, own, at) {
    const fig = reader.figure;
    const table = e.table;
    const shift = own(table) + e.tableShift;
    const played = isPlayed(p.result, table);
    const chord = played ? chordAt(p, table, at, e.tableShift) : null;
    const es = chord ? chord.tones.map((t) => t.semis) : entries(p.result, table, shift, true).map((x) => x.value + x.alter);
    const k = es.length;
    if (k === 0)
        return NaN;
    const turnThen = (then) => played ? chordAt(p, table, then, e.tableShift).turn : struckTurn(p.result, table, shiftsAt(p.result, p.statics, then + EPS)(table) + e.tableShift);
    const turn = chord ? chord.turn : struckTurn(p.result, table, shift);
    let count = 0;
    let step = 0;
    if (reader.clock) {
        const tm = clocking(p.result, p.statics).map(reader.clock);
        const rate = reader.rate || 1;
        step = Math.floor(tm.stepAt(Math.max(0, at)) * rate + EPS);
        const since = Math.max(p.struck?.get(table) ?? -Infinity, sectionTime(p.result, p.statics, table, at)?.since ?? -Infinity);
        const inChord = (back) => {
            if (step - back < 0)
                return false;
            const then = tm.q((step - back) / rate);
            if (!Number.isFinite(then) || then < 0 || then < since - EPS)
                return false;
            return turnThen(then) === turn;
        };
        const stacks = isStacks(p.result, table);
        const walk = stacks ? FIGURE_WALK : FIGURE_REACH;
        while (count < walk && inChord(count + 1))
            count++;
        if (stacks && count === FIGURE_WALK) {
            let out = count * 2;
            while (inChord(out)) {
                count = out;
                out *= 2;
            }
            while (out - count > 1) {
                const mid = Math.floor((count + out) / 2);
                if (inChord(mid))
                    count = mid;
                else
                    out = mid;
            }
        }
    }
    const total = fig.laps * k;
    let at_;
    if (fig.kind === 'up' || fig.kind === 'played')
        at_ = count % total;
    else if (fig.kind === 'down')
        at_ = total - 1 - (count % total);
    else if (fig.kind === 'updown') {
        const len = Math.max(1, 2 * total - 2);
        const r = count % len;
        at_ = r < total ? r : len - r;
    }
    else
        at_ = Math.floor(draw(reader.seed, step) * total);
    const lap = Math.floor(at_ / k);
    const i = at_ - lap * k;
    const order = fig.kind === 'played'
        ? es.map((_, j) => j)
        : es
            .map((v, j) => ({ v, j }))
            .sort((a, b) => a.v - b.v || a.j - b.j)
            .map((x) => x.j);
    return order[i] + lap * k;
}
function draw(seed, step) {
    let h = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(step | 0, 0x85ebca6b)) >>> 0;
    h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function modulation(p, m, from, to, pick) {
    if (m.sum)
        return levelSeries(p, m, from, to, undefined, true).map((x) => ({ ...x, value: m.sign * x.value }));
    if (m.events.length === 0)
        return [{ at: from, value: 0 }];
    if (m.words) {
        const { line, shift } = m.words;
        return [from, ...strikesIn(p, line, from, to, shift)].map((at) => {
            const { tones } = chordAt(p, line, at, 0, shift);
            return { at, value: tones.length ? m.sign * tones[(pick ?? 0) % tones.length].semis : 0 };
        });
    }
    if (!m.clock)
        return [{ at: from, value: m.sign * pitchOf(p, entryOf(m, m.events[0], pick), from) }];
    if (m.section)
        return overSections(p, m, from, to, (x, a, b) => modulation(p, x, a, b, pick));
    if (m.ratcheted)
        return modulation(p, unrolled(p, m, from, to), from, to, pick);
    if (m.lin)
        return rampedSeries(p, m, from, to, (e, at) => m.sign * pitchOf(p, e, at));
    if (pick !== undefined) {
        return modulation(p, { ...m, events: m.events.filter((e) => entryOf(m, e, pick) === e) }, from, to);
    }
    const tm = clocking(p.result, p.statics).map(m.clock);
    let c0 = stepIn(p, m, from);
    let c1 = stepIn(p, m, to);
    if (!Number.isFinite(c0))
        c0 = 0;
    if (!Number.isFinite(c1))
        c1 = c0;
    const out = [];
    const lap0 = Math.floor(c0 / m.period);
    const last = inForce(m, c0);
    out.push({ at: from, value: last ? m.sign * pitchOf(p, last, from) : 0 });
    for (let lap = lap0; lap * m.period < c1; lap++) {
        for (const e of m.events) {
            const s = lap * m.period + e.step;
            if (s <= c0 + EPS || s >= c1 - EPS)
                continue;
            const d = drawnOf(m, e, lap);
            if (!d)
                continue;
            const at = tm.q((s + (m.base ?? 0)) / m.rate);
            const value = m.sign * pitchOf(p, d, at);
            if (Number.isFinite(value))
                out.push({ at, value });
        }
    }
    return out;
}
function lapOf(c, period) {
    return Math.floor((c + EPS) / period);
}
function inForce(m, c) {
    const lap0 = lapOf(c, m.period);
    for (const lap of [lap0, lap0 - 1]) {
        let last = null;
        for (const e of m.events)
            if (lap * m.period + e.step <= c + EPS)
                last = drawnOf(m, e, lap) ?? last;
        if (last)
            return last;
    }
    return null;
}
const chordOf = (m, e) => m.events.filter((x) => Math.abs(x.step - e.step) < EPS && (!x.laps || !e.laps || (x.laps.of === e.laps.of && x.laps.is === e.laps.is)) && JSON.stringify(x.ratchets) === JSON.stringify(e.ratchets));
const entryOf = (m, e, pick) => {
    if (pick === undefined)
        return e;
    const chord = chordOf(m, e);
    return chord[pick % chord.length];
};
export function chordSizeAt(p, of, when) {
    const { m, at } = playingAt(p, of, when);
    if (m.lin)
        return 1;
    if (m.events.length === 0)
        return 1;
    if (m.words)
        return Math.max(1, chordAt(p, m.words.line, at, 0, m.words.shift).tones.length);
    if (!m.clock)
        return chordOf(m, m.events[0]).length;
    const c = stepIn(p, m, at);
    const lap = lapOf(Number.isFinite(c) ? c : 0, m.period);
    const e = inForce(m, Number.isFinite(c) ? c : 0);
    if (!e)
        return 1;
    const on = [lap, lap - 1].find((l) => drawnOf(m, e, l));
    if (on === undefined)
        return chordOf(m, e).length;
    return m.events.filter((x) => Math.abs(x.step - e.step) < EPS && (!x.laps || ((on % x.laps.of) + x.laps.of) % x.laps.of === x.laps.is) && soundsOnce(x.ratchets, on)).length;
}
export function heldAt(p, of, when) {
    const { m, at } = playingAt(p, of, when);
    if (m.events.length === 0)
        return null;
    if (!m.clock)
        return m.events[0];
    const c = stepIn(p, m, at);
    return inForce(m, Number.isFinite(c) ? c : 0);
}
export function soundingAt(p, of, when) {
    const { m, at } = playingAt(p, of, when);
    if (m.events.length === 0)
        return null;
    if (!m.clock)
        return m.events[0];
    const c = stepIn(p, m, at);
    if (!Number.isFinite(c))
        return null;
    const lap0 = lapOf(c, m.period);
    for (const lap of [lap0, lap0 - 1]) {
        let found = null;
        for (const e of m.events) {
            const s = lap * m.period + e.step;
            if (s <= c + EPS && c < s + e.duration - EPS)
                found = drawnOf(m, e, lap) ?? found;
        }
        if (found)
            return found;
    }
    return null;
}
const INDEXES = new WeakMap();
function stepIndex(events) {
    const known = INDEXES.get(events);
    if (known)
        return known;
    const byStep = [...events].sort((a, b) => a.step - b.step);
    const starts = [];
    for (const e of byStep) {
        const at = starts.at(-1);
        if (at && e.step - at[0].step < EPS)
            at.unshift(e);
        else
            starts.push([e]);
    }
    const index = {
        byStep,
        steps: Float64Array.from(byStep, (e) => e.step),
        longest: byStep.reduce((a, e) => Math.max(a, e.duration), 0),
        starts,
        startSteps: Float64Array.from(starts, (es) => es[0].step),
    };
    INDEXES.set(events, index);
    return index;
}
function firstFrom(xs, x) {
    let lo = 0;
    let hi = xs.length;
    while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (xs[mid] < x)
            lo = mid + 1;
        else
            hi = mid;
    }
    return lo;
}
function rampedSeries(p, m, from, to, valueOf) {
    const tm = clocking(p.result, p.statics).map(m.clock);
    const { byStep, steps, longest, starts, startSteps } = stepIndex(m.events);
    const at = (c) => tm.q((c + (m.base ?? 0)) / m.rate);
    const startAt = (k, lap) => {
        const es = starts[k];
        for (const e of es) {
            const d = drawnOf(m, e, lap);
            if (d)
                return d;
        }
        if (!es.every((e) => e.laps || e.chosen))
            return null;
        const c = startSteps[k];
        for (let i = firstFrom(steps, c - longest - EPS); i < byStep.length && steps[i] < c - EPS; i++)
            if (steps[i] + byStep[i].duration > c + EPS && drawnOf(m, byStep[i], lap))
                return undefined;
        return null;
    };
    const value = (e, time) => (e ? valueOf(e, time) : 0);
    const point = (k, lap, by) => {
        for (let n = 0;; n++) {
            if (k < 0)
                [k, lap] = [starts.length - 1, lap - 1];
            if (k >= starts.length)
                [k, lap] = [0, lap + 1];
            const e = startAt(k, lap);
            if (e !== undefined || n > 2 * starts.length)
                return { k, c: lap * m.period + startSteps[k], lap, e: e ?? null };
            k += by;
        }
    };
    const valueAt = (c) => {
        const lap = lapOf(c, m.period);
        const k = firstFrom(startSteps, c - lap * m.period + EPS);
        const a = point(k - 1, lap, -1);
        const va = value(a.e, at(a.c));
        const b = point(a.k + 1, a.lap, 1);
        if (b.lap > a.lap && m.edge)
            return va;
        return va + ((value(b.e, at(b.c)) - va) * (c - a.c)) / Math.max(EPS, b.c - a.c);
    };
    let c0 = stepIn(p, m, from);
    let c1 = stepIn(p, m, to);
    if (!Number.isFinite(c0))
        c0 = 0;
    if (!Number.isFinite(c1))
        c1 = c0;
    const out = [{ at: from, value: valueAt(c0), ramp: false }];
    for (let lap = Math.floor(c0 / m.period); lap * m.period < c1; lap++) {
        const base = lap * m.period;
        for (let k = firstFrom(startSteps, c0 - base); k < starts.length && startSteps[k] + base < c1; k++) {
            const c = base + startSteps[k];
            const e = c > c0 + EPS && c < c1 - EPS ? startAt(k, lap) : undefined;
            if (e !== undefined)
                out.push({ at: at(c), value: value(e, at(c)), ramp: !m.edge || k > 0 });
        }
    }
    out.push({ at: to, value: valueAt(c1 - 1e-6), ramp: true });
    return out;
}
function throughTable(result, e) {
    const t = result.cells.get(e.table);
    if (!t || t.root || !t.units.length)
        return e.value + e.alter;
    const i = Math.min(t.units.length - 1, Math.max(0, Math.round(e.value + e.alter)));
    const a = t.units[i].atom;
    return a.kind === 'note' ? a.value + a.alter : a.kind === 'chord' ? a.notes[0] + a.alters[0] : e.value + e.alter;
}
export function levelFor(m, tone) {
    if (tone === undefined)
        return m;
    const made = tonesOf.get(m) ?? new Map();
    tonesOf.set(m, made);
    const known = made.get(tone);
    if (known)
        return known;
    const mine = (es) => (es.some((e) => e.tone) ? es.filter((e) => !e.tone || e.tone.at === Math.min(tone, e.tone.of - 1)) : es);
    const { sum, ratcheted } = m;
    const one = {
        ...m,
        events: mine(m.events),
        ...(ratcheted ? { ratcheted: (lap, base) => mine(ratcheted(lap, base)) } : {}),
        ...(sum ? { sum: { ...sum, terms: sum.terms.map((t) => ({ ...t, factors: t.factors.map((f) => levelFor(f, tone)) })) } } : {}),
    };
    made.set(tone, one);
    return one;
}
const tonesOf = new WeakMap();
function throughCurve(points, curve, signed) {
    const held = (x) => (Number.isNaN(x) ? x : signed ? along(curve, x) : Math.max(0, along(curve, x)));
    const end = curve.length - 1;
    return points.flatMap((x, i) => {
        const was = points[i - 1];
        const turns = [];
        if (x.ramp && was && end > 0 && x.at > was.at) {
            const [a, b] = [was.value * end, x.value * end];
            for (let k = Math.ceil(Math.max(0, Math.min(a, b))); k <= Math.min(end, Math.max(a, b)); k++)
                if (k !== a && k !== b)
                    turns.push({ at: was.at + ((x.at - was.at) * (k - a)) / (b - a), value: held(k / end), ramp: true });
            turns.sort((p, q) => p.at - q.at);
        }
        return [...turns, { ...x, value: held(x.value) }];
    });
}
export function levelSeries(p, m, from, to, written, signed = false, unset = false) {
    if (m.curve !== undefined) {
        const { curve: table, ...read } = m;
        const curve = curveOf(p.result, table);
        return curve ? throughCurve(levelSeries(p, read, from, to, written, true, unset), curve, signed) : levelSeries(p, read, from, to, written, signed, unset);
    }
    if (m.env)
        return shaped(envelopeAt(p, m.envCell, m.env, from), from, to);
    if (m.sum) {
        const { terms, constant, share } = m.sum;
        const parts = terms.flatMap((t) => [...t.factors, ...t.gates.map((g) => g.series)].map((x) => levelSeries(p, x, from, to, written, true, true)));
        const sum = (xs) => {
            let [v, k, set] = [constant, 0, !terms.length || !unset];
            for (const t of terms) {
                let x = t.weight;
                for (const _ of t.factors)
                    x *= xs[k++];
                for (const g of t.gates)
                    if (!holdsGate(xs[k++] || 0, g.op, g.edge))
                        x = Number.isNaN(x) ? x : 0;
                if (Number.isNaN(x))
                    continue;
                set = true;
                v += x;
            }
            if (!set)
                return NaN;
            return share ? Math.min(1, Math.max(0, v)) : signed ? v : Math.max(0, v);
        };
        return joined(parts, sum, from);
    }
    const val = (e) => {
        const v = throughTable(p.result, e);
        return m.db ? Math.pow(10, v / 20) : signed ? v : Math.max(0, v);
    };
    const none = signed ? -Infinity : -1;
    if (m.events.length === 0)
        return [{ at: from, value: 0 }];
    if (m.section)
        return overSections(p, m, from, to, (x, a, b, still) => levelSeries(p, x, a, b, still || a !== from ? undefined : written, signed, unset));
    if (m.ratcheted && m.clock)
        return levelSeries(p, unrolled(p, m, Math.min(from, written ?? from), to), from, to, written, signed, unset);
    if (m.reads?.size)
        return readingSeries(p, m, from, to, written, val, signed, unset);
    if (!m.clock)
        return [{ at: from, value: val(m.events[0]) }];
    if (m.lin)
        return rampedSeries(p, m, from, to, (e) => val(e)).map((x) => ({ ...x, value: signed ? x.value : Math.max(0, x.value) }));
    const tm = clocking(p.result, p.statics).map(m.clock);
    let c0 = stepIn(p, m, from);
    let c1 = stepIn(p, m, to);
    if (!Number.isFinite(c0))
        c0 = 0;
    if (!Number.isFinite(c1))
        c1 = c0;
    const { byStep, steps, longest } = stepIndex(m.events);
    const levelAt = (c) => {
        const lap = lapOf(c, m.period);
        const local = c - lap * m.period;
        let best = none;
        for (let k = firstFrom(steps, local - longest - EPS); k < byStep.length && steps[k] <= local + EPS; k++) {
            const e = byStep[k];
            if (!(local >= e.step - EPS && local < e.step + e.duration - EPS))
                continue;
            const d = drawnOf(m, e, lap);
            if (d)
                best = Math.max(best, val(d));
        }
        return best === none ? (unset ? NaN : 0) : best;
    };
    const w = written === undefined ? NaN : clocking(p.result, p.statics).written(m.clock).stepAt(Math.max(0, written)) * m.rate - (m.base ?? 0);
    const out = [{ at: from, value: levelAt(Number.isFinite(w) ? w : c0) }];
    const edges = new Set();
    for (let lap = Math.floor(c0 / m.period); lap * m.period < c1; lap++) {
        const base = lap * m.period;
        for (let k = firstFrom(steps, c0 - base - longest - EPS); k < byStep.length && steps[k] + base < c1; k++) {
            const e = byStep[k];
            for (const s of [base + e.step, base + e.step + e.duration])
                if (s > c0 + EPS && s < c1 - EPS)
                    edges.add(s);
        }
    }
    for (const s of [...edges].sort((a, b) => a - b)) {
        const value = levelAt(s + EPS * 10);
        if (!Object.is(value, out[out.length - 1].value))
            out.push({ at: tm.q((s + (m.base ?? 0)) / m.rate), value });
    }
    return out;
}
function readingSeries(p, m, from, to, written, val, signed, unset) {
    const read = new Map([...m.reads].map(([name, s]) => [name, levelSeries(p, s, from, to, written, signed)]));
    const none = signed ? -Infinity : -1;
    const tm = m.clock ? clocking(p.result, p.statics).map(m.clock) : null;
    const stepAt = (t) => (tm ? stepIn(p, m, t) : 0);
    const levelAt = (t) => {
        const c = stepAt(t) + EPS * 10;
        const lap = lapOf(c, m.period);
        const local = c - lap * m.period;
        let best = none;
        let ramp = false;
        for (const e of tm ? m.events : m.events.slice(0, 1)) {
            if (tm && !(local >= e.step - EPS && local < e.step + e.duration - EPS))
                continue;
            const d = drawnOf(m, e, lap);
            if (!d)
                continue;
            const s = d.reads ? read.get(d.reads) : undefined;
            const v = s ? valueThen(s, t) : val(d);
            if (v > best)
                [best, ramp] = [v, !!s && s.some((x) => x.ramp && Math.abs(x.at - t) < EPS)];
        }
        return { value: best === none ? (unset ? NaN : 0) : best, ramp };
    };
    const times = new Set([from]);
    for (const s of read.values())
        for (const x of s)
            if (x.at > from + EPS && x.at < to - EPS)
                times.add(x.at);
    if (tm) {
        const c0 = stepAt(from);
        const c1 = stepAt(to);
        for (let lap = Math.floor(c0 / m.period); lap * m.period < c1; lap++)
            for (const e of m.events)
                for (const s of [lap * m.period + e.step, lap * m.period + e.step + e.duration])
                    if (s > c0 + EPS && s < c1 - EPS)
                        times.add(tm.q((s + (m.base ?? 0)) / m.rate));
    }
    const out = [];
    for (const at of [...times].sort((a, b) => a - b)) {
        const { value, ramp } = levelAt(at);
        const last = out[out.length - 1];
        if (!last || !Object.is(value, last.value) || ramp)
            out.push({ at, value, ...(ramp ? { ramp: true } : {}) });
    }
    return out;
}
export function valueThen(s, time) {
    let i = 0;
    for (let k = 0; k < s.length; k++)
        if (s[k].at <= time + EPS)
            i = k;
    return between(s, i, time);
}
function between(s, i, time) {
    const a = s[i];
    const next = s[i + 1];
    return !next?.ramp || Math.abs(a.at - time) < EPS ? a.value : a.value + ((next.value - a.value) * (time - a.at)) / Math.max(EPS, next.at - a.at);
}
export const product = (xs) => xs.reduce((a, x) => a * x, 1);
export const total = (xs) => xs.reduce((a, x) => a + x, 0);
export function joined(parts, combine, from) {
    if (!parts.length)
        return [{ at: from, value: combine([], from) }];
    const times = [...new Set(parts.flatMap((s) => s.map((x) => x.at)))].sort((a, b) => a - b);
    const last = parts.map(() => 0);
    const out = [];
    for (const at of times) {
        let ramp = false;
        const before = [];
        const now = parts.map((s, k) => {
            let i = last[k];
            let to;
            while (i + 1 < s.length && s[i + 1].at <= at + EPS) {
                i++;
                if (s[i].ramp && Math.abs(s[i].at - at) < EPS)
                    to = s[i];
            }
            const value = between(s, i, at);
            const under = !!s[i + 1]?.ramp && Math.abs(s[i].at - at) >= EPS;
            if (to || under)
                ramp = true;
            before.push(to ? to.value : under ? value : s[last[k]].value);
            last[k] = i;
            return value;
        });
        const value = combine(now, at);
        if (ramp && out.length) {
            const to = combine(before, at);
            out.push({ at, value: to, ramp });
            if (Object.is(to, value))
                continue;
        }
        out.push({ at, value });
    }
    return out;
}
