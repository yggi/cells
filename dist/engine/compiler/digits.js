import { parse } from "../parser/index.js";
import { meterOf } from "./resolve.js";
export const DIGITS = ['beat'];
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
            return fail(`&${name}.${digit}: no digit is called ${digit}; so far a meter has .beat (decision 111; the others come one at a time, #51)`);
        const m = meterOf(d);
        if (!m)
            return fail(`&${name}.${digit}: .${digit} is a meter's digit, and &${name} is no meter (meter(…) or scan(…))`);
        const k = Math.max(1, m.beats.length);
        const body = `step=&${name}:beat ${Array.from({ length: k }, (_, i) => i).join(' ')}`;
        const cell = parse(`&digit ${body}`).cells[0];
        if (!cell?.step)
            return fail(`&${name}.${digit}: its counting cell didn't parse (a bug: say so)`);
        made.set(key, { ...cell, name: key, span, step: { ...cell.step, whole: true } });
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
