import { seeded, seedOf } from "../seeded.js";
import { MAX_EVENTS } from "../program.js";
import { noteName, noteValue } from "../meter.js";
import { syntax } from "./syntax.js";
import { parseFree } from "./free.js";
import { NUMBER_PLACES } from "./numbers.js";
import { agogic as agogicPositions, diatonicSteps, even as evenPositions, intervals, MODE_WORDS, SCALES } from "../../theory/modes.js";
import { TONAL_SCALES } from "../../theory/tonal.js";
function parseScan(s, start) {
    const braid = scanTable(s, start);
    if (!s.atBoundary())
        s.fail(`Unexpected '${s.peek()}'`);
    return braid;
}
function scanTable(s, start) {
    s.i++;
    const steps = [];
    for (;;) {
        s.skipSpace();
        if (s.peek() === ')')
            break;
        const at = s.i;
        if (s.text.startsWith('geo(', s.i)) {
            s.i += 4;
            s.skipSpace();
            const r = s.num('a ratio, like geo(5, 25, 0 10 5)', NUMBER_PLACES.geo, 'ratio').value;
            s.skipSpace();
            s.expect(',', `',' then the steps per ratio: geo(${r}, 25, 0 10 5)`);
            s.skipSpace();
            const n = s.int('the steps per ratio', { ...NUMBER_PLACES.geo, whole: true, min: 1 }, 'steps');
            s.skipSpace();
            s.expect(',', `',' then the exponents: geo(${r}, ${n}, 0 10 5)`);
            const ks = [];
            for (;;) {
                s.skipSpace();
                if (s.peek() === ')')
                    break;
                ks.push(s.num('an exponent', NUMBER_PLACES.geo, 'exponent').value);
            }
            s.i++;
            if (!(r > 0) || n < 1 || ks.length === 0)
                s.fail('geo(r, n, k …): r above 0, n ≥ 1, at least one k', at, s.i - at);
            for (const k of ks)
                steps.push(+Math.pow(r, k / n).toFixed(9));
            continue;
        }
        const f = s.free(NUMBER_PLACES.interval);
        if (f !== null) {
            if (!(f.lo > 0))
                s.fail('A scan interval stays positive: give free(…) a range above 0', at, s.i - at);
            steps.push(f.value);
        }
        else {
            const n = s.match(/[0-9]+(?:\.[0-9]+)?|\.[0-9]+/y);
            if (n === null || !(parseFloat(n) > 0))
                s.fail('scan(…) takes positive intervals, like scan(2 2 1 2 2 2 1)', at);
            let times = 1;
            if (s.peek() === '!') {
                s.i++;
                const k = s.freeNumber(NUMBER_PLACES.intervals);
                const r = k === null ? s.match(/[0-9]+/y) : String(k);
                if (r === null || !(parseInt(r, 10) >= 1))
                    s.fail('x!n repeats an interval n times: scan(1!4 2)', at, s.i - at);
                times = parseInt(r, 10);
            }
            for (let k = 0; k < times; k++)
                steps.push(parseFloat(n));
        }
        s.skipSpace();
        if (s.peek() === ',')
            s.i++;
    }
    s.expect(')', `')' to close scan(…)`);
    if (steps.length === 0)
        s.fail('scan(…) needs at least one interval', start, s.i - start);
    return { kind: 'scan', steps, span: s.span(start) };
}
export function bjorklund(k, n) {
    if (k <= 0)
        return Array(n).fill(false);
    let a = Array.from({ length: k }, () => [true]);
    let b = Array.from({ length: n - k }, () => [false]);
    while (b.length > 1) {
        const m = Math.min(a.length, b.length);
        const paired = Array.from({ length: m }, (_, i) => [...a[i], ...b[i]]);
        const rest = a.length > m ? a.slice(m) : b.slice(m);
        a = paired;
        b = rest;
    }
    return [...a, ...b].flat();
}
function parseSpell(s, start) {
    s.i++;
    s.skipSpace();
    let text;
    if (s.peek() === 'f')
        text = parseFree(s, 'text', false).text ?? '';
    else {
        const q = s.match(/"[^"]*"/y);
        if (q === null)
            s.fail('spell(text, &table, "names"): the text first — "867 5309" or free("867 5309")');
        text = q.slice(1, -1);
    }
    s.skipSpace();
    s.expect(',', `',' then the table, like spell("867", &keys, "1 2 3 …")`);
    s.skipSpace();
    const table = s.cellRef('the table its characters pick from, like &keys', 'in spell(…)');
    s.skipSpace();
    s.expect(',', `',' then the names of the table's entries, in quotes`);
    s.skipSpace();
    const q = s.match(/"[^"]*"/y);
    if (q === null)
        s.fail('the names of the table’s entries, in quotes: "1 2 3 A 4 5 6 B …"');
    const names = q.slice(1, -1).trim().split(/\s+/).filter(Boolean);
    s.skipSpace();
    s.expect(')', `')' to close spell(…)`);
    const span = s.span(start);
    if (!s.atBoundary())
        s.fail(`Unexpected '${s.peek()}'`);
    const rest = { atom: { kind: 'rest' }, repeat: 1, subdivide: 1, elongate: 1, span };
    const tokens = [...text].flatMap((ch) => {
        const k = names.indexOf(ch);
        if (k < 0)
            return [rest, rest];
        return [
            { atom: { kind: 'ref', name: table.name, pick: { kind: 'at', i: k, abs: true }, shift: 0 }, repeat: 1, subdivide: 1, elongate: 1, span },
            rest,
        ];
    });
    if (!tokens.length)
        tokens.push(rest);
    return { kind: 'list', tokens, span };
}
const SIZES = [2, 3, 4, 6];
export function groupingOf(sig) {
    const sized = /^([1-9][0-9]*(?:\+[1-9][0-9]*)+)(?:\/(2|4|8|16|32))?$/.exec(sig);
    if (sized) {
        const groups = sized[1].split('+').map(Number);
        if (!groups.every((g) => SIZES.includes(g)))
            return null;
        return { pulses: groups.reduce((a, b) => a + b, 0), unit: Number(sized[2] ?? 8), groups };
    }
    const named = /^([1-9][0-9]*)\/(2|4|8|16|32)$/.exec(sig);
    if (!named)
        return null;
    const [x, unit] = [Number(named[1]), Number(named[2])];
    if (x < 2 || x > 32)
        return null;
    if (unit >= 8) {
        const set = evenPositions(Math.ceil(x / 3), x, Math.ceil(x / 3) - 1);
        return { pulses: x, unit, groups: set.map((j, i) => (set[i + 1] ?? x) - j) };
    }
    return { pulses: x, unit, groups: x % 3 === 0 && x >= 6 ? Array(x / 3).fill(3) : Array(x).fill(1) };
}
export function signatureOf(sig) {
    const g = groupingOf(sig);
    return { pulses: g?.pulses ?? 0, unit: g?.unit ?? 4, beats: g?.groups ?? [] };
}
function groupTiers(count) {
    const tier = Array(count).fill(Infinity);
    const walk = (from, to, depth) => {
        tier[from] = Math.min(tier[from], depth);
        if (to - from <= 3) {
            for (let i = from + 1; i < to; i++)
                tier[i] = Math.min(tier[i], depth + 1);
            return;
        }
        const cut = from + evenPositions(2, to - from, 1)[1];
        walk(from, cut, depth + 1);
        walk(cut, to, depth + 1);
    };
    walk(0, count, 0);
    return tier;
}
function meterTiers(g, sub) {
    const scale = g.unit >= 8 ? 1 : 8 / g.unit;
    const eighths = g.groups.map((x) => x * scale);
    const tree = groupTiers(eighths.length);
    const deepest = Math.max(0, ...tree);
    const pairs = eighths.some((e) => e >= 4);
    const inner = pairs ? deepest + 1 : null;
    const eighth = (inner ?? deepest) + 1;
    const step = eighth + 1;
    const starts = new Map();
    eighths.reduce((at, size, i) => {
        starts.set(at, tree[i]);
        if (inner !== null && size >= 4)
            for (let q = 2; q < size; q += 2)
                starts.set(at + q, inner);
        return at + size;
    }, 0);
    const perEighth = g.unit >= 8 ? sub : (sub * g.unit) / 8;
    const total = g.pulses * sub;
    const tiers = Array.from({ length: total }, (_, k) => {
        const p = k / perEighth;
        const near = (x) => Math.abs(x - Math.round(x)) < 1e-9;
        if (near(p))
            return starts.get(Math.round(p)) ?? eighth;
        if (near(2 * p))
            return step;
        return g.unit <= 4 && sub === 3 ? eighth : step;
    });
    return { tiers, eighth, step };
}
const gradeOf = (t, eighth, step) => (t === 0 ? '*' : t === step ? ',' : t === eighth ? '.' : '+-:;'[Math.min(t - 1, 3)]);
const numberOf = (t, eighth, step) => (t === 0 ? 0 : t === step ? 4 : t === eighth ? 3 : Math.min(t, 2));
const writtenNumber = (ch) => ({ '*': 0, '+': 1, '-': 2, ':': 2, ';': 2, '.': 3, ',': 4 })[ch] ?? 0;
const WRITTEN = /^[*+\-:;.,]+$/;
export function meterLevels(sig, sub) {
    if (WRITTEN.test(sig))
        return sig;
    const g = groupingOf(sig);
    if (!g)
        return '';
    const { tiers, eighth, step } = meterTiers(g, sub);
    return tiers.map((t) => gradeOf(t, eighth, step)).join('');
}
function meterNumbers(sig, sub) {
    if (WRITTEN.test(sig))
        return [...sig].map(writtenNumber);
    const g = groupingOf(sig);
    if (!g)
        return [];
    const { tiers, eighth, step } = meterTiers(g, sub);
    return tiers.map((t) => numberOf(t, eighth, step));
}
function parseMeter(s, start) {
    s.i++;
    s.skipSpace();
    const arg = (what) => {
        if (s.peek() === '"')
            return s.match(/"[^"]*"/y).slice(1, -1);
        const f = s.free(NUMBER_PLACES.meter);
        if (f !== null) {
            if (f.key === 'text' || f.text !== undefined)
                return f.text ?? '';
            if (f.labels)
                return f.labels[Math.round((f.value - f.lo) / ((f.hi - f.lo) / Math.max(1, f.labels.length - 1) || 1))] ?? '';
            return String(f.value);
        }
        const n = s.match(/[1-9][0-9]*(?:n\.?|t)(?![0-9A-Za-z])|[0-9]+/y);
        if (n === null)
            s.fail(`${what}: in quotes ("4/4"), a number, a note value (16n), a cell (&meter) or free(…)`);
        return n;
    };
    const sig = arg('the time signature');
    s.skipSpace();
    let step = null;
    if (s.peek() === ',') {
        s.i++;
        s.skipSpace();
        const at = s.i;
        step = { text: arg('the step: steps a pulse, or its note value'), at };
        s.skipSpace();
    }
    s.expect(')', `')' to close meter(…)`);
    const span = s.span(start);
    if (!s.atBoundary())
        s.fail(`Unexpected '${s.peek()}'`);
    const built = meterBraid(sig, step?.text ?? null, span);
    if (typeof built !== 'string')
        return built;
    if (step && built.startsWith(`meter("${sig}", ${step.text})`))
        s.fail(built, step.at, step.text.length);
    return s.fail(built, start, span.len);
}
export function meterCounts(g) {
    const { tiers } = meterTiers(g, 1);
    const out = new Map();
    for (const t of [...new Set(tiers)].sort((a, b) => a - b)) {
        const starts = tiers.flatMap((x, k) => (x <= t ? [k] : []));
        if (!out.has(starts.length))
            out.set(starts.length, starts.map((at, i) => (starts[i + 1] ?? g.pulses) - at));
    }
    return out;
}
const COUNTED = /^(.*\S)\s+in\s+([0-9]+)$/;
function meterBraid(written_, stepText, span) {
    const counted = COUNTED.exec(written_);
    const sig = counted ? counted[1] : written_;
    const written = WRITTEN.test(sig);
    if (counted && written)
        return `meter("${written_}"): levels say their beats by their marks (+ - : ;), so they are counted as written; "in ${counted[2]}" goes on a signature or sizes ("3/4 in 1")`;
    const grouping = written ? null : groupingOf(sig);
    let sub = 1;
    let stepWhole = null;
    if (stepText !== null) {
        const whole = noteValue(stepText);
        if (whole !== null) {
            if (grouping) {
                const per = 1 / grouping.unit / whole;
                if (!(Math.abs(per - Math.round(per)) < 1e-9 && Math.round(per) >= 1 && Math.round(per) <= 8))
                    return `meter("${sig}", ${stepText}): the step divides the pulse, ${noteName(1 / grouping.unit) ?? `a 1/${grouping.unit}`}, into 1 to 8 steps`;
                sub = Math.round(per);
            }
            else
                stepWhole = whole;
        }
        else
            sub = Math.max(1, Math.min(8, parseInt(stepText, 10) || 1));
    }
    const numbers = meterNumbers(sig, sub);
    if (!numbers.length)
        return `meter("${sig}"): a time signature (x/2 x/4 x/8 x/16: 4/4, 6/8, 7/8, 2/2), groups as sizes ("2+2+3" of eighths, "2+2+3/4" of quarters; each 2, 3, 4 or 6), or levels like "*.-.+.-." (* the bar, + - : ; beats, the higher the stronger, . the eighth, , finer)`;
    const tokens = numbers.map((value) => ({ atom: { kind: 'note', value, alter: 0 }, repeat: 1, subdivide: 1, elongate: 1, span }));
    const beatsOf = () => {
        const starts = [...sig].flatMap((ch, i) => (i === 0 || (ch !== '.' && ch !== ',') ? [i] : []));
        return starts.map((at, i) => (starts[i + 1] ?? sig.length) - at);
    };
    let signature = grouping ? signatureOf(sig) : stepWhole !== null ? { pulses: sig.length, unit: 1 / stepWhole, beats: beatsOf() } : undefined;
    if (counted && grouping && signature) {
        const n = Number(counted[2]);
        const counts = meterCounts(grouping);
        const beats = counts.get(n);
        if (!beats)
            return `meter("${written_}"): ${sig} is counted in ${[...counts.keys()].join(', ')} (a tier of its tree: the bar, its beats, the levels between), not ${n}`;
        signature = { ...signature, beats };
    }
    const beats = signature ? signature.beats.length : beatsOf().length;
    return { kind: 'list', tokens, span, perBeat: numbers.length / Math.max(1, beats), ...(signature ? { signature } : {}) };
}
function numbers(s, name, start) {
    s.i++;
    const args = [];
    for (;;) {
        s.skipSpace();
        args.push(s.int(`a number in ${name}(…)`, NUMBER_PLACES.args, name));
        s.skipSpace();
        if (s.peek() !== ',')
            break;
        s.i++;
    }
    s.expect(')', `')' to close ${name}(…)`);
    const span = s.span(start);
    if (!s.atBoundary())
        s.fail(`Unexpected '${s.peek()}'`);
    return { args, span };
}
function parseEuclid(s, start) {
    const { args, span } = numbers(s, 'euclid', start);
    const [k, n, shift = 0] = args;
    if (args.length < 2 || args.length > 3 || !(n >= 1) || !(k >= 0))
        s.fail('euclid(k, n): k hits spread evenly over n steps (n or more: every step), euclid(k, n, shift) turned', start, span.len);
    const pattern = bjorklund(Math.min(k, n), n);
    const tokens = Array.from({ length: n }, (_, j) => {
        const i = (((j - shift) % n) + n) % n;
        const hit = pattern[i];
        return { atom: hit ? { kind: 'note', value: 0, alter: 0 } : { kind: 'rest' }, repeat: 1, subdivide: 1, elongate: 1, span };
    });
    return { kind: 'list', tokens, span };
}
export const MAX_FIGURE_LAPS = 8;
const parseFigure = (kind) => (s, start) => {
    let laps = 1;
    let span;
    if (s.text[s.i + 1] === ')') {
        s.i += 2;
        span = s.span(start);
    }
    else {
        const got = numbers(s, kind, start);
        if (got.args.length !== 1 || !(got.args[0] >= 1 && got.args[0] <= MAX_FIGURE_LAPS))
            s.fail(`${kind}(n): n laps of the chord in force, 1 to ${MAX_FIGURE_LAPS}`, start, got.span.len);
        laps = got.args[0];
        span = got.span;
    }
    const tokens = [{ atom: { kind: 'note', value: 0, alter: 0 }, repeat: 1, subdivide: 1, elongate: 1, span }];
    return { kind: 'list', tokens, span, figure: { kind, laps } };
};
export const FIGURES = ['up', 'down', 'updown', 'played', 'pick'];
const parseFigureOf = (s, start) => {
    s.i++;
    s.skipSpace();
    const word = s.match(/[a-z]+(?![A-Za-z0-9_(])/y);
    let kind;
    if (word !== null) {
        if (!FIGURES.includes(word))
            s.fail(`figure(${word}, …): a figure is ${FIGURES.join(', ')}, or its number among them, 0 to ${FIGURES.length - 1}`, start, s.i - start);
        kind = word;
    }
    else {
        const before = s.frees.length;
        const n = s.int(`a figure (${FIGURES.join(', ')}) or its number, 0 to ${FIGURES.length - 1}`, NUMBER_PLACES.figure);
        if (!(n >= 0 && n < FIGURES.length))
            s.fail(`figure(${n}, …): a figure's number is 0 to ${FIGURES.length - 1}: ${FIGURES.map((k, i) => `${i} ${k}`).join(', ')}`, start, s.i - start);
        const f = s.frees.length > before ? s.frees[s.frees.length - 1] : undefined;
        const labels = f?.labels;
        if (f && labels) {
            const gap = labels.length > 1 ? (f.hi - f.lo) / (labels.length - 1) : 0;
            const want = labels.map((_, i) => FIGURES[f.lo + i * gap]);
            if (labels.some((l, i) => l !== want[i]))
                s.fail(`figure(free(…, "${labels.join(' ')}")): the names are the figures its numbers play, in order — "${want.join(' ')}"`, start, s.i - start);
        }
        kind = FIGURES[n];
    }
    s.skipSpace();
    let laps = 1;
    if (s.peek() === ',') {
        s.i++;
        s.skipSpace();
        laps = s.int(`n laps of the chord in force, 1 to ${MAX_FIGURE_LAPS}`, NUMBER_PLACES.args, 'laps');
        if (!(laps >= 1 && laps <= MAX_FIGURE_LAPS))
            s.fail(`figure(${kind}, n): n laps of the chord in force, 1 to ${MAX_FIGURE_LAPS}`, start, s.i - start);
        s.skipSpace();
    }
    s.expect(')', "')' to close figure(…)");
    const span = s.span(start);
    if (!s.atBoundary())
        s.fail(`Unexpected '${s.peek()}'`);
    const tokens = [{ atom: { kind: 'note', value: 0, alter: 0 }, repeat: 1, subdivide: 1, elongate: 1, span }];
    return { kind: 'list', tokens, span, figure: { kind, laps } };
};
const FIGURE_OF_SYNTAX = syntax('generator', 'figure(kind, n)', `A figure over the chord in force whose kind is an argument (#1219): figure(updown, 2) is updown(2), and a number chooses among ${FIGURES.map((k, i) => `${i} ${k}`).join(', ')}, so one control picks the figure: free(0, 0..4, "up down updown played pick"), its names the figures', in order. Its laps may be free too. Read as the piece is built: a choice moved compiles it again. It needs over=.`, ['&arp over=&chords step=16n figure(updown, 2)', '&arp over=&chords step=16n figure(free(0, 0..4, "up down updown played pick"), free(2, 1..4))'], 'time.md');
const FIGURE_SYNTAX = syntax('generator', 'up(n) · down(n) · updown(n) · played(n) · pick(n)', "A figure over the chord in force (decision 120): n laps (1 where left out, at most 8) of however many tones the chord has, counted from where it was struck, so a new chord starts it again. up low to high, down high to low, updown there and back without repeating its ends, played as the chord is written (the import's &held writes it in the order struck), pick one of them drawn from the line's seed= at each step. It needs over=, and reads it as a chord in force.", ['&arp over=&chords step=16n up(2)', '&arp over=&held step=8t updown(1)', '&arp over=&chords step=16n seed=7 pick(2)'], 'time.md');
const MODE_NAME = new RegExp(`(?:${Object.keys(MODE_WORDS).join('|')})(?![A-Za-z0-9_])`, 'y');
function parseEven(s, start) {
    const braid = evenTable(s, start);
    if (!s.atBoundary())
        s.fail(`Unexpected '${s.peek()}'`);
    return braid;
}
export function evenProblem(k, n, phase) {
    if (!(Number.isInteger(k) && Number.isInteger(n) && k >= 1 && n >= k))
        return 'even(k, n): k places spread as evenly as they go over n (1 ≤ k ≤ n), even(k, n, phase) its mode';
    if (!(Number.isInteger(phase) && phase >= 0 && phase < k))
        return `even(${k}, ${n}, phase): the phase is a mode, 0 to ${k - 1}, each one place moved`;
    return null;
}
export const evenSteps = (k, n, phase) => intervals(evenPositions(k, n, phase), n);
export function evenTable(s, start) {
    s.i++;
    const args = [];
    const words = [];
    for (;;) {
        s.skipSpace();
        if (s.peek() === '&') {
            const at = s.i;
            const r = s.cellRef('a cell that is one number, like even(7, 12, &mode)', 'in even(…)');
            if (r.pick || r.shift)
                s.fail('even(…) reads a whole cell, one number: even(7, 12, &mode)', at, s.i - at);
            args.push(r);
        }
        else {
            const at = s.i;
            const word = s.match(MODE_NAME);
            if (word !== null)
                words.push({ at, len: s.i - at, index: args.length });
            args.push(word !== null ? MODE_WORDS[word] : s.int('a number in even(…), or a cell that is one (&mode)', NUMBER_PLACES.evenArg, 'even'));
        }
        s.skipSpace();
        if (s.peek() !== ',')
            break;
        s.i++;
    }
    s.expect(')', "')' to close even(…)");
    const span = s.span(start);
    const [k, n, phase = 0] = args;
    if (args.length < 2 || args.length > 3)
        s.fail(evenProblem(0, 0, 0), start, span.len);
    for (const w of words)
        if (w.index !== 2 || k !== 7 || n !== 12)
            s.fail(w.index !== 2
                ? "even(…): a mode's name is a phase, not a size; write a number"
                : `even(…, …, ${s.text.slice(w.at, w.at + w.len)}): a mode's name is a phase of the diatonic, even(7, 12); here write its number (${MODE_WORDS[s.text.slice(w.at, w.at + w.len)]})`, w.at, w.len);
    const num = (x) => (typeof x === 'number' ? x : null);
    const [kn, nn, pn] = [num(k), num(n), num(phase)];
    const sized = kn !== null && nn !== null;
    const problem = sized ? evenProblem(kn, nn, pn ?? 0) : null;
    if (problem)
        s.fail(problem, start, span.len);
    if (sized && pn !== null)
        return { kind: 'scan', steps: evenSteps(kn, nn, pn), span };
    const even = { k: k, n: n, phase };
    return { kind: 'scan', steps: sized ? evenSteps(kn, nn, 0) : [1], span, even };
}
const WAVE_NAMES = { sin: 'a sine', saw: 'a saw', tri: 'a triangle', square: 'a square' };
const parseWave = (shape) => (s, start) => {
    const form = `${shape}(n) or ${shape}(n, lo..hi)`;
    s.i++;
    s.skipSpace();
    const n = s.int(`the steps of ${shape}(…)`, NUMBER_PLACES.args, shape);
    s.skipSpace();
    let range;
    if (s.peek() === ',') {
        s.i++;
        s.skipSpace();
        const num = /-?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)/y;
        const lo = s.match(num);
        if (lo === null || !s.text.startsWith('..', s.i))
            s.fail(`${form}: a range after the steps, as in ${shape}(${n}, 0..1)`, start, s.i - start);
        s.i += 2;
        const hi = s.match(num);
        if (hi === null)
            s.fail(`${form}: a range after the steps, as in ${shape}(${n}, 0..1)`, start, s.i - start);
        range = [parseFloat(lo), parseFloat(hi)];
        s.skipSpace();
    }
    s.expect(')', `')' to close ${shape}(…)`);
    const span = s.span(start);
    if (!s.atBoundary())
        s.fail(`Unexpected '${s.peek()}'`);
    if (n < 2)
        s.fail(`${form}: one cycle of ${WAVE_NAMES[shape]} in n steps, n ≥ 2, within a range if one is written`, start, span.len);
    return { kind: 'wave', shape, n, ...(range ? { range } : {}), span };
};
export function waveValues(shape, n, range) {
    const at = (t) => shape === 'sin' ? Math.sin(2 * Math.PI * t) : shape === 'saw' ? 2 * t - 1 : shape === 'tri' ? (t < 0.5 ? 4 * t - 1 : 3 - 4 * t) : Math.floor(2 * t) % 2 ? 1 : -1;
    const laid = (x) => (range ? range[0] + ((range[1] - range[0]) * (1 + x)) / 2 : x);
    return Array.from({ length: n }, (_, i) => +laid(at(i / n)).toFixed(6) + 0);
}
export const NOISE_MAX = MAX_EVENTS;
const parseNoise = (color) => (s, start) => {
    const args = color === 'brown' ? 'n, step' : 'n';
    const form = color === 'brown' ? 'brown(n, step), brown(n, step, lo..hi) or brown(n, step, lo..hi, start)' : `${color}(${args}) or ${color}(${args}, lo..hi)`;
    s.i++;
    s.skipSpace();
    const n = s.int(`the values of ${color}(…)`, NUMBER_PLACES.args, color);
    s.skipSpace();
    const num = /-?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)/y;
    let step;
    if (color === 'brown') {
        if (s.peek() !== ',')
            s.fail(`${form}: a walk's step after its values, a share of its range, as in brown(${n}, .06)`, start, s.i - start);
        s.i++;
        s.skipSpace();
        const free = s.freeNumber(NUMBER_PLACES.noiseStep, 'step');
        const st = free === null ? s.match(num) : String(free);
        if (st === null)
            s.fail(`${form}: a walk's step after its values, a share of its range, as in brown(${n}, .06)`, start, s.i - start);
        step = parseFloat(st);
        s.skipSpace();
    }
    let range;
    if (s.peek() === ',') {
        s.i++;
        s.skipSpace();
        const lo = s.match(num);
        if (lo === null || !s.text.startsWith('..', s.i))
            s.fail(`${form}: a range after the ${args}, as in ${color}(${color === 'brown' ? `${n}, ${step}` : n}, 0..1)`, start, s.i - start);
        s.i += 2;
        const hi = s.match(num);
        if (hi === null)
            s.fail(`${form}: a range after the ${args}, as in ${color}(${color === 'brown' ? `${n}, ${step}` : n}, 0..1)`, start, s.i - start);
        range = [parseFloat(lo), parseFloat(hi)];
        s.skipSpace();
    }
    let from;
    if (color === 'brown' && range && s.peek() === ',') {
        s.i++;
        s.skipSpace();
        const free = s.freeNumber(NUMBER_PLACES.noiseFrom, 'from');
        const f = free === null ? s.match(num) : String(free);
        if (f === null)
            s.fail(`${form}: where the walk starts, in its range, as in brown(${n}, ${step}, 0..1, .3)`, start, s.i - start);
        from = parseFloat(f);
        s.skipSpace();
    }
    s.expect(')', `')' to close ${color}(…)`);
    const span = s.span(start);
    if (!s.atBoundary())
        s.fail(`Unexpected '${s.peek()}'`);
    if (n < 2 || n > NOISE_MAX)
        s.fail(`${form}: n values, 2 to ${NOISE_MAX.toLocaleString('en')}`, start, span.len);
    if (step !== undefined && !(step > 0 && step <= 1))
        s.fail(`${form}: a step is a share of the range, more than 0 and at most 1 (brown(${n}, .06))`, start, span.len);
    if (from !== undefined && range && !(from >= Math.min(...range) && from <= Math.max(...range)))
        s.fail(`${form}: a walk starts inside its range, ${range[0]} to ${range[1]} (brown(${n}, ${step}, ${range[0]}..${range[1]}, ${(range[0] + range[1]) / 2}))`, start, span.len);
    return { kind: 'noise', color, n, ...(step !== undefined ? { step } : {}), ...(range ? { range } : {}), ...(from !== undefined ? { from } : {}), span };
};
export function noiseValues(color, n, seed, step = 0.06, range, from) {
    const draw = seeded(seedOf(`${color}|${seed}`));
    let unit;
    if (color === 'white')
        unit = Array.from({ length: n }, () => draw());
    else if (color === 'pink') {
        const rows = Math.max(1, Math.ceil(Math.log2(n)));
        const held = Array.from({ length: rows }, () => draw());
        unit = Array.from({ length: n }, (_, i) => {
            for (let j = 0; j < rows; j++)
                if (i > 0 && i % 2 ** j === 0)
                    held[j] = draw();
            return held.reduce((a, b) => a + b, 0) / rows;
        });
    }
    else {
        const [l, h] = range ?? [-1, 1];
        const walk = [from === undefined || h === l ? 0.5 : (from - l) / (h - l)];
        for (let i = 1; i <= n; i++)
            walk.push(walk[i - 1] + (2 * draw() - 1) * step);
        const drift = walk[n] - walk[0];
        const fold = (x) => {
            const m = ((x % 2) + 2) % 2;
            return m <= 1 ? m : 2 - m;
        };
        unit = Array.from({ length: n }, (_, i) => fold(walk[i] - (drift * i) / n));
    }
    const [lo, hi] = range ?? [-1, 1];
    return unit.map((x) => +(lo + (hi - lo) * x).toFixed(6) + 0);
}
const TONICS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export const SCALE_KEY = 'key:λ';
export function parseScale(s, start) {
    s.i++;
    s.skipSpace();
    let steps;
    let tonic = 0;
    let tonicText = '0';
    let tonicRef = null;
    let modeRef = null;
    let evenArgs = null;
    const quoted = s.match(/"[^"]*"/y);
    if (quoted !== null) {
        const m = /^"([A-G](?:#|b)?)([0-9]*)((?::[a-z0-9#'-]+)+)"$/.exec(quoted);
        if (!m)
            s.fail('scale("tonic:name"): a tonic and a scale\'s name, as in Strudel — scale("D:minor"), scale("F#:harmonic:minor")', start, s.i - start);
        if (m[2])
            s.fail(`scale("${m[1]}${m[2]}:…"): the octave is the voice's (loop=), not the scale's: scale("${m[1]}${m[3]}")`, start, s.i - start);
        const words = m[3].slice(1).split(':');
        const [tonal, ours] = [words.join(' '), words.join('')];
        const scale = Object.hasOwn(TONAL_SCALES, tonal) ? TONAL_SCALES[tonal] : Object.hasOwn(SCALES, ours) ? SCALES[ours].steps : undefined;
        if (!scale)
            s.fail(`scale("…${m[3]}"): a scale by name — ours (${Object.keys(SCALES).join(' ')}) or tonal's, as Strudel reads them (harmonic:minor, minor:pentatonic, whole:tone, diminished, chromatic, bebop … listed in tables.md)`, start, s.i - start);
        steps = [...scale];
        const note = m[1];
        tonic = (((TONICS[note[0]] + (note[1] === '#' ? 1 : note[1] === 'b' ? -1 : 0)) % 12) + 12) % 12;
        tonicText = String(tonic);
        s.skipSpace();
        s.expect(')', "')' to close scale(…)");
    }
    else {
        const at = s.i;
        if (s.text.startsWith('even(', s.i) || s.text.startsWith('scan(', s.i)) {
            const even = s.text.startsWith('even(', s.i);
            s.i += 4;
            const table = even ? evenTable(s, at) : scanTable(s, at);
            steps = [...table.steps];
            evenArgs = table.even ?? null;
        }
        else if (s.peek() === '&') {
            modeRef = s.cellRef('the cell that holds the mode, like scale(&mode, &tonic)', 'as the mode');
            steps = diatonicSteps(MODE_WORDS.major);
        }
        else {
            const name = s.match(/[a-z]+/y);
            const scale = name ? SCALES[name] : undefined;
            if (!scale)
                s.fail(`scale(name, tonic): a scale by name — ${Object.keys(SCALES).join(' ')}, a table (even(7, 12, &mode), scan(…)) or a cell holding a mode (&mode)`, at, Math.max(1, (name ?? '').length));
            steps = [...scale.steps];
        }
        s.skipSpace();
        if (s.peek() === ',') {
            s.i++;
            s.skipSpace();
            const t0 = s.i;
            const note = s.match(/[A-G](?:#|b)?(?![A-Za-z0-9])/y);
            if (note !== null) {
                tonic = (((TONICS[note[0]] + (note[1] === '#' ? 1 : note[1] === 'b' ? -1 : 0)) % 12) + 12) % 12;
                tonicText = String(tonic);
            }
            else if (s.peek() === '&') {
                tonicRef = s.cellRef('the cell that holds the tonic, like scale(dorian, &tonic)', 'as the tonic');
                tonicText = `&${tonicRef.name}`;
            }
            else {
                const free = s.text.startsWith('free(', s.i);
                tonic = s.int('the tonic: a note name (D, F#, Bb), a number, a cell (&tonic) or free(…)', NUMBER_PLACES.tonic);
                tonicText = free ? s.text.slice(t0, s.i) : String(tonic);
                if (Math.abs(tonic) > 11)
                    s.warn(`scale(…, ${tonic}): the tonic is a pitch class, 0 (C) to 11 (B)`, t0, s.i - t0);
            }
            s.skipSpace();
        }
        s.expect(')', "')' to close scale(…)");
    }
    const span = s.span(start);
    const key = `${SCALE_KEY}${s.line}_${start + s.offset}`;
    s.lambdas.push({
        name: key,
        span,
        lambda: `shift=${tonicText}`,
        over: null,
        shift: tonic,
        ...(tonicRef ? { tonic: tonicRef } : {}),
        off: false,
        step: null,
        map: null,
        stride: null,
        bound: null,
        params: {},
        paramSpans: {},
        braid: { kind: 'blank' },
    });
    return { steps, key: { name: key, pick: null, shift: 0, span }, span, ...(modeRef ? { mode: modeRef } : {}), ...(evenArgs ? { even: evenArgs } : {}) };
}
export function parseFifths(s, start) {
    s.i++;
    s.skipSpace();
    let shift = 0;
    if (s.peek() !== ')') {
        const at = s.i;
        const name = s.noteName();
        if (name !== null)
            shift = ((((name % 12) + 12) % 12) * 7) % 12;
        else
            shift = s.int('how many fifths round it starts (fifths(1): on G), or the note it starts on: fifths(G)', NUMBER_PLACES.fifths);
        if (name === null && Math.abs(shift) > 11) {
            const laps = Math.trunc(shift / 12);
            const rest = shift % 12;
            const note = 'C G D A E B F# C# Ab Eb Bb F'.split(' ')[(rest + 12) % 12];
            s.warn(`fifths(${shift}): the circle comes round after 12, and a turn past a lap climbs one, as every shift does: fifths(${rest}) ${laps > 0 ? 'up' : 'down'} ${Math.abs(laps)} octave${Math.abs(laps) === 1 ? '' : 's'}${rest ? ` (fifths(${note}) names the note, no octave)` : ''}`, at, s.i - at);
        }
        s.skipSpace();
    }
    s.expect(')', "')' to close fifths(…)");
    const span = s.span(start);
    const tokens = Array.from({ length: 12 }, (_, k) => ({ atom: { kind: 'note', value: (k * 7) % 12, alter: 0 }, repeat: 1, subdivide: 1, elongate: 1, span }));
    return { braid: { kind: 'list', tokens, span }, shift };
}
const WAVE_SYNTAX = syntax('generator', 'sin(n) · saw(n) · tri(n) · square(n) · sin(n, lo..hi)', "One cycle of a waveform in n steps, from −1 to 1, as Strudel's bipolar signals (sine2, saw2, tri2, square2) at each step: a sine from 0, a saw rising from −1, a triangle rising from −1 to 1 at the half and falling back, a square −1 then 1. A waveform, or a slow swell. A range after the steps lays the wave within it, `sin(12, 0..1)` (Strudel's `sine.range(0, 1)`): a share a factor reads, as a wave below 0 is cut off at 0.", ['&sine loop=220 sin(12)', '&ramp loop=220 saw(8)', '&swell ramp loop=.25 tri(4)', '&pulse loop=110 square(2)', '&lfo ramp loop=.5 sin(12, 0..1)'], 'braid.md');
const NOISE_SYNTAX = syntax('generator', 'white(n) · pink(n) · brown(n, step) · brown(n, step, lo..hi) · brown(n, step, lo..hi, start)', "n values of a noise, drawn from the cell's seed= (0 where it writes none), from −1 to 1 or laid within a range after the arguments, as a wave is: white(n) each value its own draw; pink(n) the mean of draws held for runs of 1, 2, 4 … values (Voss and McCartney), so slow and fast move alike; brown(n, step) a walk from the middle by uniform steps of ±step, a share of its range, folded back at its ends and bridged so the lap's end meets its start (decision 109); a start after the range, brown(n, step, lo..hi, start), begins it there instead, in the range's units. The control-rate twins of s=white, s=pink, s=brown: a drift, a wander, a radio's walk.", ['&jitter ramp step=16n seed=1 white(16, 0..1)', '&drift ramp step=1m seed=2 pink(64, 0..1)', '&station ramp step=1m seed=3 brown(4096, .06, 0..1)'], 'braid.md');
export const GENERATORS = {
    scan: {
        parse: parseScan,
        syntax: syntax('generator', 'scan(i …)', 'Running totals of intervals: a scale or a meter. An interval can repeat (`1!4`), be geometric (`geo(r, n, k …)`: r^(k/n) for each k) or be `free(…)`.', ['&major scan(2 2 1 2 2 2 1)', '&bar scan(27 23 26 24) step=84bpm', '&tempo scan(1!4 .5!2)', '&series scan(geo(5, 25, 0 10 5))', '&mode scan(2 2 free(1, 1..2) 2 2 2 1)'], 'braid.md'),
    },
    euclid: {
        parse: parseEuclid,
        syntax: syntax('generator', 'euclid(k, n) · euclid(k, n, shift)', "k hits spread as evenly as they go over n steps (the Euclidean rhythms), turned right by shift steps, as Strudel's (k, n, r). Each a number or a cell that is one; k and shift may move at the line's lap, a cell stepped each time it comes round (decision 143): &k step=cycle(&hits) 3 5, or drawn, seed=4 brown(16, .2, 1..7), a pattern that mutates.", ['&tresillo euclid(3, 8)', '&clave euclid(5, 16, 2)'], 'braid.md'),
    },
    even: {
        parse: parseEven,
        syntax: syntax('generator', 'even(k, n) · even(k, n, phase)', "k places spread as evenly as they go over n: a table (the scan of its intervals), its phase its mode, 0 to k − 1, each one place moved; each argument a number or a cell that is one (`even(7, 12, &mode)`, filled as the piece is built: decision 093), a mode's name the phase only of even(7, 12). The one generator under the diatonic (even(7, 12), its phases the seven modes), the pentatonic, the standard bell, the tresillo and a meter's groups (decision 072); euclid(k, n, r) is its places as a rhythm of n steps, turned as Strudel's.", ['&ionian even(7, 12, 5)', '&pentatonic even(5, 12)', '&minorPentatonic even(5, 12, 3)', '&tresillo even(3, 8, 2)'], 'tables.md'),
    },
    up: { parse: parseFigure('up'), syntax: FIGURE_SYNTAX },
    down: { parse: parseFigure('down'), syntax: FIGURE_SYNTAX },
    updown: { parse: parseFigure('updown'), syntax: FIGURE_SYNTAX },
    played: { parse: parseFigure('played'), syntax: FIGURE_SYNTAX },
    pick: { parse: parseFigure('pick'), syntax: FIGURE_SYNTAX },
    figure: { parse: parseFigureOf, syntax: FIGURE_OF_SYNTAX },
    sin: { parse: parseWave('sin'), syntax: WAVE_SYNTAX },
    saw: { parse: parseWave('saw'), syntax: WAVE_SYNTAX },
    tri: { parse: parseWave('tri'), syntax: WAVE_SYNTAX },
    square: { parse: parseWave('square'), syntax: WAVE_SYNTAX },
    white: { parse: parseNoise('white'), syntax: NOISE_SYNTAX },
    pink: { parse: parseNoise('pink'), syntax: NOISE_SYNTAX },
    brown: { parse: parseNoise('brown'), syntax: NOISE_SYNTAX },
    scale: {
        parse: (s, start) => s.fail('scale(…) is read by its cell', start, 5),
        syntax: syntax('generator', 'scale(name) · scale(name, tonic) · scale("tonic:name")', `A scale by name over the 12, turned to its tonic (a note name, a number, a cell holding one, or free(…); C if left out): the scan of its steps over a key of its own. Its name may be a cell holding a diatonic mode (&mode dorian, its phase from the darkest: locrian 0 … lydian 6), or a table: even(k, n, phase) or scan(…), its arguments numbers or cells that are one (decision 093), so any necklace is a key and the names its sugar (scale(dorian) is scale(even(7, 12, 3))). Its shift= walks its modes; the tonic transposes. The names: ${Object.keys(SCALES).join(' ')}. Strudel's spelling reads the same: scale("D:minor"), its words after colons (scale("F#:harmonic:minor")), with every scale tonal knows (${Object.keys(TONAL_SCALES).length} names: whole:tone, diminished, bebop:major, chromatic …); the octave is the voice's, not the scale's.`, [
            '&scale scale(minor, D)',
            '&blues scale(blues)',
            '&scale scale(dorian, free(2, 0..11))',
            '&key scale(dorian, &tonic)',
            '&key scale(&mode, &tonic)',
            '&key scale(even(7, 12, &mode), &tonic)',
            '&key scale(even(5, 12, 3), A)',
            '&scale scale("F#:harmonic:minor")',
        ], 'tables.md'),
    },
    fifths: {
        parse: (s, start) => s.fail('fifths(…) is read by its cell', start, 6),
        syntax: syntax('generator', 'fifths() · fifths(n) · fifths(note)', 'The circle of fifths: the twelve pitch classes a fifth apart, C G D A E B F# C# Ab Eb Bb F, as written from C; turned n fifths round, or to start on a note (its shift=: [0] is where it starts, [$0] is C). Drawn round its wheel in its own order.', ['&circle fifths()', '&circleG fifths(1)', '&circleG fifths(G)'], 'tables.md'),
    },
    meter: {
        parse: parseMeter,
        syntax: syntax('generator', 'meter("sig") · meter("sig in n") · meter("sig", step) · meter("2+2+3") · meter("2+2+3/4") · meter("levels")', `A bar as levels, one per step, its numbers its tiers from the ends: 0 the downbeat, 1 a beat, 2 a half's beat (and any tier between), 3 the eighth, 4 finer. A time signature by rule (contracts/meter v2, decision 072): x/8 and x/16 grouped as the canonical even set of ⌈x/3⌉ groups (7/8 is 3+2+2, 8/8 3+3+2), x/4 and x/2 in beats of the denominator, or in threes where x is a multiple of 3 from 6 (6/4). Its step is a number a pulse or a note value (meter("6/8", 16n)). Groups written as sizes, of eighths or of the denominator after a slash (2+2+3, 2+2+3/4), each 2, 3, 4 or 6. Or levels written out (* the bar, + - : ; beats, . the eighth, , finer), with their step's note value. Of four groups or more, each half's start is the stronger: 4/4 is *.-.+.-. (#17). Its bpm counts beats, its groups. Each argument can be free(…).`, ['&bar meter("4/4", 2) step=100bpm', '&bar meter("6/8") step=60bpm', '&bar meter("2+2+3") step=90bpm', '&bar meter("2/2", 2) step=60bpm', '&bar meter("*.+.+..") step=90bpm'], 'time.md'),
    },
    spell: {
        parse: parseSpell,
        syntax: syntax('generator', 'spell("text", &table, "names")', 'A text spelled through a table: each character that is one of the names plays that entry of the table, then a pause; anything else rests as long. The text can be free("…"), a field to type in.', ['&dial spell("867 5309", &keys, "1 2 3 A 4 5 6 B 7 8 9 C * 0 # D")', '&dial spell(free("867 5309"), &keys, "1 2 3 A 4 5 6 B 7 8 9 C * 0 # D")'], 'braid.md'),
    },
};
const RETIRED_GENERATORS = {
    agogic: (s, start) => {
        const { args, span } = numbers(s, 'agogic', start);
        const [n, d] = args;
        const pct = agogicPositions(n, d).map((p) => Math.round((p / 12) * 100));
        return s.fail(`agogic(…) is gone: write the beats as a scan, scan(${intervals(pct, 100).join(' ')})`, start, span.len);
    },
};
export const isGenerator = (word) => word in GENERATORS || word in RETIRED_GENERATORS;
export function parseGenerator(s, name, start) {
    return (GENERATORS[name]?.parse ?? RETIRED_GENERATORS[name])(s, start);
}
export const VALUE_ARGS = {
    euclid: { 0: 'number', 1: 'number', 2: 'number' },
    sin: { 0: 'number' },
    saw: { 0: 'number' },
    tri: { 0: 'number' },
    square: { 0: 'number' },
    meter: { 0: 'text', 1: 'number' },
    spell: { 0: 'text', 2: 'text' },
    white: { 0: 'number' },
    pink: { 0: 'number' },
    brown: { 0: 'number', 1: 'number', 3: 'number' },
    figure: { 0: 'number', 1: 'number' },
    up: { 0: 'number' },
    down: { 0: 'number' },
    updown: { 0: 'number' },
    played: { 0: 'number' },
    pick: { 0: 'number' },
};
export function parseGeneratorCall(s, name, start) {
    const values = VALUE_ARGS[name];
    if (!values || s.peek() !== '(')
        return parseGenerator(s, name, start);
    const open = s.i;
    const args = [];
    let depth = 0;
    let quoted = false;
    let at = open + 1;
    let close = -1;
    for (let i = open + 1; i < s.text.length; i++) {
        const c = s.text[i];
        if (c === '"')
            quoted = !quoted;
        else if (quoted)
            continue;
        else if ('([{'.includes(c))
            depth++;
        else if (')]}'.includes(c) && depth > 0)
            depth--;
        else if ((c === ',' || c === ')') && depth === 0) {
            args.push({ from: at, to: i });
            at = i + 1;
            if (c === ')') {
                close = i;
                break;
            }
        }
    }
    const reads = [];
    args.forEach((a, k) => {
        const kind = values[k];
        const raw = s.text.slice(a.from, a.to);
        const m = /^\s*&([A-Za-z_][A-Za-z0-9_]*)\s*$/.exec(raw);
        if (!kind || !m)
            return;
        const from = a.from + raw.indexOf('&');
        const to = from + 1 + m[1].length;
        const back = s.i;
        s.i = to;
        reads.push({ ref: { name: m[1], span: s.place(from) }, kind, from: from - start, to: to - start });
        s.i = back;
    });
    if (close < 0 || !reads.length)
        return parseGenerator(s, name, start);
    s.i = close + 1;
    const span = s.span(start);
    if (!s.atBoundary())
        s.fail(`Unexpected '${s.peek()}'`);
    return { kind: 'list', tokens: [], span, deferred: { generator: name, call: s.text.slice(start, close + 1), at: span, reads } };
}
