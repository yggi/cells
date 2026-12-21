import { compileSource } from "./compile.js";
import { freeList, withHeld } from "./held.js";
const SKIP = new Set(['diagnostics', 'unknown', 'span', 'spans', 'paramSpans', 'plugins', 'frees', 'expanded']);
const ON_LINE = 1e-5;
const kindOf = (x) => (x === null ? 'null' : x instanceof Map ? 'map' : Array.isArray(x) ? 'array' : typeof x);
function diff(x0, x1, x2, v, path, out) {
    const k = kindOf(x0);
    if (k !== kindOf(x1) || k !== kindOf(x2))
        return `${path.join('.')} changes kind`;
    if (k === 'number') {
        const [a0, a1, a2] = [x0, x1, x2];
        if (Object.is(a0, a1) && Object.is(a0, a2))
            return null;
        if (![a0, a1, a2].every(Number.isFinite))
            return `${path.join('.')} isn't a finite number`;
        for (const inverse of [false, true]) {
            const [u0, u1, u2] = inverse ? v.map((x) => 1 / x) : v;
            const b = (a1 - a0) / (u1 - u0);
            const a = a0 - b * u0;
            if (Math.abs(a + b * u2 - a2) <= ON_LINE * Math.max(1, Math.abs(a2))) {
                out.push({ path: [...path], a, b, inverse });
                return null;
            }
        }
        return `${path.join('.')} moves neither with the value nor with its inverse`;
    }
    if (k === 'map') {
        const [m0, m1, m2] = [x0, x1, x2];
        if (m0.size !== m1.size || m0.size !== m2.size)
            return `${path.join('.')} changes size`;
        for (const [key, y0] of m0) {
            if (!m1.has(key) || !m2.has(key))
                return `${path.join('.')} changes its keys`;
            const why = diff(y0, m1.get(key), m2.get(key), v, [...path, String(key)], out);
            if (why)
                return why;
        }
        return null;
    }
    if (k === 'array') {
        const [l0, l1, l2] = [x0, x1, x2];
        if (l0.length !== l1.length || l0.length !== l2.length)
            return `${path.join('.')} changes length`;
        for (let i = 0; i < l0.length; i++) {
            const why = diff(l0[i], l1[i], l2[i], v, [...path, i], out);
            if (why)
                return why;
        }
        return null;
    }
    if (k === 'object') {
        const [o0, o1, o2] = [x0, x1, x2];
        const keys = Object.keys(o0).filter((key) => !SKIP.has(key));
        for (const key of new Set([...keys, ...Object.keys(o1).filter((key) => !SKIP.has(key))])) {
            const why = diff(o0[key], o1[key], o2[key], v, [...path, key], out);
            if (why)
                return why;
        }
        return null;
    }
    return x0 === x1 && x0 === x2 ? null : `${path.join('.')} changes`;
}
function setAt(x, path, i, value) {
    if (i === path.length)
        return value;
    const key = path[i];
    if (x instanceof Map) {
        const own = [...x.keys()].find((k) => String(k) === key);
        const out = new Map(x);
        out.set(own, setAt(x.get(own), path, i + 1, value));
        return out;
    }
    if (Array.isArray(x)) {
        const out = [...x];
        out[key] = setAt(x[key], path, i + 1, value);
        return out;
    }
    const o = x;
    return { ...o, [key]: setAt(o[key], path, i + 1, value) };
}
export function movesOf(source, result, free, spec, how = {}) {
    const { value: v0, lo, hi } = spec;
    if (!(hi > lo))
        return { free, why: 'its range has no width' };
    const found = [];
    for (const share of [0.31, 0.77, 0.9, 0.1, 0.55, 0.45, 0, 1]) {
        if (found.length === 2)
            break;
        const v = lo + (hi - lo) * share;
        if (v === 0)
            continue;
        how.onCompile?.();
        const r = compileSource(withHeld(source, result, new Map([[free, v]])), how.env, how.compile ?? {});
        if (!r.ok)
            return { free, why: 'the piece does not compile at every value of its range' };
        const w = freeList(r)[free]?.value;
        if (w === undefined || w === 0 || w === v0 || found.some((x) => x.w === w))
            continue;
        found.push({ r, w });
    }
    if (found.length < 2)
        return { free, why: 'its range has too few values' };
    const [{ r: r1, w: w1 }, { r: r2, w: w2 }] = found;
    const moved = [];
    const why = diff(result, r1, r2, [v0, w1, w2], [], moved);
    if (why)
        return { free, why: `it moves the piece's shape (${why}): a load moves it` };
    return {
        free,
        paths: moved.map((m) => m.path.join('\u0000')),
        patch: (value, onto = result) => {
            let out = onto;
            for (const m of moved)
                out = setAt(out, m.path, 0, m.a + m.b * (m.inverse ? 1 / value : value));
            return out;
        },
    };
}
