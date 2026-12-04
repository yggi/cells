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
    if (beyond.kind !== 'tile') {
        if (k >= 0 && k < n)
            return braid[k];
        if (beyond.kind === 'edge')
            return braid[k < 0 ? 0 : n - 1];
        if (beyond.kind === 'rest')
            return beyond.value;
        return undefined;
    }
    const kk = beyond.every ? mod(k, period(n, beyond, extent)) : k;
    return lookup(braid, kk, beyond, extent);
}
function lookup(braid, k, tile, extent) {
    const { index, lap } = place(braid.length, k, tile, extent);
    return moved(braid[index], lap, tile.scale, tile.span);
}
export function period(n, tile, extent = 'steps') {
    if (!tile.every)
        return Infinity;
    const len = tile.mirror && extent === 'posts' ? n - 1 : n;
    return tile.every * len;
}
const eased = (f) => (1 - Math.cos(Math.PI * f)) / 2;
export function value(braid, t, between = 'hold', beyond = circle) {
    const extent = extentOf(between);
    const tt = beyond.kind === 'tile' && beyond.every ? mod(t, period(braid.length, beyond, extent)) : t;
    const k = Math.floor(tt);
    const f = tt - k;
    const near = beyond.kind === 'tile' ? lookup(braid, k, beyond, extent) : at(braid, k, beyond, extent);
    if (between === 'hold' || f === 0 || near === undefined)
        return near;
    const far = beyond.kind === 'tile' ? lookup(braid, k + 1, beyond, extent) : at(braid, k + 1, beyond, extent);
    if (far === undefined)
        return undefined;
    return near + (far - near) * (between === 'ramp' ? f : eased(f));
}
export function inverse(braid, y, span) {
    const n = braid.length;
    const ok = span > 0 && braid.every((v, i) => (i + 1 < n ? v < braid[i + 1] : v < braid[0] + span));
    if (!ok)
        throw new RangeError('only a braid rising through its laps has an inverse');
    const lap = Math.floor((y - braid[0]) / span);
    const r = y - lap * span;
    let k = n - 1;
    while (k > 0 && braid[k] > r)
        k--;
    const next = k + 1 < n ? braid[k + 1] : braid[0] + span;
    return lap * n + k + (r - braid[k]) / (next - braid[k]);
}
