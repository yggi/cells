import { compileSource } from "./compile.js";
import { clocking, readAmountsBy } from "./clocking.js";
import { MAX_REPS } from "./parser/scanner.js";
import { perSecond } from "./parser/units.js";
import { freeList } from "./held.js";
import { knobsOf, withFromArgs } from "./instrument.js";
import { pieceTime } from "./duration.js";
import { codeShifts } from "./program.js";
import { createRenderer } from "./render.js";
import { movesOf } from "./moves.js";
import { eventsBetween, plan } from "./realize.js";
export const TAKE_GRID = 64;
export const TAKE_GRID_RATE = 32;
const num = (x) => String(+x.toPrecision(6));
const fine = (x) => String(x);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const valueAt = (moves, t, from) => {
    let v = from;
    for (const m of moves)
        if (m.at <= t + 1e-9)
            v = m.value;
    return v;
};
function braidOf(values, write = num) {
    const out = [];
    for (let i = 0; i < values.length;) {
        let j = i;
        while (j + 1 < values.length && j - i + 1 < MAX_REPS && values[j + 1] === values[i])
            j++;
        const k = j - i + 1;
        out.push(k === 1 ? write(values[i]) : `${write(values[i])}@${k}`);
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
    const frees = freeList(result);
    const live = takes.frees?.size ? new Set(createRenderer(result, codeShifts(result)).live) : new Set();
    const owners = new Map(frees.map((f) => [f, [...result.cells.values()].find((c) => c.frees.includes(f))]));
    const refused = new Map();
    const own = source.split('\n').length;
    const follows = (path) => {
        const [root, name, at, key] = path.split('\0');
        if (root === 'outputs')
            return at === 'envelope';
        const c = result.cells.get(name);
        return at === 'units' ? Object.keys(c?.paramClocks ?? {}).length > 0 && c.map?.kind === 'adsr' : (key ?? at) === 'glide' && !!c?.paramClocks.glide;
    };
    const startsOf = (i) => {
        const f = frees[i];
        if (f && f.span.line > own) {
            refused.set(i, "it is a fragment's own, on no line of the piece: pass it on the line that takes the fragment");
            return null;
        }
        const owner = f && owners.get(f);
        const meters = owner ? [...result.cells.values()].filter((c) => c.meter) : [];
        const reads = owner && meters.some((c) => c.step?.driver === owner.name && !c.step.cycle && !c.step.whole);
        const swings = owner && meters.some((c) => c.swingFrom === owner.name);
        if (!f || live.has(i) || !owner)
            return null;
        const ownRate = (f.key === 'step' || (f.key === 'loop' && typeof owner.params.body !== 'string')) && !owner.meter && !reads;
        const clock = owner.meter || (reads && !ownRate && f.key === 'step') || (swings && f.param === 'swing') || ownRate;
        if (clock && (f.key === 'step' || f.key === 'loop') && f.unit !== undefined && (f.unit === '' || f.unit in { bpm: 1, hz: 1, min: 1 })) {
            const m = movesOf(source, result, i, f, { ...(options.compile ? { compile: options.compile } : {}) });
            const more = 'paths' in m ? m.paths.filter((x) => !/^clocks\0[^\0]+\0perSecond$/.test(x) && !/^cells\0[^\0]+\0freq$/.test(x) && !follows(x)) : [];
            if (more.length) {
                const said = more.map((x) => x
                    .split('\0')
                    .slice(1)
                    .join(' ')
                    .replace(/^(\S+) params (\S+)$/, '$2= on &$1'));
                refused.set(i, `a set on it moves ${said.join(', ')} too: a set moves it at once, a text as the tempo moves (decision 154)`);
                return null;
            }
            return { kind: 'tempo', f, owner, patch: null, own: ownRate };
        }
        if (clock && f.key === 'param' && f.param === 'swing')
            return { kind: 'swing', f, owner, patch: null };
        if (!f.played)
            return null;
        const m = movesOf(source, result, i, f, { ...(options.compile ? { compile: options.compile } : {}) });
        if ('why' in m) {
            refused.set(i, `a set on it is a load: ${m.why.replace(/: a load moves it$/, '')} (decision 127)`);
            return null;
        }
        return { kind: 'share', f, owner, patch: m.patch };
    };
    const starts = [...(takes.frees ?? [])].flatMap(([i, moves]) => {
        const s = startsOf(i);
        return s ? [{ i, moves: [...moves].sort((a, b) => a.at - b.at), ...s }] : [];
    });
    const probe = fresh('takeGrid');
    const firstOf = (x) => {
        const [lo, hi] = endsOf(x.f, x.kind);
        return fine((x.kind === 'swing' ? exactShare : plainShare)(Math.min(x.f.hi, Math.max(x.f.lo, x.f.value)), lo, hi));
    };
    const clocks = starts.filter((x) => x.kind !== 'share');
    const probeText = rewritten(`${source}\n&${probe} hold step=${TAKE_GRID}n 0`, clocks.map((x) => ({ span: x.f.span, text: `${rangeOf(x.f, x.kind)} * &${probe}${x.i}` })), clocks.map((x) => `&${probe}${x.i} hold step=${TAKE_GRID}n ${firstOf(x)}`));
    const probed = compileSource(probeText, undefined, options.compile);
    const statics = codeShifts(probed);
    if (starts.length) {
        const read = (meter, amount, t) => {
            const by = amount === 'tempo' ? probed.cells.get(meter)?.step?.driver : probed.cells.get(meter)?.swingFrom;
            const x = starts.find((y) => (y.owner.name === meter || y.owner.name === by) && (amount === 'tempo' ? y.kind === 'tempo' : amount === 'swing' && y.kind === 'swing'));
            if (!x)
                return NaN;
            const v = Math.min(x.f.hi, Math.max(x.f.lo, valueAt(x.moves, t, x.f.value)));
            if (x.kind === 'swing')
                return v;
            const range = probed.cells.get(meter)?.tempoMoves?.range;
            return range ? (perSecond(v, x.f.unit) * range[0]) / perSecond(endsOf(x.f, 'tempo')[0], x.f.unit) : NaN;
        };
        readAmountsBy(probed, statics, read);
    }
    const clock = probed.cells.get(probe)?.clock;
    let at = (k) => k / TAKE_GRID_RATE;
    let step = String(TAKE_GRID_RATE);
    let stepAt = (t) => t * TAKE_GRID_RATE;
    if (clock)
        try {
            const map = clocking(probed, statics).map(clock);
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
        for (const [i, moves] of takes.frees) {
            const f = frees[i];
            if (!f) {
                problems.push(`free() #${i}: there is no such free()`);
                continue;
            }
            const start = starts.find((x) => x.i === i);
            if (start?.kind === 'share') {
                const name = fresh(`${start.owner.name}${cap(f.param ?? f.key)}Take`);
                const body = f.key === 'loop' && typeof start.owner.params.body === 'string';
                const onsets = body ? [] : movedOnsets(result, start.patch, f, until);
                const heard = moves.map((m) => ({ ...m, at: onsets.find((t) => t >= m.at - 1e-9) ?? m.at }));
                const forms = (f.key === 'gain' ? ['values'] : f.key === 'step' ? [] : ['range']).map((form) => {
                    const values = valuesOf(heard, f.value).map((v) => Math.min(f.hi, Math.max(f.lo, v)));
                    return form === 'range' ? { values: values.map((v) => exactShare(v, f.lo, f.hi)), text: `${num(f.lo)}..${num(f.hi)}${f.unit} * &${name}` } : { values, text: `&${name}` };
                });
                const head = (form) => `&${name}${form.text.startsWith('&') ? ' map=amp' : ''} hold step=${step}`;
                let why = forms.length ? '' : `${f.key}= is a rate here, and a cell there is a clock, another meaning`;
                const form = forms.find((x) => {
                    const edit = { span: f.span, text: x.text };
                    const tried = compileSource(rewritten(source, [edit], [`${head(x)} ${braidOf(x.values, fine)}`]), undefined, options.compile);
                    const error = tried.diagnostics.find((d) => d.severity === 'error');
                    why ||= error?.message ?? '';
                    return !error;
                });
                if (!form) {
                    problems.push(`free() #${i} (line ${f.span.line}): its take isn't written: a cell can't move it there (${why.replace(/\s+/g, ' ').slice(0, 160)}) (decisions 078, 127)`);
                    continue;
                }
                lines.set(name, { step, values: form.values });
                edits.push({ line: f.span.line, col: f.span.col, len: f.span.len, text: form.text, after: `${head(form)} ${braidOf(form.values, fine)}` });
                continue;
            }
            if (start) {
                const name = fresh(`${start.owner.name}${start.kind === 'tempo' ? 'Step' : 'Swing'}Take`);
                const [lo, hi] = endsOf(f, start.kind);
                let heard = moves;
                if ('own' in start && start.own) {
                    const lm = clocking(probed, statics).map(start.owner.name);
                    heard = moves.map((m) => {
                        const n = Math.ceil(lm.stepAt(m.at) - 1e-9);
                        const on = lm.q(n);
                        const k = Math.floor(stepAt(lm.q(n - 1)) + 1e-9) + 1;
                        return { ...m, at: at(k) <= on + 1e-9 ? at(k) : on };
                    });
                }
                const values = valuesOf(heard, f.value).map((v) => (start.kind === 'swing' ? exactShare : plainShare)(Math.min(f.hi, Math.max(f.lo, v)), lo, hi));
                lines.set(name, { step, values });
                edits.push({
                    line: f.span.line,
                    col: f.span.col,
                    len: f.span.len,
                    text: `${rangeOf(f, start.kind)} * &${name}`,
                    after: `&${name} hold step=${step} ${braidOf(values, fine)}`,
                });
                continue;
            }
            if (refused.has(i)) {
                problems.push(`free() #${i}${f.span.line > own ? '' : ` (line ${f.span.line})`}: its take isn't written: ${refused.get(i)}`);
                continue;
            }
            if (!live.has(i) || f.key !== 'param' || !f.param) {
                problems.push(`free() #${i} (line ${f.span.line}): its take isn't written yet: only a free() a renderer moves live (a filter's, a send), a meter's tempo or its swing's share is (decisions 126, 130)`);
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
const plainShare = (v, lo, hi) => Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
function exactShare(v, lo, hi) {
    const x = plainShare(v, lo, hi);
    const bits = new Float64Array(1);
    const word = new BigInt64Array(bits.buffer);
    for (const d of [0n, 1n, -1n, 2n, -2n, 3n, -3n, 4n, -4n]) {
        bits[0] = x;
        if (x > 0)
            word[0] = word[0] + d;
        const y = bits[0];
        if (y >= 0 && y <= 1 && lo + (hi - lo) * y === v)
            return y;
    }
    return x;
}
function endsOf(f, kind) {
    return kind !== 'swing' ? [+num(f.lo), +num(f.hi)] : [+fine(f.lo), +fine(f.hi)];
}
function rangeOf(f, kind) {
    const [lo, hi] = endsOf(f, kind);
    const write = kind === 'swing' ? fine : num;
    return `${write(lo)}..${write(hi)}${kind === 'swing' ? '' : (f.unit ?? '')}`;
}
function rewritten(text, edits, added) {
    const lines = text.split('\n');
    for (const e of [...edits].sort((a, b) => a.span.line - b.span.line || b.span.col - a.span.col)) {
        const l = lines[e.span.line - 1];
        lines[e.span.line - 1] = l.slice(0, e.span.col - 1) + e.text + l.slice(e.span.col - 1 + e.span.len);
    }
    return [...lines, ...added].join('\n');
}
function movedOnsets(result, patch, f, until) {
    const other = f.value === f.lo + (f.hi - f.lo) * 0.31 ? f.lo + (f.hi - f.lo) * 0.77 : f.lo + (f.hi - f.lo) * 0.31;
    const at = (r) => eventsBetween(plan(r, codeShifts(r)), 0, until + 1e-6);
    const a = at(result);
    const b = at(patch(other));
    const out = new Set();
    for (let i = 0; i < Math.min(a.length, b.length); i++)
        if (JSON.stringify(a[i]) !== JSON.stringify(b[i]))
            out.add(a[i].at);
    if (!out.size)
        for (const e of a)
            out.add(e.at);
    return [...out].sort((x, y) => x - y);
}
