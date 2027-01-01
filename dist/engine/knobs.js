import { knobNumber } from "./series.js";
import { leaves } from "./subseq.js";
import { holdsGate } from "./valuesum.js";
export function curveOf(result, table) {
    const c = result.cells.get(table);
    if (!c?.units.length)
        return null;
    const out = [];
    for (const { atom, repeat } of c.units) {
        if (atom.kind !== 'note')
            return null;
        for (let k = 0; k < repeat; k++)
            out.push(atom.value + atom.alter);
    }
    return out;
}
export function along(curve, x) {
    const at = Math.min(1, Math.max(0, x)) * (curve.length - 1);
    const i = Math.min(curve.length - 1, Math.floor(at));
    const a = curve[i];
    return i === curve.length - 1 || at === i ? a : a + (curve[i + 1] - a) * (at - i);
}
const mapped = (result, c, x, signed) => {
    if (c.map?.kind === 'table') {
        const curve = curveOf(result, c.map.table);
        return curve && along(curve, x);
    }
    if (c.map && c.map.kind !== 'amp' && c.map.kind !== 'db')
        return null;
    return c.map?.kind === 'db' ? 10 ** (x / 20) : signed ? x : Math.max(0, x);
};
export function heldWith(result, name, value, { signed = false, share = false } = {}, depth = 0) {
    const c = result.cells.get(name);
    if (!c || depth > 16 || c.voice || c.over || c.rate !== 0 || c.units.length !== 1)
        return null;
    const inner = (n) => heldWith(result, n, value, { signed: true }, depth + 1);
    const atom = c.units[0].atom;
    const own = knobNumber(result, name);
    let x = null;
    if (own !== null)
        x = value(name);
    else if (atom.kind === 'ref' && !atom.pick && !atom.shift)
        x = inner(atom.name);
    else if (atom.kind === 'mix' && c.sum && atom.exprs.length === 1) {
        x = worked(atom.exprs[0], inner);
        if (x !== null && share && !c.map)
            return Math.min(1, Math.max(0, x));
    }
    return x === null ? null : mapped(result, c, x, signed);
}
function worked(e, inner) {
    const all = (xs, f) => {
        const ys = xs.map((x) => worked(x, inner));
        return ys.some((y) => y === null) ? null : f(ys);
    };
    if (e.k === 'num')
        return e.value;
    if (e.k === 'ref')
        return e.ref.pick || e.ref.shift || e.ref.slot || e.level !== undefined ? null : inner(e.ref.name);
    if (e.k === 'sum')
        return all(e.items.map((it) => it.e), (ys) => ys.reduce((a, y, i) => a + e.items[i].sign * y, 0));
    if (e.k === 'prod')
        return all(e.factors, (ys) => ys.reduce((a, y) => a * y, 1));
    return all([e.a, e.b], ([a, b]) => (holdsGate(a, e.op, b) ? 1 : 0));
}
export function cellsIn(atom) {
    const named = (e) => e.k === 'num' ? [] : e.k === 'ref' ? [e.ref.name] : (e.k === 'sum' ? e.items.map((it) => it.e) : e.k === 'prod' ? e.factors : [e.a, e.b]).flatMap(named);
    return leaves(atom).flatMap((a) => (a.kind === 'ref' ? [a.name] : a.kind === 'mix' ? a.exprs.flatMap(named) : []));
}
export function knobsIn(result, name, depth = 0) {
    const c = result.cells.get(name);
    if (!c || depth > 16)
        return [];
    if (knobNumber(result, name) !== null)
        return [name];
    const reads = c.units.flatMap(({ atom }) => (atom.kind === 'ref' || c.sum ? cellsIn(atom) : []));
    return [...new Set(reads.flatMap((n) => knobsIn(result, n, depth + 1)))];
}
export const asWritten = (result, name, how = {}) => heldWith(result, name, (k) => knobNumber(result, k), how);
export function knobbedSlots(result, envelope) {
    const c = result.cells.get(envelope);
    if (c?.map?.kind !== 'adsr')
        return [];
    return Object.entries(c.paramCells ?? {}).flatMap(([slot, { range, factors, length }]) => !length && factors.length && factors.every((f) => asWritten(result, f) !== null) && factors.some((f) => knobsIn(result, f).length) ? [{ slot, range, factors }] : []);
}
export const laidAt = (range, factors) => {
    const x = factors.reduce((a, f) => a * f, 1);
    return range ? range[0] + (range[1] - range[0]) * x : x;
};
