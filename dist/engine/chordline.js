import { clocking, EPS } from "./clocking.js";
import { voicedTones } from "./flatten.js";
import { sectionTime } from "./sectiontime.js";
import { semitones } from "./helix.js";
import { leadTones } from "./lead.js";
import { chordsOn, ownNote, pitchOf, placeOf } from "./series.js";
const KEPT = 4096;
const KEPT_LINES = 256;
function restSteps(p, line, m) {
    const rests = [];
    const read = (name, seen) => {
        for (const { atom: a, elongate, repeat } of p.result.cells.get(name)?.units ?? [])
            for (let i = 0; i < repeat; i++)
                if (a.kind === 'rest')
                    rests.push(elongate);
                else if (a.kind === 'ref' && !seen.includes(a.name))
                    read(a.name, [...seen, a.name]);
    };
    read(line, [line]);
    if (!rests.length)
        return [];
    const out = [];
    let end = 0;
    for (const next of [...m.events.map((e) => ({ at: e.step, to: e.step + e.duration })), { at: m.period, to: m.period }].sort((a, b) => a.at - b.at)) {
        for (let t = end; t < next.at - EPS; t += rests.shift() ?? Infinity)
            out.push(t);
        end = Math.max(end, next.to);
    }
    return out;
}
function alike(one) {
    const n = one.steps.length;
    return { lap: (k) => ({ ...one, first: k * n }), lapOf: (turn) => Math.floor(turn / n) };
}
function counted(ratcheted, base, laid) {
    const [on, back] = [[], []];
    const lap = (k) => {
        while (k >= on.length) {
            const last = on.at(-1);
            on.push(laid(ratcheted(on.length, base), last ? last.first + last.steps.length : 0));
        }
        while (-k > back.length) {
            const one = laid(ratcheted(-back.length - 1, base), 0);
            back.push({ ...one, first: (back.at(-1)?.first ?? 0) - one.steps.length });
        }
        return k < 0 ? back[-k - 1] : on[k];
    };
    return {
        lap,
        lapOf: (turn) => {
            if (turn < 0) {
                let k = -1;
                while (lap(k).first > turn)
                    k--;
                return k;
            }
            while (!on.length || on.at(-1).first + on.at(-1).steps.length <= turn)
                lap(on.length);
            let [lo, hi] = [0, on.length - 1];
            while (lo < hi) {
                const mid = (lo + hi + 1) >>> 1;
                if (on[mid].first <= turn)
                    lo = mid;
                else
                    hi = mid - 1;
            }
            return lo;
        },
    };
}
const linesOf = new WeakMap();
function strikesOf(p, line, when, shift = 0) {
    const section = sectionTime(p.result, p.statics, line, when);
    let lines = linesOf.get(p);
    if (!lines)
        linesOf.set(p, (lines = new Map()));
    const key = `${line}|${shift}|${section?.base ?? ''}`;
    let s = lines.get(key);
    if (!s) {
        const own = p.seriesOf(line, null, shift);
        const m = section ? { ...own, section: undefined, base: section.base * own.rate } : own;
        const laid = (events, first) => {
            const starts = events.length ? [...events.map((e) => e.step), ...restSteps(p, line, { ...m, events })] : [];
            const steps = starts.sort((a, b) => a - b).filter((x, i, all) => i === 0 || x - all[i - 1] >= EPS);
            return { first, steps, events, lasts: steps.map((x) => Math.max(0, ...events.filter((e) => Math.abs(e.step - x) < EPS).map((e) => e.duration))) };
        };
        if (lines.size >= KEPT_LINES)
            lines.delete(lines.keys().next().value);
        lines.set(key, (s = { m, ...(m.ratcheted ? counted(m.ratcheted, m.base, laid) : alike(laid(m.events, 0))), struck: new Map() }));
    }
    return { s, at: section?.at ?? when };
}
function turnAt(p, { m, lap: lapAt }, at) {
    if (!m.events.length)
        return { turn: 0, rests: true };
    if (!m.clock)
        return { turn: 0, rests: false };
    const c = clocking(p.result, p.statics).map(m.clock).stepAt(Math.max(0, at)) * m.rate - (m.base ?? 0);
    if (!Number.isFinite(c))
        return { turn: 0, rests: false };
    const lap = Math.floor((c + EPS) / m.period);
    const local = c - lap * m.period;
    const { first, steps, lasts } = lapAt(lap);
    let g = steps.length - 1;
    while (g >= 0 && steps[g] > local + EPS)
        g--;
    const on = g < 0 ? lapAt(lap - 1) : null;
    const since = on ? local + m.period - on.steps.at(-1) : local - steps[g];
    return { turn: first + g, rests: since >= (on ? on.lasts.at(-1) : lasts[g]) - EPS };
}
function written(p, { m, lap: lapAt, lapOf }, turn) {
    const lap = lapOf(turn);
    const { first, steps, events } = lapAt(lap);
    const step = steps[turn - first];
    const at = m.clock
        ? clocking(p.result, p.statics)
            .map(m.clock)
            .q(Math.max(0, (m.base ?? 0) + lap * m.period + step) / (m.rate || 1))
        : 0;
    const tones = [];
    for (const x of events) {
        if (Math.abs(x.step - step) >= EPS)
            continue;
        const e = m.drawn ? m.drawn(x, lap, m.base) : x;
        if (!e || !Number.isFinite(at))
            continue;
        const k = chordsOn(p, e, at);
        for (let nth = 0; nth < k; nth++) {
            const semis = pitchOf(p, e, at, nth);
            if (!Number.isFinite(semis) || (e.words?.each && tones.some((t) => Math.abs(t.semis - semis) < 0.01)))
                continue;
            tones.push({ e, nth, semis });
        }
    }
    const { at: of, to } = placedLate(tones);
    of.forEach((i, j) => (tones[i] = { ...tones[i], semis: to[j] }));
    return { turn, at, tones };
}
export function placedLate(tones) {
    const at = tones.flatMap((t, i) => (t.e.voiced ? [i] : []));
    return {
        at,
        to: at.length
            ? voicedTones(at.map((i) => tones[i].semis), tones[at[0]].e.voiced)
            : [],
    };
}
function struckAt(p, line, s, turn) {
    const c = p.result.cells.get(line);
    const keep = (x) => {
        if (s.struck.size >= KEPT)
            s.struck.delete(s.struck.keys().next().value);
        s.struck.set(x.turn, x);
        return x;
    };
    const wordsOf = (x) => ({ lead: c.lead ?? x.tones[0]?.e.words?.lead });
    const chain = [];
    let before;
    for (let t = turn; t >= Math.min(turn, 0); t--) {
        before = s.struck.get(t);
        if (before?.tones.length || (before && t === turn))
            break;
        before = undefined;
        const one = written(p, s, t);
        chain.push(one);
        if (one.tones.length && !wordsOf(one).lead)
            break;
    }
    for (const one of chain.reverse()) {
        const range = wordsOf(one).lead?.range;
        let led = one;
        if (wordsOf(one).lead && before?.tones.length && one.tones.length) {
            const as = one.tones.map((t) => t.semis);
            const to = leadTones(as, before.tones.map((t) => t.semis), range ?? [Math.min(...as) - 12, Math.max(...as) + 12]);
            led = { ...one, tones: one.tones.map((t, i) => ({ ...t, semis: to[i] })) };
        }
        keep(led);
        if (led.tones.length || led.turn === turn)
            before = led;
    }
    return before ?? { turn, at: 0, tones: [] };
}
export function chordAt(p, line, at, turns = 0, shift = 0) {
    const { s, at: when } = strikesOf(p, line, at, shift);
    const now = turnAt(p, s, when);
    let struck = { turn: now.turn, at: 0, tones: [] };
    const most = s.m.events.length ? s.lap(s.lapOf(now.turn)).steps.length : -1;
    for (let back = 0; back <= most && !struck.tones.length; back++)
        struck = struckAt(p, line, s, now.turn + turns - back);
    return { ...struck, rests: now.rests };
}
export function strikesIn(p, line, from, to, shift = 0) {
    const out = [];
    for (let t = from;;) {
        const section = sectionTime(p.result, p.statics, line, t);
        const end = Math.min(to, section?.until ?? Infinity);
        const { s } = strikesOf(p, line, t, shift);
        if (!s.m.clock || !s.m.events.length)
            return out;
        if (!section || section.on) {
            const tm = clocking(p.result, p.statics).map(s.m.clock);
            if (t > from + EPS)
                out.push(t);
            for (let turn = turnAt(p, s, t).turn + 1;; turn++) {
                const k = s.lapOf(turn);
                const { first, steps } = s.lap(k);
                const at = tm.q(((s.m.base ?? 0) + k * s.m.period + steps[turn - first]) / s.m.rate);
                if (!(at < end - EPS))
                    break;
                if (at > t + EPS)
                    out.push(at);
            }
        }
        if (end >= to - EPS || end <= t)
            return out;
        t = end;
    }
}
export function chordEntry(p, line, at, x, turns, alter) {
    const { tones, at: struck, turn } = chordAt(p, line, at, turns);
    if (!tones.length)
        return { root: line, position: NaN };
    const i = Math.floor(x);
    const { s, at: when } = strikesOf(p, line, at);
    const now = turnAt(p, s, when).turn;
    const from = s.lapOf(now);
    const c = p.result.cells.get(line);
    const walked = Math.floor(i / tones.length);
    const lap = (c.bound === null ? walked : c.bound === 0 ? 0 : walked - Math.floor(walked / c.bound) * c.bound) +
        (now - s.lap(from).first + turns >= 0 ? Math.max(0, s.lapOf(turn) - from) : s.lapOf(turn) - from);
    const { e, nth, semis } = tones[c.bound === 0 ? 0 : i - walked * tones.length];
    const up = lap * (p.result.cells.get(e.table)?.cycle ?? 12) + alter;
    const own = ownNote(p, e, struck, nth);
    const plain = placeOf(p, e, struck, own);
    const r = placeOf(p, up ? { ...e, value: e.value + up, ...(e.via ? { via: { ...e.via, add: e.via.add + up } } : {}) } : e, struck, own);
    if (!plain || !r)
        return { root: line, position: NaN };
    const step = semitones(p.result, r.root, 1) - semitones(p.result, r.root, 0);
    return { root: r.root, position: r.position + (semis - semitones(p.result, plain.root, plain.position)) / step };
}
