import { compileSource } from "./compile.js";
import { codeShifts } from "./program.js";
import { plan } from "./realize.js";
import { retime, windowAt } from "./schedule.js";
import { keepBar, keepBeat } from "./keepbeat.js";
import { createRenderer, DEFAULT_RATE } from "./render.js";
export const DEFAULT_WINDOW = 2048;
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
    const load = (code, at) => {
        const r = compileSource(code, options.env, options.compile);
        compiles++;
        if (!r.ok)
            return { ok: false, diagnostics: r.diagnostics, at: null };
        const shifts = codeShifts(r);
        const p = plan(r, shifts, r.off);
        const built = createRenderer(r, shifts, { ...made, ready: true });
        const want = Math.max(0, Math.ceil(((at ?? position / rate) * rate - 1e-6) / W) * W);
        const T = Math.max(want, laid);
        pending = pending.filter((x) => x.start < T);
        const heard = pending[pending.length - 1] ?? current;
        let piece;
        if (!heard)
            piece = { result: r, plan: p, offset: 0, start: T, built, sets: [], turns: [] };
        else {
            const anchor = T / rate;
            const bar = keepBar(heard.plan, p, anchor + heard.offset);
            if (bar) {
                const until = bar.line - heard.offset;
                const start = Math.max(T, Math.ceil(until * rate - 1e-6));
                piece = { result: r, plan: p, offset: bar.at - start / rate, start, built, sets: [], turns: [] };
            }
            else
                piece = { result: r, plan: p, offset: keepBeat(heard.plan, p, anchor + heard.offset) - anchor, start: T, built, sets: [], turns: [] };
        }
        pending.push(piece);
        return { ok: true, diagnostics: r.diagnostics, at: piece.start / rate };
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
        set: (free, value, at) => {
            const when = at ?? position / rate;
            const waiting = pending.filter((x) => x.start <= when * rate + 1e-6).pop();
            if (!waiting)
                return current?.renderer.set(free, value, when) ?? false;
            if (!waiting.built.live.includes(free) || !Number.isFinite(value))
                return false;
            waiting.sets.push([free, value, when]);
            return true;
        },
        held: () => current?.renderer.held() ?? new Map(),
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
