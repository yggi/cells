import { compileSource } from "./compile.js";
import { codeShifts } from "./program.js";
import { plan } from "./realize.js";
import { retime, windowAt } from "./schedule.js";
import { keepBar, keepBeat } from "./keepbeat.js";
import { createRenderer, DEFAULT_RATE } from "./render.js";
import { controlsOf } from "./addresses.js";
import { freeList } from "./held.js";
import { movesOf } from "./moves.js";
export const DEFAULT_WINDOW = 2048;
const patchable = (m) => !!m && 'patch' in m;
export function createPlayer(options = {}) {
    const rate = options.sampleRate ?? DEFAULT_RATE;
    const tracks = options.tracks ?? 'mix';
    const W = options.window ?? DEFAULT_WINDOW;
    if (!Number.isInteger(W) || W < 32 || W > 16384 || W % 32)
        throw new RangeError(`a window is a whole number of 32-frame blocks, 32 to 16384 frames, not ${W}`);
    const made = { sampleRate: rate, tracks, ...(options.sounds ? { sounds: options.sounds } : {}) };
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
    let pending = [];
    let begins = 0;
    const silence = (n) => ({ mix: [new Float32Array(n), new Float32Array(n)], stems: new Map() });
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
        return { base: r, moves, addresses: controls.map((c) => c.address) };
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
        const besides = current?.renderer ?? heard?.built;
        const built = result === text.base && asked.ready ? asked.ready : createRenderer(result, shifts, { ...made, ready: true, ...(besides ? { besides } : {}) });
        let offset = 0;
        let start = T;
        if (heard) {
            const anchor = T / rate;
            const bar = keepBar(heard.plan, p, anchor + heard.offset);
            if (bar) {
                start = Math.max(T, Math.ceil((bar.line - heard.offset) * rate - 1e-6));
                offset = bar.at - start / rate;
            }
            else
                offset = keepBeat(heard.plan, p, anchor + heard.offset) - anchor;
        }
        const piece = { ...asked, own, starts, result, plan: p, offset, start, built };
        pending.push(piece);
        return piece;
    };
    const load = (code, at) => {
        const r = compileSource(code, options.env, options.compile);
        compiles++;
        if (!r.ok)
            return { ok: false, diagnostics: r.diagnostics, at: null };
        const ready = createRenderer(r, codeShifts(r), { ...made, ready: true });
        const piece = place({ text: textOf(code, r, ready.live), own: new Map(), want: windowFrom(at), sets: [], turns: [], ready });
        return { ok: true, diagnostics: r.diagnostics, at: piece.start / rate };
    };
    const setStart = (free, value, when) => {
        const T = Math.max(windowFrom(when), laid);
        const from = pending.filter((x) => x.start <= T).pop() ?? current;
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
        let last = place({ text: from.text, own, want: replaces ? from.want : T, sets: replaces ? from.sets : [], turns: replaces ? from.turns : [] });
        for (const x of later) {
            const after = (Math.floor(last.start / W) + 1) * W;
            const own = new Map([...x.own].filter(([i]) => x.text.addresses[i] !== from.text.addresses[free]));
            last = place({ text: x.text, own, want: Math.max(x.want, after), sets: x.sets, turns: x.turns, ...(x.ready ? { ready: x.ready } : {}) });
        }
        return true;
    };
    const takeOver = () => {
        const next = pending.shift();
        const shifts = codeShifts(next.result);
        const renderer = current
            ? createRenderer(next.result, shifts, { ...made, from: current.renderer, built: next.built, ready: true, onBuild })
            : (() => {
                if (position === 0)
                    return next.built;
                const r = createRenderer(next.result, shifts, { ...made, ready: true, onBuild });
                r.render(position);
                return r;
            })();
        current = { ...next, renderer };
        begins = next.start / rate;
        for (const [free, value, at] of next.sets)
            renderer.set(free, value, at);
        for (const [cell, value, at] of next.turns)
            renderer.knob(cell, value, at);
    };
    const lay = (to) => {
        if (!current || to <= laid) {
            laid = Math.max(laid, to);
            return;
        }
        const from = laid / rate;
        const length = (to - laid) / rate;
        const w = windowAt(current.plan, from + current.offset, length, { begins: begins + current.offset });
        current.renderer.add(current.offset === 0 ? w.events : retime(w, from, 1).events);
        laid = to;
    };
    const render = (frames) => {
        const n = Math.max(0, Math.floor(frames));
        const mix = [new Float32Array(n), new Float32Array(n)];
        const stems = new Map();
        const end = position + n;
        playing = true;
        try {
            while (position < end) {
                if (pending[0] && position >= pending[0].start)
                    takeOver();
                if (position >= laid) {
                    let to = (Math.floor(laid / W) + 1) * W;
                    if (pending[0] && pending[0].start > laid)
                        to = Math.min(to, pending[0].start);
                    lay(to);
                }
                let stop = Math.min(end, laid);
                if (pending[0] && pending[0].start > position)
                    stop = Math.min(stop, pending[0].start);
                const got = current ? current.renderer.render(stop - position) : silence(stop - position);
                const at = n - (end - position);
                mix[0].set(got.mix[0], at);
                mix[1].set(got.mix[1], at);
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
        return { mix, stems };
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
        load,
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
        render,
        stats: () => ({ compiles, builtWhilePlaying }),
    };
}
