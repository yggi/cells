import { refLabel } from "../ast.js";
import { makesVoice } from "../attributes.js";
import { parse } from "../parser/index.js";
import { inlineNumbers, valueSumOf } from "../valuesum.js";
function termsOf(name, decls, sounds, seen = []) {
    const d = decls.get(name);
    const atom = d && !d.gate && !d.map && !d.over && !d.step && !makesVoice(d) && d.braid.kind === 'list' && d.braid.tokens.length === 1 ? d.braid.tokens[0].atom : null;
    if (atom?.kind !== 'mix' || atom.exprs.length !== 1 || seen.includes(name) || valueSumOf(name, decls))
        return null;
    const expr = inlineNumbers(atom.exprs[0], decls);
    if (expr.k !== 'sum')
        return null;
    const terms = [];
    let constant = 0;
    const add = (e, sign) => {
        if (e.k === 'num')
            constant += sign * e.value;
        else if (e.k === 'sum')
            return e.items.every((it) => add(it.e, (sign * it.sign)));
        else if (e.k !== 'ref' || e.level !== undefined || e.ref.pick || e.ref.slot || e.ref.transpose || e.ref.degree)
            return false;
        else {
            const c = decls.get(e.ref.name);
            if (!c || sounds(e.ref.name) || ['amp', 'db', 'adsr', 'sample', 'midi'].includes(c.map?.kind ?? ''))
                return false;
            const inner = termsOf(e.ref.name, decls, sounds, [...seen, name]);
            if (inner && !e.ref.shift) {
                constant += sign * inner.constant;
                terms.push(...inner.terms.map((t) => ({ ref: t.ref, sign: (sign * t.sign), via: e.ref.name })));
            }
            else if (!inner && c.braid.kind === 'list' && c.braid.tokens.some((t) => t.atom.kind === 'mix'))
                return false;
            else
                terms.push({ ref: e.ref, sign });
        }
        return true;
    };
    return add(expr, 1) && terms.length ? { expr, terms, constant } : null;
}
export function readSumLines(parsed, sounds, starts) {
    const decls = new Map(parsed.cells.map((c) => [c.name, c]));
    const isSound = sounds(decls);
    const cells = parsed.cells.map((d) => {
        const sum = termsOf(d.name, decls, isSound);
        if (!sum)
            return d;
        const lines = sum.terms.filter((t) => t.sign > 0 && decls.get(t.ref.name).map?.kind !== 'lin' && !decls.get(t.ref.name).hold);
        const stepped = lines.filter((t) => decls.get(t.ref.name).step);
        const start = stepped.find((t) => t.ref.name === starts.get(d.name)) ?? stepped[0] ?? lines[0];
        if (!start)
            return d;
        const of = `&${start.ref.name}`;
        const line = parse(`&x ${stepped.length ? `step=${of} ` : ''}${of}${refLabel(start.ref)}`).cells[0];
        const { step, braid } = line;
        const at = (x) => ({ ...x, span: start.ref.span });
        return {
            ...d,
            step: step && at(step),
            braid: braid.kind === 'list' ? { ...braid, tokens: braid.tokens.map(at) } : braid,
            plus: {
                expr: sum.expr,
                start: start.ref.name,
                lines: stepped.map((t) => t.ref.name),
                terms: sum.terms.filter((t) => t !== start).map((t) => ({ cell: t.ref.name, shift: t.ref.shift, sign: t.sign })),
                constant: sum.constant,
                names: [...new Set(sum.terms.filter((t) => t !== start || t.via).map((t) => t.via ?? t.ref.name))],
                ...(start.via ? { lineOf: start.via } : {}),
            },
        };
    });
    return { ...parsed, cells };
}
export function finestOf(decls, cells, clocks) {
    const rate = (name) => {
        const c = cells.get(name);
        return (c?.clock ? (clocks.get(c.clock)?.perSecond ?? 0) : 0) * (c?.rate ?? 0);
    };
    const starts = new Map();
    const even = [];
    for (const d of decls.values()) {
        const by = [...(d.plus?.lines ?? [])].filter((n) => !cells.get(n)?.loops).sort((a, b) => rate(b) - rate(a));
        if (!by.length)
            continue;
        if (by.length > 1 && rate(by[0]) - rate(by[1]) <= 1e-9 * rate(by[0]))
            even.push([d, by[0], by[1]]);
        else if (by[0] !== d.plus.start)
            starts.set(d.name, by[0]);
    }
    return { starts, even };
}
