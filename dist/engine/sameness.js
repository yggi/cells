import { compileSource } from "./compile.js";
import { codeShifts } from "./program.js";
import { eventsBetween, plan } from "./realize.js";
import { SILENT } from "./silence.js";
import { flatten } from "./flatten.js";
import { pieceTime } from "./duration.js";
import { CELL_PARAMS, NOT_HEARD } from "./attributes.js";
import { channelTable, midiNote, router, routesOf } from "./midi.js";
import { knobNumber } from "./series.js";
import { resonatorWiring } from "./render.js";
import { tapeSpeeds } from "./schedule.js";
const stepsOf = (r, name) => flatten(r, name, codeShifts(r)).map((e) => `${e.step.toFixed(6)}:${e.duration.toFixed(6)}:${e.value + e.alter + (e.transpose ?? 0)}:${e.table}`);
export function sameNotes(a, b, names, options = {}) {
    try {
        const ra = compileSource(a, undefined, options);
        const rb = compileSource(b, undefined, options);
        if (!rb.ok)
            return false;
        return names.every((n) => stepsOf(ra, n).join(' ') === stepsOf(rb, n).join(' '));
    }
    catch {
        return false;
    }
}
export const SAMENESS_SECONDS = 60;
export const HEARD = { cents: 0.5, db: 0.1, seconds: 0.00025, silent: SILENT };
const RELATIVE = 2 ** (HEARD.cents / 1200) - 1;
const near = (a, b) => a === b || Math.abs(a - b) <= HEARD.seconds + RELATIVE * Math.max(Math.abs(a), Math.abs(b));
function alike(a, b) {
    if (typeof a === 'number' && typeof b === 'number')
        return near(a, b);
    if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object')
        return a === b;
    if (Array.isArray(a) !== Array.isArray(b))
        return false;
    const ka = Object.keys(a).filter((k) => a[k] !== undefined);
    const kb = Object.keys(b).filter((k) => b[k] !== undefined);
    return ka.length === kb.length && ka.every((k) => alike(a[k], b[k]));
}
const samePitch = (a, b) => a === b || (a > 0 && b > 0 && Math.abs(1200 * Math.log2(a / b)) <= HEARD.cents);
const sameLevel = (a, b) => Math.abs(a) < HEARD.silent ? Math.abs(b) < HEARD.silent : Math.abs(b) >= HEARD.silent && Math.sign(a) === Math.sign(b) && Math.abs(20 * Math.log10(a / b)) <= HEARD.db;
const NOISES = new Set(['white', 'pink', 'brown']);
const nine = (_, v) => (typeof v === 'number' && Number.isFinite(v) ? +v.toPrecision(9) : v);
const IN_EVENTS = new Set(['gain', 'pan', 'legato', ...NOT_HEARD]);
function soundOf(r) {
    const shifts = codeShifts(r);
    const memo = new Map();
    const of = (name, seen) => {
        if (memo.has(name))
            return memo.get(name);
        const c = r.cells.get(name);
        if (!c || seen.has(name))
            return c ? '(loop)' : name;
        const inner = new Set([...seen, name]);
        const ref = (n) => (n ? of(n, inner) : null);
        const noise = NOISES.has(String(c.params.s));
        const held = knobHeld(r, name);
        const slots = c.map?.kind === 'adsr' && Object.keys(c.paramCells).every((k) => held.has(k)) ? adsrHeld(r, name, held) : null;
        if (slots) {
            memo.set(name, slots);
            return slots;
        }
        const all = [...Object.entries(c.params), ...held];
        const noEcho = all.some(([k, v]) => k === 'delay' && v === 0);
        const params = all
            .filter(([k, v]) => !IN_EVENTS.has(k) && UNWRITTEN[k] !== v && !(noEcho && ECHO.has(k)))
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([k, v]) => [k, typeof v === 'string' && CELL_PARAMS.has(k) ? ref(v) : v]);
        const moving = Object.entries(c.paramCells)
            .filter(([k]) => !held.has(k))
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([k, m]) => {
            const k1 = m.factors.reduce((a, f) => a * (knobNumber(r, f) ?? 1), 1);
            const range = m.range && k1 !== 1 ? [m.range[0], m.range[0] + (m.range[1] - m.range[0]) * k1] : m.range;
            return [k, range, m.factors.filter((f) => knobNumber(r, f) === null).map((f) => ref(f))];
        });
        const steps = noise ? [] : flatten(r, name, shifts).map((e) => [e.step, e.duration, e.value + e.alter + (e.transpose ?? 0)]);
        const out = [
            c.map?.kind === 'table' ? ref(c.map.table) : c.map,
            noise ? null : c.freq,
            noise ? null : c.loops,
            noise ? null : c.steps,
            noise ? null : c.glide,
            c.oneshot,
            c.kit,
            ref(c.env),
            c.exciters ?? null,
            params,
            moving,
            steps,
        ];
        if (!seen.size)
            memo.set(name, out);
        return out;
    };
    return (voice) => of(voice, new Set());
}
function knobHeld(r, voice) {
    const out = new Map();
    for (const [k, pc] of Object.entries(r.cells.get(voice)?.paramCells ?? {})) {
        const held = pc.factors.map((f) => knobNumber(r, f));
        if (!held.length || held.some((w) => w === null))
            continue;
        const product = held.reduce((a, w) => a * w, 1);
        out.set(k, pc.range ? pc.range[0] + (pc.range[1] - pc.range[0]) * product : product);
    }
    return out;
}
function adsrHeld(r, name, held) {
    const c = r.cells.get(name);
    const v = c.units.map((u) => (u.atom.kind === 'note' ? u.atom.value : NaN));
    const at = ['attack', 'decay', 'sustain', 'release'].map((k, i) => held.get(k) ?? v[i]);
    return at.length === 4 && at.every((x) => Number.isFinite(x)) ? ['adsr', ...at] : null;
}
function eventParams(r, e, memo) {
    if (!e.params)
        return null;
    let held = memo.get(e.voice);
    if (!held)
        memo.set(e.voice, (held = knobHeld(r, e.voice)));
    if (!held.size)
        return e.params;
    const holds = (t, v) => t.kind === 'points' && t.points.every((x) => near(x.value, v));
    const left = Object.entries(e.params).filter(([k, t]) => !(held.has(k) && holds(t, held.get(k))));
    return left.length ? Object.fromEntries(left) : null;
}
const UNWRITTEN = { lpq: 1, hpq: 1, bpq: 1, room: 0, delay: 0 };
const ECHO = new Set(['delaytime', 'delayfeedback']);
function hearBoth(a, b, until, reading, options = {}) {
    const ra = typeof a === 'string' ? compileSource(a, undefined, options) : a;
    const rb = typeof b === 'string' ? compileSource(b, undefined, options) : b;
    if (!ra.ok || !rb.ok)
        return null;
    const to = typeof until === 'number' ? until : until(ra, rb);
    const played = (r) => {
        const p = plan(r, codeShifts(r), r.off);
        const events = eventsBetween(p, 0, to, true);
        const route = router(r, channelTable(r));
        const sent = (e) => routesOf(e.midi ? route(e) : null)
            .map((x) => {
            const m = midiNote(e, x);
            return m ? `${x?.port ?? 1}:${m.channel}:${m.note}` : '-';
        })
            .join(',');
        const memo = new Map();
        return { r, events, sent: events.map(sent), sound: soundOf(r), params: events.map((e) => eventParams(r, e, memo)), heads: tapeHeads(r, p, to) };
    };
    const pa = played(ra);
    const pb = played(rb);
    const sounds = [];
    const classOf = new Map();
    const voiceOf = (p, side) => (voice) => {
        const key = `${side}${voice}`;
        let k = classOf.get(key);
        if (k === undefined) {
            const s = p.sound(voice);
            k = sounds.findIndex((t) => alike(t, s));
            if (k < 0)
                k = sounds.push(s) - 1;
            classOf.set(key, k);
        }
        return k;
    };
    const exact = (p, side) => {
        const voice = voiceOf(p, side);
        const heads = reading === 'note' ? [] : p.heads.map((h) => `head ${JSON.stringify([h.gains, h.heard(voice)], nine)}`);
        return [
            ...p.events.map((e, i) => {
                const v = `${voice(e.voice)} ${p.sent[i]}`;
                const n = `${v} ${e.at.toFixed(5)} ${e.dur.toFixed(5)} ${e.freq.toFixed(3)}`;
                return reading === 'note' ? n : `${n} ${e.gains.map((g) => g.toFixed(5)).join(',')} ${JSON.stringify([e.bends, e.levels, p.params[i], e.env ?? null], nine)}`;
            }),
            ...heads,
        ]
            .sort()
            .join('\n');
    };
    const within = (h) => h.at < to - HEARD.seconds;
    return {
        exact: exact(pa, 'a') === exact(pb, 'b'),
        a: () => [...heard(pa, voiceOf(pa, 'a'), reading), ...headsHeard(pa.heads, voiceOf(pa, 'a'), to, reading)].filter(within).sort((x, y) => x.at - y.at),
        b: () => [...heard(pb, voiceOf(pb, 'b'), reading), ...headsHeard(pb.heads, voiceOf(pb, 'b'), to, reading)].filter(within).sort((x, y) => x.at - y.at),
    };
}
function tapeHeads(r, p, to) {
    if (!r.tapes.length)
        return [];
    const wired = resonatorWiring(r, r.off);
    const speeds = new Map(tapeSpeeds(p, 0, to).map((s) => [s.tape, s.points.map((x) => [x.at, x.speed])]));
    const of = (tape, head, where) => {
        const t = wired.tapes.find((x) => x.name === tape);
        const h = t.heads.find((x) => x.head === head);
        return (voice) => {
            const records = [...wired.records].flatMap(([v, rs]) => rs.filter((x) => x.tape === tape).map((x) => [voice(v), x.gain])).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
            const processors = Object.entries(h.processors).sort(([a], [b]) => a.localeCompare(b));
            return [
                [t.length, t.erase, t.tone, t.drive, t.hiss, t.print, t.printgap, t.dropout, t.strip ?? null],
                records,
                speeds.get(tape) ?? null,
                [h.at, h.start ?? null, h.wander, h.wanderhz, processors],
                where(voice),
            ];
        };
    };
    return [
        ...wired.returns.map((x) => ({ name: x.head, gains: x.gains, heard: of(x.tape, x.head, () => 'card') })),
        ...wired.heads.map((x) => ({ name: x.head, gains: [x.gain, x.gain], heard: of(x.tape, x.head, (voice) => ['drives', voice(x.to)]) })),
    ];
}
function headsHeard(heads, voice, to, reading) {
    if (reading === 'note')
        return [];
    return heads
        .map((h) => ({ voice: -1, name: h.name, at: 0, dur: to, freq: null, gains: h.gains, rest: h.heard(voice), sent: '' }))
        .filter((h) => h.gains.some((g) => Math.abs(g) >= HEARD.silent));
}
function sameEvents(a, b, until, reading, options = {}) {
    try {
        const both = hearBoth(a, b, until, reading, options);
        if (!both)
            return false;
        if (both.exact)
            return true;
        const [ha, hb] = [both.a(), both.b()];
        return ha.length === hb.length && unmatched(ha, hb, reading).a.length === 0;
    }
    catch {
        return false;
    }
}
function heard(p, voice, reading) {
    const out = [];
    const sorted = p.events.map((e, i) => ({ e, sent: p.sent[i], params: p.params[i] ?? null })).sort((x, y) => x.e.at - y.e.at);
    for (const { e, sent, params } of sorted) {
        const noise = NOISES.has(String(p.r.cells.get(e.voice)?.params.s));
        const h = {
            voice: voice(e.voice),
            name: e.voice,
            at: e.at,
            dur: e.dur,
            freq: noise ? null : e.freq,
            gains: reading === 'note' ? [0, 0] : e.gains,
            rest: reading === 'note' ? null : [noise ? [] : e.bends, e.levels, params, e.env ?? null],
            sent,
        };
        let j = out.length - 1;
        while (j >= 0 && h.at - out[j].at <= HEARD.seconds && !sameBut(out[j], h))
            j--;
        if (j >= 0 && h.at - out[j].at <= HEARD.seconds) {
            const g = out[j].gains;
            out[j] = { ...out[j], gains: [g[0] + h.gains[0], g[1] + h.gains[1]] };
        }
        else
            out.push(h);
    }
    return reading === 'note' ? out : out.filter((h) => h.sent !== '' || h.gains.some((g) => Math.abs(g) >= HEARD.silent));
}
const sameBut = (x, y) => x.voice === y.voice &&
    x.sent === y.sent &&
    Math.abs(x.at - y.at) <= HEARD.seconds &&
    Math.abs(x.at + x.dur - (y.at + y.dur)) <= HEARD.seconds &&
    (x.freq === null ? y.freq === null : y.freq !== null && samePitch(x.freq, y.freq)) &&
    alike(x.rest, y.rest);
function unmatched(a, b, reading) {
    const taken = new Uint8Array(b.length);
    const lost = [];
    let from = 0;
    a.forEach((x, i) => {
        while (from < b.length && b[from].at < x.at - HEARD.seconds)
            from++;
        let found = -1;
        for (let j = from; j < b.length && b[j].at <= x.at + HEARD.seconds; j++)
            if (!taken[j] && sameBut(x, b[j]) && (reading === 'note' || (sameLevel(x.gains[0], b[j].gains[0]) && sameLevel(x.gains[1], b[j].gains[1])))) {
                found = j;
                break;
            }
        if (found < 0)
            lost.push(i);
        else
            taken[found] = 1;
    });
    return { a: lost, b: [...taken.keys()].filter((j) => !taken[j]) };
}
export function samePiece(a, b, until = SAMENESS_SECONDS) {
    return sameEvents(a, b, until, 'whole');
}
export const WHOLE_PIECE_LIMIT = 1200;
export function wholeWindow(a, b) {
    const end = (r) => pieceTime(r).ends ?? SAMENESS_SECONDS;
    return Math.min(WHOLE_PIECE_LIMIT, Math.max(end(a), end(b)));
}
export function soundsIdentical(a, b, until, options) {
    return sameEvents(a, b, until ?? wholeWindow, 'whole', options);
}
export function resultsSoundIdentical(a, b, until) {
    return sameEvents(a, b, until ?? wholeWindow, 'whole');
}
export function playsSameNotes(a, b, until, options) {
    return sameEvents(a, b, until ?? wholeWindow, 'note', options);
}
export function residual(heard, model, until, options) {
    const both = hearBoth(heard, model, until ?? wholeWindow, 'note', options);
    if (!both)
        throw new Error('residual: both texts must compile');
    if (both.exact)
        return { missing: [], extra: [] };
    const [ha, hb] = [both.a(), both.b()];
    const lost = unmatched(ha, hb, 'note');
    const note = (h) => ({ voice: h.name, at: h.at, dur: h.dur, freq: h.freq });
    return { missing: lost.a.map((i) => note(ha[i])), extra: lost.b.map((j) => note(hb[j])) };
}
export function soundResidual(heard, model, until, options) {
    const both = hearBoth(heard, model, until ?? wholeWindow, 'whole', options);
    if (!both)
        throw new Error('soundResidual: both texts must compile');
    if (both.exact)
        return { missing: [], extra: [] };
    const [ha, hb] = [both.a(), both.b()];
    const lost = unmatched(ha, hb, 'whole');
    const event = (h) => ({ voice: h.name, at: h.at, dur: h.dur, freq: h.freq, gains: h.gains, rest: h.rest });
    return { missing: lost.a.map((i) => event(ha[i])), extra: lost.b.map((j) => event(hb[j])) };
}
export function stepsResidual(heard, model, names, options = {}) {
    const ra = compileSource(heard, undefined, options);
    const rb = compileSource(model, undefined, options);
    if (!ra.ok || !rb.ok)
        throw new Error('stepsResidual: both texts must compile');
    const steps = (r, n) => (r.cells.has(n) ? stepsOf(r, n) : []);
    const missing = [];
    const extra = [];
    for (const cell of names) {
        const [a, b] = [steps(ra, cell), steps(rb, cell)];
        const taken = new Uint8Array(b.length);
        let from = 0;
        for (const step of a) {
            const j = b.indexOf(step, from);
            if (j < 0)
                missing.push({ cell, step });
            else {
                taken[j] = 1;
                from = j + 1;
            }
        }
        b.forEach((step, j) => taken[j] || extra.push({ cell, step }));
    }
    return { missing, extra };
}
