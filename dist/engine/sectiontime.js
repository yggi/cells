import { clocking, EPS, keptWithClocks, strikeRatio, turnLap } from "./clocking.js";
import { flatten, stepsOf } from "./flatten.js";
import { cellId } from "./ids.js";
import { selectsOf } from "./compiler/sections.js";
import { mod } from "../theory/modes.js";
export function restartOf(result, select) {
    let restart = false;
    for (const x of select) {
        const word = result.cells.get(x.part)?.params.restart ?? result.cells.get(x.cell)?.params.restart;
        if (word === 'resume' || word === 'free')
            return word;
        if (word === 'restart' || !x.performer)
            restart = true;
    }
    return restart ? 'restart' : 'free';
}
export function windowsOf(p, sel, from, to) {
    const m = sel.series;
    if (!m.clock || m.events.length === 0)
        return [];
    const tm = clocking(p.result, p.statics).map(m.clock);
    let c0 = tm.stepAt(Math.max(0, from)) * m.rate;
    let c1 = tm.stepAt(Math.max(0, to)) * m.rate;
    if (!Number.isFinite(c0))
        c0 = 0;
    if (!Number.isFinite(c1))
        c1 = c0;
    const out = [];
    for (let lap = Math.floor(c0 / m.period) - 1; lap * m.period < c1; lap++)
        for (const e of m.events) {
            if (mod(Math.round(e.value + e.alter), sel.entries) !== sel.entry)
                continue;
            const s0 = lap * m.period + e.step;
            const s1 = s0 + e.duration;
            if (s1 <= c0 + EPS || s0 >= c1 - EPS)
                continue;
            out.push({ a: tm.q(s0 / m.rate), b: tm.q(s1 / m.rate) });
        }
    return out.sort((x, y) => x.a - y.a);
}
export function windowsOn(p, sel, from, to) {
    const ws = joinedUp(windowsOf(p, sel, from, to));
    const last = ws.at(-1);
    const m = sel.series;
    if (!last || last.b < to || !m.clock)
        return ws;
    const tm = clocking(p.result, p.statics).map(m.clock);
    const on = m.events.filter((e) => mod(Math.round(e.value + e.alter), sel.entries) === sel.entry);
    const start = tm.stepAt(last.b) * m.rate;
    if (!Number.isFinite(start))
        return ws;
    let c = start;
    while (c < start + m.period - EPS) {
        const into = (e) => mod(c - e.step + EPS, m.period) - EPS;
        const next = on.find((e) => into(e) < e.duration - EPS);
        if (!next)
            return c > start ? [...ws.slice(0, -1), { a: last.a, b: tm.q(c / m.rate) }] : ws;
        c += next.duration - into(next);
    }
    return [...ws.slice(0, -1), { a: last.a, b: Infinity }];
}
export function comeRound(events, period, lap) {
    if (Math.abs(period - lap) < EPS)
        return { period, events: [...events] };
    const out = [];
    for (let k = 0; k * period < lap - EPS; k++)
        for (const e of events) {
            const step = e.step + k * period;
            if (step >= lap - EPS)
                continue;
            out.push({ ...e, step, duration: Math.min(e.duration, lap - step) });
        }
    return { period: lap, events: out };
}
export function strikeRound(events, period, strikes, lap) {
    if (!strikes.length || !(lap > EPS) || !(period > EPS))
        return { period, events: [...events] };
    const out = [];
    strikes.forEach((from, i) => {
        const to = i + 1 < strikes.length ? strikes[i + 1] : strikes[0] + lap;
        for (let k = 0; from + k * period < to - EPS; k++)
            for (const e of events) {
                const at = from + e.step + k * period;
                if (at >= to - EPS)
                    continue;
                out.push({ ...e, step: at >= lap - EPS ? at - lap : at, duration: Math.min(e.duration, to - at) });
            }
    });
    return { period: lap, events: out.sort((a, b) => a.step - b.step) };
}
function strikesOf(result, statics, name, line, muted) {
    const c = result.cells.get(name);
    const ratio = c ? strikeRatio(result.clocks, line, c) : null;
    if (!c || ratio === null)
        return null;
    const own = flatten(result, name, statics, null, (n) => muted.has(cellId(n)));
    const p = Math.max(1, stepsOf(result, name, null));
    const its = turnLap(result, c).per;
    const laid = its ? comeRound(own, p, its) : { period: p, events: own };
    const at = [...new Set(laid.events.map((e) => Math.round(e.step * ratio * 1e9) / 1e9))].sort((a, b) => a - b);
    return { at, lap: laid.period * ratio };
}
export function laidRound(result, statics, m, events, period, muted = new Set()) {
    const lap = m.restartOn ? null : turnLap(result, m).per;
    const struck = m.restartOn ? strikesOf(result, statics, m.restartOn, m, muted) : null;
    return struck ? strikeRound(events, period, struck.at, struck.lap) : lap ? comeRound(events, period, lap) : { period, events };
}
const switchedOf = new WeakMap();
function switchedBy(result, name) {
    if (!result.sections?.size)
        return null;
    let known = switchedOf.get(result);
    if (!known)
        switchedOf.set(result, (known = new Map()));
    let s = known.get(name);
    if (s === undefined) {
        const select = selectsOf(name, result.cells, result.sections)?.select ?? [];
        const policy = select.length ? restartOf(result, select) : 'free';
        known.set(name, (s = policy === 'free' ? null : { select, restarts: policy === 'restart' }));
    }
    return s;
}
export const inSection = (result, name) => switchedBy(result, name) !== null;
const AHEAD = 64;
const STILL = 1e-6;
function windowsTo(result, statics, cell, { select, restarts }, to) {
    return keptWithClocks(result, statics, `${select.map((x) => `${x.cell}:${x.entry}`).join(' ')}|${restarts}|${cell.clock}`, (had) => {
        if (had && had.until > to)
            return had;
        const until = Math.max(AHEAD, 2 * to);
        const each = select.map((x) => {
            const m = result.cells.get(x.cell);
            const laid = laidRound(result, statics, m, flatten(result, x.cell, statics, null), Math.max(1, stepsOf(result, x.cell, null)));
            const entries = result.cells.get(m.over).units.length;
            return windowsOf({ result, statics }, { series: { clock: m.clock, rate: m.rate, ...laid }, entry: x.entry, entries }, 0, until);
        });
        const on = both(each);
        const tm = clocking(result, statics).map(cell.clock);
        let held = 0;
        const windows = (restarts ? on : joinedUp(on)).map(({ a, b }) => {
            const [from, upto] = [tm.stepAt(a), tm.stepAt(b)];
            const base = restarts ? from : from - held;
            held += upto - from;
            return { a, b, base };
        });
        return { until, windows };
    }).windows;
}
export const both = (lists) => lists
    .slice(1)
    .reduce((ws, other) => ws.flatMap((w) => other.flatMap((x) => (Math.max(w.a, x.a) < Math.min(w.b, x.b) ? [{ a: Math.max(w.a, x.a), b: Math.min(w.b, x.b) }] : []))), [...(lists[0] ?? [])]);
export const joinedUp = (ws) => ws.reduce((all, w) => {
    const last = all[all.length - 1];
    if (last && Math.abs(w.a - last.b) < EPS)
        all[all.length - 1] = { a: last.a, b: w.b };
    else
        all.push({ a: w.a, b: w.b });
    return all;
}, []);
export function sectionTime(result, statics, name, seconds) {
    const s = switchedBy(result, name);
    const cell = s && result.cells.get(name);
    if (!s || !cell?.clock || !Number.isFinite(seconds))
        return null;
    const ws = windowsTo(result, statics, cell, s, seconds);
    if (!ws.length)
        return null;
    let lo = 0;
    let hi = ws.length;
    while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (ws[mid].a <= seconds + EPS)
            lo = mid + 1;
        else
            hi = mid;
    }
    const w = ws[lo - 1];
    if (!w)
        return { base: ws[0].base, at: ws[0].a, on: false, until: ws[0].a, since: -Infinity };
    const since = s.restarts ? w.a : -Infinity;
    const next = ws[lo]?.a ?? Infinity;
    if (seconds < w.b - EPS)
        return { base: w.base, at: seconds, on: true, until: Math.min(w.b, next), since };
    return { base: w.base, at: Math.max(w.a, w.b - STILL), on: false, until: next, since };
}
