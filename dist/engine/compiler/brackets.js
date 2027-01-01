import { isHeadDecl, makesVoice } from "../attributes.js";
import { valueSumOf } from "../valuesum.js";
const named = (e) => {
    if (e.k === 'ref')
        return { ref: e.ref, level: e.level, times: 1 };
    if (e.k !== 'prod' || e.factors.length !== 2)
        return null;
    const [of, n] = e.factors;
    return of.k === 'ref' && n.k === 'num' && Number.isInteger(n.value) && n.value > 0 ? { ref: of.ref, level: of.level, times: n.value } : null;
};
const bare = (a) => a.kind === 'mix' && a.exprs.every((e) => e.k === 'ref');
function stepOf({ ref, level, times }) {
    const { span, degree, bound: _bound, ...at } = ref;
    return {
        atom: { kind: 'ref', ...at, ...(degree ? { values: { mul: 1, add: degree } } : {}) },
        repeat: 1,
        subdivide: times,
        elongate: 1,
        ...(level === undefined ? {} : { level }),
        span,
    };
}
export function readBrackets(parsed) {
    const decls = new Map(parsed.cells.map((d) => [d.name, d]));
    const memo = new Map();
    const sounds = (name) => {
        const known = memo.get(name);
        if (known !== undefined)
            return known;
        memo.set(name, true);
        const d = decls.get(name);
        const a = d?.braid.kind === 'list' && d.braid.tokens.length === 1 ? d.braid.tokens[0].atom : null;
        const is = !d || makesVoice(d) || isHeadDecl(d) || entries(d) || (a?.kind === 'mix' && valueSumOf(name, decls) === null && !brackets(a, true));
        memo.set(name, is);
        return is;
    };
    const entries = (d) => d.map?.kind === 'sample' || d.map?.kind === 'midi' || d.map?.kind === 'role' || d.params.play !== undefined;
    const brackets = (a, alone) => {
        const names = a.kind === 'mix' ? a.exprs.map(named) : [];
        if (!names.length || !names.every((e) => e !== null))
            return null;
        const over = names.some((e) => e.times > 1);
        if (alone ? over || names.some((e) => sounds(e.ref.name) || decls.get(e.ref.name)?.step) : names.some((e) => sounds(e.ref.name) && !makesVoice(decls.get(e.ref.name))))
            return null;
        return !over && names.every((e) => makesVoice(decls.get(e.ref.name))) ? null : { kind: 'seq', layers: names.map((e) => [stepOf(e)]) };
    };
    const read = (t, alone) => {
        if (t.atom.kind !== 'seq') {
            const atom = brackets(t.atom, alone);
            return atom ? { ...t, atom } : t;
        }
        const layers = t.atom.layers.map((l) => l.map((x) => read(x, false)));
        return layers.some((l, i) => l.some((x, j) => x !== t.atom.layers[i][j])) ? { ...t, atom: { ...t.atom, layers } } : t;
    };
    const cells = parsed.cells.map((d) => {
        if (d.braid.kind !== 'list' || entries(d))
            return d;
        const was = d.braid.tokens;
        const tokens = was.map((t) => read(t, was.length === 1 && t.repeat * t.subdivide * t.elongate === 1 && !(d.step && bare(t.atom))));
        return tokens.some((t, i) => t !== was[i]) ? { ...d, braid: { ...d.braid, tokens } } : d;
    });
    return { ...parsed, cells };
}
