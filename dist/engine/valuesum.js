import { VOICE_MAKERS } from "./attributes.js";
import { MAX_SPLICE_DEPTH } from "./program.js";
export const holdsGate = (value, op, edge) => op === '>=' ? value >= edge : op === '>' ? value > edge : op === '<=' ? value <= edge : value < edge;
const FLIPPED = { '>=': '<=', '>': '<', '<=': '>=', '<': '>' };
const chordOf = (d) => d && !d.gate && d.map?.kind !== 'sample' && d.map?.kind !== 'midi' && d.braid.kind === 'list' && d.braid.tokens.length === 1 && d.braid.tokens[0].atom.kind === 'mix'
    ? d.braid.tokens[0].atom.exprs
    : null;
function gateOf(e, constant) {
    const edgeOf = (x) => (x.k === 'num' ? x.value : x.k === 'ref' && !x.ref.pick && !x.ref.shift ? constant(x.ref.name) : null);
    const cellOf = (x) => (x.k === 'ref' && !x.ref.pick && !x.ref.slot && x.level === undefined ? x.ref : null);
    const [a, b] = [cellOf(e.a), cellOf(e.b)];
    const right = a ? edgeOf(e.b) : null;
    if (a && right !== null && constant(a.name) === null)
        return { cell: a.name, shift: a.shift, op: e.op, edge: right };
    const left = b ? edgeOf(e.a) : null;
    if (b && left !== null && constant(b.name) === null)
        return { cell: b.name, shift: b.shift, op: FLIPPED[e.op], edge: left };
    return null;
}
function itemOf(e, sign, constant = () => null) {
    if (e.k === 'num')
        return { constant: sign * e.value };
    if (e.k === 'cmp') {
        const g = gateOf(e, constant);
        return g ? { term: { cell: g.cell, weight: sign, shift: 0, gates: [g], one: true } } : null;
    }
    if (e.k === 'ref')
        return e.ref.pick || e.level !== undefined ? null : { term: { cell: e.ref.name, weight: sign, shift: e.ref.shift } };
    if (e.k === 'prod') {
        if (e.factors.every((f) => f.k === 'num'))
            return { constant: e.factors.reduce((w, f) => (f.k === 'num' ? w * f.value : w), sign) };
        const refs = e.factors.filter((f) => f.k === 'ref');
        const cmps = e.factors.flatMap((f) => (f.k === 'cmp' ? [f] : []));
        const gates = cmps.map((c) => gateOf(c, constant));
        if (gates.some((g) => g === null))
            return null;
        const weight = e.factors.reduce((w, f) => (f.k === 'num' ? w * f.value : w), sign);
        const gated = gates.length ? { gates: gates } : {};
        if (!refs.length && gates.length)
            return { term: { cell: gates[0].cell, weight, shift: 0, ...gated, one: true } };
        if (refs.length !== 1 || refs[0].k !== 'ref' || refs[0].ref.pick || !e.factors.every((f) => f.k === 'ref' || f.k === 'num' || f.k === 'cmp'))
            return null;
        return { term: { cell: refs[0].ref.name, weight, shift: refs[0].ref.shift, ...gated } };
    }
    return null;
}
const names = (e) => e.k === 'ref' ? true : e.k === 'sum' ? e.items.some((it) => names(it.e)) : e.k === 'prod' ? e.factors.some(names) : e.k === 'cmp' ? names(e.a) || names(e.b) : false;
const valueAtom = (atom, decls, seen) => atom.kind === 'note' ||
    atom.kind === 'rest' ||
    atom.kind === 'choice' ||
    (atom.kind === 'ref' && !atom.pick && !atom.slot && !atom.values && !atom.voicing && !atom.transpose && atom.shift === 0 && carriesValue(atom.name, decls, seen)) ||
    (atom.kind === 'seq' && atom.layers.every((l) => l.every((t) => valueAtom(t.atom, decls, seen))));
function carriesValue(name, decls, seen) {
    const d = decls.get(name);
    if (!d || seen.has(name) || seen.size > MAX_SPLICE_DEPTH)
        return false;
    if (numberCellOf(d) !== null)
        return true;
    if (chordOf(d))
        return valueSumOf(name, decls, seen) !== null;
    if (!isValueLine(name, decls, seen))
        return false;
    if (d.map && (d.map.kind === 'amp' || d.map.kind === 'db' || d.map.kind === 'lin'))
        return true;
    const inner = new Set([...seen, name]);
    const splices = (atom) => atom.kind === 'ref' ? carriesValue(atom.name, decls, inner) : atom.kind === 'seq' && atom.layers.some((l) => l.some((t) => splices(t.atom)));
    return d.braid.kind === 'list' && d.braid.tokens.some((t) => splices(t.atom));
}
export function isValueLine(name, decls, seen = new Set()) {
    const d = decls.get(name);
    if (!d || d.gate || d.over || Object.keys(d.params).some((k) => VOICE_MAKERS.has(k)) || seen.size > MAX_SPLICE_DEPTH)
        return false;
    if (chordOf(d))
        return valueSumOf(name, decls, seen) !== null;
    if (d.map && d.map.kind !== 'lin' && d.map.kind !== 'amp' && d.map.kind !== 'db')
        return false;
    if (d.braid.kind === 'noise' || d.braid.kind === 'wave')
        return !!d.step && !d.step.whole;
    const inner = new Set([...seen, name]);
    return d.braid.kind === 'list' && d.braid.tokens.length > 0 && d.braid.tokens.every((t) => valueAtom(t.atom, decls, inner));
}
export function splicesSum(name, decls, seen = new Set()) {
    const d = decls.get(name);
    if (!d || seen.has(name) || seen.size > MAX_SPLICE_DEPTH || chordOf(d) || d.braid.kind !== 'list')
        return false;
    const inner = new Set([...seen, name]);
    const atomSplices = (atom) => atom.kind === 'ref'
        ? valueSumOf(atom.name, decls) !== null || splicesSum(atom.name, decls, inner)
        : atom.kind === 'seq' && atom.layers.some((l) => l.some((t) => atomSplices(t.atom)));
    return d.braid.tokens.some((t) => atomSplices(t.atom));
}
export function valueSumOf(name, decls, seen = new Set()) {
    const exprs = chordOf(decls.get(name));
    if (!exprs || exprs.length !== 1 || seen.has(name))
        return null;
    const written = exprs[0];
    const e = inlineNumbers(written, decls);
    const items = e.k === 'sum' ? e.items : [{ e, sign: 1 }];
    const terms = [];
    let constant = 0;
    const fixed = (n) => constantOf(decls, n, new Set([...seen, name]));
    for (const it of items) {
        const x = itemOf(it.e, it.sign, fixed);
        if (!x)
            return null;
        if ('term' in x)
            terms.push(x.term);
        else
            constant += x.constant;
    }
    if (!terms.length)
        return names(written) ? { terms, constant } : null;
    const t0 = terms[0];
    if (written.k !== 'sum' && terms.length === 1 && t0.weight === 1 && constant === 0 && !t0.gates?.length && !t0.one)
        return null;
    const inner = new Set([...seen, name]);
    return terms.every((t) => isValueLine(t.cell, decls, inner) && (t.gates ?? []).every((g) => isValueLine(g.cell, decls, inner))) ? { terms, constant } : null;
}
export function notesProductOf(name, decls, sounds, seen = new Set()) {
    const exprs = chordOf(decls.get(name));
    if (!exprs || exprs.length !== 1 || seen.has(name) || valueSumOf(name, decls) !== null)
        return null;
    const e = exprs[0];
    if (e.k !== 'prod')
        return null;
    const inner = new Set([...seen, name]);
    let pitch = false;
    for (const f of e.factors) {
        if (f.k === 'num')
            continue;
        if (f.k !== 'ref')
            return null;
        const d = decls.get(f.ref.name);
        if (!d)
            return null;
        if (bare(f) && numberCellOf(d) !== null)
            continue;
        if (bare(f) && valueSumOf(f.ref.name, decls) !== null)
            continue;
        if (chordOf(d)) {
            if (!notesProductOf(f.ref.name, decls, sounds, inner))
                return null;
            pitch = true;
        }
        else if (sounds(f.ref.name))
            return null;
        else if (!(d.map && (d.map.kind === 'amp' || d.map.kind === 'db' || d.map.kind === 'adsr' || d.map.kind === 'lin')))
            pitch = true;
    }
    return pitch ? e : null;
}
export function numberCellOf(d) {
    if (!d || d.off || d.gate || d.step || d.over || d.map || d.base || d.tonic || d.env || d.pitch)
        return null;
    if (d.shift !== null || d.stride !== null || d.bound !== null || Object.keys(d.params).length)
        return null;
    if (d.braid.kind !== 'list' || d.braid.tokens.length !== 1)
        return null;
    const t = d.braid.tokens[0];
    if (t.atom.kind !== 'note' || t.atom.pitched || t.atom.alter !== 0)
        return null;
    if (t.repeat !== 1 || t.subdivide !== 1 || t.elongate !== 1 || t.chance !== undefined || t.level !== undefined)
        return null;
    return t.atom.value;
}
export function constantOf(decls, name, seen = new Set()) {
    const d = decls.get(name);
    if (!d || d.step || seen.has(name))
        return null;
    const n = numberCellOf(d);
    if (n !== null)
        return n;
    const sum = valueSumOf(name, decls);
    if (!sum)
        return null;
    const inner = new Set([...seen, name]);
    let total = sum.constant;
    for (const t of sum.terms) {
        if (t.gates)
            return null;
        const v = constantOf(decls, t.cell, inner);
        if (v === null)
            return null;
        total += t.weight * v;
    }
    return Math.round(total * 1e9) / 1e9;
}
export function inlineNumbers(e, decls) {
    if (e.k === 'num')
        return e;
    if (e.k === 'sum')
        return { ...e, items: e.items.map((it) => ({ ...it, e: inlineNumbers(it.e, decls) })) };
    if (e.k === 'prod')
        return { ...e, factors: e.factors.map((f) => inlineNumbers(f, decls)) };
    if (e.k === 'cmp')
        return { ...e, a: inlineNumbers(e.a, decls), b: inlineNumbers(e.b, decls) };
    const value = bare(e) ? numberCellOf(decls.get(e.ref.name)) : null;
    return value === null ? e : { k: 'num', value, span: e.ref.span };
}
const bare = (e) => !e.ref.pick && !e.ref.slot && !e.ref.shift && !e.ref.degree && !e.ref.transpose && e.level === undefined;
export function inlineNotes(e, decls, sounds, found = { named: [], moved: [] }, seen = new Set()) {
    if (e.k === 'num')
        return e;
    if (e.k === 'sum')
        return { ...e, items: e.items.map((it) => ({ ...it, e: inlineNotes(it.e, decls, sounds, found, seen) })) };
    if (e.k === 'prod')
        return { ...e, factors: e.factors.map((f) => inlineNotes(f, decls, sounds, found, seen)) };
    if (e.k === 'cmp')
        return e;
    const product = notesProductOf(e.ref.name, decls, sounds, seen);
    if (!product)
        return e;
    if (!bare(e)) {
        found.moved.push(e);
        return e;
    }
    found.named.push(e.ref.name);
    return inlineNotes(product, decls, sounds, found, new Set([...seen, e.ref.name]));
}
