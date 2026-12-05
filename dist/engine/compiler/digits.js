import { parse } from "../parser/index.js";
import { meterOf } from "./resolve.js";
export const DIGITS = ['bar', 'beat', 'pulse', 'step', 'lap'];
function meterDigit(d, name, digit) {
    const m = meterOf(d);
    if (!m)
        return null;
    const beats = m.beats.length ? m.beats : [1];
    const counts = digit === 'beat' ? beats.map((_, i) => i) : beats.flatMap((w) => Array.from({ length: Math.max(1, w) }, (_, i) => i));
    return `step=&${name}:${digit} ${counts.join(' ')}`;
}
function entries(d) {
    if (!d.step || d.braid.kind !== 'list')
        return null;
    const out = [];
    for (const t of d.braid.tokens)
        for (let r = 0; r < Math.max(1, t.repeat); r++)
            out.push({ atom: { kind: 'note', value: out.length, alter: 0 }, repeat: 1, subdivide: t.subdivide, elongate: t.elongate, span: t.span });
    return out;
}
export const digitCell = (name, digit) => `${name}.${digit}`;
export function readDigits(parsed) {
    const decls = new Map(parsed.cells.map((c) => [c.name, c]));
    const diagnostics = [];
    const made = new Map();
    const make = (name, digit, span) => {
        const key = digitCell(name, digit);
        if (made.has(key))
            return key;
        const d = decls.get(name);
        if (!d)
            return null;
        const fail = (message) => (diagnostics.push({ severity: 'error', message, span }), null);
        if (!DIGITS.includes(digit))
            return fail(`&${name}.${digit}: no digit is called ${digit}; so far a meter has .bar, .beat and .pulse, a stepped line .step and .lap (decision 111; the others come one at a time, #51)`);
        let cell;
        if (digit === 'lap' || digit === 'bar') {
            if (digit === 'bar' && !meterOf(d))
                return fail(`&${name}.bar: .bar is a meter's digit, and &${name} is no meter (meter(…) or scan(…)); a line counts its laps, .lap`);
            if (digit === 'lap' && !d.step)
                return fail(`&${name}.lap: .lap counts the times a line comes round, and &${name} has no clock (step= or loop=)`);
            const base = parse(`&digit step=${digit === 'bar' ? `&${name}:1m` : `cycle(&${name})`} 0`).cells[0];
            cell = base ? { ...base, helix: 1 } : undefined;
        }
        else if (digit === 'step') {
            const counted = entries(d);
            if (!counted || !d.step)
                return fail(`&${name}.step: .step numbers a stepped line's entries, and &${name} ${d.step ? 'is no list of steps (a scan, a generator)' : 'has no clock (step= or loop=)'}`);
            const base = parse('&digit 0').cells[0];
            cell = base && d.braid.kind === 'list' ? { ...base, step: d.step, braid: { ...d.braid, tokens: counted } } : undefined;
        }
        else {
            const body = meterDigit(d, name, digit);
            if (!body)
                return fail(`&${name}.${digit}: .${digit} is a meter's digit, and &${name} is no meter (meter(…) or scan(…))`);
            cell = parse(`&digit ${body}`).cells[0];
        }
        if (!cell?.step)
            return fail(`&${name}.${digit}: its counting cell didn't parse (a bug: say so)`);
        made.set(key, { ...cell, name: key, span, step: { ...cell.step, whole: true }, hold: true });
        return key;
    };
    const visit = (x) => {
        if (Array.isArray(x)) {
            let changed = false;
            const out = x.map((v) => {
                const w = visit(v);
                if (w !== v)
                    changed = true;
                return w;
            });
            return changed ? out : x;
        }
        if (x === null || typeof x !== 'object')
            return x;
        const o = x;
        let out = null;
        for (const [k, v] of Object.entries(o)) {
            const w = visit(v);
            if (w !== v)
                (out ??= { ...o })[k] = w;
        }
        const r = out ?? o;
        if (typeof r.digit !== 'string' || typeof r.name !== 'string')
            return r;
        const { digit, ...rest } = r;
        const at = rest.span ?? { line: 0, col: 0, len: 0 };
        const cell = make(rest.name, digit, at);
        return cell ? { ...rest, name: cell } : rest;
    };
    let changed = false;
    const cells = parsed.cells.map((c) => {
        const v = visit(c);
        if (v !== c)
            changed = true;
        return v;
    });
    if (!changed && !diagnostics.length)
        return parsed;
    return { ...parsed, cells: [...cells, ...made.values()], diagnostics: [...parsed.diagnostics, ...diagnostics] };
}
