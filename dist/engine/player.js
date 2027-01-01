import { compileSource } from "./compile.js";
import { codeShifts } from "./program.js";
import { stageNotes, stagePlans } from "./stages.js";
import { eventsBetween, plan, pressedNote, struckAnew } from "./realize.js";
import { retime, windowAt } from "./schedule.js";
import { keepBar, keepBeat } from "./keepbeat.js";
import { clocking, clocksBehind, physicsOf, tapeMotion } from "./clocking.js";
import { grab as grabWarp } from "./physics.js";
import { cardsOf, createRenderer, DEFAULT_RATE, struckAt } from "./render.js";
import { Inputs, INPUT_REACH } from "./inputs.js";
import { controlsOf } from "./addresses.js";
import { freeList } from "./held.js";
import { movesOf } from "./moves.js";
import { lastingAt, takeover } from "./takeover.js";
export const DEFAULT_WINDOW = 2048;
export const REACH_BACK = 60;
export const KEYS = 16;
function harmoniesOf(code, r) {
    const read = new Set();
    for (const c of r.cells.values())
        if (c.figure && c.over)
            read.add(c.over);
    const out = new Map();
    if (!read.size)
        return out;
    for (const line of code.split('\n')) {
        const name = /^&([A-Za-z_][A-Za-z0-9_]*)(?=[\s=]|$)/.exec(line)?.[1];
        if (name && read.has(name))
            out.set(name, line.trim());
    }
    return out;
}
const patchable = (m) => !!m && 'patch' in m;
export function createPlayer(options = {}) {
    const rate = options.sampleRate ?? DEFAULT_RATE;
    const tracks = options.tracks ?? 'mix';
    let mixTaps = [];
    const W = options.window ?? DEFAULT_WINDOW;
    if (!Number.isInteger(W) || W < 32 || W > 16384 || W % 32)
        throw new RangeError(`a window is a whole number of 32-frame blocks, 32 to 16384 frames, not ${W}`);
    let probing = options.probe ?? false;
    let laidOnsets = [];
    const onOnset = (o) => {
        if (probing)
            laidOnsets.push(o);
    };
    let releases = [];
    const onRelease = (r) => {
        if (probing)
            releases.push(r);
    };
    const inputs = new Inputs(rate, options.inputReach ?? INPUT_REACH);
    const made = { sampleRate: rate, tracks, onOnset, inputs, ...(options.cards ? { cards: options.cards } : {}), ...(options.sounds ? { sounds: options.sounds } : {}) };
    let compiles = 0;
    let builtWhilePlaying = 0;
    let playing = false;
    const onBuild = () => {
        if (playing)
            builtWhilePlaying++;
    };
    let position = 0;
    let laid = 0;
    let current = null;
    const hands = new Map();
    const idOf = (voice, key) => `${voice}\u0000${key ?? ''}`;
    let pending = [];
    let begins = 0;
    const silence = (n) => ({ mix: [new Float32Array(n), new Float32Array(n)], stems: new Map() });
    const frameAt = (at) => Math.max(0, Math.ceil((at ?? position / rate) * rate - 1e-6));
    const windowFrom = (at) => Math.max(0, Math.ceil(((at ?? position / rate) * rate - 1e-6) / W) * W);
    const textOf = (code, r, live) => {
        const moves = new Map();
        const paths = new Set();
        const controls = controlsOf(r, code);
        for (const c of controls) {
            if (!c.played || !c.written || live.includes(c.index) || c.scale === 'text')
                continue;
            let m = movesOf(code, r, c.index, c.spec, {
                ...(options.env ? { env: options.env } : {}),
                ...(options.compile ? { compile: options.compile } : {}),
                onCompile: () => compiles++,
            });
            if (patchable(m) && m.paths.some((x) => paths.has(x)))
                m = { free: c.index, why: 'it moves a number another control moves: a load moves it' };
            if (patchable(m))
                for (const x of m.paths)
                    paths.add(x);
            moves.set(c.index, m);
        }
        return { base: r, moves, addresses: controls.map((c) => c.address), harmonies: harmoniesOf(code, r) };
    };
    const place = (asked) => {
        const T = Math.max(asked.want, laid);
        const dropped = pending.filter((x) => x.start >= T);
        pending = pending.filter((x) => x.start < T);
        const heard = pending[pending.length - 1] ?? current;
        const { text } = asked;
        const now = freeList(text.base);
        const carry = (from, values, into) => {
            const was = freeList(from.text.base);
            for (const [free, value] of values) {
                const i = text.addresses.indexOf(from.text.addresses[free]);
                const a = was[free];
                const b = now[i];
                if (i < 0 || !patchable(text.moves.get(i)) || !a || !b)
                    continue;
                if (a.value === b.value && a.lo === b.lo && a.hi === b.hi)
                    into.set(i, value);
            }
        };
        const own = new Map();
        for (const x of dropped)
            carry(x, x.own, own);
        for (const [i, value] of asked.own)
            own.set(i, value);
        const starts = new Map();
        if (heard)
            carry(heard, heard.starts, starts);
        for (const [i, value] of own)
            starts.set(i, value);
        let result = text.base;
        for (const [free, value] of starts)
            result = text.moves.get(free).patch(value, result);
        const shifts = codeShifts(result);
        const p = plan(result, shifts, result.off);
        if (probing === 'stages')
            stagePlans(p);
        const besides = current?.renderer ?? heard?.built;
        const built = result === text.base && asked.ready ? asked.ready : createRenderer(result, shifts, { ...made, ready: true, ...(besides ? { besides } : {}) });
        let offset = 0;
        let start = T;
        const seek = asked.from === undefined ? undefined : Number.isFinite(p.end) && p.end > 0 ? ((asked.from % p.end) + p.end) % p.end : Math.max(0, asked.from);
        if (seek !== undefined)
            offset = seek - T / rate;
        else if (heard && !asked.fed) {
            const anchor = T / rate;
            const bar = keepBar(heard.plan, p, anchor + heard.offset);
            if (bar) {
                start = Math.max(T, Math.floor((bar.line - heard.offset) * rate + 1e-6));
                offset = bar.at - (bar.line - heard.offset);
            }
            else
                offset = keepBeat(heard.plan, p, anchor + heard.offset) - anchor;
        }
        const behind = new Map();
        if (seek === undefined && heard && heard.text === text) {
            const kept = keptClocks(heard.result, result);
            for (const c of kept) {
                const by = offset - heard.offset + (heard.behind.get(c) ?? 0);
                if (Math.abs(by) > 1e-12)
                    behind.set(c, by);
            }
            if (behind.size)
                clocksBehind(result, shifts, behind);
        }
        let strike = [];
        if (seek !== undefined && seek > 0 && !asked.fed) {
            const under = [...struckAt(eventsBetween(p, Math.max(0, seek - REACH_BACK), seek, true, { begins: seek }), seek).filter((e) => !e.lasting), ...lastingAt(p, seek)];
            if (under.length)
                strike = retime({ from: seek, to: seek, events: under, tapes: [], clock: null }, T / rate, 1).events;
        }
        let planned = p;
        let keep = [];
        if (!(seek !== undefined && seek > 0) && heard && !asked.fed) {
            const at = start / rate + offset;
            const t = takeover(heard.plan, p, start / rate + heard.offset, at);
            planned = t.plan;
            keep = t.keep.map((w) => ({ voice: w.voice, freq: w.freq }));
            if (t.strike.length)
                strike = retime({ from: at, to: at, events: [...t.strike], tapes: [], clock: null }, start / rate, 1).events;
        }
        if (heard && seek === undefined && !asked.fed) {
            const anew = [];
            const carried = new Map();
            for (const [name, line] of text.harmonies) {
                const was = heard.text.harmonies.get(name);
                if (was === undefined)
                    continue;
                if (was !== line)
                    anew.push(name);
                else if (heard.plan.struck?.has(name))
                    carried.set(name, heard.plan.struck.get(name) - heard.offset + offset);
            }
            if (anew.length || carried.size)
                planned = struckAnew({ ...planned, struck: carried }, anew, start / rate + offset);
        }
        const piece = {
            ...asked,
            own,
            starts,
            result,
            plan: planned,
            offset,
            start,
            built,
            behind,
            strike,
            ...(keep.length ? { keep } : {}),
            ...(seek !== undefined ? { heardFrom: seek } : {}),
        };
        pending.push(piece);
        return piece;
    };
    const load = (code, at, how = {}) => {
        const r = compileSource(code, options.env, how.trim === undefined ? options.compile : { ...options.compile, trim: how.trim });
        compiles++;
        if (!r.ok)
            return { ok: false, diagnostics: r.diagnostics, at: null };
        if (how.from !== undefined && !Number.isFinite(how.from))
            throw new RangeError(`a seek's from is a second of the piece, not ${how.from}`);
        const ready = createRenderer(r, codeShifts(r), { ...made, ready: true });
        const seek = how.from !== undefined ? { from: how.from } : {};
        const piece = place({
            text: textOf(code, r, ready.live),
            own: new Map(),
            want: how.fed ? frameAt(at) : windowFrom(at),
            sets: [],
            turns: [],
            ready,
            ...seek,
            ...(how.fed ? { fed: true } : {}),
        });
        if (how.paused)
            pauseAt(true, piece.start / rate);
        return {
            ok: true,
            diagnostics: r.diagnostics,
            at: piece.start / rate,
            ...(piece.heardFrom !== undefined ? { from: piece.heardFrom } : {}),
            ...(options.cards ? { cards: cardsOf(r).slice(0, options.cards) } : {}),
        };
    };
    const setStart = (free, value, when) => {
        const T = Math.max(windowFrom(when), laid);
        const from = pending.filter((x) => x.want <= T).pop() ?? current;
        if (!from || !Number.isFinite(value))
            return false;
        const m = from.text.moves.get(free);
        if (!patchable(m))
            return false;
        const spec = freeList(from.text.base)[free];
        const later = pending.filter((x) => x.start >= T && x !== from);
        pending = pending.filter((x) => x.start < T);
        const replaces = from !== current && from.start >= T;
        const own = new Map(replaces ? from.own : []).set(free, Math.min(spec.hi, Math.max(spec.lo, value)));
        const seek = replaces && from.from !== undefined ? { from: from.from } : {};
        const fed = from.fed ? { fed: true } : {};
        let last = place({ text: from.text, own, want: replaces ? from.want : T, sets: replaces ? from.sets : [], turns: replaces ? from.turns : [], ...seek, ...fed });
        for (const x of later) {
            const after = (Math.floor(last.start / W) + 1) * W;
            const own = new Map([...x.own].filter(([i]) => x.text.addresses[i] !== from.text.addresses[free]));
            last = place({
                text: x.text,
                own,
                want: Math.max(x.want, after),
                sets: x.sets,
                turns: x.turns,
                ...(x.ready ? { ready: x.ready } : {}),
                ...(x.from !== undefined ? { from: x.from } : {}),
                ...(x.fed ? { fed: true } : {}),
            });
        }
        return true;
    };
    const takeOver = () => {
        const next = pending.shift();
        const was = current?.renderer.pressed ?? [];
        const shifts = codeShifts(next.result);
        const renderer = current
            ? createRenderer(next.result, shifts, {
                ...made,
                from: current.renderer,
                built: next.built,
                onRelease,
                ready: true,
                onBuild,
                ...(next.from !== undefined ? { seek: true } : {}),
                ...(next.keep ? { keep: next.keep } : {}),
            })
            : (() => {
                if (position === 0)
                    return next.built;
                const r = createRenderer(next.result, shifts, { ...made, ready: true, onBuild });
                r.render(position);
                return r;
            })();
        current = { ...next, renderer };
        begins = next.start / rate;
        if (standing !== null)
            standing = Math.max(standing, next.start);
        if (mixTaps.length)
            renderer.tapMixes(mixTaps);
        if (next.strike.length)
            renderer.add(next.strike);
        for (const [free, value, at] of next.sets)
            renderer.set(free, value, at);
        for (const [cell, value, at] of next.turns)
            renderer.knob(cell, value, at);
        const still = new Set(renderer.pressed);
        const gone = new Set(was.filter((id) => !still.has(id)));
        for (const [voice, ks] of hands) {
            const left = ks.filter((k) => !gone.has(k.id));
            if (left.length)
                hands.set(voice, left);
            else
                hands.delete(voice);
        }
    };
    const queue = [];
    const frameOf = (when) => Math.ceil(when * rate - 1e-6);
    const give = (h) => {
        if ('pause' in h) {
            const at = h.frame / rate;
            if (h.pause) {
                standing = h.frame;
                if (current) {
                    current.renderer.hush(at);
                    for (const tape of current.renderer.soundTapes)
                        current.renderer.scrub(tape, reelHeld(current, tape, at), at);
                }
            }
            else if (standing !== null) {
                if (current) {
                    current = { ...current, offset: current.offset - (h.frame - standing) / rate };
                    for (const tape of current.renderer.soundTapes)
                        current.renderer.scrub(tape, null, at);
                }
                standing = null;
            }
            return;
        }
        if (!current)
            return;
        if ('laid' in h) {
            const w = h.laid;
            const late = w.events.filter((e) => Math.ceil(e.at * rate - 1e-6) < position).length;
            laidLate += late;
            current.renderer.add(w.events);
            if (w.tapes.length)
                current.renderer.speed(w.tapes);
            if (w.motions?.length)
                current.renderer.move(w.motions);
        }
        else if ('body' in h)
            current.renderer.touch(h.body, h.hand, h.at);
        else if ('tape' in h)
            current.renderer.scrub(h.tape, h.delays, h.at);
        else if ('clock' in h) {
            const w = physicsOf(current.plan.result, current.plan.statics, h.clock);
            if (w)
                grabWarp(current.plan.result, w, h.at + current.offset, h.speed);
        }
        else if ('note' in h)
            current.renderer.press(h.id, h.note);
        else
            current.renderer.release(h.id, h.at);
    };
    const hand = (h) => {
        if (h.frame <= laid && current && !pending.some((x) => x.start <= h.frame))
            return give(h);
        let i = queue.length;
        while (i > 0 && queue[i - 1].frame > h.frame)
            i--;
        queue.splice(i, 0, h);
    };
    const due = () => {
        while (queue[0] && queue[0].frame <= laid)
            give(queue.shift());
    };
    const inForce = (f) => pending.filter((x) => x.start <= f + 1e-6).pop() ?? current;
    const press = (voice, key, velocity, at) => {
        const when = Math.max(at ?? position / rate, position / rate);
        const piece = inForce(when * rate);
        if (!piece)
            return { ok: false, why: 'nothing is loaded', at: null };
        const got = pressedNote(piece.plan, { voice, ...(key !== undefined ? { key } : {}), velocity, at: when + piece.offset });
        if (typeof got === 'string')
            return { ok: false, why: got, at: null };
        const note = piece.offset === 0 ? got : retime({ from: when + piece.offset, to: when + piece.offset, events: [got], tapes: [], clock: null }, when, 1).events[0];
        const k = key ?? null;
        const id = idOf(voice, k);
        const frame = frameOf(when);
        const ks = (hands.get(voice) ?? []).filter((x) => {
            if (x.off && x.off.frame <= frame)
                return false;
            if (x.id === id)
                unqueue(x.off);
            return x.id !== id;
        });
        let stole;
        if (ks.length >= KEYS) {
            const oldest = ks.shift();
            unqueue(oldest.off);
            letGo(oldest.id, when);
            stole = oldest.key;
        }
        hand({ id, note, frame });
        ks.push({ key: k, id });
        hands.set(voice, ks);
        return { ok: true, at: when, ...(stole !== undefined ? { stole } : {}) };
    };
    const touch = (body, h, at) => {
        const when = Math.max(at ?? position / rate, position / rate);
        const piece = inForce(when * rate);
        if (!piece)
            return { ok: false, why: 'nothing is loaded', at: null };
        const exciters = (piece === current ? current.renderer : piece.built).bodies.get(body);
        if (exciters === undefined)
            return { ok: false, why: `${body} is no resonator the piece playing sounds`, at: null };
        if (h.kind === 'strike' && !(Number.isInteger(h.exciter) && h.exciter >= 0 && h.exciter < exciters))
            return { ok: false, why: `${body} has ${exciters} exciter${exciters === 1 ? '' : 's'}: no exciter ${h.exciter}`, at: null };
        hand({ body, hand: h, at: when, frame: frameOf(when) });
        return { ok: true, at: when };
    };
    let standing = null;
    let asked = false;
    const pauseAt = (on, at) => {
        if (on === asked)
            return false;
        asked = on;
        const when = Math.max(at ?? position / rate, position / rate);
        hand({ pause: on, frame: frameOf(when) });
        return true;
    };
    const grab = (cell, speed, at) => {
        const when = Math.max(at ?? position / rate, position / rate);
        const piece = inForce(when * rate);
        if (!piece)
            return { ok: false, why: 'nothing is loaded', at: null };
        if (!physicsOf(piece.plan.result, piece.plan.statics, cell))
            return { ok: false, why: `${cell} is no physical clock of the piece playing (a meter with a motor, a belted cell)`, at: null };
        if (speed !== null && !Number.isFinite(speed))
            return { ok: false, why: `a hand pulls toward a speed, not ${speed}`, at: null };
        hand({ clock: cell, speed, at: when, frame: frameOf(when) });
        return { ok: true, at: when };
    };
    const reelHeld = (piece, tape, when, u) => {
        const motion = tapeMotion(piece.plan.result, clocking(piece.plan.result, piece.plan.statics), tape);
        const now = when + piece.offset;
        const at = u ?? motion.pos(now);
        return (a) => now - motion.real(at - a);
    };
    const scrub = (tape, u, at) => {
        const when = Math.max(at ?? position / rate, position / rate);
        const piece = inForce(when * rate);
        if (!piece)
            return { ok: false, why: 'nothing is loaded', at: null };
        if (!(piece === current ? current.renderer : piece.built).soundTapes.includes(tape))
            return { ok: false, why: `${tape} is no sound tape the piece playing sounds`, at: null };
        if (u !== null && !Number.isFinite(u))
            return { ok: false, why: `a reel is held at a tape-second, not ${u}`, at: null };
        hand({ tape, delays: u === null ? null : reelHeld(piece, tape, when, u), at: when, frame: frameOf(when) });
        return { ok: true, at: when };
    };
    let laidLate = 0;
    const layWindow = (w, at, scale) => {
        const when = at ?? position / rate;
        if (!Number.isFinite(when) || !Number.isFinite(scale) || scale <= 0)
            return { ok: false, why: `a window is laid at a second, stretched by more than 0, not at ${at} by ${scale}`, at: null };
        if (!inForce(Math.max(when, position / rate) * rate))
            return { ok: false, why: 'nothing is loaded', at: null };
        const laidThere = retime(w, when, scale);
        const first = laidThere.events.reduce((t, e) => Math.min(t, e.at), when);
        hand({ laid: laidThere, frame: Math.max(position, frameOf(first)) });
        return { ok: true, at: when };
    };
    const letGo = (id, when) => {
        const h = { id, at: when, frame: frameOf(when) };
        hand(h);
        return h;
    };
    const unqueue = (h) => {
        const i = h ? queue.indexOf(h) : -1;
        if (i >= 0)
            queue.splice(i, 1);
    };
    const heldAt = (voice, frame) => {
        const ks = (hands.get(voice) ?? []).filter((x) => !x.off || x.off.frame > frame);
        if (ks.length)
            hands.set(voice, ks);
        else
            hands.delete(voice);
        return ks;
    };
    const release = (voice, key, at) => {
        const id = idOf(voice, key ?? null);
        const when = Math.max(at ?? position / rate, position / rate);
        const frame = frameOf(when);
        const ks = heldAt(voice, position);
        const held = ks.find((x) => x.id === id);
        const piece = inForce(when * rate);
        if (!piece || !held || (held.off && held.off.frame <= frame))
            return false;
        unqueue(held.off);
        held.off = letGo(id, when);
        return true;
    };
    const lay = (to) => {
        if (!current || to <= laid || standing !== null || current.fed) {
            laid = Math.max(laid, to);
            return;
        }
        const from = laid / rate;
        const length = (to - laid) / rate;
        const w = windowAt(current.plan, from + current.offset, length, { begins: begins + current.offset });
        const laidWindow = current.offset === 0 ? w : retime(w, from, 1);
        current.renderer.add(laidWindow.events);
        if (laidWindow.tapes.length)
            current.renderer.speed(laidWindow.tapes);
        if (laidWindow.motions?.length)
            current.renderer.move(laidWindow.motions);
        if (probing === 'stages')
            for (const { voice, stage, at, end, freq, level } of stageNotes(current.plan, from + current.offset, to / rate + current.offset))
                laidOnsets.push({ frame: frameOf(at - current.offset), end: frameOf(end - current.offset), voice, freq, level, stage });
        laid = to;
    };
    const render = (frames) => {
        const n = Math.max(0, Math.floor(frames));
        const mix = [new Float32Array(n), new Float32Array(n)];
        const stems = new Map();
        const cards = options.cards ? Array.from({ length: options.cards }, () => [new Float32Array(n), new Float32Array(n)]) : undefined;
        const end = position + n;
        playing = true;
        try {
            while (position < end) {
                if (pending[0] && position >= pending[0].start)
                    takeOver();
                if (position >= laid) {
                    due();
                    let to = (Math.floor(laid / W) + 1) * W;
                    if (pending[0] && pending[0].start > laid)
                        to = Math.min(to, pending[0].start);
                    if (queue[0] && queue[0].frame > laid)
                        to = Math.min(to, queue[0].frame);
                    to = Math.min(to, end);
                    lay(to);
                }
                let stop = Math.min(end, laid);
                if (pending[0] && pending[0].start > position)
                    stop = Math.min(stop, pending[0].start);
                const got = current ? current.renderer.render(stop - position) : silence(stop - position);
                const at = n - (end - position);
                mix[0].set(got.mix[0], at);
                mix[1].set(got.mix[1], at);
                for (const [i, card] of got.cards?.entries() ?? [])
                    for (const c of [0, 1])
                        cards[i][c].set(card[c], at);
                for (const [name, ch] of got.stems) {
                    let s = stems.get(name);
                    if (!s)
                        stems.set(name, (s = [new Float32Array(n), new Float32Array(n)]));
                    s[0].set(ch[0], at);
                    s[1].set(ch[1], at);
                }
                position = stop;
            }
        }
        finally {
            playing = false;
        }
        return { mix, stems, ...(cards ? { cards } : {}) };
    };
    return {
        sampleRate: rate,
        window: W,
        get position() {
            return position;
        },
        get result() {
            return current?.result ?? null;
        },
        get live() {
            return current?.renderer.live ?? [];
        },
        get diagnostics() {
            return current?.renderer.diagnostics ?? [];
        },
        load: (code, at, how) => load(code, at, how),
        get starts() {
            return current ? [...current.text.moves.values()].filter(patchable).map((m) => m.free) : [];
        },
        set: (free, value, at) => {
            const when = at ?? position / rate;
            const waiting = pending.filter((x) => x.start <= when * rate + 1e-6).pop();
            const piece = waiting ?? current;
            if (piece && patchable(piece.text.moves.get(free)))
                return setStart(free, value, when);
            if (!waiting)
                return current?.renderer.set(free, value, when) ?? false;
            if (!waiting.built.live.includes(free) || !Number.isFinite(value))
                return false;
            waiting.sets.push([free, value, when]);
            return true;
        },
        held: () => new Map([...(current?.renderer.held() ?? []), ...(current?.starts ?? [])]),
        get knobs() {
            return current?.renderer.knobs ?? [];
        },
        knob: (cell, value, at) => {
            const when = at ?? position / rate;
            const waiting = pending.filter((x) => x.start <= when * rate + 1e-6).pop();
            if (!waiting)
                return current?.renderer.knob(cell, value, when) ?? false;
            if (!waiting.built.knobs.includes(cell) || !Number.isFinite(value))
                return false;
            waiting.turns.push([cell, value, when]);
            return true;
        },
        turned: () => current?.renderer.turned() ?? new Map(),
        press: (voice, key, velocity = 1, at) => press(voice, key, velocity, at),
        release: (voice, key, at) => release(voice, key, at),
        pressed: () => new Map([...hands].flatMap(([v]) => (heldAt(v, position).length ? [[v, hands.get(v).map((k) => k.key)]] : []))),
        strike: (resonator, x = 0.5, exciter = 0, at) => touch(resonator, { kind: 'strike', x: Math.min(1, Math.max(0, x)), exciter }, at),
        damp: (resonator, on, at) => touch(resonator, { kind: 'damp', on }, at),
        bow: (resonator, amount, at) => touch(resonator, { kind: 'bow', amount }, at),
        scrub: (tape, u, at) => scrub(tape, u, at),
        grab: (cell, speed, at) => grab(cell, speed, at),
        lay: (window, at, scale = 1) => layWindow(window, at, scale),
        pause: (at) => pauseAt(true, at),
        play: (at) => pauseAt(false, at),
        get paused() {
            return asked;
        },
        render,
        tapMixes: (names) => {
            if (tracks !== 'voices')
                throw new RangeError("a mix cell is tapped where the player renders voices ('voices')");
            mixTaps = [...names];
            return current?.renderer.tapMixes(mixTaps) ?? [];
        },
        probe: (on) => {
            probing = on;
            if (on === 'stages')
                for (const x of [current, ...pending])
                    if (x)
                        stagePlans(x.plan);
            if (!on)
                [laidOnsets, releases] = [[], []];
        },
        onsets: () => {
            const got = laidOnsets;
            laidOnsets = [];
            return got;
        },
        released: () => {
            const got = releases;
            releases = [];
            return got;
        },
        input: (name, at, channels) => inputs.write(name, at, channels),
        take: (name, from, to) => {
            const a = Math.round(from * rate);
            const b = to === undefined ? position : Math.round(to * rate);
            const got = inputs.get(name);
            if (got)
                return got.take(a, b);
            if (!(b >= a && a >= 0))
                throw new RangeError(`a take is seconds from ≤ to, not ${from} to ${to}`);
            return { rate, channels: [new Float32Array(b - a), new Float32Array(b - a)] };
        },
        stats: () => ({ compiles, builtWhilePlaying, inputLate: inputs.stats().late, inputLost: inputs.stats().lost, laidLate }),
    };
}
function keptClocks(before, after) {
    const same = new Map();
    const kept = (name, depth = 0) => {
        const known = same.get(name);
        if (known !== undefined)
            return known;
        same.set(name, false);
        const a = before.clocks.get(name);
        const b = after.clocks.get(name);
        const c = after.cells.get(name);
        let ok = depth < 32 && !!c === !!before.cells.get(name);
        if (ok && b?.tap)
            ok = kept(b.tap.meter, depth + 1);
        else if (ok && b)
            ok =
                !!a &&
                    a.perSecond === b.perSecond &&
                    a.positional === b.positional &&
                    (!b.belt || kept(b.belt.driver, depth + 1)) &&
                    a.lean?.share === b.lean?.share &&
                    (!b.lean || kept(b.lean.driver, depth + 1));
        else if (ok && a)
            ok = false;
        if (ok && c?.step)
            ok = kept(c.step.driver, depth + 1);
        same.set(name, ok);
        return ok;
    };
    return [...after.clocks].filter(([name, clock]) => !clock.tap && kept(name)).map(([name]) => name);
}
