import { parseGenerator } from "../parser/generators.js";
import { LineError, LineScanner } from "../parser/scanner.js";
import { leaves } from "../subseq.js";
import { constantOf, valueSumOf } from "../valuesum.js";
import { unitsOf } from "./tables.js";
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
export const lcm = (a, b) => (a / gcd(a, b)) * b;
const atLapOf = (c, line) => c.step?.kind === 'driven' && !!c.step.cycle && c.step.driver.name === line && c.step.ratio === 1 && !c.step.restart;
export function movesAtLap(decls, name, line) {
    const c = decls.get(name);
    if (!c)
        return false;
    if (c.step)
        return atLapOf(c, line);
    return !!valueSumOf(name, decls)?.terms.some((t) => t.factors.some((f) => f.cell !== name && movesAtLap(decls, f.cell, line)));
}
function drawn(decls, c) {
    const late = c.braid.kind === 'list' ? c.braid.deferred : undefined;
    if (!late)
        return c;
    let call = late.call;
    for (const r of [...late.reads].sort((x, y) => y.from - x.from)) {
        const value = r.kind === 'number' ? constantOf(decls, r.ref.name) : null;
        if (value === null)
            return c;
        call = call.slice(0, r.from) + String(value) + call.slice(r.to);
    }
    try {
        const s = new LineScanner(call, late.at.line, late.at.col - 1);
        s.i = late.generator.length;
        return { ...c, braid: parseGenerator(s, late.generator, 0) };
    }
    catch (e) {
        if (!(e instanceof LineError))
            throw e;
        return c;
    }
}
export function lapValues(say, decls, line, what, name, at) {
    const c = decls.get(name);
    const form = `&${name} step=cycle(&${line}) 3 5`;
    if (!c.step) {
        const sum = valueSumOf(name, decls);
        if (!sum || sum.terms.some((t) => t.gates || t.factors.some((f) => f.shift || f.pick))) {
            say(`&${name} moves ${what}: it moves at the line's lap, a cell stepped there (${form}) or a sum of such cells and numbers`, at);
            return null;
        }
        const terms = [];
        for (const t of sum.terms) {
            const factors = [];
            for (const f of t.factors) {
                const fixed = constantOf(decls, f.cell);
                const values = fixed !== null ? [fixed] : lapValues(say, decls, line, what, f.cell, at);
                if (!values)
                    return null;
                factors.push(values);
            }
            terms.push({ weight: t.weight, factors });
        }
        const laps = terms.flatMap((t) => t.factors).reduce((m, v) => lcm(m, v.length), 1);
        return Array.from({ length: laps }, (_, lap) => terms.reduce((s, t) => s + t.factors.reduce((p, v) => p * v[lap % v.length], t.weight), sum.constant));
    }
    if (!atLapOf(c, line)) {
        say(`&${name} moves ${what}: it moves at the line's lap, a step each time &${line} comes round (${form})`, at);
        return null;
    }
    const b = drawn(decls, c).braid;
    if (b.kind === 'noise' || b.kind === 'wave')
        return unitsOf(decls, { ...c, braid: b }).map((u) => (u.atom.kind === 'note' ? u.atom.value : 0));
    const values = [];
    for (const t of b.kind === 'list' ? b.tokens : []) {
        const a = t.atom;
        if (a.kind !== 'note' || a.pitched || a.alter !== 0 || t.subdivide !== 1 || !Number.isInteger(t.elongate) || t.chance != null || t.chanceFrom || t.subdivideBy) {
            say(`&${name} moves ${what} at its lap: each entry one number, a lap each (${form} 2)`, t.span ?? c.span);
            return null;
        }
        for (let i = 0; i < Math.max(1, t.repeat) * t.elongate; i++)
            values.push(a.value);
    }
    if (!values.length) {
        say(`&${name} moves ${what} at its lap and holds no value: write one a lap (${form})`, c.span);
        return null;
    }
    return values;
}
export function heldValues(values, least = -Infinity, most = Infinity) {
    const whole = values.map((v) => Math.min(most, Math.max(least, Math.round(v))));
    const n = whole.length;
    for (let p = 1; p < n; p++)
        if (n % p === 0 && whole.every((v, i) => v === whole[i % p]))
            return whole.slice(0, p);
    return whole;
}
export function euclidLeast(text, from) {
    let commas = 0;
    for (let i = from - 1, depth = 0; i >= 0; i--) {
        const c = text[i];
        if (c === ')')
            depth++;
        else if (c === '(' && depth-- === 0)
            break;
        else if (c === ',' && depth === 0)
            commas++;
    }
    return commas === 0 ? 0 : commas === 1 ? 1 : undefined;
}
export function joined(say, d, what, braids, at) {
    if (braids.length === 1)
        return braids[0];
    const laps = [];
    for (const b of braids) {
        if (b.kind === 'list' && !b.figure && !b.deferred)
            laps.push([...b.tokens]);
        else if (b.kind === 'noise' || b.kind === 'wave')
            laps.push(unitsOf(new Map(), { ...d, braid: b }).map((u) => ({ ...u, span: at })));
        else {
            say(`${what} can't move at its lap: what it writes is no list of steps`, at);
            return null;
        }
    }
    const lengths = laps.map((ts) => ts.reduce((n, t) => n + Math.max(1, t.repeat) * t.elongate, 0));
    const splices = laps.some((ts) => ts.some((t) => leaves(t.atom).some((a) => a.kind === 'ref' || a.kind === 'mix')));
    if (splices || lengths.some((n) => n !== lengths[0]))
        return { kind: 'list', tokens: laps.flat(), laps: laps.map((ts) => ts.length), span: at };
    const one = (tokens) => ({ atom: { kind: 'seq', layers: [tokens] }, repeat: 1, subdivide: 1, elongate: 1, span: at });
    const alternation = { atom: { kind: 'seq', layers: [laps.map(one)], mode: 'alt' }, repeat: 1, subdivide: 1, elongate: lengths[0], span: at };
    return { kind: 'list', tokens: [alternation], span: at };
}
