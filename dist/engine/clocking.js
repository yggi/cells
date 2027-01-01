import { isPicked, isRelativePick, period, shiftedUnits, tableUnits } from "./helix.js";
import { footOf, leaves, slots } from "./subseq.js";
import { beltWarp, onReset, warpOf } from "./physics.js";
import { even, mod } from "../theory/modes.js";
import { sectionTime } from "./sectiontime.js";
import { inverse, value, valueAcross } from "./lap.js";
import { bentSteps, stepsPerPulse, swingAt, swungKnots, swungPlace, swungSteps, writtenPlace } from "./meter.js";
export const EPS = 1e-9;
export function timeMap(result, clock, shifts) {
    if (clock.tap)
        return tapMap(clock.tap, plainMap(result, result.clocks.get(clock.tap.meter), shifts), swungMeter(result, clock.tap.meter));
    const plain = plainMap(result, clock, shifts);
    return clock.swung ? swungMap(clock.swung, plain) : plain;
}
function swungMap(swung, inner, ofBar) {
    const k = Math.max(1, swung.length);
    const steps = (b) => (ofBar ? ofBar(b) : swung);
    const S = (s) => value(steps(Math.floor(Math.floor(s) / k)), s, 'ramp', { kind: 'tile', span: k });
    const back = (x) => inverse(steps(Math.floor(x / k)), x, k);
    return { beats: inner.beats, q: (s) => inner.q(S(s)), stepAt: (t) => back(inner.stepAt(t)), ...(inner.speed ? { speed: inner.speed } : {}) };
}
function leaning(share) {
    const sw = Math.min(0.95, Math.max(0.05, share));
    return {
        to: (s) => {
            const pair = Math.floor(s / 2);
            const f = s / 2 - pair;
            return 2 * pair + 2 * (f < 0.5 ? (f / 0.5) * sw : sw + ((f - 0.5) / 0.5) * (1 - sw));
        },
        from: (x) => {
            const pair = Math.floor(x / 2);
            const f = x / 2 - pair;
            return 2 * (pair + (f < sw ? (f / sw) * 0.5 : 0.5 + ((f - sw) / (1 - sw)) * 0.5));
        },
    };
}
function plainMap(result, clock, shifts, spans) {
    if (!clock.positional && clock.swing !== undefined) {
        const ps = clock.perSecond;
        const pairs = leaning(clock.swing);
        return { beats: 1, q: (s) => pairs.to(s) / ps, stepAt: (t) => pairs.from(t * ps) };
    }
    if (!clock.positional)
        return { beats: 1, q: (s) => s / clock.perSecond, stepAt: (t) => t * clock.perSecond };
    const name = clock.cell;
    const bend = result.cells.get(name)?.bend;
    const values = bend ? [...bend.positions] : shiftedUnits(result, name, shifts(name)).flatMap((u) => (u.atom.kind === 'note' ? [u.atom.value + u.atom.alter] : []));
    const k = Math.max(1, values.length);
    const lap = bend ? bend.lap : period(result, name);
    const barSeconds = k / clock.perSecond;
    if (bend && spans) {
        const entry = (L, i) => {
            const sp = spans(L, L * barSeconds);
            return sp.positions[i] / sp.lap;
        };
        const qm = (s) => valueAcross(entry, k, s, 1) * barSeconds;
        const stepAtM = (t) => {
            let j = Math.floor(t / barSeconds) * k;
            while (qm(j + 1) <= t)
                j++;
            while (j > 0 && qm(j) > t)
                j--;
            const a = qm(j);
            const b = qm(j + 1);
            return j + (b > a ? (t - a) / (b - a) : 0);
        };
        return { beats: k, q: qm, stepAt: stepAtM };
    }
    const raw = (s) => (value(values, s, 'ramp', { kind: 'tile', span: lap }) / lap) * barSeconds;
    const origin = raw(0);
    const q = (s) => raw(s) - origin;
    const stepAt = (t) => {
        let j = Math.floor(t / barSeconds) * k;
        while (q(j + 1) <= t)
            j++;
        while (j > 0 && q(j) > t)
            j--;
        const a = q(j);
        const b = q(j + 1);
        return j + (b > a ? (t - a) / (b - a) : 0);
    };
    return { beats: k, q, stepAt };
}
function tapMap(tap, meter, swung = null) {
    const placed = swung ? swungTapMap(tap, meter, swung) : null;
    if (placed)
        return placed;
    const { positions, lap } = tap;
    const k = Math.max(1, positions.length);
    if (positions.every((p, i) => Math.abs(p - (i * lap) / k) < 1e-9))
        return { beats: k, q: (j) => meter.q((j * lap) / k), stepAt: (t) => (meter.stepAt(t) * k) / lap, ...(meter.speed ? { speed: meter.speed } : {}) };
    const meterStep = (j) => value(positions, j, 'ramp', { kind: 'tile', span: lap });
    const stepAt = (t) => inverse(positions, meter.stepAt(t), lap);
    return { beats: k, q: (j) => meter.q(meterStep(j)), stepAt, ...(meter.speed ? { speed: meter.speed } : {}) };
}
function swungMeter(result, meter, ofBar) {
    const m = result.cells.get(meter)?.meter ?? undefined;
    const knots = m ? swungKnots(m) : null;
    if (!m || !knots)
        return null;
    const per = stepsPerPulse(m);
    const K = Math.max(1, m.levels.length);
    const at$ = (x) => (ofBar ? ofBar(Math.floor(x / K + 1e-9)) : m);
    const S = (w) => swungPlace(at$(w), w / per) * per;
    const W = (s) => writtenPlace(at$(s), s / per) * per;
    const finest = Math.min(...m.swing.map((l) => l.whole * m.unit));
    const held = (grid) => {
        const k = Math.log2(grid / per / finest);
        return Math.abs(k - Math.round(k)) < 1e-9;
    };
    return { S, W, at: (w, grid) => (held(grid) ? S(w) : swingAt(at$(w), w / per, grid / per) * per), grain: finest * per };
}
function movingTapMap(tap, meter, { S, at }, place) {
    const { positions, lap } = tap;
    const written = tap.written ?? positions;
    const grids = tap.grids ?? [];
    const k = Math.max(1, positions.length);
    const wAt = (i) => (i < k ? written[i] : lap);
    const pAt = (b, i) => (i < k ? place(b * lap + wAt(i), grids[i] ?? 0) - b * lap : lap);
    const meterStep = (j, grid) => {
        const n = Math.floor(j);
        const b = Math.floor(n / k);
        const i = n - b * k;
        if (j === n)
            return b * lap + pAt(b, i);
        const w = b * lap + wAt(i) + (j - n) * (wAt(i + 1) - wAt(i));
        return grid !== undefined && grid > 0 ? at(w, grid * (wAt(i + 1) - wAt(i))) : S(w);
    };
    const stepAt = (t) => {
        const x = meter.stepAt(t);
        const b = Math.floor(x / lap);
        const r = x - b * lap;
        let i = 0;
        while (i + 1 < k && pAt(b, i + 1) <= r)
            i++;
        const w0 = b * lap + wAt(i);
        const w1 = b * lap + wAt(i + 1);
        if (w1 <= w0 || r <= pAt(b, i))
            return b * k + i;
        let lo = 0;
        let hi = 1;
        for (let it = 0; it < 52; it++) {
            const mid = (lo + hi) / 2;
            if (S(w0 + mid * (w1 - w0)) - b * lap <= r)
                lo = mid;
            else
                hi = mid;
        }
        return b * k + i + lo;
    };
    return { beats: k, q: (j, grid) => meter.q(meterStep(j, grid)), stepAt, ...(meter.speed ? { speed: meter.speed } : {}) };
}
const readers = new WeakMap();
const barMeters = new WeakMap();
const spanSteps = new WeakMap();
const sharedMeters = new WeakMap();
let readingAmount = false;
const movingTempos = new WeakMap();
export const TEMPO_GRID = 64;
const MAX_NODES = 1e8;
let holding = null;
export function heldFrom(seconds, f) {
    const was = holding;
    holding = was === null ? seconds : Math.min(was, seconds);
    try {
        return f();
    }
    finally {
        holding = was;
    }
}
const beside = new WeakMap();
export function keptWithClocks(result, statics, key, make) {
    clocking(result, statics);
    const maps = built.get(result).get(statics);
    let kept = beside.get(maps);
    if (!kept)
        beside.set(maps, (kept = new Map()));
    const was = holding;
    holding = null;
    try {
        const made = make(kept.get(key));
        kept.set(key, made);
        return made;
    }
    finally {
        holding = was;
    }
}
const origins = new WeakMap();
export function clocksBehind(result, statics, behind) {
    let byShifts = origins.get(result);
    if (!byShifts)
        origins.set(result, (byShifts = new WeakMap()));
    byShifts.set(statics, behind);
    built.get(result)?.delete(statics);
    barMeters.get(result)?.delete(statics);
    spanSteps.get(result)?.delete(statics);
}
export function readAmountsBy(result, statics, read) {
    let byShifts = readers.get(result);
    if (!byShifts)
        readers.set(result, (byShifts = new WeakMap()));
    byShifts.set(statics, read);
    built.get(result)?.delete(statics);
    barMeters.get(result)?.delete(statics);
    spanSteps.get(result)?.delete(statics);
}
function swungTapMap(tap, meter, { S, at }) {
    const { positions, lap } = tap;
    const written = tap.written ?? positions;
    const k = Math.max(1, positions.length);
    if (!positions.every((p, i) => Math.abs(S(written[i]) - p) < 1e-9))
        return null;
    const wAt = (i) => (i < k ? written[i] : lap);
    const pAt = (i) => (i < k ? positions[i] : lap);
    const meterStep = (j, grid) => {
        const n = Math.floor(j);
        const b = Math.floor(n / k);
        const i = n - b * k;
        if (j === n)
            return b * lap + pAt(i);
        const w = wAt(i) + (j - n) * (wAt(i + 1) - wAt(i));
        return b * lap + (grid !== undefined && grid > 0 ? at(w, grid * (wAt(i + 1) - wAt(i))) : S(w));
    };
    const stepAt = (t) => {
        const x = meter.stepAt(t);
        const b = Math.floor(x / lap);
        const r = x - b * lap;
        let i = 0;
        while (i + 1 < k && pAt(i + 1) <= r)
            i++;
        const w0 = wAt(i);
        const w1 = wAt(i + 1);
        if (w1 <= w0 || r <= pAt(i))
            return b * k + i;
        let lo = 0;
        let hi = 1;
        for (let it = 0; it < 52; it++) {
            const mid = (lo + hi) / 2;
            if (S(w0 + mid * (w1 - w0)) <= r)
                lo = mid;
            else
                hi = mid;
        }
        return b * k + i + lo;
    };
    return { beats: k, q: (j, grid) => meter.q(meterStep(j, grid)), stepAt, ...(meter.speed ? { speed: meter.speed } : {}) };
}
export function playedCells(result) {
    let out = playedCache.get(result);
    if (out)
        return out;
    playedCache.set(result, (out = new Set()));
    const walk = (n) => {
        if (out.has(n))
            return;
        out.add(n);
        const c = result.cells.get(n);
        for (const k of c?.children.keys() ?? []) {
            const refs = c.units.flatMap((u) => (u.atom.kind === 'ref' && u.atom.name === k ? [u.atom] : []));
            if (!refs.length || !refs.every((r) => isPicked(result, k, r.pick)))
                walk(k);
        }
    };
    for (const o of result.outputs)
        for (const t of [...(o.drone ? [] : [o]), ...o.mods, ...o.levels])
            walk(t.cell);
    return out;
}
const playedCache = new WeakMap();
const readCache = new WeakMap();
export function readThrough(result) {
    let out = readCache.get(result);
    if (out)
        return out;
    readCache.set(result, (out = new Set()));
    for (const c of result.cells.values()) {
        if (c.root)
            out.add(c.name);
        if (c.over)
            out.add(c.over);
        if (!c.root)
            out.add(c.context);
        for (const u of c.units)
            if (u.atom.kind === 'ref' && isRelativePick(result, u.atom.name, u.atom.pick))
                out.add(u.atom.name);
    }
    return out;
}
const belts = new WeakMap();
const built = new WeakMap();
onReset((r) => {
    belts.delete(r);
    built.delete(r);
    barMeters.delete(r);
});
export function physicsOf(result, statics, cell) {
    const c = result.cells.get(cell);
    if (!c)
        return null;
    if (typeof c.params.motor === 'number')
        return warpOf(result, cell);
    if (typeof c.params.belt === 'number' && result.clocks.get(cell)?.belt) {
        clocking(result, statics).map(cell);
        return belts.get(result)?.get(cell) ?? null;
    }
    return null;
}
export function varispeedOf(result, clock) {
    const v = result.cells.get(result.clocks.get(clock)?.cell ?? '')?.params.varispeed;
    return typeof v === 'number' ? v : 0;
}
export function clocking(result, statics, seconds = 0) {
    let byShifts = built.get(result);
    if (!byShifts)
        built.set(result, (byShifts = new WeakMap()));
    const maps = byShifts.get(statics) ?? new Map();
    byShifts.set(statics, maps);
    const reader = readers.get(result)?.get(statics);
    const behind = origins.get(result)?.get(statics);
    const spansOf = (meter, real) => {
        const bend = result.cells.get(meter)?.bend;
        const dm = bend?.depth;
        if (!bend || !dm || !reader)
            return undefined;
        let byShifts = spanSteps.get(result);
        if (!byShifts)
            spanSteps.set(result, (byShifts = new WeakMap()));
        let byMeter = byShifts.get(statics);
        if (!byMeter)
            byShifts.set(statics, (byMeter = new Map()));
        let spans = byMeter.get(meter);
        if (!spans)
            byMeter.set(meter, (spans = new Map()));
        const known = spans;
        const held = { positions: [...bend.positions], lap: bend.lap };
        const byDepth = new Map();
        return (span, nominal) => {
            const got = known.get(span);
            if (got)
                return got;
            if (span < 0 || readingAmount)
                return held;
            readingAmount = true;
            let read;
            try {
                read = reader(meter, 'depth', real(nominal));
            }
            finally {
                readingAmount = false;
            }
            const depth = Number.isFinite(read) ? Math.round(read * 1e9) / 1e9 : null;
            let laid = depth === null ? held : byDepth.get(depth);
            if (!laid)
                byDepth.set(depth, (laid = bentSteps(dm.table, dm.per, dm.nodes, bend.bars, depth)));
            known.set(span, laid);
            return laid;
        };
    };
    const ofBar = (meter) => {
        const c = result.cells.get(meter);
        const mv = c?.swingMoves;
        const m = c?.meter;
        if (!mv || !m?.swing || !reader)
            return undefined;
        let byShifts = barMeters.get(result);
        if (!byShifts)
            barMeters.set(result, (byShifts = new WeakMap()));
        let byMeter = byShifts.get(statics);
        if (!byMeter)
            byShifts.set(statics, (byMeter = new Map()));
        let bars = byMeter.get(meter);
        if (!bars)
            byMeter.set(meter, (bars = new Map()));
        const known = bars;
        let byShare = sharedMeters.get(m);
        if (!byShare)
            sharedMeters.set(m, (byShare = new Map()));
        const shares = byShare;
        const K = Math.max(1, m.levels.length);
        return (bar) => {
            const got = known.get(bar);
            if (got)
                return got;
            if (bar < 0 || readingAmount)
                return m;
            const line = base(meter).q(bar * K);
            readingAmount = true;
            let read;
            try {
                read = reader(meter, 'swing', line);
            }
            finally {
                readingAmount = false;
            }
            const share = Number.isFinite(read) ? Math.min(0.95, Math.max(0.05, read)) : null;
            let mb = share === null ? m : shares.get(share);
            if (!mb)
                shares.set(share, (mb = { ...m, swing: m.swing.map((l) => (l.level === mv.level ? { ...l, share: share } : l)) }));
            known.set(bar, mb);
            return mb;
        };
    };
    const movingTempo = (meter) => {
        const c = result.cells.get(meter);
        const mv = c?.tempoMoves;
        const m = c?.meter;
        const info = result.clocks.get(meter);
        const own = !m && !!c && ![...result.cells.values()].some((x) => x.meter && x.step?.driver === meter && !x.step.cycle);
        if (!mv || !(m || own) || !reader || !info)
            return null;
        const K = m ? Math.max(1, m.levels.length) : 1;
        const nodes = m ? Math.max(1, Math.round((TEMPO_GRID * m.pulses) / m.unit)) : 1;
        const sigma = K / nodes;
        const r0 = info.perSecond;
        let sw;
        const swung = () => (sw === undefined ? (sw = m ? swungMeter(result, meter, ofBar(meter)) : null) : sw);
        const bnd = (n) => (n % nodes === 0 ? n * sigma : (swung()?.S(n * sigma) ?? n * sigma));
        const nodeOf = (p) => {
            const b = Math.floor(p / K + EPS);
            if (Math.abs(p - b * K) < EPS)
                return b * nodes;
            const w = swung()?.W(p) ?? p;
            return Math.floor(w / sigma + EPS);
        };
        let ideal = null;
        const nominalAt = (st) => ideal.q(st);
        const T = [0];
        const S = [];
        const R = [];
        const grow = (n) => {
            while (S.length <= n && S.length < MAX_NODES && !readingAmount) {
                const j = S.length;
                readingAmount = true;
                const placing = holding;
                holding = null;
                let read;
                try {
                    read = reader(meter, 'tempo', T[j] + 1e-9);
                }
                finally {
                    readingAmount = false;
                    holding = placing;
                }
                const rate = Number.isFinite(read) && read > 0 ? read * c.beat : r0;
                S.push(r0 / rate);
                const run = j > 0 && S[j - 1] === S[j] ? R[j - 1] : j;
                R.push(run);
                T.push(T[run] + (nominalAt(bnd(j + 1)) - nominalAt(bnd(run))) * S[j]);
            }
        };
        const slope = (n) => {
            grow(n);
            return S[Math.min(n, S.length - 1)] ?? 1;
        };
        const lineOf = (n) => {
            grow(n - 1);
            if (n < T.length)
                return T[n];
            const last = T.length - 1;
            return T[last] + (nominalAt(bnd(n)) - nominalAt(bnd(last))) * slope(last);
        };
        const nodeAt = (t) => {
            while (T[T.length - 1] <= t && S.length < MAX_NODES && !readingAmount && Number.isFinite(t))
                grow(S.length);
            let lo = 0;
            let hi = T.length - 1;
            while (lo < hi) {
                const mid = (lo + hi + 1) >> 1;
                if (T[mid] <= t)
                    lo = mid;
                else
                    hi = mid - 1;
            }
            return lo;
        };
        const held = (n) => (holding === null ? n : Math.min(n, nodeAt(holding + 1e-9)));
        const real = (nominal, step) => {
            const n = held(nodeOf(step));
            const k = slope(n) === S[n] ? R[n] : n;
            return lineOf(k) + (nominal - nominalAt(bnd(k))) * slope(n);
        };
        return {
            real: (nominal) => (ideal ? real(nominal, ideal.stepAt(nominal)) : nominal),
            nominal: (t) => {
                if (!ideal || !(t > 0))
                    return t;
                const n = held(nodeAt(t));
                const k = slope(n) === S[n] ? R[n] : n;
                return nominalAt(bnd(k)) + (t - lineOf(k)) / slope(n);
            },
            code: (t) => {
                if (!ideal || !(t > 0))
                    return t;
                const n = nodeAt(t + 1e-9);
                const k = slope(n) === S[n] ? R[n] : n;
                return (nominalAt(bnd(k)) + (t - lineOf(k)) / slope(n)) * slope(n);
            },
            pace: (t) => (ideal ? slope(nodeAt(Math.max(0, t) + 1e-9)) : 1),
            turns: (from, to) => {
                const out = [];
                for (let n = nodeAt(from + 1e-9) + 1; n < MAX_NODES && lineOf(n) < to - EPS; n++)
                    if (slope(n) !== slope(n - 1))
                        out.push(lineOf(n));
                return out;
            },
            over: (plain) => {
                ideal = plain;
                return {
                    beats: plain.beats,
                    q: (st) => real(plain.q(st), st),
                    stepAt: (t) => {
                        if (!(t > 0))
                            return plain.stepAt(Math.max(0, t));
                        const n = held(nodeAt(t));
                        const k = slope(n) === S[n] ? R[n] : n;
                        return plain.stepAt(nominalAt(bnd(k)) + (t - lineOf(k)) / slope(n));
                    },
                };
            },
        };
    };
    let tempos = movingTempos.get(maps);
    if (!tempos)
        movingTempos.set(maps, (tempos = new Map()));
    const ledBy = (cell) => {
        let c = result.cells.get(cell);
        for (let depth = 0; depth < 16 && c?.step && !c.step.cycle; depth++) {
            const d = result.cells.get(c.step.driver);
            if (!d)
                return null;
            if (d.tempoMoves && d.meter && reader) {
                base(d.name);
                return tempos.get(d.name) ?? null;
            }
            const by = !d.meter && reader ? [...result.cells.values()].find((m) => m.meter && m.tempoMoves && m.step?.driver === d.name) : undefined;
            if (by) {
                base(by.name);
                return tempos.get(by.name) ?? null;
            }
            c = d;
        }
        return null;
    };
    const map = (clock) => {
        let m = maps.get(clock);
        if (!m) {
            const info = result.clocks.get(clock);
            const moving = ofBar(info.tap?.meter ?? clock);
            if (info.lean) {
                const { driver, rate, share } = info.lean;
                const on = written(driver);
                const pairs = leaning(share);
                m = { beats: 1, q: (s) => on.q(pairs.to(s) / rate), stepAt: (t) => pairs.from(on.stepAt(t) * rate), ...(on.speed ? { speed: on.speed } : {}) };
            }
            else if (info.tap && moving) {
                const meter = result.cells.get(info.tap.meter).meter;
                const per = stepsPerPulse(meter);
                const K = Math.max(1, meter.levels.length);
                const place = (w, grid) => swingAt(moving(Math.floor(w / K + 1e-9)), w / per, grid) * per;
                const sw = swungMeter(result, info.tap.meter, moving);
                m = sw ? movingTapMap(info.tap, base(info.tap.meter), sw, place) : tapMap(info.tap, base(info.tap.meter), null);
            }
            else if (info.tap)
                m = tapMap(info.tap, base(info.tap.meter), swungMeter(result, info.tap.meter));
            else if (moving) {
                const meter = result.cells.get(clock).meter;
                const straight = meter.levels.map((_, i) => i);
                m = swungMap(straight, base(clock), (b) => swungSteps(moving(b)) ?? straight);
            }
            else
                m = info.swung ? swungMap(info.swung, base(clock)) : base(clock);
            maps.set(clock, m);
        }
        return m;
    };
    const base = (clock) => {
        let m = maps.get(`${clock}\0plain`);
        if (!m) {
            const info = result.clocks.get(clock);
            if (info.belt) {
                const drv = result.clocks.get(info.belt.driver);
                const idealD = timeMap(result, drv, statics);
                const moving = map(info.belt.driver);
                const cell = result.cells.get(info.cell);
                const num = (key, dflt) => (typeof cell.params[key] === 'number' ? cell.params[key] : dflt);
                const k = Math.max(1e-3, num('belt', 200));
                const mass = Math.max(1e-3, num('mass', 1));
                const c = num('damping', 0.6 * Math.sqrt(k * mass));
                let byClock = belts.get(result);
                if (!byClock)
                    belts.set(result, (byClock = new Map()));
                let bw = byClock.get(clock);
                if (!bw)
                    byClock.set(clock, (bw = beltWarp(result, k, mass, c, num('slip', Infinity), (t) => idealD.q(moving.stepAt(t)))));
                const belt = bw;
                const rate = info.belt.rate;
                m = { beats: 1, q: (st) => belt.real(idealD.q(st / rate)), stepAt: (t) => idealD.stepAt(belt.nominal(t)) * rate, speed: (t) => belt.speed(t) };
            }
            else {
                const w0 = warpOf(result, info.cell);
                const tempo = movingTempo(info.cell);
                if (tempo)
                    tempos.set(info.cell, tempo);
                const ideal = plainMap(result, info, statics, spansOf(info.cell, (nominal) => (w0 ? w0.real(nominal) : tempo ? tempo.real(nominal) : nominal)));
                const w = warpOf(result, info.cell);
                const led = w || tempo ? null : ledBy(info.cell);
                m = w
                    ? { beats: ideal.beats, q: (st) => w.real(ideal.q(st)), stepAt: (t) => ideal.stepAt(w.nominal(t)), speed: (t) => w.speed(t) }
                    : tempo
                        ? tempo.over(ideal)
                        : led
                            ? { beats: ideal.beats, q: (st) => led.real(ideal.q(st)), stepAt: (t) => ideal.stepAt(led.nominal(t)) }
                            : ideal;
            }
            const by = behind?.get(clock);
            if (by) {
                const was = m;
                m = { beats: was.beats, q: (st) => was.q(st) + by, stepAt: (t) => was.stepAt(t - by), ...(was.speed ? { speed: (t) => was.speed(t - by) } : {}) };
            }
            maps.set(`${clock}\0plain`, m);
        }
        return m;
    };
    const written = (clock) => {
        const lean = result.clocks.get(clock)?.lean;
        let m = maps.get(`${clock}\0written`);
        if (lean) {
            if (!m) {
                const on = written(lean.driver);
                maps.set(`${clock}\0written`, (m = { beats: 1, q: (s) => on.q(s / lean.rate), stepAt: (t) => on.stepAt(t) * lean.rate }));
            }
            return m;
        }
        const tap = result.clocks.get(clock)?.tap;
        if (!tap?.written)
            return map(clock);
        if (!m)
            maps.set(`${clock}\0written`, (m = tapMap({ ...tap, positions: tap.written }, base(tap.meter))));
        return m;
    };
    const played = (clock) => {
        const sw = result.clocks.get(clock)?.tap ? null : swungMeter(result, clock, ofBar(clock));
        if (!sw)
            return map(clock);
        let m = maps.get(`${clock}\0played`);
        if (!m) {
            const inner = base(clock);
            m = { beats: inner.beats, q: (w) => inner.q(sw.S(w)), stepAt: (t) => sw.W(inner.stepAt(t)), ...(inner.speed ? { speed: inner.speed } : {}) };
            maps.set(`${clock}\0played`, m);
        }
        return { ...m, q: m.q, stepAt: m.stepAt, grain: sw.grain };
    };
    const swingOf = (meter, bar) => {
        const moving = ofBar(meter);
        return (moving ? moving(bar) : result.cells.get(meter)?.meter)?.swing ?? null;
    };
    const code = (clock, t) => {
        if (!reader)
            return t - (behind?.get(meterUnder(result.clocks, clock)) ?? 0);
        const meter = meterUnder(result.clocks, clock);
        map(clock);
        const tempo = tempos.get(meter) ?? ledBy(meter);
        return tempo ? tempo.code(t) : t - (behind?.get(meter) ?? 0);
    };
    const leading = (clock) => {
        if (!reader)
            return null;
        const meter = meterUnder(result.clocks, clock);
        map(clock);
        const by = [...result.cells.values()].find((m) => m.meter && m.tempoMoves && m.step?.driver === meter && !m.step.cycle);
        if (by)
            base(by.name);
        return tempos.get(meter) ?? (by && tempos.get(by.name)) ?? ledBy(meter);
    };
    const pace = (clock, t) => leading(clock)?.pace(t) ?? 1;
    const turns = (clock, from, to) => leading(clock)?.turns(from, to) ?? [];
    return { map, written, played, swingOf, code, pace, turns, stepOf: (clock) => map(clock).stepAt(Math.max(0, seconds)) };
}
export function shiftsAt(result, statics, seconds) {
    const clk = clocking(result, statics, seconds);
    const played = playedCells(result);
    const read = readThrough(result);
    const steps = new Map();
    const phased = phasedKeys(result);
    const shiftOf = (name) => {
        const c = result.cells.get(name);
        const scale = c?.phase ? c : phased.get(name);
        if (!scale?.phase)
            return turned(name);
        const turn = phaseTurn(result, statics, scale, seconds, clk, turned);
        return turned(name) + (scale === c ? turn.degrees : -turn.semitones);
    };
    const turned = (name) => {
        const base = statics(name);
        const c = result.cells.get(name);
        const tonic = c?.tonic ? result.cells.get(c.tonic) : undefined;
        if (c && tonic?.step && tonic.clock) {
            const now = shiftedUnits(result, tonic.name, shiftOf(tonic.name))[0]?.atom;
            return now?.kind === 'note' ? base - c.shift + mod(now.value + now.alter, 12) : base;
        }
        if (!c || !c.step || !c.clock || result.clocks.has(name) || selects(result, name) || (c.loops && !c.held) || (played.has(name) && !read.has(name)))
            return base;
        const section = sectionTime(result, statics, name, Math.max(0, seconds));
        let s = section ? clk.map(c.clock).stepAt(section.at) - section.base : steps.get(c.clock);
        if (s === undefined)
            steps.set(c.clock, (s = clk.stepOf(c.clock)));
        const { per, laps } = turnLap(result, c);
        const step = per ? mod(Math.floor(c.rate * s + EPS), per) : Math.floor(c.rate * s + EPS);
        const turns = step * c.stride;
        const own = ownSteps(result, name);
        if (!own) {
            const wrap = laps * ownLength(result, name);
            return base + (wrap > 0 ? mod(turns, wrap) : turns);
        }
        const at = turns + Math.min(1 - EPS, Math.max(0, c.rate * s - Math.floor(c.rate * s + EPS)));
        const wrap = laps * own.length;
        const b = wrap > 0 ? mod(at, wrap) : at;
        const lap = Math.floor(b / own.length);
        return base + lap * own.entries + own.inForce(b - lap * own.length, Math.floor(at / own.length));
    };
    return shiftOf;
}
const phasedKeysOf = new WeakMap();
function phasedKeys(result) {
    let m = phasedKeysOf.get(result);
    if (!m) {
        m = new Map();
        for (const c of result.cells.values())
            if (c.phase)
                m.set(c.phase.key, c);
        phasedKeysOf.set(result, m);
    }
    return m;
}
function phaseTurn(result, statics, scale, seconds, clk, now) {
    const { cell, k, n } = scale.phase;
    const none = { degrees: 0, semitones: 0 };
    const steps = scale.scan?.steps ?? [];
    if (steps.length !== k)
        return none;
    const main = result.mainMeter;
    const per = main ? Math.max(1, result.cells.get(main)?.meter?.levels.length ?? 0) : 0;
    let line = seconds;
    if (main && per) {
        const map = clk.map(main);
        line = map.q(Math.floor(map.stepAt(seconds) / per + EPS) * per);
    }
    const shift = Math.abs(line - seconds) < EPS ? now(cell) : shiftsAt(result, statics, line)(cell);
    const atom = shiftedUnits(result, cell, shift)[0]?.atom;
    if (atom?.kind !== 'note' || !Number.isInteger(atom.value) || atom.value < 0 || atom.value >= k)
        return none;
    const first = [0];
    for (const x of steps.slice(0, -1))
        first.push(first[first.length - 1] + x);
    const want = even(k, n, atom.value);
    for (let r = 0; r < k; r++)
        if (want.every((p, d) => mod(first[(d + r) % k] - first[r], n) === p))
            return { degrees: r, semitones: first[r] };
    return none;
}
export const playing = (now, statics, cell) => (name) => name === cell ? statics(name) : now(name);
export function turnLap(result, c) {
    if (c.restart === null)
        return { per: null, laps: 1 };
    const own = c.clock ? result.clocks.get(c.clock) : undefined;
    const tap = c.step?.tap ? (own?.lean ? result.clocks.get(own.lean.driver) : own)?.tap : undefined;
    if (tap && own?.lean)
        return { per: Math.max(1, Math.round(tap.positions.length * own.lean.rate)), laps: 0 };
    if (tap)
        return { per: Math.max(1, Math.round(tap.positions.length * c.rate)), laps: 0 };
    return { per: c.restart, laps: 0 };
}
export function strikeRatio(clocks, line, on) {
    if (!line.clock || !on.clock || !(line.rate > 0) || !(on.rate > 0))
        return null;
    if (line.clock === on.clock)
        return line.rate / on.rate;
    const under = (clock, rate) => {
        let info = clocks.get(clock);
        while (info?.lean) {
            rate *= info.lean.rate;
            info = clocks.get((clock = info.lean.driver));
        }
        return { clock, rate, tap: info?.tap };
    };
    const a = under(line.clock, line.rate);
    const b = under(on.clock, on.rate);
    if (a.clock === b.clock)
        return a.rate / b.rate;
    if (!a.tap || !b.tap || a.tap.meter !== b.tap.meter || !(a.tap.lap > 0) || !(b.tap.lap > 0) || !b.tap.positions.length)
        return null;
    return ((a.tap.positions.length / a.tap.lap) * a.rate) / ((b.tap.positions.length / b.tap.lap) * b.rate);
}
export function meterUnder(clocks, clock) {
    let info = clocks.get(clock);
    while (info?.lean)
        info = clocks.get((clock = info.lean.driver));
    return info?.tap?.meter ?? clock;
}
export const ownLength = (result, name) => {
    const c = result.cells.get(name);
    return ownSteps(result, name)?.length ?? (c.units.length || c.cycle);
};
const ownCache = new WeakMap();
function ownSteps(result, name) {
    let cache = ownCache.get(result);
    if (!cache)
        ownCache.set(result, (cache = new Map()));
    if (cache.has(name))
        return cache.get(name);
    const units = result.cells.get(name).units;
    let own = null;
    if (units.some((u) => u.repeat !== 1 || u.elongate !== 1 || u.atom.kind === 'seq')) {
        const first = [];
        let n = 0;
        for (const u of units) {
            first.push(n);
            n += u.atom.kind === 'seq' ? leaves(u.atom).length : 1;
        }
        const turns = slots(units, () => 1)
            .filter((sl) => !sl.chosen || sl.chosen.every((p) => p.is === 0))
            .map((sl) => {
            const u = units[sl.top];
            const index = first[sl.top] + (u.atom.kind === 'seq' ? leaves(u.atom).indexOf(sl.atom) : 0);
            return { at: sl.at, index, ...(sl.laps ? { laps: sl.laps } : {}) };
        })
            .sort((x, y) => x.at - y.at);
        const length = units.reduce((t, u) => t + footOf(u.atom, () => 1) * u.elongate * u.repeat, 0);
        const sounds = (t, lap) => !t.laps || mod(lap, t.laps.of) === t.laps.is;
        const entries = tableUnits(result, name).length;
        own = {
            length,
            entries,
            inForce(at, lap) {
                let found;
                for (const t of turns)
                    if (t.at <= at + EPS && sounds(t, lap) && (!found || t.at > found.at + EPS))
                        found = t;
                if (found)
                    return found.index;
                for (const t of turns)
                    if (sounds(t, lap - 1) && (!found || t.at > found.at + EPS))
                        found = t;
                return found ? found.index - entries : 0;
            },
        };
    }
    cache.set(name, own);
    return own;
}
export function selects(result, name) {
    const table = result.cells.get(name)?.over ?? '';
    const t = result.cells.get(table);
    return !!t && t.units.length > 0 && t.units.every((u) => u.atom.kind === 'ref' && result.sections?.get(u.atom.name) === table);
}
export function tapeMotion(result, clk, tape) {
    const tc = result.cells.get(tape);
    const info = tc?.clock ? result.clocks.get(tc.clock) : undefined;
    const moving = tc?.clock && info ? clk.map(tc.clock) : null;
    const per = info ? info.perSecond : 1;
    const pos = (x) => (moving ? moving.stepAt(Math.max(0, x)) / per : x);
    const real = (u) => (u <= 0 ? 0 : moving ? moving.q(u * per) : u);
    const speed = (x) => Math.max(1e-3, (pos(x + 0.01) - pos(Math.max(0, x - 0.01))) / (x + 0.01 - Math.max(0, x - 0.01)));
    return { pos, real, speed, moving };
}
