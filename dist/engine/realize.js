import { anchorSteps, pluginIn, textOf, unitOf } from "./fills.js";
import { parse } from "./parser/index.js";
import { compile } from "./compiler/index.js";
import { adsrOf, balance, codeShifts, CV_LAPS, DEFAULT_ENV } from "./program.js";
import { tableChain } from "./helix.js";
import { clocking, EPS, heldFrom, playedCells, readAmountsBy, strikeRatio, tapeMotion, turnLap, varispeedOf } from "./clocking.js";
import { ExpansionLimit, flatten, stepsOf } from "./flatten.js";
import { cellId } from "./ids.js";
import { refsOf, stepsPerSecond } from "./readers.js";
import { LIVE_KNOBS, VOICE_PARAMS } from "./attributes.js";
import { drawSeedOf } from "./drawkey.js";
import { leadTones } from "./lead.js";
import { chordsOn, chordSizeAt, heldAt, soundingAt, knobNumber, levelSeries, lockedPitch, modulation, paramAt, paramTracks, pitchOf, valueThen, } from "./series.js";
import { warpOf } from "./physics.js";
import { tapShare } from "./meter.js";
import { mod } from "../theory/modes.js";
import { SILENT } from "./silence.js";
import { MAX_REPS } from "./parser/scanner.js";
export { SILENT } from "./silence.js";
const heardLevel = (levels) => levels.some((l) => l.level >= SILENT);
export const HELD = 600;
const NO_SERIES = { sign: 1, lin: false, db: false, clock: null, rate: 0, period: 1, events: [] };
function movingChance(c, read) {
    for (const name of c.from) {
        const v = read?.(name);
        if (v !== null && v !== undefined && Number.isFinite(v))
            return Math.min(1, Math.max(0, v));
    }
    return c.otherwise;
}
function ratchetCount(v) {
    return v === null || !Number.isFinite(v) ? 1 : Math.min(MAX_REPS, Math.max(1, Math.round(v)));
}
function ratcheted(e, s, at, read) {
    const [r, ...inner] = e.ratchets ?? [];
    if (!r)
        return [{ s, e }];
    const frame = e.duration / r.share;
    const start = s - r.offset * frame;
    const n = ratchetCount(read(r.cell, at(start, frame)));
    const out = [];
    for (let j = 0; j < n; j++) {
        const moved = start + ((j + r.offset) * frame) / n - s;
        const { ratchets: _all, ...rest } = e;
        const copy = { ...rest, step: e.step + moved, duration: e.duration / n, ...(inner.length ? { ratchets: inner } : {}) };
        out.push(...ratcheted(copy, s + moved, at, read));
    }
    return out;
}
export function struckAnew(p, cells, at) {
    const struck = new Map(p.struck ?? []);
    for (const c of cells)
        struck.set(c, at);
    return { ...p, struck };
}
export function endOf(result, statics, o) {
    const clk = clocking(result, statics);
    const seen = new Set();
    const ends = [];
    const visit = (name) => {
        for (let guard = 0; name && !seen.has(name) && guard < 32; guard++) {
            seen.add(name);
            const c = result.cells.get(name);
            if (!c)
                return;
            if (c.laps && c.clock)
                ends.push(clk.map(c.clock).q((c.laps * Math.max(1, stepsOf(result, name, null))) / c.rate));
            if (c.clock && c.clock !== name)
                visit(c.clock);
            name = c.step?.driver;
        }
    };
    visit(o.cell);
    for (const x of o.select)
        visit(x.cell);
    visit(o.endsWith);
    return ends.length ? Math.min(...ends) : Infinity;
}
export function droneEnd(result, statics) {
    const ends = result.outputs.filter((o) => !o.drone).map((o) => endOf(result, statics, o));
    return ends.length ? Math.max(...ends) : Infinity;
}
export function chanceOf(text) {
    let h1 = 0xdeadbeef;
    let h2 = 0x41c6ce57;
    for (let i = 0; i < text.length; i++) {
        const ch = text.charCodeAt(i);
        h1 = Math.imul(h1 ^ ch, 2654435761);
        h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return ((h2 >>> 0) * 2 ** 21 + (h1 >>> 11)) / 2 ** 53;
}
function thrown(result, t, e, lap, read) {
    return thrownIn(result, t.output.cell, e, lap, read);
}
function thrownIn(result, cell, e, lap, read) {
    const d = drawnIn(result, cell, e, lap, read);
    const span = result.cells.get(cell)?.helix;
    if (!d || !span)
        return d;
    const c = result.cells.get(cell);
    const braid = Math.max(1, stepsOf(result, cell, null));
    const k = turnLap(result, c).per ? Math.floor((e.step + EPS) / braid) : lap;
    return k ? { ...d, value: d.value + span * k } : d;
}
function drawnIn(result, cell, e, lap, read) {
    if (e.laps && mod(lap, e.laps.of) !== e.laps.is)
        return null;
    if (e.chance === undefined && !e.options && !e.chosen)
        return e;
    const seed = drawSeedOf(result)(cell);
    for (const c of e.chosen ?? [])
        if (Math.floor(chanceOf(`${seed}|${lap + c.lap}|${c.at.toFixed(6)}|${c.id.replace(/^[^:/]*:/, '')}|picks`) * c.of) !== c.is)
            return null;
    if (e.chance === undefined && !e.options)
        return e;
    const key = `${seed}|${lap}|${e.step.toFixed(6)}`;
    const odds = e.chanceReads ? [...(e.chance ? [e.chance] : []), ...e.chanceReads.map((c) => movingChance(c, read))] : null;
    const chance = !odds ? e.chance : odds.length === 1 ? odds[0] : 1 - odds.reduce((keep, c) => keep * (1 - c), 1);
    if (chance !== undefined && chanceOf(`${key}|sounds`) >= 1 - chance)
        return null;
    if (!e.options)
        return e;
    const o = e.options[Math.floor(chanceOf(`${key}|picks`) * e.options.length)];
    return { ...e, value: o.value, alter: o.alter };
}
function restartOf(result, select) {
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
export function picksNow(result, statics, name, seconds) {
    const c = result.cells.get(name);
    const entries = result.cells.get(c?.over ?? '')?.units.length ?? 0;
    if (!c?.clock || entries === 0)
        return new Set();
    const period = Math.max(1, stepsOf(result, name, null));
    const local = mod(clocking(result, statics).map(c.clock).stepAt(seconds) * c.rate, period);
    const out = new Set();
    for (const e of flatten(result, name, statics, null))
        if (local >= e.step - EPS && local < e.step + e.duration - EPS)
            out.add(mod(Math.round(e.value + e.alter), entries));
    return out;
}
function windowsOf(p, sel, from, to) {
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
export const chainMuted = (result, table, muted) => tableChain(result, table).some((c) => muted.has(cellId(c)));
const driverMuted = (result, name, muted) => {
    let c = result.cells.get(name);
    for (let guard = 0; c?.step && guard < 32; guard++) {
        if (muted.has(cellId(c.step.driver)))
            return true;
        c = result.cells.get(c.step.driver);
    }
    return false;
};
function voiceGain(result, voice) {
    const c = result.cells.get(voice);
    const l = c?.voice ? c.params.gain : undefined;
    return typeof l === 'number' && Number.isFinite(l) ? l : 1;
}
function movingPan(p, voices, at) {
    let [l, r] = [1, 1];
    for (const v of voices) {
        const prm = p.voiceParams.get(v)?.pan;
        if (!prm)
            continue;
        const share = paramAt(p, prm, at, true);
        if (Number.isNaN(share))
            continue;
        const [a, b] = balance(share);
        [l, r] = [l * a, r * b];
    }
    return [l, r];
}
export function liveGains(o, muted) {
    if (o.silent)
        return o.via.some((m) => muted.has(cellId(m)) && !o.midi?.some((d) => d.card === m)) ? [0, 0] : [o.gains[0], o.gains[1]];
    return partsGains(o.parts, muted);
}
export function heardGains(o, muted) {
    const g = liveGains(o, muted);
    if (o.silent || audible(g))
        return g;
    const gain = liveMidi(o, muted).reduce((m, d) => (Math.abs(d.gain) > Math.abs(m) ? d.gain : m), 0);
    return [gain, gain];
}
export function returnGains(x, muted) {
    return x.through.some((t) => muted.has(cellId(t))) ? [0, 0] : partsGains(x.parts, muted);
}
function partsGains(parts, muted) {
    const g = [0, 0];
    for (const p of parts)
        if (!muted.has(cellId(p.mix)) && !muted.has(cellId(p.sink))) {
            g[0] += p.gains[0];
            g[1] += p.gains[1];
        }
    return g;
}
const audible = (g) => g[0] !== 0 || g[1] !== 0;
export function outputSounds(result, o, muted) {
    if (!outputOn(result, o, muted))
        return false;
    return audible(heardGains(o, muted)) || outputRead(o, muted);
}
const outputRead = (o, muted) => !!o.mixes?.some((m) => m.read && audible(m.gains) && !muted.has(cellId(m.mix)));
export function outputPlays(result, o, muted) {
    if (!outputOn(result, o, muted))
        return false;
    const g = liveGains(o, muted);
    return audible(g) || outputRead(o, muted) || outputSent(o, muted);
}
function liveMidi(o, muted) {
    return (o.midi ?? []).filter((m) => !muted.has(cellId(m.card)) && !(m.mix && muted.has(cellId(m.mix))));
}
const outputSent = (o, muted) => liveMidi(o, muted).length > 0;
function outputOn(result, o, muted) {
    if (muted.has(cellId(o.voice)) || muted.has(cellId(o.cell)))
        return false;
    if (o.drone)
        return !o.through.some((t) => muted.has(cellId(t))) && !(o.envelopeCell && muted.has(cellId(o.envelopeCell)));
    const c = result.cells.get(o.cell);
    if (!c?.clock || chainMuted(result, c.clock, muted) || driverMuted(result, o.cell, muted))
        return false;
    if (o.through.some((t) => muted.has(cellId(t))) || (o.envelopeCell && muted.has(cellId(o.envelopeCell))))
        return false;
    if (o.select.some((x) => muted.has(cellId(x.cell)) || muted.has(cellId(x.part)) || muted.has(cellId(result.cells.get(x.cell).over))))
        return false;
    if (o.select.some((x) => [...result.cells.get(x.cell).children.keys()].some((c) => muted.has(cellId(c)))))
        return false;
    return true;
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
export function plan(result, statics, muted = new Set()) {
    if (!result.ok)
        return { result, statics, muted, tracks: [], drones: [], played: new Set(), voiceParams: new Map(), envParams: new Map(), end: Infinity, seriesOf: () => NO_SERIES };
    const tracks = [];
    const drones = [];
    const voiceParams = new Map();
    const strikesOf = (name, line) => {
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
    };
    const series = (cell, pick, shift, sign, climbs = true) => {
        const m = result.cells.get(cell);
        if (m.sum)
            return {
                sign,
                lin: false,
                db: false,
                clock: null,
                rate: 0,
                period: 1,
                events: [],
                sum: {
                    terms: m.sum.terms.map((t) => ({
                        series: series(t.cell, null, t.shift, 1, false),
                        weight: t.weight,
                        ...(t.gates ? { gates: t.gates.map((g) => ({ series: series(g.cell, null, g.shift, 1, false), op: g.op, edge: g.edge })) } : {}),
                        ...(t.one ? { one: true } : {}),
                    })),
                    constant: m.sum.constant,
                },
            };
        const events = muted.has(cellId(cell))
            ? []
            : flatten(result, cell, statics, pick, (n) => muted.has(cellId(n)), shift, undefined, climbs).filter((e) => !chainMuted(result, e.table, muted));
        const readAt = (e, lap) => {
            if (!e.chanceReads || !m.clock)
                return undefined;
            const at = clocking(result, statics)
                .map(m.clock)
                .q((lap * laid.period + e.step) / (m.rate || 1));
            return (name) => amountAt(name, at);
        };
        const drawn = m.helix || events.some((e) => e.laps || e.chance !== undefined || e.options || e.chosen)
            ? (e, lap) => thrownIn(result, cell, e, lap, readAt(e, lap))
            : undefined;
        const db = m.map?.kind === 'db';
        const period = Math.max(1, stepsOf(result, cell, pick));
        const readNames = [...new Set(events.flatMap((e) => (e.reads ? [e.reads] : [])))];
        const lap = m.restartOn ? null : turnLap(result, m).per;
        const struck = m.restartOn ? strikesOf(m.restartOn, m) : null;
        const laid = struck ? strikeRound(events, period, struck.at, struck.lap) : lap ? comeRound(events, period, lap) : { period, events };
        return {
            sign,
            lin: m.map?.kind === 'lin',
            ...(m.rampEdge && m.map?.kind === 'lin' ? { edge: true } : {}),
            db,
            clock: m.clock,
            rate: m.rate,
            ...laid,
            ...(drawn ? { drawn } : {}),
            ...(readNames.length ? { reads: new Map(readNames.map((n) => [n, series(n, null, 0, 1)])) } : {}),
        };
    };
    const deep = (m, depth) => (depth ? { ...m, depth } : m);
    const amountSeries = new Map();
    const amountAt = (name, at) => {
        if (!result.cells.has(name))
            return null;
        let m = amountSeries.get(name);
        if (!m)
            amountSeries.set(name, (m = series(name, null, 0, 1)));
        const e = soundingAt({ result, statics }, m, at);
        return e ? e.value + e.alter : null;
    };
    const capped = (m, cell) => {
        const laps = (stepsPerSecond(result, cell) ?? 0) / m.period;
        return laps > CV_LAPS ? { ...m, rate: (m.rate * CV_LAPS) / laps } : m;
    };
    const envParams = new Map();
    for (const c of result.cells.values()) {
        if (c.map?.kind !== 'adsr' || !Object.keys(c.paramCells).length)
            continue;
        try {
            envParams.set(c.name, Object.fromEntries(Object.entries(c.paramCells).map(([k, pc]) => [k, { range: pc.range, series: pc.factors.map((f) => series(f, null, 0, 1)), env: null }])));
        }
        catch (e) {
            if (!(e instanceof ExpansionLimit))
                throw e;
        }
    }
    const readParams = (voices) => {
        for (const voice of voices) {
            if (voiceParams.has(voice))
                continue;
            const vc = result.cells.get(voice);
            const out = {};
            for (const [key, pc] of Object.entries(vc?.paramCells ?? {})) {
                const envCell = pc.factors.find((f) => result.cells.get(f)?.map?.kind === 'adsr');
                const factors = pc.factors.filter((f) => f !== envCell);
                const turnable = !!pc.range && LIVE_KNOBS.has(key);
                const zero = turnable ? factors.flatMap((f, i) => (knobNumber(result, f) === 0 ? [i] : [])) : [];
                out[key] = {
                    range: pc.range,
                    series: factors.map((f) => capped(series(f, null, 0, 1), f)),
                    env: envCell ? adsrOf(result.cells.get(envCell)) : null,
                    ...(zero.length ? { zero } : {}),
                };
            }
            voiceParams.set(voice, out);
        }
    };
    for (const r of result.rings)
        readParams([r.cell, ...r.through]);
    for (const o of result.outputs) {
        if (!outputPlays(result, o, muted))
            continue;
        const c = result.cells.get(o.cell);
        try {
            readParams([...(o.kit ? refsOf(result.cells.get(o.voice)) : [o.voice]), ...o.through]);
            if (o.drone) {
                drones.push({
                    output: o,
                    mods: o.mods.map((t) => deep(series(t.cell, t.pick, t.shift, t.sign), t.depth)).filter((m) => m.events.length > 0),
                    levels: o.levels.map((t) => series(t.cell, t.pick, t.shift, t.sign)),
                });
                continue;
            }
            const main = series(o.cell, o.pick, o.shift, o.sign);
            const mods = o.mods
                .filter((t) => !t.picks)
                .map((t) => deep(series(t.cell, t.pick, t.shift, t.sign), t.depth))
                .filter((m) => m.events.length > 0);
            const picks = o.mods.find((t) => t.picks);
            const picker = picks ? series(picks.cell, picks.pick, picks.shift, 1) : undefined;
            const levels = o.levels.map((t) => series(t.cell, t.pick, t.shift, t.sign));
            const selects = o.select.map((x) => ({
                series: series(x.cell, null, 0, 1),
                entry: x.entry,
                entries: result.cells.get(result.cells.get(x.cell).over).units.length,
            }));
            const lc = c.paramCells.legato;
            const tapped = c.step?.tap ? result.cells.get(c.step.driver)?.meter : null;
            const ratio = c.step?.chain.reduce((r, x) => (x.op === '×' ? r * x.n : r / x.n), 1) ?? 1;
            const own = tapped ? tapShare(tapped, c.step.tap, ratio) : 1;
            const share = lc ? { range: lc.range, series: lc.factors.map((f) => series(f, null, 0, 1)), own } : typeof c.params.legato === 'number' ? c.params.legato : own;
            const pc = o.cell !== o.voice ? c.paramCells.pan : undefined;
            const place = pc ? { range: pc.range, series: pc.factors.map((f) => series(f, null, 0, 1)) } : o.cell !== o.voice && typeof c.params.pan === 'number' ? c.params.pan : null;
            if (main.events.length)
                tracks.push({ ...main, output: o, clock: c.clock, mods, ...(picker ? { picker } : {}), levels, selects, end: endOf(result, statics, o), share, place });
        }
        catch (e) {
            if (!(e instanceof ExpansionLimit))
                throw e;
        }
    }
    const ends = tracks.map((t) => t.end);
    let stops = -Infinity;
    for (const c of result.clocks.values()) {
        const at = warpOf(result, c.cell)?.stopsAt();
        if (at != null)
            stops = Math.max(stops, at);
    }
    const lapsEnd = ends.length ? Math.max(...ends) : Infinity;
    const out = {
        result,
        statics,
        muted,
        tracks,
        drones,
        played: playedCells(result),
        voiceParams,
        envParams,
        end: Math.min(lapsEnd, stops > -Infinity ? stops : Infinity),
        seriesOf: (cell, pick = null, shift = 0) => (result.cells.has(cell) ? series(cell, pick, shift, 1) : NO_SERIES),
        amountAt,
    };
    const amounts = { swing: new Map(), depth: new Map(), tempo: new Map() };
    const tempoCells = new Set([...result.cells.values()].flatMap((c) => (c.meter && c.step && !c.step.cycle ? [c.step.driver] : [])));
    for (const c of result.cells.values()) {
        const moving = [
            ['swing', c.meter ? c.swingMoves : undefined],
            ['depth', c.bend?.depth],
            ['tempo', c.meter || !tempoCells.has(c.name) ? c.tempoMoves : undefined],
        ];
        for (const [amount, mv] of moving) {
            if (!mv)
                continue;
            try {
                amounts[amount].set(c.name, { range: mv.range, series: mv.factors.map((f) => series(f, null, 0, 1)), env: null });
            }
            catch (e) {
                if (!(e instanceof ExpansionLimit))
                    throw e;
            }
        }
    }
    if (amounts.swing.size || amounts.depth.size || amounts.tempo.size) {
        readAmountsBy(result, statics, (meter, amount, t) => {
            const prm = amounts[amount].get(meter);
            return prm ? paramAt(out, prm, t) : NaN;
        });
        for (let k = 0; k < tracks.length; k++)
            tracks[k] = { ...tracks[k], end: endOf(result, statics, tracks[k].output) };
        const lapsAgain = tracks.length && ends.length ? Math.max(...tracks.map((t) => t.end)) : Infinity;
        out.end = Math.min(lapsAgain, stops > -Infinity ? stops : Infinity);
    }
    return out;
}
export function swingOfBar(p, meter, bar) {
    return (clocking(p.result, p.statics)
        .swingOf(meter, bar)
        ?.map((l) => ({ level: l.level, share: l.share })) ?? null);
}
function envelopeAt(p, cell, env, at) {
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
function memberEnvelope(result, voice) {
    const name = result.cells.get(voice)?.env;
    const cell = name ? result.cells.get(name) : undefined;
    return cell?.map?.kind === 'adsr' ? adsrOf(cell) : null;
}
export function voiceFor(result, o, value) {
    if (!o.kit)
        return { voice: o.voice, freq: result.cells.get(o.voice).freq };
    const kit = result.cells.get(o.voice);
    const u = kit.units[mod(Math.round(value), kit.units.length)];
    if (u?.atom.kind !== 'ref')
        return null;
    return { voice: u.atom.name, freq: result.cells.get(u.atom.name).freq };
}
export function kitPickAt(p, o, at) {
    const t = p.tracks.find((x) => x.output === o);
    const e = t?.picker && heldAt(p, t.picker, at);
    return (e && voiceFor(p.result, o, e.value)?.voice) ?? null;
}
function lawOffset(result, clock, law) {
    return anchorSteps(law, clock ? result.cells.get(clock)?.params.anchor : undefined);
}
const STREAMS = new WeakMap();
const CODE_IDS = new WeakMap();
const codeId = (law) => {
    if (!CODE_IDS.has(law))
        CODE_IDS.set(law, CODE_IDS_NEXT.n++);
    return CODE_IDS.get(law);
};
const CODE_IDS_NEXT = { n: 0 };
function streamOf(result, o) {
    if (STREAMS.has(o))
        return STREAMS.get(o);
    const found = (() => {
        const f = result.cells.get(o.cell)?.fill;
        const law = f?.fragment ? pluginIn(result, f.fragment) : undefined;
        const codes = result.codes;
        if (!f || !law || !codes || law.fills[f.name ?? '']?.lap === undefined)
            return null;
        const levels = o.levels.map((t) => t.cell).filter((n) => result.cells.get(n)?.fill?.fragment === f.fragment);
        const MARKER = /(^|\s)fill\([^)]*\).*$/;
        const reads = (n) => [...(codes.get(n) ?? '').replace(MARKER, '').matchAll(/&([A-Za-z_][A-Za-z0-9_]*)/g)].map((m) => m[1]).filter((r) => r !== n && codes.has(r));
        const names = [];
        for (const queue = [o.cell, ...levels]; queue.length;) {
            const n = queue.shift();
            if (names.includes(n))
                continue;
            names.push(n);
            queue.push(...reads(n));
        }
        const cells = names.map((name) => ({ name, code: codes.get(name), fill: result.cells.get(name)?.fill?.name ?? null }));
        return { law, clock: f.clock, head: o.cell, levels, cells, key: `${law.fragment}#${codeId(law)}\n${cells.map((c) => c.code).join('\n')}` };
    })();
    STREAMS.set(o, found);
    return found;
}
const LAPS = new Map();
const LAPS_KEPT = 96;
function lawLap(st, lap) {
    const unit = unitOf(st.law);
    const laps = Math.round(st.law.cycle / unit);
    const k = ((lap % laps) + laps) % laps;
    const key = `${st.key}\n${k}`;
    const kept = LAPS.get(key);
    if (kept)
        return kept;
    let late = false;
    const lines = st.cells.map(({ code, fill }) => {
        const lapOf = fill === null ? undefined : st.law.fills[fill]?.lap;
        if (fill === null)
            return code;
        const given = st.law.fill(fill, lapOf ? Math.floor((k * unit) / lapOf) : 0, {});
        if (typeof given !== 'string' && given.late)
            late = true;
        const answer = textOf(given);
        const timed = code.replace(/(^|\s)step=\S+/, '$1step=1');
        return timed.replace(/(^|\s)fill\([^)]*\).*$/, `$1${answer}`);
    });
    if (late)
        return [];
    const product = [st.head, ...st.levels, 'lapVoice'].map((n) => `&${n}`).join(' * ');
    const text = `${lines.join('\n')}\n&lapVoice s=sine loop=C4\n&lapOut map=sample [${product}]`;
    const result = compile(parse(text), DEFAULT_ENV);
    if (!result.ok)
        throw new Error(`${st.law.fragment}, lap ${k}: ${result.diagnostics.map((d) => d.message).join('; ')}`);
    const shifts = codeShifts(result);
    const base = result.cells.get('lapVoice').freq;
    const notes = eventsBetween(plan(result, shifts), 0, unit)
        .map((e) => ({ step: e.at, dur: e.dur, ratio: e.freq / base, level: e.levels[0]?.level ?? 0, gains: e.gains }))
        .sort((a, b) => a.step - b.step || a.ratio - b.ratio);
    if (LAPS.size >= LAPS_KEPT)
        LAPS.delete(LAPS.keys().next().value);
    LAPS.set(key, notes);
    return notes;
}
function lawNotes(st, from, to) {
    const unit = unitOf(st.law);
    const out = [];
    for (let lap = Math.floor(from / unit); lap * unit < to; lap++)
        for (const n of lawLap(st, lap)) {
            const step = lap * unit + n.step;
            if (step >= from && step < to)
                out.push({ ...n, step });
        }
    return out;
}
const RUN = 256;
export function eventsBetween(p, from, to, outputs = false, held = {}) {
    const lawful = (t) => streamOf(p.result, t.output) !== null;
    const plain = p.tracks.filter((t) => !t.output.tape && !lawful(t));
    const taped = p.tracks.filter((t) => t.output.tape);
    const out = plainEvents({ ...p, tracks: plain }, from, to, outputs);
    if (p.drones.length) {
        out.push(...droneEvents(p, from, to, outputs, held));
        out.sort((a, b) => a.at - b.at);
    }
    for (const o of p.result.outputs) {
        const st = streamOf(p.result, o);
        if (!st)
            continue;
        const law = st.law;
        const g = heardGains(o, p.muted);
        const midi = o.midi ? liveMidi(o, p.muted) : [];
        const heard = audible(g);
        if (!heard && !midi.length)
            continue;
        const base = p.result.cells.get(o.voice)?.freq || 261.63;
        const off = lawOffset(p.result, st.clock, law);
        const sps = law.stepSeconds;
        for (const n of lawNotes(st, Math.ceil(from / sps - 1e-9) + off, Math.ceil(to / sps - 1e-9) + off)) {
            const at = (n.step - off) * sps;
            out.push({
                at,
                dur: n.dur * sps,
                voice: o.voice,
                freq: base * n.ratio,
                bends: [],
                gains: [g[0] * n.gains[0] * voiceGain(p.result, o.voice), g[1] * n.gains[1] * voiceGain(p.result, o.voice)],
                levels: [{ at, level: n.level }],
                ...(heard ? {} : { unheard: true }),
                ...(midi.length ? { midi } : {}),
                ...(outputs ? { output: o.id, own: [n.gains[0] * voiceGain(p.result, o.voice), n.gains[1] * voiceGain(p.result, o.voice)] } : {}),
            });
        }
    }
    if (!taped.length)
        return out;
    const clk = clocking(p.result, p.statics);
    for (const t of taped) {
        const tp = t.output.tape;
        const tc = p.result.cells.get(tp.tape);
        const { pos, real, speed, moving: m } = tapeMotion(p.result, clk, tp.tape);
        const vari = typeof tc?.params.varispeed === 'number' ? tc.params.varispeed : 0;
        const keep = 1 - tp.erase;
        const passes = tp.length > 0 ? Math.min(40, keep > 0 ? Math.ceil(Math.log(0.02) / Math.log(keep)) : 1) : 1;
        const source = { ...t, output: { ...t.output, tape: undefined } };
        for (let k = 0; k < passes; k++) {
            const shift = tp.at + k * tp.length;
            const g = Math.pow(keep, k);
            const s0 = real(pos(from) - shift);
            const s1 = real(pos(to) - shift);
            if (!(s1 > 0) || !Number.isFinite(s1))
                continue;
            const through = (x) => real(pos(x) + shift);
            for (const e of plainEvents({ ...p, tracks: [source] }, Math.max(0, s0), s1, outputs)) {
                const at = through(e.at);
                if (!(at >= from && at < to) || !Number.isFinite(at))
                    continue;
                const end = through(e.at + e.dur);
                if (m && speed(e.at) < 0.05)
                    continue;
                const ratio = vari ? Math.min(4, Math.max(0.25, Math.pow(speed(at) / speed(e.at), vari))) : 1;
                out.push({
                    ...e,
                    at,
                    dur: Math.max(0.01, (Number.isFinite(end) ? end : at + e.dur) - at),
                    freq: e.freq * ratio,
                    bends: e.bends.map((b) => ({ ...b, at: through(b.at) })),
                    levels: e.levels.map((l) => ({ ...l, at: through(l.at) })),
                    gains: [e.gains[0] * g, e.gains[1] * g],
                    ...retimedParams(e, through),
                });
            }
        }
    }
    return out.sort((a, b) => a.at - b.at);
}
export const retimedParams = (e, at) => ({
    ...(e.params ? { params: retimed(e.params, at) } : {}),
    ...(e.through ? { through: e.through.map((x) => (x.params ? { ...x, params: retimed(x.params, at) } : x)) } : {}),
});
const retimed = (params, at) => Object.fromEntries(Object.entries(params).map(([key, tr]) => [key, tr.kind === 'points' ? { ...tr, points: tr.points.map((x) => ({ ...x, at: at(x.at) })) } : tr]));
function stagesOf(p, o, at, dur) {
    const stages = [...o.through]
        .reverse()
        .filter((n) => {
        const c = p.result.cells.get(n);
        return !!c && [...Object.keys(c.params), ...Object.keys(c.paramCells), ...Object.keys(c.paramClocks)].some((k) => VOICE_PARAMS.has(k));
    })
        .map((instrument) => {
        const params = paramTracks(p, instrument, at, dur);
        return { instrument, ...(params ? { params } : {}) };
    });
    return stages.length ? { through: stages } : {};
}
function fraction(x) {
    let [h0, h1, k0, k1] = [0, 1, 1, 0];
    let y = x;
    for (let i = 0; i < 32; i++) {
        const a = Math.floor(y + 1e-12);
        [h0, h1] = [h1, a * h1 + h0];
        [k0, k1] = [k1, a * k1 + k0];
        if (k1 > 10000)
            return [h0, k0];
        if (Math.abs(x - h1 / k1) < 1e-9)
            break;
        y = 1 / (y - a);
    }
    return [h1, k1];
}
const gcd = (a, b) => (b === 0 ? a : gcd(b, a % b));
function divisionOf(s, duration) {
    const [a, b] = fraction(s - Math.floor(s));
    const [c, d] = fraction(Math.max(0, duration - Math.floor(duration)));
    const den = (b * d) / gcd(b, d);
    return gcd(gcd(a * (den / b), c * (den / d)), den) / den;
}
const SLACK = 2;
const semitoneOf = (freq) => 69 + 12 * Math.log2(freq / 440);
const LEAD_MEMO = new WeakMap();
function leadMemo(t, p) {
    const was = LEAD_MEMO.get(t);
    if (was && was.led === p.led && was.struck === p.struck)
        return was.map;
    const map = new Map();
    LEAD_MEMO.set(t, { led: p.led, struck: p.struck, map });
    return map;
}
function plainEvents(p, from, to, outputs) {
    const out = [];
    const stepwiseSelects = new Map();
    const { result, statics } = p;
    const clk = clocking(result, statics);
    for (const t of p.tracks) {
        const tm = clk.map(t.clock);
        const lasting = !!result.clocks.get(t.clock)?.held;
        const runs = lasting ? 1 : RUN;
        const until = Math.min(to, t.end);
        if (until <= from)
            continue;
        const c0 = tm.stepAt(Math.max(0, from)) * t.rate;
        const c1 = tm.stepAt(Math.max(0, until)) * t.rate;
        if (!Number.isFinite(c0) || !Number.isFinite(c1) || c1 <= c0)
            continue;
        const wide0 = from - SLACK > 0 ? tm.stepAt(from - SLACK) * t.rate : 0;
        const wide1 = tm.stepAt(until + SLACK) * t.rate;
        const w0 = Number.isFinite(wide0) ? Math.min(c0, wide0) : c0;
        const w1 = Number.isFinite(wide1) ? Math.max(c1, wide1) : c1;
        const starts = (s, e) => {
            const at = tm.q(s / t.rate, divisionOf(s, e.duration) / t.rate);
            return at >= from - EPS && at < until - EPS;
        };
        const shareAt = (s, at) => {
            const l = t.share;
            if (typeof l === 'number')
                return l;
            let x = 1;
            for (const m of l.series) {
                const e = soundingAt(p, m, at);
                if (!e)
                    return l.own;
                x *= e.value + e.alter;
            }
            return l.range ? l.range[0] + (l.range[1] - l.range[0]) * x : x;
        };
        const placeAt = (at) => {
            const l = t.place;
            if (l === null)
                return [1, 1];
            const v = typeof l === 'number' ? l : paramAt(p, { range: l.range, series: l.series, env: null }, at, true);
            return Number.isNaN(v) ? [1, 1] : balance(v);
        };
        const voicings = (s, e) => {
            if (!t.mods.length)
                return [undefined];
            const at = tm.q(s / t.rate, divisionOf(s, e.duration) / t.rate);
            if (!Number.isFinite(at))
                return [undefined];
            const sizes = t.mods.map((m) => chordSizeAt(p, m, at));
            if (sizes.every((n) => n <= 1))
                return [undefined];
            let picks = [[]];
            for (const n of sizes)
                picks = picks.flatMap((pk) => Array.from({ length: n }, (_, i) => [...pk, i]));
            return picks;
        };
        const make = (s, e, upto, bound = Infinity, picks, nth = 0) => {
            const grid = divisionOf(s, e.duration) / t.rate;
            const at = tm.q(s / t.rate, grid);
            if (!Number.isFinite(at))
                return null;
            if (at >= t.end - EPS)
                return null;
            return heldFrom(at, () => made(s, e, upto, bound, picks, at, nth));
        };
        const made = (s, e, upto, bound, picks, at, nth) => {
            const grid = divisionOf(s, e.duration) / t.rate;
            const share = shareAt(s, at);
            const ends = Math.min(tm.q((share === 1 ? upto : s + share * (upto - s)) / t.rate, grid), bound < Infinity ? tm.q(bound / t.rate) : Infinity, t.end);
            const by = t.picker ? heldAt(p, t.picker, at) : e;
            const v = by && voiceFor(result, t.output, by.value);
            if (!v || p.muted.has(cellId(v.voice)))
                return null;
            const envCell = t.output.envelope ? t.output.envelopeCell : t.output.kit ? result.cells.get(v.voice)?.env : null;
            const envelope = envelopeAt(p, envCell, t.output.envelope ?? (t.output.kit ? memberEnvelope(result, v.voice) : null), at);
            const hit = result.cells.get(v.voice)?.oneshot ? (envelope ?? memberEnvelope(result, v.voice)) : null;
            const dur = hit ? hit.attack + hit.decay : Number.isFinite(ends) ? ends - at : 8;
            const selects = t.output.kit && !t.picker;
            let semis = selects || t.output.gate ? t.output.offset : t.sign * pitchOf(p, e, at, nth) + t.output.offset;
            const bends = [];
            if (t.output.locks) {
                const lead = semis - t.output.offset;
                const series = t.mods.map((m, k) => modulation(p, m, at, at + dur, picks?.[k]));
                const total = (time) => lockedPitch(p, t.output, [{ depth: t.output.depth ?? 0, semis: lead }, ...series.map((s, k) => ({ depth: t.mods[k].depth ?? 0, semis: valueThen(s, time, (x) => x.semis) }))], time);
                semis = total(at);
                const times = [...new Set(series.flatMap((s) => s.slice(1).map((x) => x.at)))].sort((a, b) => a - b);
                for (const time of times) {
                    const ramp = series.some((s) => s.some((x) => x.ramp && Math.abs(x.at - time) < EPS));
                    bends.push({ at: time, cents: 100 * (total(time) - semis), ...(ramp ? { ramp } : {}) });
                }
            }
            else if (t.mods.length) {
                const series = t.mods.map((m, k) => modulation(p, m, at, at + dur, picks?.[k]));
                const start = series.reduce((a, s) => a + s[0].semis, 0);
                semis += start;
                const times = [...new Set(series.flatMap((s) => s.slice(1).map((x) => x.at)))].sort((a, b) => a - b);
                for (const time of times) {
                    const ramp = series.some((s) => s.some((x) => x.ramp && Math.abs(x.at - time) < EPS));
                    const total = series.reduce((a, s) => a + valueThen(s, time, (x) => x.semis), 0);
                    bends.push({ at: time, cents: 100 * (total - start), ...(ramp ? { ramp } : {}) });
                }
            }
            const vs = varispeedOf(result, t.clock);
            if (vs && tm.speed && !t.output.gate) {
                const sp = (x) => Math.max(1e-3, tm.speed(x));
                const s0 = sp(at);
                if (s0 < 0.05)
                    return null;
                semis += 12 * vs * Math.log2(s0);
                if (!bends.length)
                    for (let x = at + 0.04, n = 0; x < at + dur && n < 400; x += 0.04, n++) {
                        const cents = 1200 * vs * Math.log2(sp(x) / s0);
                        if (Math.abs(cents) > 1)
                            bends.push({ at: x, cents, ramp: true });
                    }
            }
            const own = t.db ? Math.pow(10, (e.value + e.alter) / 20) : Math.max(0, e.value + e.alter);
            const level = [{ at, level: (t.output.gate ? own : 1) * (e.level ?? 1) }];
            if (t.levels.length) {
                const written = clk.written(t.clock).q(s / t.rate);
                const series = t.levels.map((m) => levelSeries(p, m, at, at + dur, written));
                const times = [...new Set(series.flatMap((s) => s.map((x) => x.at)))].sort((a, b) => a - b);
                const base = level[0].level;
                level.length = 0;
                for (const time of times)
                    level.push({
                        at: time,
                        level: base * series.reduce((a, s) => a * valueThen(s, time, (x) => x.level), 1),
                        ...(series.some((s) => s.some((x) => x.ramp && Math.abs(x.at - time) < EPS)) ? { ramp: true } : {}),
                    });
            }
            const freq = v.freq * Math.pow(2, semis / 12);
            const params = paramTracks(p, v.voice, at, dur);
            const env = envelope;
            const memberPan = (g) => {
                const k = voiceGain(result, v.voice);
                if (!t.output.kit)
                    return [g[0] * k, g[1] * k];
                const [l, r] = balance(result.cells.get(v.voice)?.params.pan);
                return [g[0] * l * k, g[1] * r * k];
            };
            const [ml, mr] = movingPan(p, [v.voice, ...t.output.through], at);
            const [pl, pr] = placeAt(at);
            const heard = memberPan(heardGains(t.output, p.muted));
            const gains = [heard[0] * ml * pl, heard[1] * mr * pr];
            const midi = t.output.midi ? liveMidi(t.output, p.muted) : [];
            if (!(freq > 0 && freq < 20000 && heardLevel(level)))
                return null;
            const code = clk.code(t.clock, at);
            return {
                at,
                ...(code !== at ? { code } : {}),
                dur,
                voice: v.voice,
                freq,
                bends,
                value: e.value + e.alter,
                gains,
                levels: level,
                ...(!t.output.silent && !audible(gains) && !outputRead(t.output, p.muted) ? { unheard: true } : {}),
                ...(midi.length ? { midi } : {}),
                ...(env ? { env } : {}),
                ...(t.output.through.length ? { instrument: t.output.through[0] } : {}),
                ...(params ? { params } : {}),
                ...stagesOf(p, t.output, at, dur),
                ...(outputs ? { output: t.output.id, own: memberPan([ml * pl, mr * pr]) } : {}),
                ...(lasting ? { lasting: true } : {}),
            };
        };
        const amount = p.amountAt ?? (() => null);
        const secondOf = (s, duration) => tm.q(s / t.rate, divisionOf(s, duration) / t.rate);
        const readFor = (s, e) => {
            if (!e.chanceReads)
                return undefined;
            const at = secondOf(s, e.duration);
            return (name) => amount(name, at);
        };
        const copies = (s, e) => (e.ratchets ? ratcheted(e, s, secondOf, amount) : [{ s, e }]);
        const line = result.cells.get(t.output.cell);
        const ties = !t.output.kit && !t.output.gate && (line?.tie ?? lasting);
        const leads = line?.lead;
        const eachOn = !!line?.each;
        const glides = !t.output.kit && !t.output.gate && (result.cells.get(t.output.voice)?.glide ?? 0) > 0;
        if ((ties || !!leads || eachOn) && !glides) {
            const steps = [...new Set(t.events.map((e) => e.step))].sort((a, b) => a - b).filter((x, i, all) => i === 0 || x - all[i - 1] >= EPS);
            const groups = steps.map((x) => [...t.events.keys()].filter((i) => Math.abs(t.events[i].step - x) < EPS));
            const G = groups.length;
            const stepOf = (g) => t.events[groups[g][0]].step;
            const before = (lap, g) => (g > 0 ? [lap, g - 1] : [lap - 1, G - 1]);
            const after = (lap, g) => (g < G - 1 ? [lap, g + 1] : [lap + 1, 0]);
            const written = (lap, g, base, bound) => {
                const notes = [];
                const seen = new Set();
                for (const i of groups[g])
                    for (const { s, e } of copies(base + lap * t.period + t.events[i].step, t.events[i])) {
                        const r = thrown(result, t, e, lap, readFor(s, e));
                        if (!r)
                            continue;
                        const at = tm.q(s / t.rate, divisionOf(s, e.duration) / t.rate);
                        const k = eachOn && Number.isFinite(at) ? chordsOn(p, r, at) : 1;
                        for (const picks of voicings(s, r))
                            for (let nth = 0; nth < k; nth++) {
                                const one = make(s, r, s + e.duration, bound, picks, nth);
                                if (!one)
                                    continue;
                                const key = `${one.voice}|${Math.round(100 * semitoneOf(one.freq))}`;
                                if (eachOn && seen.has(key))
                                    continue;
                                seen.add(key);
                                notes.push(one);
                            }
                    }
                return notes;
            };
            const led = leads ? p.led?.get(t.output.id) : undefined;
            const memo = leadMemo(t, p);
            const voiced = (notes, prev) => {
                if (!leads || !prev?.length || !notes.length)
                    return [...notes];
                const as = notes.map((n) => semitoneOf(n.freq));
                const range = leads.range ? [leads.range[0] + 60, leads.range[1] + 60] : [Math.min(...as) - 12, Math.max(...as) + 12];
                const to = leadTones(as, prev, range);
                return notes.map((n, i) => (Math.abs(to[i] - as[i]) > EPS ? { ...n, freq: n.freq * 2 ** ((to[i] - as[i]) / 12) } : n));
            };
            const startOf = (lap, g, base) => tm.q((base + lap * t.period + stepOf(g)) / t.rate);
            const ledBefore = (lap, g, base, minLap) => {
                if (led && startOf(lap, g, base) <= led.at + EPS && led.at < startOf(...after(lap, g), base) - EPS)
                    return led.notes;
                const chain = [];
                let prev = null;
                let [l, h] = before(lap, g);
                for (;;) {
                    if (l < minLap || base + l * t.period + stepOf(h) < -EPS)
                        break;
                    const hit = memo.get(`${base}|${l}|${h}`);
                    if (hit) {
                        prev = hit;
                        break;
                    }
                    chain.push([l, h]);
                    if (led && startOf(l, h, base) <= led.at + EPS) {
                        prev = led.notes;
                        break;
                    }
                    [l, h] = before(l, h);
                }
                for (const [cl, ch] of chain.reverse()) {
                    const notes = voiced(written(cl, ch, base, Infinity), prev);
                    if (notes.length)
                        prev = notes.map((n) => semitoneOf(n.freq));
                    memo.set(`${base}|${cl}|${ch}`, prev ?? []);
                }
                return prev?.length ? prev : null;
            };
            const notesAt = (lap, g, base, bound, minLap) => voiced(written(lap, g, base, bound), leads ? ledBefore(lap, g, base, minLap) : null);
            const same = (a, b) => a.voice === b.voice && Math.abs(semitoneOf(a.freq) - semitoneOf(b.freq)) < 0.01;
            const tiedFrom = (n, lap, g, base, bound, minLap, notBefore) => {
                if (!ties || mod(lap * G + g, runs) === 0)
                    return false;
                const [l, h] = before(lap, g);
                const s = base + l * t.period + stepOf(h);
                if (l < minLap || s < -EPS || s < notBefore - EPS)
                    return false;
                return notesAt(l, h, base, bound, minLap).some((q) => same(q, n) && Math.abs(q.at + q.dur - n.at) < EPS);
            };
            const emitStep = (lap, g, base = 0, minLap = 0, bound = Infinity, notBefore = -Infinity) => {
                for (const n of notesAt(lap, g, base, bound, minLap)) {
                    if (tiedFrom(n, lap, g, base, bound, minLap, notBefore))
                        continue;
                    let note = n;
                    let [l, h] = [lap, g];
                    for (let guard = 0; ties && guard < runs; guard++) {
                        [l, h] = after(l, h);
                        if (mod(l * G + h, runs) === 0 || base + l * t.period + stepOf(h) >= bound - EPS)
                            break;
                        const next = notesAt(l, h, base, bound, minLap).find((q) => same(q, note) && Math.abs(note.at + note.dur - q.at) < EPS);
                        if (!next)
                            break;
                        note = { ...note, dur: next.at + next.dur - note.at };
                    }
                    out.push(ties ? { ...note, ties: true } : note);
                }
            };
            if (t.selects.length === 0) {
                for (let lap = Math.floor(w0 / t.period) - 1; lap * t.period < w1; lap++)
                    for (let g = 0; g < G; g++) {
                        const e = t.events[groups[g][0]];
                        const s = lap * t.period + e.step;
                        if (s < w0 - EPS || s >= w1 - EPS || !starts(s, e))
                            continue;
                        emitStep(lap, g);
                    }
                continue;
            }
            stepwiseSelects.set(t, (lap, step, base, minLap, bound, notBefore) => emitStep(lap, groups.findIndex((is) => Math.abs(t.events[is[0]].step - step) < EPS), base, minLap, bound, notBefore));
        }
        const glide = t.output.kit || t.output.gate ? 0 : (result.cells.get(t.output.voice)?.glide ?? 0);
        const tie = glide > 0;
        const n = t.events.length;
        const single = (i) => (i === 0 || t.events[i - 1].step !== t.events[i].step) && (i === n - 1 || t.events[i + 1].step !== t.events[i].step);
        const before = (i, lap) => (i > 0 ? [i - 1, lap] : [n - 1, lap - 1]);
        const tied = (i, lap, minLap, base, notBefore) => {
            if (!tie || !single(i) || mod(lap * n + i, runs) === 0)
                return false;
            const [k, kl] = before(i, lap);
            const end = kl * t.period + t.events[k].step + t.events[k].duration;
            const start = lap * t.period + t.events[i].step;
            return (single(k) &&
                kl >= minLap &&
                base + kl * t.period + t.events[k].step >= notBefore - EPS &&
                Math.abs(end - start) < EPS &&
                shareAt(base + kl * t.period + t.events[k].step, tm.q((base + kl * t.period + t.events[k].step) / t.rate, divisionOf(base + kl * t.period + t.events[k].step, t.events[k].duration) / t.rate)) >=
                    1 - EPS &&
                !t.events[k].ratchets &&
                !!thrown(result, t, t.events[k], kl, readFor(base + kl * t.period + t.events[k].step, t.events[k])));
        };
        const emit = (s, e, upto, i = -1, lap = 0, base = 0, minLap = 0, bound = Infinity, notBefore = -Infinity) => {
            if (i >= 0 && tied(i, lap, minLap, base, notBefore))
                return;
            const voiced = voicings(s, e);
            if (voiced.length > 1) {
                for (const picks of voiced) {
                    const one = make(s, e, upto, bound, picks);
                    if (one)
                        out.push(one);
                }
                return;
            }
            const first = make(s, e, upto, bound);
            if (!first)
                return;
            if (i < 0 || !tie || !single(i))
                return void out.push(first);
            let run = first;
            const notes = [{ at: first.at, dur: first.dur, freq: first.freq, bends: first.bends }];
            let [j, jl] = [i, lap];
            for (let guard = 0; guard < runs; guard++) {
                [j, jl] = j < n - 1 ? [j + 1, jl] : [0, jl + 1];
                const sj = base + jl * t.period + t.events[j].step;
                if (sj >= bound - EPS || !tied(j, jl, minLap, base, notBefore))
                    break;
                const r = thrown(result, t, t.events[j], jl, readFor(sj, t.events[j]));
                const next = r && voicings(sj, r).length === 1 && heldFrom(first.at, () => make(sj, r, sj + t.events[j].duration, bound));
                if (!next)
                    break;
                const cents = 1200 * Math.log2(next.freq / run.freq);
                const was = run.bends.length ? run.bends[run.bends.length - 1].cents : 0;
                const slide = Math.min(glide, next.dur);
                run = {
                    ...run,
                    dur: next.at + next.dur - run.at,
                    bends: [
                        ...run.bends,
                        { at: next.at, cents: was },
                        { at: next.at + slide, cents, ramp: true },
                        ...next.bends.map((b) => ({ ...b, at: Math.max(b.at, next.at + slide), cents: b.cents + cents })),
                    ],
                    levels: [...run.levels, ...next.levels.filter((l) => l.at >= next.at)],
                };
                notes.push({ at: next.at, dur: next.dur, freq: next.freq, bends: next.bends });
            }
            out.push(notes.length > 1 ? { ...run, legato: { glide, notes } } : run);
        };
        if (t.selects.length === 0) {
            for (let lap = Math.floor(w0 / t.period) - 1; lap * t.period < w1; lap++)
                for (const [i, written] of t.events.entries())
                    for (const { s, e } of copies(lap * t.period + written.step, written)) {
                        if (s < w0 - EPS || s >= w1 - EPS || !starts(s, e))
                            continue;
                        const r = thrown(result, t, e, lap, readFor(s, e));
                        if (r)
                            emit(s, r, s + e.duration, e === written ? i : -1, lap);
                    }
            continue;
        }
        const policy = restartOf(result, t.output.select);
        const join = (ws) => ws.reduce((all, w) => {
            const last = all[all.length - 1];
            if (last && Math.abs(w.a - last.b) < EPS)
                all[all.length - 1] = { a: last.a, b: w.b };
            else
                all.push(w);
            return all;
        }, []);
        const of = (i, a) => {
            const x = t.output.select[i];
            const ws = windowsOf(p, t.selects[i], a, until);
            const said = result.cells.get(x.part)?.params.restart ?? result.cells.get(x.cell)?.params.restart;
            return x.performer && said !== 'restart' ? join(ws) : ws;
        };
        const windowsFrom = (a) => {
            let ws = of(0, a);
            for (const i of t.selects.keys()) {
                if (i === 0)
                    continue;
                const other = of(i, a);
                ws = ws.flatMap((w) => other.flatMap((x) => (Math.max(w.a, x.a) < Math.min(w.b, x.b) ? [{ a: Math.max(w.a, x.a), b: Math.min(w.b, x.b) }] : [])));
            }
            return policy === 'restart' ? ws : join(ws);
        };
        const windows = windowsFrom(policy === 'resume' ? 0 : from);
        let held = 0;
        for (const w of windows) {
            const sA = tm.stepAt(w.a) * t.rate;
            const sB = tm.stepAt(w.b) * t.rate;
            const base = policy === 'free' ? 0 : policy === 'resume' ? sA - held : sA;
            held += sB - sA;
            const lo = Math.max(w0, sA);
            const hi = Math.min(w1, sB);
            if (hi <= lo)
                continue;
            for (let lap = Math.floor((lo - base) / t.period) - 1; base + lap * t.period < hi; lap++)
                for (const [i, written] of t.events.entries()) {
                    const stepped = stepwiseSelects.get(t);
                    if (stepped) {
                        const s = base + lap * t.period + written.step;
                        if (lap >= 0 && s >= lo - EPS && s < hi - EPS && starts(s, written) && t.events.findIndex((x) => Math.abs(x.step - written.step) < EPS) === i)
                            stepped(lap, written.step, base, 0, sB, sA);
                        continue;
                    }
                    for (const { s, e } of copies(base + lap * t.period + written.step, written)) {
                        if (lap < 0 || s < lo - EPS || s >= hi - EPS || !starts(s, e))
                            continue;
                        const r = thrown(result, t, e, lap, readFor(s, e));
                        if (r)
                            emit(s, r, s + e.duration, e === written ? i : -1, lap, base, 0, sB, sA);
                    }
                }
        }
    }
    return out.sort((a, b) => a.at - b.at);
}
export function merged(series, v, combine, unit) {
    const times = [...new Set(series.flatMap((s) => s.map((x) => x.at)))].sort((a, b) => a - b);
    const idx = series.map(() => 0);
    const out = [];
    for (const time of times) {
        let value = unit;
        let ramp = false;
        series.forEach((s, k) => {
            let i = idx[k];
            while (i + 1 < s.length && s[i + 1].at <= time + EPS)
                i++;
            idx[k] = i;
            const a = s[i];
            const next = s[i + 1];
            const x = !next?.ramp || Math.abs(a.at - time) < EPS ? v(a) : v(a) + ((v(next) - v(a)) * (time - a.at)) / Math.max(EPS, next.at - a.at);
            value = combine(value, x);
            if (a.ramp && Math.abs(a.at - time) < EPS)
                ramp = true;
        });
        out.push({ at: time, value, ...(ramp ? { ramp } : {}) });
    }
    return out;
}
function droneEvents(p, from, to, outputs, held) {
    const begins = Math.max(0, held.begins ?? 0);
    const ends = Math.min(p.end, held.until ?? Infinity);
    const out = [];
    for (let k = Math.max(0, Math.floor((from - begins) / HELD)); begins + k * HELD < Math.min(to, ends); k++) {
        const at = begins + k * HELD;
        if (at < from - EPS)
            continue;
        const dur = Math.min(HELD, ends - at);
        if (!(dur > 0))
            continue;
        for (const d of p.drones) {
            const o = d.output;
            const voice = p.result.cells.get(o.voice);
            if (!voice)
                continue;
            const mods = d.mods.map((m) => modulation(p, m, at, at + dur));
            const bend = merged(mods, (x) => x.semis, (a, b) => a + b, 0);
            const through = (time, sum) => o.locks
                ? lockedPitch(p, o, d.mods.map((m, k) => ({ depth: m.depth ?? 0, semis: valueThen(mods[k], time, (x) => x.semis) })), time) - o.offset
                : sum;
            const start = through(at, bend[0]?.value ?? 0);
            const bends = bend.slice(1).map((x) => ({ at: x.at, cents: 100 * (through(x.at, x.value) - start), ...(x.ramp ? { ramp: true } : {}) }));
            const levels = d.levels.length
                ? merged(d.levels.map((m) => levelSeries(p, m, at, at + dur)), (x) => x.level, (a, b) => a * b, 1).map((x) => ({ at: x.at, level: x.value, ...(x.ramp ? { ramp: true } : {}) }))
                : [{ at, level: 1 }];
            const freq = voice.freq * Math.pow(2, (o.offset + start) / 12);
            if (!(freq > 0 && freq < 20000) || !heardLevel(levels))
                continue;
            const [ml, mr] = movingPan(p, [o.voice, ...o.through], at);
            const heard = heardGains(o, p.muted);
            const gains = [heard[0] * ml, heard[1] * mr];
            const midi = o.midi ? liveMidi(o, p.muted) : [];
            const params = paramTracks(p, o.voice, at, dur);
            out.push({
                at,
                dur,
                voice: o.voice,
                freq,
                bends,
                gains,
                levels,
                held: true,
                ...(!o.silent && !audible(gains) && !outputRead(o, p.muted) ? { unheard: true } : {}),
                ...(midi.length ? { midi } : {}),
                ...(o.envelope ? { env: envelopeAt(p, o.envelopeCell, o.envelope, at) } : {}),
                ...(o.through.length ? { instrument: o.through[0] } : {}),
                ...(params ? { params } : {}),
                ...stagesOf(p, o, at, dur),
                ...(outputs ? { output: o.id, own: [ml, mr] } : {}),
            });
        }
    }
    return out;
}
const C4 = 440 * Math.pow(2, -9 / 12);
export function pressedNote(p, press) {
    const { result } = p;
    const c = result.cells.get(press.voice);
    if (!c?.voice)
        return `&${press.voice} is no voice of this piece`;
    if (p.muted.has(cellId(press.voice)))
        return `&${press.voice} is switched off`;
    if (!(press.velocity >= 0 && press.velocity <= 1))
        return `a velocity is 0 to 1, not ${press.velocity}`;
    if (press.key !== undefined && !Number.isFinite(press.key))
        return `a key is a number of semitones from C4, not ${press.key}`;
    const at = press.at;
    const plays = (o) => !o.gate && (o.kit ? result.cells.get(o.voice)?.children.has(press.voice) : o.voice === press.voice);
    const o = result.outputs.find((x) => plays(x) && !x.silent && outputOn(result, x, p.muted)) ?? null;
    const freq = press.key === undefined ? c.freq : C4 * Math.pow(2, press.key / 12);
    if (!(freq > 0 && freq < 20000))
        return `key ${press.key} is out of hearing`;
    const envCell = o ? (o.envelope ? o.envelopeCell : o.kit ? c.env : null) : c.env;
    const envelope = envelopeAt(p, envCell, o?.envelope ?? (!o || o.kit ? memberEnvelope(result, press.voice) : null), at);
    const hit = c.oneshot ? (envelope ?? memberEnvelope(result, press.voice)) : null;
    const dur = hit ? hit.attack + hit.decay : HELD;
    const k = voiceGain(result, press.voice);
    const [bl, br] = o && !o.kit ? [1, 1] : balance(c.params.pan);
    const heard = o ? heardGains(o, p.muted) : [1, 1];
    const [ml, mr] = movingPan(p, [press.voice, ...(o?.through ?? [])], at);
    const gains = [heard[0] * bl * k * ml, heard[1] * br * k * mr];
    const midi = o?.midi ? liveMidi(o, p.muted) : [];
    const params = paramTracks(p, press.voice, at, dur);
    return {
        at,
        dur,
        voice: press.voice,
        freq,
        bends: [],
        value: press.key ?? 0,
        gains,
        levels: [{ at, level: press.velocity * press.velocity }],
        ...(o && !o.silent && !audible(gains) && !outputRead(o, p.muted) ? { unheard: true } : {}),
        ...(midi.length ? { midi } : {}),
        ...(envelope ? { env: envelope } : {}),
        ...(o?.through.length ? { instrument: o.through[0] } : {}),
        ...(params ? { params } : {}),
        ...(o ? stagesOf(p, o, at, dur) : {}),
        ...(hit ? {} : { held: true }),
        ...(o ? { output: o.id, own: [bl * k * ml, br * k * mr] } : {}),
    };
}
