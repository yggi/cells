import { ATTRIBUTES } from "../attributes.js";
import { IMPLICIT } from "./tables.js";
import { sortOfCells } from "./sorts.js";
const BUILTIN_CARD = 'card:builtin';
const BUILTIN_POSTGAIN = 0.32;
const exprRefs = (e) => e.k === 'ref'
    ? [e.ref.name]
    : e.k === 'sum'
        ? e.items.flatMap((x) => exprRefs(x.e))
        : e.k === 'prod'
            ? e.factors.flatMap(exprRefs)
            : e.k === 'cmp'
                ? [...exprRefs(e.a), ...exprRefs(e.b)]
                : [];
const atomRefs = (a) => a.kind === 'ref' ? [a.name] : a.kind === 'mix' ? a.exprs.flatMap(exprRefs) : a.kind === 'seq' ? a.layers.flatMap((l) => l.flatMap((t) => atomRefs(t.atom))) : [];
export const braidReadsOf = (d) => (d.braid.kind === 'list' ? d.braid.tokens.flatMap((t) => atomRefs(t.atom)) : []);
export function otherReadsOf(d) {
    const out = [];
    for (const r of [
        d.over,
        d.tonic,
        d.braid.kind === 'scan' ? d.braid.mode : null,
        d.swingFrom,
        d.base,
        d.env,
        d.pitch,
        d.on ?? null,
        d.map?.kind === 'table' ? d.map.table : null,
        d.step?.kind === 'driven' ? d.step.driver : d.step?.kind === 'tap' ? d.step.meter : null,
    ])
        if (r)
            out.push(r.name);
    if (d.braid.kind === 'scan' && d.braid.even)
        for (const x of Object.values(d.braid.even))
            if (typeof x !== 'number')
                out.push(x.name);
    for (const pc of Object.values(d.paramCells ?? {}))
        out.push(...pc.factors.map((f) => f.name));
    for (const st of Object.values(d.paramClocks ?? {}))
        if (st.kind === 'driven')
            out.push(st.driver.name);
    for (const [k, v] of Object.entries(d.params))
        if (typeof v === 'string' && ATTRIBUTES[k]?.value === 'cell')
            out.push(v);
    if (d.gate)
        out.push(d.gate.notes, ...d.gate.levels.map((l) => l.name), ...d.gate.receivers);
    return out;
}
const readsOf = (d) => [...braidReadsOf(d), ...otherReadsOf(d)];
export function builtinCard(ctx, declared, used = new Set()) {
    const { decls, implicit } = declared;
    const none = { ...declared, builtin: null };
    if ([...decls.values()].some((d) => d.map?.kind === 'sample' || d.map?.kind === 'midi'))
        return none;
    const read = new Set();
    for (const d of decls.values())
        for (const n of readsOf(d))
            if (n !== d.name)
                read.add(n);
    const sortOf = sortOfCells(ctx, decls);
    const sounds = [...decls.values()].filter((d) => !implicit.has(d.name) && !used.has(d.name) && !d.lambda && !read.has(d.name) && !ctx.broken.has(d.name) && (sortOf(d.name) === 'signal' || sortOf(d.name) === 'wave'));
    if (!sounds.length)
        return none;
    const span = IMPLICIT;
    const exprs = sounds.map((d) => ({ k: 'ref', ref: { name: d.name, pick: null, shift: 0, span: d.span } }));
    const card = {
        name: BUILTIN_CARD,
        span,
        over: null,
        shift: null,
        off: false,
        step: null,
        map: { kind: 'sample', span },
        stride: null,
        bound: null,
        params: { postgain: BUILTIN_POSTGAIN },
        paramSpans: {},
        braid: { kind: 'list', tokens: [{ atom: { kind: 'mix', exprs }, repeat: 1, subdivide: 1, elongate: 1, span }] },
    };
    return {
        ...declared,
        decls: new Map([...decls, [BUILTIN_CARD, card]]),
        implicit: new Set([...implicit, BUILTIN_CARD]),
        overOk: new Map([...declared.overOk, [BUILTIN_CARD, true]]),
        builtin: BUILTIN_CARD,
    };
}
