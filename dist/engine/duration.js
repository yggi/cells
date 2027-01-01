import { lawIn, marksOf, streamClockOf } from "./fills.js";
import { codeShifts } from "./program.js";
import { clocking, ownLength, selects, turnLap } from "./clocking.js";
import { plan } from "./realize.js";
import { isPlayed } from "./helix.js";
export function mainLength(t) {
    if (t.ends !== null)
        return t.ends;
    if (t.cycle !== null && Number.isFinite(t.cycle) && t.cycle <= 1800)
        return t.cycle;
    return t.longest;
}
function fraction(x) {
    let [h0, h1, k0, k1] = [0n, 1n, 1n, 0n];
    let v = x;
    for (let i = 0; i < 32; i++) {
        const a = BigInt(Math.floor(v));
        [h0, h1] = [h1, a * h1 + h0];
        [k0, k1] = [k1, a * k1 + k0];
        if (k1 > 10000n)
            return [h0, k0];
        const r = v - Math.floor(v);
        if (r < 1e-9 || Math.abs(Number(h1) / Number(k1) - x) < 1e-9 * Math.max(1, x))
            break;
        v = 1 / r;
    }
    return [h1, k1];
}
const gcd = (a, b) => (b === 0n ? a : gcd(b, a % b));
export function pieceTime(result, seen) {
    const law = lawIn(result);
    if (law) {
        const day = law.cycle * law.stepSeconds;
        return { ends: day, cycle: day, chance: false, longest: day };
    }
    const statics = codeShifts(result);
    const p = plan(result, statics);
    const clk = clocking(result, statics);
    const secondsOf = (clock, steps) => {
        if (!clock)
            return null;
        const tm = clk.map(clock);
        const pairs = result.clocks.get(clock)?.lean ? 2 : 1;
        const s = (tm.q(pairs * steps) - tm.q(0)) / pairs;
        return Number.isFinite(s) && s > 1e-6 ? s : null;
    };
    const periods = [];
    let chance = false;
    const timeOf = (clock) => {
        const info = result.clocks.get(clock);
        const under = info?.tap?.meter ?? info?.lean?.driver ?? info?.belt?.driver;
        return under && under !== clock ? timeOf(under) : clock;
    };
    const played = new Set(p.tracks.map((t) => timeOf(t.clock)));
    const onThePiece = (clock) => played.has(timeOf(clock));
    const thrown = (events) => events.some((e) => e.chance !== undefined || e.options || e.chosen || e.ratchets?.some((r) => r.within?.picks.length));
    const round = (e) => [e.laps?.of ?? 1, ...(e.ratchets ?? []).map((r) => (r.within?.of ?? 1) * (r.lap ?? []).reduce((d, [, , div]) => d * div, 1))];
    const amounts = new Set();
    const period = (m) => {
        const lap = secondsOf(m.clock, m.period / m.rate);
        const laps = m.events.flatMap(round).reduce((n, of) => Number((BigInt(n) * BigInt(of)) / gcd(BigInt(n), BigInt(of))), 1);
        if (lap)
            periods.push(lap * laps);
        if (thrown(m.events))
            chance = true;
        for (const e of m.events)
            for (const n of [...(e.ratchets ?? []).map((r) => r.cell), ...(e.chanceReads ?? []).flatMap((c) => c.from)])
                amounts.add(n);
        for (const t of m.sum?.terms ?? [])
            for (const f of [...t.factors, ...t.gates.map((g) => g.series)])
                period(f);
    };
    for (const t of p.tracks) {
        period(t);
        for (const m of [...t.mods.filter((m) => m.clock && onThePiece(m.clock)), ...t.levels, ...t.selects.map((x) => x.series)])
            period(m);
    }
    for (const params of p.voiceParams.values())
        for (const prm of Object.values(params))
            for (const m of prm.series)
                if (m.clock && onThePiece(m.clock))
                    period(m);
    const read = new Set([...result.cells.values()].flatMap((c) => (c.over ? [c.over] : [])));
    const lines = new Set([...read, ...[...result.cells.values()].flatMap((c) => (c.on ? [c.on] : []))].filter((n) => isPlayed(result, n)));
    for (const n of [...lines, ...amounts])
        period(p.seriesOf(n));
    for (const c of result.cells.values()) {
        if (!read.has(c.name) || lines.has(c.name) || !c.step || !c.clock || (c.loops && !c.held) || result.clocks.has(c.name) || !c.cycle)
            continue;
        const turn = secondsOf(c.clock, 1 / c.rate);
        if (!turn)
            continue;
        const stride = Math.max(1, Math.abs(Math.round(c.stride || 1)));
        const { per, laps } = turnLap(result, c);
        const wrap = Math.max(1, Math.round(laps * ownLength(result, c.name)));
        const turns = per ?? wrap / Number(gcd(BigInt(wrap), BigInt(stride)));
        periods.push(turn * turns);
    }
    seen?.push(...periods);
    const ends = Number.isFinite(p.end) ? p.end : null;
    const longest = periods.length ? Math.max(...periods) : null;
    if (periods.length === 0)
        return { ends, cycle: null, chance, longest };
    let num = 1n;
    let den = 0n;
    for (const s of periods) {
        const [n, d] = fraction(s);
        if (n === 0n)
            continue;
        num = (num / gcd(num, n)) * n;
        den = den === 0n ? d : gcd(den, d);
    }
    const cycle = den === 0n ? null : num / den > 10n ** 18n ? Infinity : Number(num) / Number(den);
    return { ends, cycle, chance, longest };
}
export function clockText(seconds, hours = false) {
    const ss = String(Math.floor(seconds % 60)).padStart(2, '0');
    return hours ? `${Math.floor(seconds / 3600)}:${String(Math.floor((seconds % 3600) / 60)).padStart(2, '0')}:${ss}` : `${Math.floor(seconds / 60)}:${ss}`;
}
export function durationText(seconds) {
    if (!Number.isFinite(seconds))
        return 'longer than the universe has been around';
    const s = Math.round(seconds);
    if (s < 3600)
        return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    if (s < 86400)
        return `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`;
    const days = s / 86400;
    if (days < 365)
        return `${Math.round(days)} day${Math.round(days) === 1 ? '' : 's'}`;
    const years = days / 365.25;
    if (years < 1e6)
        return `${Math.round(years).toLocaleString('en')} years`;
    return `10^${Math.floor(Math.log10(years))} years`;
}
export function sections(result) {
    const law = lawIn(result);
    if (law)
        return marksOf(law);
    const statics = codeShifts(result);
    const clk = clocking(result, statics);
    for (const c of result.cells.values()) {
        if (!selects(result, c.name) || !c.clock || !c.steps)
            continue;
        const tm = clk.map(c.clock);
        const t0 = tm.q(0);
        const names = (c.label ?? '')
            .split('·')
            .map((x) => x.trim().replace(/\{[^}]*\}/g, ''))
            .filter(Boolean);
        const out = [];
        for (let i = 0; i < c.steps; i++)
            out.push({ at: tm.q(i / c.rate) - t0, label: names.length === c.steps ? names[i] : String(i + 1) });
        return out;
    }
    return null;
}
export function mainTempo(result) {
    const statics = codeShifts(result);
    const first = plan(result, statics).tracks[0];
    if (!first?.clock)
        return null;
    for (let name = result.clocks.get(first.clock)?.cell ?? first.clock, guard = 0; name && guard < 8; guard++) {
        const c = result.cells.get(name);
        if (!c)
            break;
        const free = c.frees.find((f) => f.key === 'step');
        if (free)
            return { cell: name, free };
        name = c.step?.driver;
    }
    return null;
}
export function anchoredAt(result, now) {
    const anchor = [...result.cells.values()].find((c) => typeof c.params.anchor === 'number' && c.params.law === undefined && streamClockOf(result.cells, c) === undefined)?.params
        .anchor;
    if (anchor === undefined)
        return null;
    const sec = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
    const at = Math.floor(anchor) * 3600 + Math.round((anchor % 1) * 100) * 60;
    return (((sec - at) % 86400) + 86400) % 86400;
}
