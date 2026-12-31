import { TIME_PARAMS, TIME_SLOTS } from "../attributes.js";
import { perSecond } from "../parser/units.js";
import { SLOTS } from "../style.js";
import { leaves } from "../subseq.js";
import { valueSumOf } from "../valuesum.js";
export function mapMoves(d, f) {
    const params = Object.entries(d.paramCells ?? {}).map(([k, pc]) => [k, f(pc, k)]);
    const rate = d.step?.kind === 'rate' ? d.step.moves : undefined;
    return {
        ...d,
        ...(d.paramCells && params.some(([k, pc]) => pc !== d.paramCells[k]) ? { paramCells: Object.fromEntries(params) } : {}),
        ...(d.swingMoves ? { swingMoves: { ...d.swingMoves, ...f(d.swingMoves, 'swing') } } : {}),
        ...(d.bend?.depthMoves ? { bend: { ...d.bend, depthMoves: f(d.bend.depthMoves, 'bend') } } : {}),
        ...(d.step?.kind === 'rate' && rate ? { step: { ...d.step, moves: { ...rate, ...f(rate, 'step') } } } : {}),
    };
}
export function movesOf(d) {
    const out = d.pitch ? [{ at: 'pitch=', by: { range: null, factors: [d.pitch], span: d.pitch.span } }] : [];
    mapMoves(d, (by, key) => {
        const at = by === d.swingMoves
            ? `swing=${d.swingMoves.level}:`
            : by === d.bend?.depthMoves
                ? `bend=${d.bend.level}:&${d.bend.table.name}:`
                : key === 'step'
                    ? d.step.whole
                        ? 'loop='
                        : 'step='
                    : `${key}=`;
        out.push({ at, by });
        return by;
    });
    return out;
}
export function valuesOf(decls, name, seen = new Set()) {
    const d = decls.get(name);
    if (!d || seen.has(name) || d.map?.kind === 'adsr')
        return [];
    const inner = new Set([...seen, name]);
    const sum = valueSumOf(name, decls);
    if (sum) {
        const total = sum.terms.reduce((s, t) => s + t.weight * t.factors.reduce((p, f) => p * (valuesOf(decls, f.cell, inner)[0] ?? NaN), 1), sum.constant);
        return Number.isNaN(total) || sum.terms.some((t) => t.gates) ? [] : [total];
    }
    if (d.braid.kind !== 'list')
        return [];
    const written = d.braid.tokens
        .flatMap((t) => leaves(t.atom))
        .flatMap((a) => (a.kind === 'note' ? [a.value + a.alter] : a.kind === 'chord' ? a.notes : a.kind === 'ref' ? valuesOf(decls, a.name, inner) : []));
    const table = d.over ? valuesOf(decls, d.over.name, inner) : null;
    const read = table ? written.flatMap((v) => table[v] ?? []) : written;
    return d.map?.kind === 'db' ? read.map((v) => 10 ** (v / 20)) : read;
}
export function timesOf(decls) {
    const timed = (name) => {
        const b = decls.get(name)?.braid;
        return !!b && !!decls.get(name).step && (b.kind === 'blank' || b.kind === 'scan' || (b.kind === 'list' && b.perBeat !== undefined));
    };
    for (const [name, d] of decls) {
        const lengths = Object.entries(d.paramCells ?? {}).filter(([k, pc]) => {
            const f = pc.factors[0];
            return (TIME_PARAMS.has(k) || (d.map?.kind === 'adsr' && TIME_SLOTS.has(k))) && !pc.range && f && !f.shift && !f.pick && timed(f.name);
        });
        if (!lengths.length)
            continue;
        const times = lengths.map(([k, pc]) => [k, { kind: 'driven', driver: pc.factors[0], cycle: false, whole: false, ratio: 1, chain: [], span: pc.span }]);
        decls.set(name, {
            ...d,
            paramCells: Object.fromEntries(Object.entries(d.paramCells).filter(([k]) => !lengths.some(([l]) => l === k))),
            paramClocks: { ...d.paramClocks, ...Object.fromEntries(times) },
        });
    }
}
export function startOf(decls, { range, factors }) {
    const share = factors.reduce((p, f) => p * (valuesOf(decls, f.name)[0] ?? NaN), 1);
    return Number.isNaN(share) ? null : range ? range[0] + (range[1] - range[0]) * share : share;
}
export function holdsAt(d, at) {
    const key = at.slice(0, at.indexOf('='));
    const slot = d.map?.kind === 'adsr' && SLOTS.adsr.includes(key);
    if (key === 'legato')
        return { ok: (v) => v > 0, say: `a share of each note's held length is above 0 (.5 staccato, 1 as written, 1.5 into the next)` };
    if (key === 'swing')
        return { ok: (v) => v >= 0 && v <= 1, say: 'a share is 0 to 1' };
    if (slot && key === 'sustain')
        return { ok: (v) => v >= 0 && v <= 1, say: 'a sustain is a level, 0 to 1' };
    if (slot)
        return { ok: (v) => v >= 0, say: `${key === 'attack' ? 'an' : 'a'} ${key} is seconds, 0 or more` };
    return null;
}
export function heldMoves(decls) {
    for (const [name, d] of decls) {
        const { swingMoves, bend, step } = d;
        const held = (by) => (by ? startOf(decls, by) : null);
        const [swing, depth, rate] = [held(swingMoves), held(bend?.depthMoves), held(step?.kind === 'rate' ? step.moves : undefined)];
        if (swing === null && depth === null && rate === null)
            continue;
        decls.set(name, {
            ...d,
            ...(swing !== null && swing >= 0 && swing <= 1
                ? { params: { ...d.params, swing }, swing: (d.swing ?? []).map((l) => (l.level === swingMoves.level ? { ...l, share: swing } : l)) }
                : {}),
            ...(depth !== null ? { bend: { ...bend, depth } } : {}),
            ...(rate !== null && rate > 0 && step?.kind === 'rate' ? { step: { ...step, perSecond: perSecond(rate, step.moves.unit) } } : {}),
        });
    }
}
