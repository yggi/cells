import { valueSumOf } from "../valuesum.js";
import { builtNumber, unreadHoles } from "./built.js";
import { refLabel } from "../ast.js";
import { MAX_SPLICE_DEPTH, ROOT } from "../program.js";
import { evenProblem, evenSteps, parseGenerator, SCALE_KEY } from "../parser/generators.js";
import { LineError, LineScanner } from "../parser/scanner.js";
import { PLAYED_AS, makesVoice } from "../attributes.js";
import { IMPLICIT, isRootDecl, tableOf, unitsOf } from "./tables.js";
import { countedTokens, digitCell } from "./digits.js";
import { leaves } from "../subseq.js";
import { overdub } from "../parser/base.js";
import { diatonicSteps, mod } from "../../theory/modes.js";
import { perSecond as rateIn } from "../parser/units.js";
export function declare(ctx) {
    const { parsed, error, unknownCell } = ctx;
    const decls = new Map();
    const implicit = new Set();
    for (const c of parsed.cells) {
        if (decls.has(c.name))
            error(`&${c.name} is already defined on line ${decls.get(c.name).span.line}`, c.span);
        else
            decls.set(c.name, c);
    }
    const mainKey = mainKeyOf(decls);
    unreadHoles(ctx, decls);
    meters(ctx, decls);
    tonics(ctx, decls);
    modes(ctx, decls);
    evens(ctx, decls);
    swings(ctx, decls);
    movingSwings(ctx, decls);
    movingRates(ctx, decls);
    movingDepths(ctx, decls);
    const sections = sectionTables(decls, error);
    const stacks = gates(decls, implicit, error);
    mixSelectors(ctx, decls);
    const implicitRoot = !decls.has(ROOT);
    for (const name of decls.keys())
        if (name.startsWith('key:') || name.startsWith('scale:'))
            implicit.add(name);
    const grooves = voiceGrooves(decls);
    if (grooves) {
        decls.set(VOICE_KIT, {
            name: VOICE_KIT,
            span: grooves.voices[0].span,
            over: null,
            shift: null,
            off: false,
            step: null,
            map: null,
            stride: null,
            bound: null,
            params: {},
            paramSpans: {},
            braid: {
                kind: 'list',
                tokens: grooves.voices.map((v) => ({ atom: { kind: 'ref', name: v.name, pick: null, shift: 0 }, repeat: 1, subdivide: 1, elongate: 1, span: v.span })),
            },
        });
        for (const [name, tokens] of grooves.cells)
            decls.set(name, { ...decls.get(name), over: { name: VOICE_KIT, pick: null, shift: 0, span: decls.get(name).span }, braid: { kind: 'list', tokens } });
        implicit.add(VOICE_KIT);
    }
    if (implicitRoot)
        decls.set(ROOT, {
            name: ROOT,
            span: IMPLICIT,
            over: null,
            shift: null,
            off: false,
            step: null,
            map: { kind: 'edo', period: 2, steps: null, span: IMPLICIT },
            stride: null,
            bound: null,
            params: {},
            paramSpans: {},
            braid: { kind: 'blank' },
        });
    const rootDecl = decls.get(ROOT);
    if (!isRootDecl(rootDecl))
        error(`&${ROOT} is the default grid: give it only map=edo(n) and shift=`, rootDecl.span);
    const overOk = new Map();
    const checkOver = (name, seen) => {
        if (overOk.has(name))
            return overOk.get(name);
        const d = decls.get(name);
        const o = tableOf(d);
        let ok = true;
        if (o !== null) {
            if (!decls.has(o)) {
                unknownCell(o, d.over.span);
                ok = false;
            }
            else if (seen.includes(o)) {
                error(`over= loops: ${[...seen.slice(seen.indexOf(o)), name, o].map((n) => '&' + n).join(' → ')}`, d.over?.span ?? d.span);
                ok = false;
            }
            else
                ok = checkOver(o, [...seen, name]);
        }
        overOk.set(name, ok);
        return ok;
    };
    for (const name of decls.keys())
        checkOver(name, []);
    return { decls, implicit, implicitRoot, overOk, sections, stacks, ...(mainKey ? { mainKey } : {}) };
}
function tonics(ctx, decls) {
    for (const [name, d] of decls) {
        if (!d.tonic)
            continue;
        const t = decls.get(d.tonic.name);
        if (!t) {
            ctx.unknownCell(d.tonic.name, d.tonic.span);
            continue;
        }
        if (t.fill && t.braid.kind === 'blank')
            continue;
        const tokens = t.braid.kind === 'list' ? t.braid.tokens : [];
        const notes = tokens.every((k) => k.subdivide === 1 && k.atom.kind === 'note' && Number.isInteger(k.atom.value)) ? tokens : [];
        const first = notes[0]?.atom;
        if (first?.kind !== 'note' || (!t.step && (notes.length !== 1 || notes[0].repeat !== 1))) {
            ctx.error(t.step
                ? `&${t.name} holds a key's tonic (scale(…, &${t.name})), stepped: write a note a step, a name or a pitch class (&${t.name} step=1m/8 D F)`
                : `&${t.name} holds a key's tonic (scale(…, &${t.name})): write one note, a name or a pitch class (&${t.name} D, &${t.name} 2), or step it (&${t.name} step=1m/8 D F)`, t.span);
            continue;
        }
        decls.set(name, { ...d, shift: mod(first.value + first.alter, 12) });
    }
}
function modes(ctx, decls) {
    for (const [name, d] of decls) {
        if (d.braid.kind !== 'scan' || !d.braid.mode)
            continue;
        const m = decls.get(d.braid.mode.name);
        if (!m) {
            ctx.unknownCell(d.braid.mode.name, d.braid.mode.span);
            continue;
        }
        if (m.fill && m.braid.kind === 'blank')
            continue;
        const { pick, shift } = d.braid.mode;
        if (pick) {
            ctx.error(`scale(&${m.name}[…], …): a pick reads one step of a table, and a scale takes a whole one; write &${m.name}, or turn it (&${m.name}[<<1])`, d.braid.mode.span);
            continue;
        }
        if (shift && m.step) {
            ctx.error(`scale(&${m.name}[${shift < 0 ? '<<' : '>>'}${Math.abs(shift)}], …): a stepped mode is not yet turned; step its phase instead (&${m.name} step=1m …)`, d.braid.mode.span);
            continue;
        }
        const turned = (steps) => {
            const k = mod(-shift, steps.length);
            return [...steps.slice(k), ...steps.slice(0, k)];
        };
        const table = !m.step ? modeTable(m) : null;
        if (table) {
            decls.set(name, { ...d, braid: { ...d.braid, steps: turned(table) } });
            continue;
        }
        if (m.step && m.braid.kind === 'list') {
            const first = steppedPhase(ctx, d, m, 7, 12, d.braid.mode.span);
            if (first !== null)
                decls.set(name, { ...d, valueReads: [m.name], braid: { kind: 'scan', span: d.braid.span, steps: diatonicSteps(first), phaseCell: { name: m.name, k: 7, n: 12 } } });
            continue;
        }
        const tokens = m.braid.kind === 'list' ? m.braid.tokens : [];
        const atom = tokens.length === 1 && tokens[0].repeat === 1 && tokens[0].subdivide === 1 ? tokens[0].atom : null;
        const phase = atom?.kind === 'note' && !atom.pitched && atom.alter === 0 ? atom.value : null;
        if (m.step || phase === null || !Number.isInteger(phase) || phase < 0 || phase > 6) {
            ctx.error(m.step
                ? `&${m.name} holds a scale's mode (scale(&${m.name}, …)): a stepped mode is not yet a form; write one (&${m.name} dorian)`
                : `&${m.name} holds a scale's mode (scale(&${m.name}, …)): write one, a name, its phase from the darkest or its table (&${m.name} major, &${m.name} 3, &${m.name} 0 2 3 5 7 8 10)`, m.span);
            continue;
        }
        decls.set(name, { ...d, valueReads: [m.name], braid: { ...d.braid, steps: turned(diatonicSteps(phase)) } });
    }
}
function meters(ctx, decls) {
    for (const name of fillingOrder(decls)) {
        const d = decls.get(name);
        if (d.braid.kind !== 'list' || !d.braid.deferred)
            continue;
        const { generator, call, reads, at } = d.braid.deferred;
        let ok = true;
        const fixed = new Map();
        const moving = new Map();
        for (const r of reads) {
            if (r.kind === 'number') {
                const stepped = decls.get(r.ref.name);
                if (stepped?.step) {
                    const values = lapValues(ctx, decls, name, generator, stepped, r.ref.span);
                    if (values)
                        moving.set(r.from, values);
                    else
                        ok = false;
                    continue;
                }
                const got = builtNumber(ctx, decls, r.ref, `${generator}(…)'s number`);
                if (got)
                    fixed.set(r.from, String(got.value));
                else
                    ok = false;
                continue;
            }
            const c = decls.get(r.ref.name);
            if (!c) {
                ctx.unknownCell(r.ref.name, r.ref.span);
                ok = false;
                continue;
            }
            if (c.fill && c.braid.kind === 'blank') {
                ok = false;
                continue;
            }
            if (c.step || c.text === undefined) {
                ctx.error(`&${c.name} is read as ${generator}(…)'s text: a text cell, filled as the piece is built (&${c.name} "3/4")`, c.span);
                ok = false;
                continue;
            }
            fixed.set(r.from, JSON.stringify(c.text));
        }
        if (!ok)
            continue;
        const fill = (lap) => [...reads]
            .sort((x, y) => y.from - x.from)
            .reduce((t, r) => {
            const values = moving.get(r.from);
            return t.slice(0, r.from) + (values ? String(values[lap % values.length]) : fixed.get(r.from)) + t.slice(r.to);
        }, call);
        let frees = [];
        const parsed = (text, lap) => {
            const again = new LineScanner(text, at.line, at.col - 1);
            again.i = generator.length;
            const braid = parseGenerator(again, generator, 0);
            if (lap === 0) {
                const filledLength = (r) => (moving.has(r.from) ? String(moving.get(r.from)[0]) : fixed.get(r.from)).length;
                const written = (col) => col - reads.filter((r) => r.from < col - at.col).reduce((n, r) => n + filledLength(r) - (r.to - r.from), 0);
                frees = again.frees.map((f) => ({ ...f, span: { ...f.span, col: written(f.span.col) } }));
            }
            return braid;
        };
        const valueReads = [...(d.valueReads ?? []), ...reads.map((r) => r.ref.name)];
        const laps = [...moving.values()].reduce((m, v) => lcm(m, v.length), 1);
        let text = call;
        try {
            const braids = [];
            for (let lap = 0; lap < laps; lap++)
                braids.push(parsed((text = fill(lap)), lap));
            const braid = moving.size ? lapAlternation(ctx, d, generator, braids, at) : braids[0];
            if (braid) {
                decls.set(name, { ...d, valueReads, braid, ...(frees.length ? { frees: [...(d.frees ?? []), ...frees] } : {}) });
                for (const digit of ['step', 'hit']) {
                    const c = decls.get(digitCell(name, digit));
                    if (c?.braid.kind === 'list' && braid.kind === 'list')
                        decls.set(c.name, { ...c, braid: { ...c.braid, tokens: countedTokens(braid.tokens, digit) } });
                }
            }
        }
        catch (e) {
            if (!(e instanceof LineError))
                throw e;
            ctx.error(`${call}, filled as ${text}: ${e.message}`, at);
        }
    }
    const texts = new Set([...decls.values()].flatMap((d) => (d.text !== undefined ? [d.name] : [])));
    if (!texts.size)
        return;
    const said = new Set();
    const elsewhere = (name, span) => {
        if (!texts.has(name) || said.has(`${name}@${span.line}:${span.col}`))
            return;
        said.add(`${name}@${span.line}:${span.col}`);
        ctx.error(`&${name} is a text: a generator's argument reads it as the piece is built (meter(&${name})), nothing else`, span);
    };
    for (const d of decls.values()) {
        if (d.braid.kind === 'list')
            for (const t of d.braid.tokens)
                for (const l of leaves(t.atom))
                    if (l.kind === 'ref')
                        elsewhere(l.name, t.span ?? d.span);
        for (const pc of Object.values(d.paramCells ?? {}))
            for (const f of pc.factors)
                elsewhere(f.name, f.span);
    }
}
function fillingOrder(decls) {
    const order = new Set();
    const seen = new Set();
    const visit = (name) => {
        const b = decls.get(name)?.braid;
        if (seen.has(name) || b?.kind !== 'list' || !b.deferred)
            return;
        seen.add(name);
        for (const r of b.deferred.reads)
            visit(r.ref.name);
        order.add(name);
    };
    for (const name of decls.keys())
        visit(name);
    return order;
}
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
const lcm = (a, b) => (a / gcd(a, b)) * b;
function lapValues(ctx, decls, line, generator, c, at) {
    const step = c.step;
    if (step.kind !== 'driven' || !step.cycle || step.driver.name !== line || step.ratio !== 1 || step.restart) {
        ctx.error(`&${c.name} moves ${generator}(…)'s argument: it moves at the line's lap, a step each time &${line} comes round (&${c.name} step=cycle(&${line}) 3 5)`, at);
        return null;
    }
    const b = c.braid;
    if (b.kind === 'noise' || b.kind === 'wave')
        return unitsOf(decls, c).map((u) => (u.atom.kind === 'note' ? Math.round(u.atom.value) : 0));
    const values = [];
    for (const t of b.kind === 'list' ? b.tokens : []) {
        const a = t.atom;
        if (a.kind !== 'note' || a.pitched || a.alter !== 0 || t.subdivide !== 1 || !Number.isInteger(t.elongate) || t.chance != null || t.chanceFrom || t.subdivideBy) {
            ctx.error(`&${c.name} moves ${generator}(…)'s argument at its lap: each entry one number, a lap each (&${c.name} step=cycle(&${line}) 3 5 2)`, t.span ?? c.span);
            return null;
        }
        for (let i = 0; i < Math.max(1, t.repeat) * t.elongate; i++)
            values.push(a.value);
    }
    if (!values.length) {
        ctx.error(`&${c.name} moves ${generator}(…)'s argument at its lap and holds no value: write one a lap (&${c.name} step=cycle(&${line}) 3 5)`, c.span);
        return null;
    }
    return values;
}
function lapAlternation(ctx, d, generator, braids, at) {
    const laps = [];
    for (const b of braids) {
        if (b.kind === 'list' && !b.figure && !b.deferred)
            laps.push([...b.tokens]);
        else if (b.kind === 'noise' || b.kind === 'wave')
            laps.push(unitsOf(new Map(), { ...d, braid: b }).map((u) => ({ ...u, span: at })));
        else {
            ctx.error(`${generator}(…) can't move at its lap: what it writes is no list of steps`, at);
            return null;
        }
    }
    const length = (ts) => ts.reduce((n, t) => n + Math.max(1, t.repeat) * t.elongate, 0);
    const lengths = laps.map(length);
    if (lengths.some((n) => n !== lengths[0])) {
        ctx.error(`${generator}(…)'s argument moves its length (${[...new Set(lengths)].join(', ')} steps): a lap is that length, so it can't move at its lap; move the others (euclid's k and shift)`, at);
        return null;
    }
    if (laps.length === 1)
        return braids[0];
    const one = (tokens) => ({ atom: { kind: 'seq', layers: [tokens] }, repeat: 1, subdivide: 1, elongate: 1, span: at });
    const alternation = { atom: { kind: 'seq', layers: [laps.map(one)], mode: 'alt' }, repeat: 1, subdivide: 1, elongate: lengths[0], span: at };
    return { kind: 'list', tokens: [alternation], span: at };
}
function evens(ctx, decls) {
    for (const [name, d] of decls) {
        if (d.braid.kind !== 'scan' || !d.braid.even)
            continue;
        const { even, span } = d.braid;
        const readCells = [even.k, even.n, even.phase].flatMap((x) => (typeof x === 'number' ? [] : [x.name]));
        const read = (x, what) => {
            if (typeof x === 'number')
                return { value: x, word: false, at: span };
            const got = builtNumber(ctx, decls, x, `even(…)'s ${what}`);
            if (!got)
                return null;
            const t = got.cell.braid.kind === 'list' ? got.cell.braid.tokens[0]?.atom : null;
            return { value: got.value, word: t?.kind === 'note' && t.mode === true, at: x.span };
        };
        const steppedCell = typeof even.phase !== 'number' ? decls.get(even.phase.name) : undefined;
        if (steppedCell?.step) {
            const [k, n] = [read(even.k, 'k'), read(even.n, 'n')];
            if (!k || !n)
                continue;
            const first = steppedPhase(ctx, d, steppedCell, k.value, n.value, even.phase.span);
            if (first !== null)
                decls.set(name, {
                    ...d,
                    valueReads: readCells,
                    braid: { kind: 'scan', span, steps: evenSteps(k.value, n.value, first), phaseCell: { name: steppedCell.name, k: k.value, n: n.value } },
                });
            continue;
        }
        const [k, n, phase] = [read(even.k, 'k'), read(even.n, 'n'), read(even.phase, 'phase')];
        if (!k || !n || !phase)
            continue;
        const word = [k, n].find((a) => a.word) ?? (phase.word && !(k.value === 7 && n.value === 12) ? phase : null);
        if (word) {
            ctx.error(word === phase
                ? `even(${k.value}, ${n.value}, …): a mode's name is a phase of the diatonic, even(7, 12); here write its number (${phase.value})`
                : `even(…): a mode's name is a phase, not a size; write a number`, word.at);
            continue;
        }
        const problem = evenProblem(k.value, n.value, phase.value);
        if (problem) {
            ctx.error(problem, span);
            continue;
        }
        decls.set(name, { ...d, valueReads: readCells, braid: { kind: 'scan', span, steps: evenSteps(k.value, n.value, phase.value) } });
    }
}
function steppedPhase(ctx, d, c, k, n, at) {
    if (!d.over?.name.startsWith(SCALE_KEY) || n !== 12) {
        ctx.error(n !== 12
            ? `&${c.name} steps even(${k}, ${n}, …)'s phase: a stepped phase is a key's, a necklace over the twelve (even(k, 12, &${c.name}))`
            : `&${c.name} steps even(…)'s phase: a stepped phase is read in a key, scale(even(${k}, ${n}, &${c.name}), &tonic)`, at);
        return null;
    }
    const atoms = c.braid.kind === 'list' ? c.braid.tokens.flatMap((t) => leaves(t.atom)) : [];
    const phases = [];
    for (const a of atoms) {
        if (a.kind === 'rest')
            continue;
        const problem = a.kind !== 'note' || a.pitched || a.alter !== 0 || !Number.isInteger(a.value)
            ? `&${c.name} steps a scale's phase: each step a number from 0 to ${k - 1}${k === 7 ? ' or a mode by name' : ''} (&${c.name} step=1m 3 5)`
            : a.mode && k !== 7
                ? `even(${k}, ${n}, &${c.name}): a mode's name is a phase of the diatonic, even(7, 12); here write its number (${a.value})`
                : evenProblem(k, n, a.value);
        if (problem) {
            ctx.error(problem, c.span);
            return null;
        }
        phases.push(a.value);
    }
    if (!phases.length) {
        ctx.error(`&${c.name} steps a scale's phase and holds none: write one a step (&${c.name} step=1m 3 5)`, c.span);
        return null;
    }
    return phases[0];
}
function modeTable(m) {
    if (m.braid.kind === 'scan' && !m.braid.mode)
        return m.braid.steps.every((x) => x > 0) && m.braid.steps.reduce((a, b) => a + b, 0) === 12 ? [...m.braid.steps] : null;
    if (m.braid.kind !== 'list' || m.braid.tokens.length < 2)
        return null;
    const values = [];
    for (const t of m.braid.tokens) {
        const a = t.atom;
        if (a.kind !== 'note' || a.pitched || t.repeat !== 1 || t.subdivide !== 1 || t.elongate !== 1)
            return null;
        values.push(a.value + a.alter);
    }
    if (values[0] !== 0 || values.some((v, i) => !Number.isInteger(v) || v >= 12 || (i > 0 && v <= values[i - 1])))
        return null;
    return values.map((v, i) => (values[i + 1] ?? 12) - v);
}
function swings(ctx, decls) {
    for (const [name, d] of decls) {
        const pc = d.paramCells?.swing;
        if (!pc)
            continue;
        const [ref] = pc.factors;
        const t = ref && decls.get(ref.name);
        const { swing: _, ...cells } = d.paramCells;
        const unswung = () => decls.set(name, { ...d, paramCells: cells });
        if (pc.factors.length !== 1 || pc.range || ref.pick || ref.shift) {
            ctx.error(`swing= reads one cell, a swing alone: swing=&swing, with &swing swing=8n:2/3`, pc.span);
            unswung();
            continue;
        }
        if (!t) {
            ctx.unknownCell(ref.name, ref.span);
            unswung();
            continue;
        }
        const alone = t.braid.kind === 'blank' && !t.step && !t.over && !t.map && typeof t.params.swing === 'number' && Object.keys(t.params).every((k) => k === 'swing' || k === 'label');
        if (!alone) {
            ctx.error(`&${t.name} holds a meter's swing (swing=&${t.name}): write a swing alone, &${t.name} swing=8n:2/3`, t.span);
            unswung();
            continue;
        }
        decls.set(name, {
            ...d,
            params: { ...d.params, swing: t.params.swing },
            paramSpans: { ...d.paramSpans, swing: pc.span },
            paramCells: cells,
            ...(t.swing ? { swing: t.swing } : {}),
            ...(t.swingMoves ? { swingMoves: t.swingMoves } : {}),
            swingFrom: ref,
        });
    }
}
function movingSwings(ctx, decls) {
    for (const [name, d] of decls) {
        const mv = d.swingMoves;
        if (!mv)
            continue;
        for (const f of mv.factors)
            if (!decls.has(f.name))
                ctx.unknownCell(f.name, f.span);
        if (mv.range) {
            if (!mv.range.every((x) => x >= 0 && x <= 1)) {
                ctx.error(`swing=${mv.level}:${mv.range[0]}..${mv.range[1]}: a share's range lies within 0..1 — swing=${mv.level}:.5...75 * &k`, mv.span);
                continue;
            }
            const share = firstsOf(decls, mv.factors);
            if (share === null)
                continue;
            const held = mv.range[0] + (mv.range[1] - mv.range[0]) * share;
            decls.set(name, { ...d, params: { ...d.params, swing: held }, swing: (d.swing ?? []).map((l) => (l.level === mv.level ? { ...l, share: held } : l)) });
            continue;
        }
        const cell = decls.get(mv.factors[0].name);
        const values = cell?.braid.kind === 'list'
            ? cell.braid.tokens.flatMap((t) => leaves(t.atom)).flatMap((a) => (a.kind === 'note' ? [a.value + a.alter] : a.kind === 'chord' ? a.notes : []))
            : [];
        const bad = values.find((v) => !(v >= 0 && v <= 1));
        if (bad !== undefined)
            ctx.error(`swing=${mv.level}:&${cell.name}: a share is 0 to 1, and &${cell.name} holds ${bad}`, mv.span);
        const held = values[0];
        if (held === undefined || bad !== undefined)
            continue;
        decls.set(name, { ...d, params: { ...d.params, swing: held }, swing: (d.swing ?? []).map((l) => (l.level === mv.level ? { ...l, share: held } : l)) });
    }
}
function movingRates(ctx, decls) {
    for (const [name, d] of decls) {
        const st = d.step;
        const mv = st?.kind === 'rate' ? st.moves : undefined;
        if (!mv?.range || st?.kind !== 'rate')
            continue;
        for (const f of mv.factors)
            if (!decls.has(f.name))
                ctx.unknownCell(f.name, f.span);
        const share = firstsOf(decls, mv.factors);
        if (share === null)
            continue;
        const held = mv.range[0] + (mv.range[1] - mv.range[0]) * share;
        if (held > 0)
            decls.set(name, { ...d, step: { ...st, perSecond: rateIn(held, mv.unit) } });
    }
}
function firstsOf(decls, factors) {
    let share = 1;
    for (const f of factors) {
        const cell = decls.get(f.name);
        const first = cell?.braid.kind === 'list' ? cell.braid.tokens.flatMap((t) => leaves(t.atom)).find((a) => a.kind === 'note') : undefined;
        if (first?.kind !== 'note')
            return null;
        share *= first.value + first.alter;
    }
    return share;
}
function movingDepths(ctx, decls) {
    for (const [name, d] of decls) {
        const mv = d.bend?.depthMoves;
        if (!mv)
            continue;
        for (const f of mv.factors)
            if (!decls.has(f.name))
                ctx.unknownCell(f.name, f.span);
        if (mv.range)
            continue;
        const cell = decls.get(mv.factors[0].name);
        const first = cell?.braid.kind === 'list' ? cell.braid.tokens.flatMap((t) => leaves(t.atom)).find((a) => a.kind === 'note') : undefined;
        if (first?.kind === 'note')
            decls.set(name, { ...d, bend: { ...d.bend, depth: first.value + first.alter } });
    }
}
function mainKeyOf(decls) {
    return [...decls.values()].find((d) => !d.lambda && !d.base && d.over?.name.startsWith(SCALE_KEY))?.name ?? null;
}
export const VOICE_KIT = 'kit:voices';
export function voiceGrooves(decls) {
    const sounds = (d) => makesVoice(d);
    const isVoiceDecl = (n) => sounds(decls.get(n));
    const plain = (r) => !r.pick && !r.shift && !r.transpose && !r.degree && !r.values && !r.voicing;
    const asTable = new Set([...decls.values()].flatMap((d) => (d.over ? [d.over.name] : [])));
    const shape = (d, seen) => {
        if (!d || d.over || d.map || sounds(d) || d.braid.kind !== 'list' || d.braid.tokens.length === 0 || seen.length > MAX_SPLICE_DEPTH || seen.includes(d.name))
            return false;
        let voiced = false;
        for (const a of d.braid.tokens.flatMap((t) => leaves(t.atom))) {
            if (a.kind === 'rest')
                continue;
            if (a.kind === 'ref' && isVoiceDecl(a.name) && plain(a))
                voiced = true;
            else if (a.kind === 'ref' && !a.shift && !a.transpose && !a.values && !a.voicing) {
                const m = motif(a.name, [...seen, d.name]);
                if (!m)
                    return false;
                if (m === 'voiced')
                    voiced = true;
            }
            else if (a.kind === 'mix' && a.exprs.every((e) => e.k === 'ref' && isVoiceDecl(e.ref.name) && plain(e.ref)))
                voiced = true;
            else
                return false;
        }
        return voiced ? 'voiced' : 'silent';
    };
    const motifs = new Map();
    const motif = (name, seen) => {
        if (motifs.has(name))
            return motifs.get(name);
        const d = decls.get(name);
        const mix = d?.braid.kind === 'list' && d.braid.tokens.length === 1 && d.braid.tokens[0].atom.kind === 'mix';
        const is = !!d && !mix && !asTable.has(name) ? shape(d, seen) : false;
        if (seen.length === 0 || is)
            motifs.set(name, is);
        return is;
    };
    const grooves = [...decls.values()].filter((d) => d.step && shape(d, []) === 'voiced');
    if (!grooves.length)
        return null;
    const voices = [];
    const index = (name, span) => {
        const i = voices.findIndex((v) => v.name === name);
        return i >= 0 ? i : voices.push({ name, pick: null, shift: 0, span }) - 1;
    };
    const cells = new Map();
    const rewrite = (d) => {
        if (cells.has(d.name) || d.braid.kind !== 'list')
            return;
        cells.set(d.name, []);
        const step = (t) => {
            const a = t.atom;
            let atom = a;
            if (a.kind === 'ref' && isVoiceDecl(a.name))
                atom = { kind: 'note', value: index(a.name, t.span), alter: 0 };
            else if (a.kind === 'ref')
                rewrite(decls.get(a.name));
            else if (a.kind === 'mix') {
                const refs = a.exprs;
                const notes = refs.map((e) => index(e.ref.name, t.span));
                const levels = refs.some((e) => e.level !== undefined) ? refs.map((e) => e.level ?? 1) : undefined;
                atom = { kind: 'chord', notes, alters: notes.map(() => 0), ...(levels ? { levels } : {}) };
            }
            else if (a.kind === 'seq')
                atom = { ...a, layers: a.layers.map((l) => l.map(step)) };
            return { ...t, atom };
        };
        const tokens = d.braid.tokens.map(step);
        cells.set(d.name, tokens);
    };
    for (const d of [...decls.values()])
        if (grooves.includes(d))
            rewrite(d);
    return { voices, cells };
}
function gates(decls, implicit, error) {
    const stacks = new Set();
    const ref = (name, span) => ({ k: 'ref', ref: { name, pick: null, shift: 0, span } });
    const grooves = voiceGrooves(decls);
    for (const d of [...decls.values()]) {
        const p = d.params;
        const tokens = d.braid.kind === 'list' ? d.braid.tokens : [];
        const notes = typeof p.play === 'string' && tokens.length ? p.play : null;
        if (notes === null)
            continue;
        if (p.gain !== undefined)
            error(`gain= on a gate: a gate's level is level= (&${d.name} play=&${notes} level=${p.gain} …); gain= is a voice's own`, d.paramSpans.gain ?? d.span);
        const port = 'play';
        const notesSpan = d.paramSpans[port] ?? d.span;
        const move = d.playMove;
        const plain = (a) => a.kind === 'ref' && !a.pick && !a.shift && !a.transpose && !a.values && !a.voicing;
        const chord = tokens.length === 1 && tokens[0].atom.kind === 'mix' && tokens[0].atom.exprs.every((e) => e.k === 'ref' && !e.ref.pick) ? tokens[0].atom.exprs : null;
        const bare = tokens.every((t) => plain(t.atom) && t.repeat === 1 && t.subdivide === 1 && t.elongate === 1);
        if (!chord && !bare) {
            error(`&${d.name} is a gate (${port}=): its braid is what it plays: a voice, a kit, a chord of voices [&lead, &bell], or voices to pick from (&${d.name} ${port}=&${notes} &lead)`, d.span);
            continue;
        }
        const named = chord
            ? chord.flatMap((e) => (e.k === 'ref' ? [{ name: e.ref.name, span: e.ref.span }] : []))
            : tokens.flatMap((t) => (t.atom.kind === 'ref' ? [{ name: t.atom.name, span: t.span }] : []));
        let played = named;
        if (!chord && named.length > 1) {
            const kit = `${d.name}:kit`;
            decls.set(kit, {
                name: kit,
                span: d.span,
                over: null,
                shift: null,
                off: false,
                step: null,
                map: null,
                stride: null,
                bound: null,
                params: {},
                paramSpans: {},
                braid: d.braid,
            });
            implicit.add(kit);
            played = [{ name: kit, span: d.span }];
        }
        const levels = (d.paramCells?.level?.factors ?? []).map((f) => ({ name: f.name, port: 'level', span: f.span }));
        const gain = typeof p.level === 'number' ? p.level : 1;
        const gainSpan = d.paramSpans.level ?? d.span;
        const moved = (line, span) => {
            const of = decls.get(line);
            if (!move || !of)
                return line;
            const plays = `${line}${refLabel({ pick: null, shift: 0, ...move })}`;
            const stub = {
                name: plays,
                span: d.span,
                over: null,
                shift: null,
                off: false,
                step: null,
                map: null,
                stride: null,
                bound: null,
                params: {},
                paramSpans: {},
                braid: { kind: 'blank' },
            };
            const splice = {
                kind: 'ref',
                name: line,
                pick: null,
                shift: 0,
                ...(move.transpose ? { transpose: move.transpose } : {}),
                ...(move.degree ? { values: { mul: 1, add: move.degree } } : {}),
            };
            if (!decls.has(plays))
                decls.set(plays, {
                    ...overdub(stub, of, { name: line, pick: null, shift: 0, span }, (m) => error(m, span)),
                    shift: null,
                    laps: of.laps ?? null,
                    braid: { kind: 'list', tokens: [{ atom: splice, repeat: 1, subdivide: 1, elongate: 1, span }] },
                });
            implicit.add(plays);
            return plays;
        };
        const stack = stackOf(decls, decls.get(notes), error);
        if (stack)
            stacks.add(notes);
        const lines = (stack ?? [{ line: { name: notes, pick: null, shift: 0, span: notesSpan }, by: [] }]).map(({ line, by }) => ({
            line: line.name,
            plays: moved(line.name, line.span),
            ref: line,
            by,
            span: line.span,
        }));
        const grooveVoices = (line) => (grooves?.cells.has(line) ? voicesIn(decls, line) : null);
        const exprs = lines.flatMap((l) => {
            const of = decls.get(l.line);
            const voices = grooveVoices(l.line);
            return played.map((r) => {
                const members = kitMembers(decls.get(r.name));
                const missing = voices && members ? voices.filter((v) => !members.includes(v)) : [];
                if (missing.length)
                    error(`&${l.line} plays ${missing.map((v) => '&' + v).join(', ')}, which &${r.name} doesn't hold: a kit's lines play its own voices`, l.span);
                return {
                    k: 'prod',
                    span: r.span,
                    factors: [
                        { k: 'ref', ref: { ...l.ref, name: l.plays } },
                        ...l.by,
                        ...levels.map((x) => ref(x.name, x.span)),
                        ...(of?.over?.name === r.name || (voices && members) ? [] : [ref(r.name, r.span)]),
                        ...(gain !== 1 ? [{ k: 'num', value: gain, span: gainSpan }] : []),
                    ],
                };
            });
        });
        const params = Object.fromEntries(Object.entries(p).filter(([k]) => !['play', 'trigger', 'velocity', 'gate', 'gain', 'level'].includes(k)));
        const paramCells = Object.fromEntries(Object.entries(d.paramCells ?? {}).filter(([k]) => k !== 'level'));
        decls.set(d.name, {
            ...d,
            params,
            paramCells,
            gate: {
                notes,
                ...(move ? { move } : {}),
                plays: lines[0].plays,
                ...(stack ? { lines: lines.map(({ line, plays }) => ({ line, plays })) } : {}),
                port,
                levels: levels.map(({ name, port }) => ({ name, port })),
                gain,
                receivers: named.map((r) => r.name),
            },
            braid: { kind: 'list', tokens: [{ atom: { kind: 'mix', exprs, gate: d.name }, repeat: 1, subdivide: 1, elongate: 1, span: d.span }] },
        });
    }
    const playedBy = new Map([...decls.values()].flatMap((d) => (d.gate?.lines ? [[d.gate.notes, d.name]] : [])));
    const refsIn = (e) => e.k === 'ref'
        ? [e.ref]
        : e.k === 'sum'
            ? e.items.flatMap((x) => refsIn(x.e))
            : e.k === 'prod'
                ? e.factors.flatMap(refsIn)
                : e.k === 'cmp'
                    ? [...refsIn(e.a), ...refsIn(e.b)]
                    : [];
    for (const d of decls.values()) {
        if (d.gate || d.braid.kind !== 'list')
            continue;
        for (const a of d.braid.tokens.flatMap((t) => leaves(t.atom))) {
            const refs = a.kind === 'ref' ? [{ name: a.name, span: d.span }] : a.kind === 'mix' ? a.exprs.flatMap(refsIn) : [];
            for (const r of refs)
                if (playedBy.has(r.name))
                    error(`&${r.name} is the part &${playedBy.get(r.name)} plays, a stack of lines and no sound: mix or send &${playedBy.get(r.name)}`, r.span);
        }
    }
    return stacks;
}
function stackOf(decls, d, error) {
    if (!d || d.map || d.gate || Object.keys(d.params).some((k) => !PLAYED_AS.has(k)) || d.braid.kind !== 'list' || d.braid.tokens.length !== 1)
        return null;
    const a = d.braid.tokens[0].atom;
    if (a.kind !== 'mix' || a.gate || !a.exprs.length)
        return null;
    const level = (f) => f.k === 'num' || (f.k === 'ref' && (['amp', 'db', 'lin'].includes(decls.get(f.ref.name)?.map?.kind ?? '') || valueSumOf(f.ref.name, decls) !== null));
    const member = (e) => {
        if (e.k === 'ref')
            return 'level' in e && e.level !== undefined ? null : { line: e.ref, by: [] };
        if (e.k !== 'prod')
            return null;
        const lines = e.factors.filter((f) => !level(f));
        const line = lines.length === 1 ? lines[0] : e.factors[0];
        const by = e.factors.filter((f) => f !== line);
        if (line.k !== 'ref' || !by.every((f) => f.k === 'num' || (f.k === 'ref' && !f.ref.pick && !f.ref.shift)))
            return null;
        return { line: line.ref, by };
    };
    const members = a.exprs.map(member);
    if (!members.every((m) => m !== null))
        return null;
    const sound = (n) => {
        const x = decls.get(n);
        return !!x && (!!x.gate || makesVoice(x) || (x.braid.kind === 'list' && x.braid.tokens.length === 1 && x.braid.tokens[0].atom.kind === 'mix' && valueSumOf(n, decls) === null));
    };
    return members.map((m) => ({
        line: m.line,
        by: m.by.filter((f) => {
            if (f.k !== 'ref' || !sound(f.ref.name))
                return true;
            error(`&${d.name} is a stack of lines, each times its levels: &${f.ref.name} is a sound, not a level (a cell with map=amp, map=db or ramp, or a number)`, f.ref.span);
            return false;
        }),
    }));
}
function kitMembers(d) {
    if (!d || d.map || d.gate || d.braid.kind !== 'list' || !d.braid.tokens.length)
        return null;
    const names = d.braid.tokens.flatMap((t) => (t.atom.kind === 'ref' ? [t.atom.name] : []));
    return names.length === d.braid.tokens.length ? names : null;
}
function voicesIn(decls, name, seen = []) {
    const d = decls.get(name);
    if (!d || seen.includes(name) || d.braid.kind !== 'list')
        return [];
    const sounds = (n) => makesVoice(decls.get(n));
    const out = new Set();
    for (const a of d.braid.tokens.flatMap((t) => leaves(t.atom))) {
        const refs = a.kind === 'ref' ? [a.name] : a.kind === 'mix' ? a.exprs.flatMap((e) => (e.k === 'ref' ? [e.ref.name] : [])) : [];
        for (const r of refs)
            for (const v of sounds(r) ? [r] : voicesIn(decls, r, [...seen, name]))
                out.add(v);
    }
    return [...out];
}
function mixSelectors(ctx, decls) {
    const isMix = (d) => !!d &&
        !d.gate &&
        d.map?.kind !== 'sample' &&
        d.map?.kind !== 'midi' &&
        d.braid.kind === 'list' &&
        d.braid.tokens.length === 1 &&
        d.braid.tokens[0].atom.kind === 'mix' &&
        valueSumOf(d.name, decls) === null;
    for (const d of decls.values()) {
        const t = d.over ? decls.get(d.over.name) : undefined;
        if (!t || t.braid.kind !== 'list' || !t.braid.tokens.length || !t.braid.tokens.every((x) => x.atom.kind === 'ref' && isMix(decls.get(x.atom.name))))
            continue;
        ctx.error(`A selector switches sections (decision 016): &${d.name} over=&${t.name} reads mixes. Write &${t.name} step=4n with a section per part (&${t.name} step=4n &keysBar &drumBar), step each part's cells by its section (step=&keysBar), and play the parts straight into the sound card`, d.over.span);
        ctx.broken.add(d.name);
    }
}
function sectionTables(decls, error) {
    const sections = new Map();
    const clocks = new Set([...decls.values()].flatMap((d) => (d.step?.kind === 'driven' ? [d.step.driver.name] : [])));
    const bare = (k) => !!k && !k.step && !k.over && !k.map && (k.braid.kind === 'blank' || (k.braid.kind === 'list' && !k.braid.tokens.length));
    for (const d of [...decls.values()]) {
        if (!d.step || d.over || d.map || d.braid.kind !== 'list' || !d.braid.tokens.length)
            continue;
        const names = [];
        for (const t of d.braid.tokens) {
            const a = t.atom;
            if (a.kind !== 'ref' || a.pick || a.shift || a.transpose || a.values || a.voicing || t.repeat !== 1 || t.subdivide !== 1 || t.elongate !== 1)
                break;
            const known = decls.get(a.name);
            if (known && !bare(known) && (!known.step || sections.has(a.name))) {
                const rest = d.braid.tokens.map((x) => (x.atom.kind === 'ref' ? x.atom.name : '')).filter((n) => n !== a.name);
                if (known.step || !rest.some((n) => n && !decls.has(n) && clocks.has(n)))
                    break;
                error(`&${a.name} is a section of &${d.name}, so its line can carry attributes only (off, label=, tags=, show=, size=, shift=, restart=), not steps or a table of its own`, known.span);
                decls.set(a.name, { ...known, over: null, map: null, braid: { kind: 'blank' } });
            }
            names.push(a.name);
        }
        if (d.step.kind === 'driven' && names.includes(d.step.driver.name))
            continue;
        if (names.length !== d.braid.tokens.length || names.every((n) => decls.has(n) && !bare(decls.get(n))) || !names.some((n) => clocks.has(n)))
            continue;
        for (const [i, name] of names.entries()) {
            sections.set(name, d.name);
            const own = decls.get(name);
            if (own && !bare(own))
                continue;
            const span = d.braid.tokens[i].span;
            const braid = { kind: 'list', tokens: [{ atom: { kind: 'note', value: 0, alter: 0 }, repeat: 1, subdivide: 1, elongate: 1, span }] };
            decls.set(name, own
                ? { ...own, step: d.step, braid }
                : { name, span, over: null, shift: null, off: false, step: d.step, map: null, stride: null, bound: null, params: {}, paramSpans: {}, braid });
        }
        decls.set(d.name, { ...d, step: null });
    }
    return sections;
}
