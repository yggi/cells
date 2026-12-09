import { compileSource } from "./compile.js";
import { clocking } from "./clocking.js";
import { freeList } from "./held.js";
import { knobsOf, withFromArgs } from "./instrument.js";
import { pieceTime } from "./duration.js";
import { codeShifts } from "./program.js";
import { createRenderer } from "./render.js";
export const TAKE_GRID = 64;
export const TAKE_GRID_RATE = 32;
const num = (x) => String(+x.toPrecision(6));
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const valueAt = (moves, t, from) => {
    let v = from;
    for (const m of moves)
        if (m.at <= t + 1e-9)
            v = m.value;
    return v;
};
function braidOf(values) {
    const out = [];
    for (let i = 0; i < values.length;) {
        let j = i;
        while (j + 1 < values.length && values[j + 1] === values[i])
            j++;
        const k = j - i + 1;
        out.push(k === 1 ? num(values[i]) : `${num(values[i])}@${k}`);
        i = j + 1;
    }
    return out.join(' ');
}
export function withTake(source, result, takes, options = {}) {
    const problems = [];
    const lines = new Map();
    const names = new Set(result.cells.keys());
    const fresh = (base) => {
        let name = base;
        for (let i = 2; names.has(name); i++)
            name = `${base}${i}`;
        names.add(name);
        return name;
    };
    const probe = fresh('takeGrid');
    const probed = compileSource(`${source}\n&${probe} hold step=${TAKE_GRID}n 0`, undefined, options.compile);
    const clock = probed.cells.get(probe)?.clock;
    let at = (k) => k / TAKE_GRID_RATE;
    let step = String(TAKE_GRID_RATE);
    let stepAt = (t) => t * TAKE_GRID_RATE;
    if (clock)
        try {
            const map = clocking(probed, codeShifts(probed)).map(clock);
            if (Number.isFinite(map.q(1)) && map.q(1) > 0) {
                at = (k) => map.q(k);
                stepAt = (t) => map.stepAt(t);
                step = `${TAKE_GRID}n`;
            }
        }
        catch {
        }
    const moved = [...(takes.frees?.values() ?? []), ...(takes.knobs?.values() ?? [])].flat();
    const last = Math.max(options.seconds ?? 0, ...moved.map((m) => m.at));
    const ends = pieceTime(result).ends;
    const until = Math.max(last, ends !== null && Number.isFinite(ends) ? ends : 0);
    const steps = Math.max(1, Math.ceil(stepAt(until) - 1e-9) + 1);
    const count = step === `${TAKE_GRID}n` ? Math.ceil(steps / TAKE_GRID) * TAKE_GRID : steps;
    const valuesOf = (moves, from) => {
        const sorted = [...moves].sort((a, b) => a.at - b.at);
        return Array.from({ length: count }, (_, k) => valueAt(sorted, at(k), from));
    };
    const edits = [];
    if (takes.frees?.size) {
        const frees = freeList(result);
        const live = new Set(createRenderer(result, codeShifts(result)).live);
        for (const [i, moves] of takes.frees) {
            const f = frees[i];
            if (!f) {
                problems.push(`free() #${i}: there is no such free()`);
                continue;
            }
            if (!live.has(i) || f.key !== 'param' || !f.param) {
                problems.push(`free() #${i} (line ${f.span.line}): its take isn't written yet: only a free() a renderer moves live (a filter's, a send) is (decision 126)`);
                continue;
            }
            const owner = [...result.cells.values()].find((c) => c.frees.includes(f));
            const name = fresh(`${owner?.name ?? 'take'}${cap(f.param)}Take`);
            const span = f.hi - f.lo;
            const values = valuesOf(moves, f.value).map((v) => Math.min(1, Math.max(0, (v - f.lo) / span)));
            lines.set(name, { step, values });
            edits.push({ line: f.span.line, col: f.span.col, len: f.span.len, text: `${num(f.lo)}..${num(f.hi)} * &${name}`, after: `&${name} hold step=${step} ${braidOf(values)}` });
        }
    }
    const byLine = new Map();
    if (takes.knobs?.size) {
        const knobs = knobsOf(result);
        for (const [cell, moves] of takes.knobs) {
            const k = knobs.find((x) => x.cell === cell);
            if (!k) {
                problems.push(`${cell}: no knob of the piece is held there`);
                continue;
            }
            const t = result.takes[k.take];
            const name = fresh(`${k.address.split('.')[0]}${cap(k.name)}Take`);
            const values = valuesOf(moves, k.value);
            lines.set(name, { step, values });
            const entry = byLine.get(t.span.line) ?? { id: t.id, args: [], after: [] };
            entry.args.push([k.name, `&${name}`]);
            entry.after.push(`&${name} hold step=${step} ${braidOf(values)}`);
            byLine.set(t.span.line, entry);
        }
    }
    const text = source.split('\n');
    const added = new Map();
    for (const e of [...edits].sort((a, b) => a.line - b.line || b.col - a.col)) {
        const l = text[e.line - 1];
        text[e.line - 1] = l.slice(0, e.col - 1) + e.text + l.slice(e.col - 1 + e.len);
        added.set(e.line, [...(added.get(e.line) ?? []), e.after]);
    }
    for (const [line, { id, args, after }] of byLine) {
        text[line - 1] = withFromArgs(text[line - 1], id, args);
        added.set(line, [...(added.get(line) ?? []), ...after]);
    }
    const out = [];
    text.forEach((l, i) => out.push(l, ...(added.get(i + 1) ?? [])));
    return { text: out.join('\n'), lines, problems };
}
