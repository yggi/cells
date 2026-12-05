export const circle = { kind: 'tile' };
export const extentOf = (between) => (between === 'hold' ? 'steps' : 'posts');
const mod = (a, n) => ((a % n) + n) % n;
export function place(n, k, tile, extent = 'steps') {
    if (n <= 0)
        throw new RangeError('an empty braid has no places');
    const { shift = 0, stride = 0, mirror = false } = tile;
    if (mirror) {
        const len = extent === 'steps' ? n : n - 1;
        if (len === 0)
            return { index: 0, lap: Math.floor(k) };
        const j = k + shift;
        const lap = Math.floor(j / len);
        const r = mod(j, 2 * len);
        const index = extent === 'steps' ? (r < n ? r : 2 * n - 1 - r) : r <= len ? r : 2 * len - r;
        return { index, lap };
    }
    const lap0 = Math.floor(k / n);
    const j = k - lap0 * n + shift + lap0 * stride;
    return { index: mod(j, n), lap: lap0 + Math.floor(j / n) };
}
export function moved(x, lap, scale = 1, span = 0) {
    if (lap === 0)
        return x;
    if (scale === 1)
        return x + lap * span;
    if (scale === 0)
        return lap > 0 ? span : NaN;
    const p = scale ** lap;
    return p * x + (span * (p - 1)) / (scale - 1);
}
export function at(braid, k, beyond = circle, extent = 'steps') {
    const n = braid.length;
    if (beyond.every)
        k = mod(k, period(n, beyond, extent));
    if (beyond.kind !== 'tile') {
        if (k >= 0 && k < n)
            return braid[k];
        if (beyond.kind === 'edge')
            return braid[k < 0 ? 0 : n - 1];
        if (beyond.kind === 'rest')
            return beyond.value;
        return undefined;
    }
    return lookup(braid, k, beyond, extent);
}
function lookup(braid, k, tile, extent) {
    const { index, lap } = place(braid.length, k, tile, extent);
    return moved(braid[index], lap, tile.scale, tile.span);
}
export function period(n, beyond, extent = 'steps') {
    if (!beyond.every)
        return Infinity;
    const len = beyond.kind === 'tile' && beyond.mirror && extent === 'posts' ? n - 1 : n;
    return beyond.every * len;
}
const eased = (f) => (1 - Math.cos(Math.PI * f)) / 2;
export function value(braid, t, between = 'hold', beyond = circle) {
    const extent = extentOf(between);
    const tt = beyond.every ? mod(t, period(braid.length, beyond, extent)) : t;
    const k = Math.floor(tt);
    const f = tt - k;
    const once = beyond.every ? { ...beyond, every: undefined } : beyond;
    const near = at(braid, k, once, extent);
    if (between === 'hold' || f === 0 || near === undefined)
        return near;
    const far = at(braid, k + 1, once, extent);
    if (far === undefined)
        return undefined;
    return near + (far - near) * (between === 'ramp' ? f : eased(f));
}
export function inverse(braid, y, span) {
    const { lap, k, f } = locate(braid, y, span);
    return lap * braid.length + k + f;
}
export function locate(braid, y, span) {
    const n = braid.length;
    const ok = span > 0 && braid.every((v, i) => v <= (i + 1 < n ? braid[i + 1] : braid[0] + span));
    if (!ok)
        throw new RangeError('only a braid that never falls through its laps has an inverse');
    const lap = Math.floor((y - braid[0]) / span);
    const r = y - lap * span;
    let k = 0;
    while (k + 1 < n && braid[k + 1] <= r)
        k++;
    const next = k + 1 < n ? braid[k + 1] : braid[0] + span;
    const width = next - braid[k];
    return { lap, k, f: width > 0 ? (r - braid[k]) / width : 0 };
}
export function retime(from, to, y, span) {
    const { lap, k, f } = locate(from, y, span);
    const near = to[k] + lap * span;
    return near + f * ((k + 1 < to.length ? to[k + 1] : to[0] + span) - to[k]);
}
export function valueAcross(entry, n, t, span) {
    const read = (j) => {
        const L = Math.floor(j / n);
        return entry(L, j - L * n) + L * span;
    };
    const k = Math.floor(t);
    const near = read(k);
    return near + (t - k) * (read(k + 1) - near);
}
export const uniform = (...radices) => (radices.length ? Array.from({ length: radices[0] }, () => uniform(...radices.slice(1))) : 1);
export const widthOf = (t) => (typeof t === 'number' ? t : t.reduce((a, c) => a + widthOf(c), 0));
export function digits(tower, x) {
    const total = widthOf(tower);
    if (!(total > 0))
        throw new RangeError('a tower needs a width');
    const lap = Math.floor(x / total);
    let r = x - lap * total;
    const path = [];
    let t = tower;
    while (typeof t !== 'number') {
        let i = 0;
        while (i + 1 < t.length && (r >= widthOf(t[i]) || widthOf(t[i]) === 0))
            r -= widthOf(t[i++]);
        path.push(i);
        t = t[i];
    }
    return { lap, path, frac: t > 0 ? r / t : 0 };
}
export function position(tower, d) {
    const total = widthOf(tower);
    let x = d.lap * total;
    let t = tower;
    for (const i of d.path) {
        if (typeof t === 'number')
            break;
        const n = t.length;
        const carry = Math.floor(i / n);
        const j = i - carry * n;
        x += carry * widthOf(t);
        for (let k = 0; k < j; k++)
            x += widthOf(t[k]);
        t = t[j];
    }
    return x + (typeof t === 'number' ? d.frac * t : 0);
}
