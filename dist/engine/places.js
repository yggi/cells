import { filterModel } from "./attributes.js";
import { flows } from "./flows.js";
import { cellId } from "./ids.js";
import { COUPLING, isBody } from "./resonator.js";
const num = (c, k) => (typeof c.params[k] === 'number' ? c.params[k] : null);
export function isPlace(c) {
    const crush = num(c, 'crush');
    const moves = (k) => !!c.paramCells[k];
    const ladder = filterModel(c.params.ftype) === 'ladder' && (num(c, 'lpf') !== null || moves('lpf'));
    return (!!c.mix &&
        ((num(c, 'distort') ?? 0) > 0 || (crush !== null && crush >= 1 && crush < 16) || num(c, 'compressor') !== null || ladder || ['distort', 'crush', 'compressor'].some(moves)));
}
export function readersOf(result, muted) {
    const on = (...names) => names.every((n) => !muted.has(cellId(n)));
    const cells = [...result.cells.values()].filter((c) => on(c.name));
    const bodies = cells.filter((c) => isBody(c));
    const tapes = result.tapes.filter((t) => on(t.name, t.source));
    const named = (cs, key) => new Map(cs.flatMap((c) => (typeof c.params[key] === 'string' && on(c.params[key]) ? [[c.name, c.params[key]]] : [])));
    const [excites, keys] = [named(bodies, 'excite'), named(cells, 'compressorkey')];
    const couples = bodies.flatMap((c) => {
        const o = result.cells.get(String(c.params.couple));
        return typeof c.params.couple === 'string' && isBody(o) && on(o.name) ? [{ a: c.name, b: o.name, k: Math.min(0.2, Math.max(0, num(c, 'coupling') ?? COUPLING)) }] : [];
    });
    return { tapes, bodies: bodies.map((c) => c.name), excites, couples, keys, mixes: new Set([...tapes.map((t) => t.source), ...excites.values(), ...keys.values()]) };
}
export const readIn = (x, readers) => (x.mixes ?? []).filter((m) => m.read && readers.mixes.has(m.mix));
export function loopsOfSound(cells) {
    const { from: next } = flows({ cells, tapes: [] });
    const out = [];
    for (const c of cells.values())
        for (const key of ['excite', 'compressorkey']) {
            const start = c.params[key];
            if (typeof start !== 'string')
                continue;
            const back = new Map([[c.name, start]]);
            const queue = [c.name];
            for (let n = queue.shift(); n !== undefined && !back.has(start); n = queue.shift())
                for (const { to, kind } of next.get(n) ?? [])
                    if (kind !== 'couple' && !back.has(to))
                        (back.set(to, n), queue.push(to));
            if (!back.has(start))
                continue;
            const way = [start];
            for (let n = back.get(start); n !== c.name; n = back.get(n))
                way.unshift(n);
            if (!out.some((x) => way.includes(x.cell) && x.way.includes(c.name)))
                out.push({ cell: c.name, key, way: [c.name, ...way] });
        }
    return out;
}
