import { rereadLine } from "../parser/index.js";
import { LineError } from "../parser/scanner.js";
import { NUMBER_PLACES } from "../parser/numbers.js";
import { constantOf, valueSumOf } from "../valuesum.js";
import { innerSteps, lapsOf } from "../subseq.js";
export function builtProblem(read, c) {
    return c.step
        ? `&${c.name} is read as ${read}: a stepped one is not yet a form; write one number (&${c.name} 3)`
        : `&${c.name} is read as ${read}: a cell that is one number, filled as the piece is built (&${c.name} 3)`;
}
export function readBuilt(decls, ref, read) {
    const c = decls.get(ref.name);
    if (!c)
        return { unknown: ref };
    if (c.fill && c.braid.kind === 'blank')
        return { blank: true };
    const value = constantOf(decls, c.name);
    return value === null ? { problem: builtProblem(read, c), at: c.span } : { value, cell: c };
}
export function builtNumber(said, decls, ref, read) {
    const got = readBuilt(decls, ref, read);
    if ('value' in got)
        return got;
    if ('unknown' in got)
        said.unknownCell(got.unknown.name, got.unknown.span);
    else if ('problem' in got)
        said.error(got.problem, got.at);
    return null;
}
export function placeProblem(place, value) {
    if (place.whole && !place.rounds && !Number.isInteger(value))
        return `it takes a whole number, not ${value}`;
    if ((place.min !== undefined && value < place.min) || (place.max !== undefined && value > place.max))
        return `it takes ${place.min ?? 'any'} to ${place.max ?? 'any'}, not ${value}`;
    return null;
}
function movesHere(h, text) {
    return !!FILLING.get(h.form)?.plays && (h.form !== NUMBER_PLACES.modifier.form || text[h.from - 1] === '*');
}
function movingOverLaps(d) {
    if (d.braid.kind !== 'list')
        return null;
    const all = d.braid.tokens.flatMap((t) => [t, ...innerSteps(t.atom)]);
    const chooses = (a) => a.kind === 'seq' && (a.mode === 'choose' || a.layers.some((l) => l.some((t) => chooses(t.atom))));
    return all.find((t) => t.subdivideBy && (lapsOf(t.atom) > 1 || chooses(t.atom))) ?? null;
}
const FILLING = new Map(Object.values(NUMBER_PLACES).flatMap((p) => (p.fills ? [[p.form, p]] : [])));
const numberText = (v) => String(Math.round(v * 1e9) / 1e9).replace(/^(-?)0\./, '$10.');
function unfilled(holes) {
    let shift = 0;
    const places = holes.map((h) => {
        const start = h.from + shift;
        shift += h.length - (h.to - h.from);
        return { ...h, start, end: start + h.length, after: shift };
    });
    return (p) => {
        let moved = 0;
        for (const h of places) {
            if (p < h.start)
                break;
            if (p < h.end)
                return h.from;
            moved = h.after;
        }
        return p - moved;
    };
}
const isSpan = (x) => !!x && typeof x === 'object' && typeof x.line === 'number' && typeof x.col === 'number' && typeof x.len === 'number';
function respanned(x, line, back, seen = new Map()) {
    if (!x || typeof x !== 'object')
        return x;
    if (seen.has(x))
        return seen.get(x);
    if (Array.isArray(x)) {
        const out = [];
        seen.set(x, out);
        for (const v of x)
            out.push(respanned(v, line, back, seen));
        return out;
    }
    if (isSpan(x) && x.line === line) {
        const from = back(x.col - 1);
        const to = back(x.col - 1 + x.len);
        return { ...x, col: from + 1, len: Math.max(1, to - from) };
    }
    const out = {};
    seen.set(x, out);
    for (const [k, v] of Object.entries(x))
        out[k] = respanned(v, line, back, seen);
    return out;
}
function filledLine(b, texts, strikes, moving) {
    const sorted = [...texts].sort((a, c) => c.hole.from - a.hole.from);
    let filled = b.text;
    for (const t of sorted)
        filled = filled.slice(0, t.hole.from) + t.text + filled.slice(t.hole.to);
    try {
        const again = rereadLine(b, filled, strikes, moving);
        if (b.parts.length > 1)
            return again;
        const back = unfilled([...texts].sort((a, c) => a.hole.from - c.hole.from).map((t) => ({ from: t.hole.from, to: t.hole.to, length: t.text.length })));
        return { decl: respanned(again.decl, b.line, back), lambdas: again.lambdas.map((l) => respanned(l, b.line, back)) };
    }
    catch (e) {
        if (!(e instanceof LineError))
            throw e;
        return { problem: `${b.text.trim()}, filled as ${filled.trim()}: ${e.message}` };
    }
}
export function fillBuilt(parsed) {
    if (!parsed.cells.some((c) => c.built))
        return parsed;
    const decls = new Map(parsed.cells.map((c) => [c.name, c]));
    const diagnostics = [...parsed.diagnostics];
    const out = [];
    const gone = new Set();
    const made = new Map();
    for (const d of parsed.cells) {
        const b = d.built;
        if (!b)
            continue;
        const texts = [];
        const strikes = new Set();
        const moving = new Set();
        let ok = true;
        for (const h of b.holes) {
            const place = FILLING.get(h.form);
            const c = decls.get(h.ref.name);
            if (place === NUMBER_PLACES.restart && h.ref.name === d.name) {
                diagnostics.push({ severity: 'error', message: `%&${d.name} comes round where &${d.name} strikes: a line comes round on another's (step=16n%&chords)`, span: h.ref.span });
                ok = false;
                continue;
            }
            if (place === NUMBER_PLACES.restart && c?.step && !(c.fill && c.braid.kind === 'blank') && constantOf(decls, c.name) === null) {
                strikes.add(c.name);
                texts.push({ hole: h, text: `&${c.name}` });
                continue;
            }
            const moves = !!c && (c.step ? !(c.fill && c.braid.kind === 'blank') : !!valueSumOf(c.name, decls)?.terms.length);
            if (movesHere(h, b.text) && moves && constantOf(decls, c.name) === null) {
                moving.add(c.name);
                texts.push({ hole: h, text: `&${c.name}` });
                continue;
            }
            const got = readBuilt(decls, h.ref, place.fills.read);
            const played = movesHere(h, b.text) ? `; or one that steps, or a sum or a product of levels (map=amp), read ${place.plays}` : '';
            if ('problem' in got)
                diagnostics.push({ severity: 'error', message: got.problem + played, span: got.at });
            if (!('value' in got)) {
                ok = false;
                continue;
            }
            const problem = placeProblem(place, got.value);
            if (problem) {
                diagnostics.push({ severity: 'error', message: `&${h.ref.name} is read as ${place.fills.read}: ${problem} (${place.form})`, span: h.ref.span });
                ok = false;
                continue;
            }
            texts.push({ hole: h, text: numberText(place.whole || place.rounds ? Math.round(got.value) : got.value) });
        }
        if (!ok)
            continue;
        const again = filledLine(b, texts, strikes, moving);
        if ('problem' in again) {
            diagnostics.push({ severity: 'error', message: again.problem, span: d.span });
            continue;
        }
        const alternates = movingOverLaps(again.decl);
        if (alternates) {
            diagnostics.push({
                severity: 'error',
                message: `a moving ratchet (*&${alternates.subdivideBy}) over steps that alternate or choose (<a b>, x/n, [a|b]) is not yet a form: its count is read at each step, and their laps would be its copies' (write the count, or ratchet each step)`,
                span: alternates.span,
            });
            continue;
        }
        for (const l of b.lambdas)
            gone.add(l);
        made.set(d.name, [{ ...again.decl, valueReads: [...(again.decl.valueReads ?? []), ...b.holes.map((h) => h.ref.name)] }, ...again.lambdas]);
    }
    for (const d of parsed.cells) {
        if (gone.has(d.name))
            continue;
        const replaced = made.get(d.name);
        if (replaced)
            out.push(...replaced);
        else
            out.push(d);
    }
    return { ...parsed, cells: out, diagnostics };
}
export function unreadHoles(said, decls) {
    for (const d of decls.values())
        for (const h of d.built?.holes ?? [])
            if (!decls.has(h.ref.name))
                said.unknownCell(h.ref.name, h.ref.span);
}
