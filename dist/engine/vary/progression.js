import { declWords } from "../edit.js";
import { resolveIn } from "../helix.js";
import { codeShifts } from "../program.js";
import { tapWhole } from "./lines.js";
import { shiftMoves, SLOT_OPERATORS, slotMoves, slotReference } from "./slots.js";
export const THIRDS = [-2, 2];
const near = (a, b) => Math.abs(a - b) < 1e-6;
const samePitchClass = (a, b) => near((((a - b + 0.5) % 12) + 12) % 12, 0.5);
const TONE = /^(-?\d+)([#b])?$/;
const STACK = /^\[(-?\d+[#b]?(?:,-?\d+[#b]?)+)\]$/;
const HALVES = /^\[(\[[^[\]]+\])\s+(\[[^[\]]+\])\]$/;
const RUN = /^(.*?)(?:!(\d+))?$/;
function chordOf(text) {
    const m = STACK.exec(text);
    if (!m)
        return null;
    const tones = [];
    for (const t of m[1].split(',')) {
        const n = TONE.exec(t);
        tones.push({ degree: Number(n[1]), alter: n[2] === '#' ? 1 : n[2] === 'b' ? -1 : 0 });
    }
    return tones;
}
function slotOf(token) {
    const [, body, run] = RUN.exec(token);
    const halves = HALVES.exec(body);
    const slot = halves ? [chordOf(halves[1]), chordOf(halves[2])] : [chordOf(body)];
    if (slot.some((c) => c === null))
        return null;
    return { slot: slot, run: run ? Number(run) : 1 };
}
const toneText = (t) => `${t.degree}${t.alter > 0 ? '#' : t.alter < 0 ? 'b' : ''}`;
const chordText = (c) => `[${c.map(toneText).join(',')}]`;
const slotText = (s) => (s.length === 1 ? chordText(s[0]) : `[${s.map(chordText).join(' ')}]`);
export function progressionBraid(slots) {
    const out = [];
    for (let i = 0; i < slots.length;) {
        const text = slotText(slots[i]);
        let n = 1;
        while (i + n < slots.length && slotText(slots[i + n]) === text)
            n++;
        out.push(n > 1 ? `${text}!${n}` : text);
        i += n;
    }
    return out;
}
export function progressionsOf(text, result, own, played) {
    const out = [];
    for (const name of own) {
        const cell = result.cells.get(name);
        if (!cell?.step || played.has(name) || cell.voice)
            continue;
        const meter = result.cells.get(cell.step.driver)?.meter ?? null;
        const stepWhole = tapWhole(cell.step.tap, meter);
        const words = declWords(text, name);
        const over = words?.attrs.find((a) => a.startsWith('over=&'))?.slice('over=&'.length);
        if (stepWhole === null || !words || !over || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(over))
            continue;
        const slots = [];
        let read = true;
        for (const token of words.braid) {
            const s = slotOf(token);
            if (!s) {
                read = false;
                break;
            }
            for (let k = 0; k < s.run; k++)
                slots.push(s.slot);
        }
        if (!read || !slots.length || slots.length !== cell.steps)
            continue;
        const shifts = codeShifts(result);
        const at = (degree, alter) => resolveIn(result, over, 0, degree, alter, shifts).position;
        out.push({ name: `&${name}`, table: over, slots, stepWhole, meter, cadence: cadenceOf(slots, stepWhole, meter, at) });
    }
    return out;
}
function cadenceOf(slots, stepWhole, meter, at) {
    const steps = slots.length;
    const bar = meter ? meter.pulses / meter.unit : 1;
    const eps = 1e-9;
    const barOf = (end) => Math.ceil((end * stepWhole) / bar - eps) - 1;
    const tonic = at(0, 0);
    const root = (c) => at(c[0].degree, c[0].alter);
    const isTonic = (c) => samePitchClass(root(c), tonic);
    const isDominant = (c) => samePitchClass(root(c), tonic + 7);
    const runs = [];
    for (let s = 0; s < steps; s++)
        if (s > 0 && slotText(slots[s]) === slotText(slots[s - 1]))
            runs[runs.length - 1].to = s + 1;
        else
            runs.push({ from: s, to: s + 1 });
    const first = (r) => slots[r.from][0];
    const last = (r) => slots[r.from].at(-1);
    const bars = new Set([barOf(steps)]);
    runs.forEach((r, k) => {
        if (k > 0 && isTonic(first(r)) && isDominant(last(runs[k - 1])))
            bars.add(barOf(r.to));
    });
    const end = runs.at(-1);
    if (runs.length > 1 && isDominant(first(end)) && isTonic(last(runs.at(-2))))
        bars.add(barOf(runs.at(-2).to));
    return Array.from({ length: steps }, (_, s) => s).filter((s) => {
        const [from, to] = [(s * stepWhole) / bar, ((s + 1) * stepWhole) / bar];
        return [...bars].some((b) => from < b + 1 - eps && to > b + eps);
    });
}
export function progressionNotes(p, slots, k) {
    return slots.flatMap((slot, step) => slot.flatMap((chord, h) => {
        const length = p.stepWhole / slot.length;
        return chord.map((t) => ({ at: step * p.stepWhole + h * length, key: `${length} chords#${k} ${p.table}:0:${t.degree}:${t.alter}:0` }));
    }));
}
export function progressionCandidates(p, operators, result, fixed = p.cadence, degrees = [-2, -1, 1, 2]) {
    const out = [];
    const free = (s) => !fixed.includes(s);
    const keys = p.slots.map((slot) => progressionNotes(p, [slot], 0)
        .map((n) => `${n.at} ${n.key}`)
        .sort()
        .join(';'));
    const shifts = codeShifts(result);
    const at = (degree, alter = 0) => resolveIn(result, p.table, 0, degree, alter, shifts).position;
    for (const operator of operators) {
        if (SLOT_OPERATORS.includes(operator))
            for (const m of slotMoves(keys, fixed, [operator]))
                out.push({ operator: m.operator, amounts: m.amounts, slots: m.from.map((f) => p.slots[f]), what: m.what });
        else if (operator === 'third' || operator === 'shift')
            for (const { slot: s, by: n } of shiftMoves(p.slots.length, fixed, operator === 'third' ? THIRDS : degrees, (s) => p.slots[s].length === 1)) {
                const slots = [...p.slots];
                slots[s] = [p.slots[s][0].map((t) => ({ ...t, degree: t.degree + n }))];
                const what = operator === 'third' ? `a third ${n > 0 ? 'up' : 'down'}` : `${Math.abs(n)} degree${Math.abs(n) === 1 ? '' : 's'} ${n > 0 ? 'up' : 'down'}`;
                out.push({ operator, amounts: [s, n], slots, what: `its chord on step ${s} ${what}` });
            }
        else if (operator === 'dominant' || operator === 'split')
            p.slots.forEach((slot, s) => {
                if (!free(s) || slot.length !== 1)
                    return;
                const here = slot[0];
                const next = p.slots[(s + 1) % p.slots.length][0];
                const dominant = dominantOf(next, here, at);
                if (!dominant)
                    return;
                const slots = [...p.slots];
                slots[s] = [here, dominant];
                out.push({ operator, amounts: [s], slots, what: `the dominant of the next chord on step ${s}'s second half` });
            });
    }
    return out;
}
function dominantOf(target, here, at) {
    const [root, third, fifth] = target;
    if (!root || !third || !fifth)
        return null;
    const base = at(root.degree, root.alter);
    const from = at(here[0].degree, here[0].alter);
    if (samePitchClass(from, base) || samePitchClass(from, base + 7) || near(at(fifth.degree, fifth.alter) - base, 6))
        return null;
    const intervals = target.length >= 4 ? [0, 4, 7, 10] : [0, 4, 7];
    const spelled = (first, five) => {
        const tones = [];
        for (const [k, iv] of intervals.entries()) {
            const degree = first + 2 * k;
            const alter = [0, 1, -1].find((a) => near(at(degree, a), five + iv));
            if (alter === undefined)
                return null;
            tones.push({ degree, alter });
        }
        return tones;
    };
    const ways = [spelled(root.degree + 4, base + 7), spelled(root.degree - 3, base - 5)].filter((t) => t !== null);
    const away = (t) => Math.abs(at(t[0].degree, t[0].alter) - from);
    return ways.sort((a, b) => away(a) - away(b))[0] ?? null;
}
export function progressionReference(p, slots, written) {
    const ref = slotReference(p.name, p.slots.map(slotText), slots.map(slotText));
    return ref && ref.line(p.name.slice(1)).length <= written.join(' ').length ? ref : null;
}
