import { leaves } from "../subseq.js";
import { CLOCKED_PARAMS, TIME_PARAMS, TIME_SLOTS } from "../attributes.js";
import { RETIRED_PARAMS } from "../dough-params.js";
import { LABEL_FIELDS, MAX_EVENTS } from "../program.js";
import { CELL_PARAMS, CORE, filterModel, PARAMS, PARAM_ALIASES, nearestAttribute, paramNames } from "../attributes.js";
import { IDENT, LineScanner } from "./scanner.js";
import { OPERATIONS, parseToken, pushStep } from "./braid.js";
import { FREE_BRAID_WHOLE } from "./free.js";
import { readStyleSum } from "./stylesum.js";
const STRIP_WHOLE = "A tape's strip is its whole braid: recordings alone, &tape write=&mix sound(a) sound(b)";
import { NUMBER_PLACES } from "./numbers.js";
import { inputOf, readSoundRef } from "../sounds.js";
import { isGenerator, parseFifths, parseGeneratorCall, parseScale } from "./generators.js";
import { MODE_WORDS } from "../../theory/modes.js";
import { perSecond } from "./units.js";
import { atTap, parseMap, parseStep } from "./values.js";
import { syntax } from "./syntax.js";
import { AXES, AXIS_NAMES, breadthOf, SLOTS } from "../style.js";
const ADSR_SLOTS = SLOTS.adsr;
const whole = (key) => (s, b, _word, at) => {
    b[key] = s.int(`a whole number after ${key}=`, NUMBER_PLACES[key]);
    b.paramSpans[key] = s.place(at);
};
const text = (key, example) => (s, b, _word, start) => {
    const at = s.i;
    const q = s.match(/"([^"]*)"/y);
    if (q === null)
        s.fail(`${key}= takes a text in quotes: ${example}`);
    b[key] = q.slice(1, -1);
    if (key !== 'label')
        b.paramSpans[key] = s.place(start);
    if (key === 'label')
        for (const m of q.matchAll(/\{(?:&[A-Za-z_][A-Za-z0-9_]*:)?([A-Za-z_][A-Za-z0-9_]*)\}/g))
            if (!LABEL_FIELDS.includes(m[1]))
                s.warn(`{${m[1]}} isn't a label field: it shows as written (the fields: ${LABEL_FIELDS.map((f) => `{${f}}`).join(' ')})`, at + m.index, m[0].length);
};
const voiceOwn = (key) => (s, b) => {
    b[key] = s.cellRef(`a cell after ${key}=, like ${key}=&pluck or ${key}=&(map=adsr .01 .3 .5 .4)`, `after ${key}=`);
};
const timing = (s, b, word) => {
    const step = parseStep(s, word === 'loop');
    const restart = readRestart(s, step);
    b.step = restart ? { ...step, restart } : step;
};
function readRestart(s, step) {
    if (s.peek() !== '%')
        return null;
    const at = s.i++;
    const vs = s.i;
    const on = strikesAt(s);
    if (on) {
        const fail = (message) => s.fail(message, at, s.i - at);
        if (step.whole)
            fail('loop= comes round by itself (a loop is its own lap): % restarts a step= clock');
        if (s.match(/m(?![A-Za-z0-9_])/y) !== null)
            fail(`%&${on.name} comes round where &${on.name} strikes: it counts no bars (step=16n%&${on.name})`);
        return { n: 0, bars: false, on, span: s.span(at) };
    }
    const n = s.int('a whole number after %, like step=1m%4m or step=cycle(&theme)%12', NUMBER_PLACES.restart);
    const unit = s.match(/m(?![A-Za-z0-9_])/y) !== null;
    const bars = unit || (step.kind === 'tap' && step.tap.kind === 'bar' && step.ratio === 1);
    const span = s.span(at);
    const fail = (message) => s.fail(message, at, s.i - at);
    if (step.whole)
        fail('loop= comes round by itself (a loop is its own lap): % restarts a step= clock');
    if (!(n >= 1))
        fail('% counts what passes before the clock comes round: 1 or more');
    if (n > MAX_EVENTS)
        s.fail(`%${n}: at most ${MAX_EVENTS.toLocaleString('en')}, the most steps a cell can hold`, vs, s.i - vs);
    if (step.kind === 'tap' && !bars)
        fail(`a tap comes round on a bar line: %${n}m, after ${n} bar${n === 1 ? '' : 's'}`);
    if (step.kind !== 'tap' && unit)
        fail(`%${n}m counts bars, and only a tap has them (step=1m%${n}m): this clock counts its own steps, %${n}`);
    return { n, bars, span };
}
function strikesAt(s) {
    if (!s.strikes || s.peek() !== '&')
        return null;
    const m = /^&([A-Za-z_][A-Za-z0-9_]*)(?![A-Za-z0-9_[:^<>$.*/(])/.exec(s.text.slice(s.i));
    if (!m || !s.strikes.has(m[1]))
        return null;
    const from = s.i;
    s.i += m[0].length;
    return { name: m[1], pick: null, shift: 0, span: s.span(from) };
}
function readBound(s) {
    if (s.peek() !== '%')
        return null;
    const at = s.i++;
    const on = strikesAt(s);
    if (on)
        s.fail(`a table read through comes round after laps, a number (over=&key%2): %&${on.name}, where a stepped cell strikes, restarts a clock (step=16n%&${on.name})`, at, s.i - at);
    const n = s.int('a whole number after %, like over=&key%2 (two laps, then round) or over=&key%0 (its first entry)', NUMBER_PLACES.restart);
    if (n < 0)
        s.fail('% counts laps: 0 or more', at, s.i - at);
    if (s.peek() === 'm')
        s.fail('a table comes round in laps, not bars: over=&key%2', at, s.i + 1 - at);
    return n;
}
const BLANK_TABLE = { over: null, shift: null, off: false, step: null, map: null, stride: null, bound: null, params: {}, paramSpans: {} };
export const KEYS = {
    over: {
        form: 'over=&table · over=&table%n · over=&table[<<n] · over=scale(name, tonic)',
        examples: [
            '&tune over=&major step=2 0 2 4',
            '&low over=&key%1 step=4n 0 4 7 12',
            '&mode over=&major[<<2] 0 2 4',
            '&tune over=scale(minor, A) step=2 0 2 4',
            '&bass over=&key step=16n 0 4 7',
        ],
        read: (s, b) => {
            if (s.text.startsWith('scale(', s.i)) {
                const at0 = s.i;
                s.i += 5;
                const sc = parseScale(s, at0);
                const name = `scale:λ${s.line}_${at0 + s.offset}`;
                s.lambdas.push({
                    ...BLANK_TABLE,
                    name,
                    span: sc.span,
                    lambda: s.text.slice(at0, s.i),
                    over: sc.key,
                    braid: { kind: 'scan', steps: sc.steps, span: sc.span, ...(sc.mode ? { mode: sc.mode } : {}), ...(sc.even ? { even: sc.even } : {}) },
                });
                b.over = { name, pick: null, shift: 0, span: sc.span };
            }
            else
                b.over = s.cellRef('a cell or scale(name, tonic) after over=, like over=&key or over=scale(minor, A)', 'after over=');
            if (b.over.pick)
                s.fail('over= takes a whole table (shifting it is fine: over=&scale[<<])', b.over.span.col - 1, b.over.span.len);
            const bound = readBound(s);
            if (bound !== null)
                b.over = { ...b.over, bound };
        },
    },
    on: {
        form: 'on=&line',
        examples: ['&chord over=&key on=&in step=&in [0,2,4,6]'],
        read: (s, b) => {
            if (b.on)
                s.fail('on= is given twice', s.i, 1);
            b.on = s.cellRef('a cell after on=, the line whose note in force the degrees count from: on=&in', 'after on=');
            if (b.on.pick)
                s.fail('on= reads a whole line, the note it holds in force', b.on.span.col - 1, b.on.span.len);
            if (b.on.shift)
                s.fail(`on= reads a line as it plays, not turned: turn it on a line of its own, &turned step=&${b.on.name} &${b.on.name}[>>1], then on=&turned`, b.on.span.col - 1, b.on.span.len);
        },
    },
    snap: {
        form: 'snap=n · snap=&cell',
        examples: ['&locked over=&key snap=free(0, 0..3, "nearest down up off") [&(step=4n 0 1 3 6) * &(s=saw loop=C4)]'],
        read: (s, b, _word, at) => {
            if (b.snap !== null)
                s.fail('snap= is given twice', at, 4);
            const moving = s.movingRef();
            if (moving) {
                b.snap = { n: 0, from: moving, at, len: s.i - at };
                return;
            }
            const n = s.int('snap=0 (nearest), 1 (down), 2 (up) or 3 (off), or free(0, 0..3, "nearest down up off")', NUMBER_PLACES.snap);
            if (n < 0 || n > 3)
                s.fail(`snap=${n}: 0 nearest, 1 down, 2 up, 3 off`, at, s.i - at);
            b.snap = { n, at, len: s.i - at };
        },
    },
    base: {
        form: 'base=&cell · base=&cell^$n · base=&cell^n',
        examples: ['&answer base=&subject^$7 =!3 12@2', '&last base=&subject =!21 3@2'],
        read: (s, b) => {
            b.base = s.ref('a cell after base=, like base=&subject or base=&subject^$7');
            if (b.base.pick)
                s.fail('base= takes a whole cell (transposing it is fine: base=&subject^$7)', b.base.span.col - 1, b.base.span.len);
        },
    },
    step: { form: 'step=…', examples: ['&tune step=4n 0 2 4', '&tune step=&clock 0 2 4'], read: timing },
    loop: { form: 'loop=…', examples: ['&lead s=saw loop=C4'], read: timing },
    shift: { form: 'shift=n · shift=free(n, lo..hi)', examples: ['&mode over=&major shift=5 0 2 4', '&key shift=free(0, 0..11)'], read: whole('shift') },
    stride: { form: 'stride=n · stride=free(n, lo..hi)', examples: ['&key step=cycle(&theme) stride=7'], read: whole('stride') },
    map: {
        form: 'map=…',
        examples: ['&accent map=amp step=&bar 1 .5'],
        read: (s, b) => {
            b.mapAt = s.i - 'map='.length;
            b.map = parseMap(s);
        },
    },
    show: {
        form: `show=kind · show=notes:convention · show=do:convention · show=mix:&grid`,
        examples: ['&tune show=notes step=2 0 2 4', '&tune show=notes:german step=2 0 2 4', '&tune show=do:movable step=2 0 2 4', '&band show=mix:&edo19 [&a, &b]'],
        read: (s, b) => {
            const at2 = s.i;
            const w = s.match(/[a-z]+/y);
            if (w === null)
                s.fail("show= takes a word, what the cell is drawn as (show=notes, show=sun): which words is the frontend's", at2, 1);
            let conv = '';
            if (w === 'mix' && s.peek() === ':' && !s.text.startsWith(':&', s.i))
                s.fail('show=mix:&grid: the grid whose colours the mix wears, like show=mix:&edo19 (no space after the colon)', at2, s.i + 1 - at2);
            if (w === 'mix' && s.text.startsWith(':&', s.i)) {
                s.i += 2;
                const g = s.match(IDENT);
                if (g === null)
                    s.fail('show=mix:&grid: the grid whose colours the mix wears, like show=mix:&edo19', at2, s.i - at2);
                b.show = `mix:&${g}`;
                b.paramSpans.show = s.span(at2);
                return;
            }
            if (s.peek() === ':') {
                s.i++;
                const cw = s.match(/[a-z]+/y);
                if (cw === null)
                    s.fail(`show=${w}: a word after the colon, its convention (show=notes:german)`, at2, s.i - at2);
                conv = `:${cw}`;
            }
            b.show = w + conv;
            b.paramSpans.show = s.span(at2);
        },
    },
    label: {
        form: 'label="text"',
        examples: ['&theme label="the King\'s theme" step=2 0 2 4', '&note label="A note in the graph: alone on its cell."'],
        read: text('label', 'label="the King\'s theme"'),
    },
    env: { form: 'env=&envelope', examples: ['&lead s=saw loop=C4 env=&(map=adsr .01 .3 .5 .4)'], read: voiceOwn('env') },
    pitch: {
        form: 'pitch=&vibrato · pitch=lo..hi * &shape',
        examples: ['&lead s=saw loop=C4 pitch=&(loop=5 0 .1 -.1)', '&bd s=sine loop=A1 pitch=0..30 * &(map=adsr 0 .04 0 0)'],
        read: (s, b, word, at) => (/^[0-9.]+\.\./.test(s.text.slice(s.i)) ? readParam(s, b, word) : voiceOwn('pitch')(s, b, word, at)),
    },
    size: {
        form: 'size=x',
        examples: ['&theme size=2 step=2 0 2 4'],
        read: (s, b) => {
            const at2 = s.i;
            const f = s.freeNumber(NUMBER_PLACES.size);
            const n = f === null ? s.match(/[0-9]*\.?[0-9]+/y) : String(f);
            if (n === null || !(+n >= 0.25 && +n <= 4))
                s.fail('size= is how large it is drawn, from .25 to 4: size=2', at2, Math.max(1, (n ?? '').length));
            b.size = +n;
        },
    },
    helix: {
        form: 'helix=span',
        examples: ['&seq over=&key helix=1 step=8n%4m 0 2 4 2 4 6 4 2', '&saw loop=C2 ramp helix=12', '&glide ramp helix=12 loop=.25 0'],
        read: (s, b, word, at) => {
            const f = s.freeNumber(NUMBER_PLACES.helix);
            const n = f === null ? s.match(/-?[0-9]*\.?[0-9]+/y) : String(f);
            if (n === null)
                s.fail('helix= takes a span, how much higher each lap plays: helix=2 (a negative one descends)', at, word.length + 1);
            b.helix = +n;
            b.paramSpans.helix = s.place(at);
        },
    },
    laps: {
        form: 'laps=n',
        examples: ['&bar meter("4/4") step=84bpm laps=30'],
        read: (s, b, word, at) => {
            const f = s.freeNumber(NUMBER_PLACES.laps);
            const n = f === null ? s.match(/[0-9]+/y) : String(f);
            if (n === null || !(parseInt(n, 10) >= 1))
                s.fail('laps= takes a count of laps, 1 or more: laps=1', at, word.length + 1);
            b.laps = parseInt(n, 10);
        },
    },
    chance: {
        form: 'chance=p · chance=free(p, 0..1)',
        examples: ['&ghost chance=.8 step=4 0? 0? 0? 0?', '&ghost chance=free(.7, 0..1) step=4 0? 0?'],
        read: (s, b) => {
            const moving = s.movingRef();
            if (moving) {
                b.chanceFrom = moving;
                return;
            }
            const f = s.freeNumber(NUMBER_PLACES.chance);
            if (f !== null)
                b.chance = f;
            else {
                const at2 = s.i;
                const n = s.match(/(?:0?\.[0-9]+|0|1(?:\.0+)?)(?![0-9])/y);
                if (n === null)
                    s.fail('chance= is a probability from 0 to 1: chance=.3, or chance=free(.3, 0..1)', at2, 1);
                b.chance = parseFloat(n);
            }
        },
    },
    seed: { form: 'seed=n', examples: ['&ghost seed=7 step=4 0? 0? 0? 0?'], read: (s, b) => (b.seed = s.int('a whole number after seed=', NUMBER_PLACES.seed)) },
    tags: {
        form: 'tags="tag, tag"',
        examples: ['&lead tags="melody" s=saw loop=C4', '&beam tags="metal" map=ratios 1 2.756 5.404'],
        read: text('tags', 'tags="jazz, blues"'),
    },
    style: {
        form: 'style=&s · style=[&a * w, &b * w] · style=a..b · style=a..b * &curve',
        examples: ['&style label="Funk" style=&funk', '&style label="close to Funk, then Bossa nova" style=[&funk * .8, &bossa * .2]..&bossa'],
        read: (s, b, _word, at) => {
            if (s.peek() === '(') {
                s.i++;
                const set = [];
                for (;;) {
                    s.skipSpace();
                    const point = readStylePoint(s);
                    s.skipSpace();
                    let weight = 1;
                    if (s.peek() === '*') {
                        s.i++;
                        s.skipSpace();
                        weight = s.num('a weight after * in style=( … ): style=(&funk | &bossa * .5)', NUMBER_PLACES.weight).value;
                        s.skipSpace();
                    }
                    set.push({ point, weight });
                    if (s.peek() === '|') {
                        s.i++;
                        continue;
                    }
                    s.expect(')', `')' to close style=( … | … ), a set of styles`);
                    break;
                }
                b.style = { from: set[0].point, to: null, set, span: s.place(at) };
                return;
            }
            const from = readStylePoint(s);
            let to = null;
            let curve = null;
            if (s.text.startsWith('..', s.i)) {
                s.i += 2;
                to = readStylePoint(s);
                if (/^\s*\*\s*&/.test(s.text.slice(s.i))) {
                    s.skipSpace();
                    s.i++;
                    s.skipSpace();
                    curve = s.cellRef('a curve after style=a..b *, like * &rise', 'in style=');
                }
            }
            b.style = { from, to, ...(curve ? { curve } : {}), span: s.place(at) };
        },
    },
    about: {
        form: 'about=&cell · about=(&a &b …)',
        examples: ['&fenvNote label="The filter opens on every note." about=&fenv', '&why label="Two cells at once." about=(&fenv &accent)'],
        read: (s, b, word, at) => {
            const what = 'a cell after about=, like about=&fenv or about=(&fenv &accent)';
            const about = [];
            b.about = about;
            if (s.peek() === '(') {
                s.i++;
                s.skipSpace();
                while (s.peek() !== ')') {
                    if (s.done())
                        s.fail(`')' to close about=(…)`);
                    about.push(s.cellRef(what, 'in about='));
                    s.skipSpace();
                }
                s.i++;
                if (about.length === 0)
                    s.fail(what, at, word.length + 1);
            }
            else
                about.push(s.cellRef(what, 'in about='));
        },
    },
};
const FREE_NUMBER = /^\(\s*(?:-?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)[a-z]*\s*,)/;
function readRange(s, key) {
    const save = s.i;
    const frees = s.frees.length;
    const end = (name) => {
        if (s.text.startsWith('free(', s.i))
            return s.free(NUMBER_PLACES.end, name).value;
        const n = s.match(/-?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)(?![0-9])/y);
        return n === null ? null : parseFloat(n);
    };
    const back = () => {
        s.i = save;
        s.frees.length = frees;
        return null;
    };
    const a = end(`${key} low`);
    if (a === null)
        return back();
    if (s.text.startsWith('..', s.i)) {
        s.i += 2;
        const b = end(`${key} high`);
        if (b === null)
            s.fail(`${key}=: a range's other end, a number or a slider — ${key}=200..3000 * &a`);
        return [a, b];
    }
    const sugar = /\s*(?:±|\+-)\s*/y;
    sugar.lastIndex = s.i;
    if (sugar.test(s.text)) {
        s.i = sugar.lastIndex;
        if (s.frees.length > frees)
            s.frees[frees].param = key;
        const r = end(`${key} reach`);
        if (r === null || r < 0)
            s.fail(`${key}=c ± r: a reach, a number or a slider, 0 or more — ${key}=free(.6, 0..1) ± free(.2, 0..0.5) * &a`);
        const exact = (x) => Math.round(x * 1e12) / 1e12;
        return [Math.max(0, exact(a - r)), exact(a + r)];
    }
    return back();
}
function readAxisFree(s, axis) {
    const at = s.i;
    const f = s.free(NUMBER_PLACES.axis, axis);
    const [lo, hi] = AXES.find((a) => a.name === axis).range;
    if (f.lo < lo || f.hi > hi)
        s.fail(`${axis}=free(…) moves within the axis, ${lo} to ${hi}: ${axis}=free(${f.value}, ${lo}..${hi})`, at, s.i - at);
    return f;
}
function readStylePoint(s) {
    const what = 'a style after style=, like style=&funk, style=&(map=style .3 .45 .55 .55) or style=[&funk * .8, &bossa * .2]';
    if (s.peek() !== '[')
        return { kind: 'cell', ref: s.cellRef(what, 'in style=') };
    s.i++;
    const terms = [];
    for (;;) {
        s.skipSpace();
        const ref = s.cellRef(what, 'in style=[…]');
        s.skipSpace();
        s.expect('*', `'*' and a weight after &${ref.name}: style=[&${ref.name} * .8, …]`);
        s.skipSpace();
        terms.push({ ref, weight: s.num(`a weight after &${ref.name} *`, NUMBER_PLACES.weight).value });
        s.skipSpace();
        if (s.peek() === ',') {
            s.i++;
            continue;
        }
        s.expect(']', `']' to close style=[…]`);
        return { kind: 'mix', terms };
    }
}
const CELL_WANTS = {
    fm: 'a voice after fm=, like fm=&op',
    write: 'what the tape records, like write=&melody',
    play: 'the notes a gate plays, like play=&tune',
    read: 'the tape it reads, like read=&tape',
    couple: 'the resonator it shares a table with, like couple=&fork',
    excite: 'what drives it, like excite=&mix',
    compressorkey: 'the mix its compressor listens to, like compressorkey=&kicks',
    trigger: 'the melody whose notes it plays with, like trigger=&tune',
    velocity: 'a level cell, like velocity=&accent',
    gate: 'a level cell, like gate=&duck',
};
const readCellParam = (s, b, word, at) => {
    if (word === 'play')
        return readPlay(s, b);
    if (word === 'read')
        return readRead(s, b, at);
    const r = s.cellRef(CELL_WANTS[word], `after ${word}=`);
    b.params[word] = r.name;
    b.paramSpans[word] = r.span;
};
function readPlay(s, b) {
    if (b.read)
        s.fail('read= and play= on one cell: a read head reads a tape (read=), a gate plays notes (play=)', b.read.at, b.read.len);
    const at = s.i;
    b.playAt = at - 'play='.length;
    const r = s.ref(CELL_WANTS.play);
    s.rejectTap(at);
    b.params.play = r.name;
    b.paramSpans.play = r.span;
    if (r.transpose || r.degree || r.shift) {
        const caret = r.shift ? s.text.indexOf('[', at) : s.text.lastIndexOf('^', s.i - 1);
        b.playMove = {
            ...(r.shift ? { shift: r.shift } : {}),
            ...(r.transpose ? { transpose: r.transpose } : {}),
            ...(r.degree ? { degree: r.degree } : {}),
            at: caret,
            len: s.i - caret,
            as: s.text.slice(at, s.i),
        };
    }
}
function readRead(s, b, at) {
    if (typeof b.params.play === 'string')
        s.fail('read= and play= on one cell: a read head reads a tape (read=), a gate plays notes (play=)', at, 4);
    const r = s.cellRef(CELL_WANTS.read, 'after read=');
    b.params.play = r.name;
    b.paramSpans.play = r.span;
    b.read = { at, len: 4 };
}
const readBend = (s, b) => {
    const at = s.i;
    const level = s.match(/[1-9][0-9]*(?:n\.?|t)(?=:)/y);
    if (level === null)
        s.fail('a level and a table after bend=, the lengths of its nodes: bend=4n:&rubato');
    s.i++;
    const table = s.cellRef('a table after bend=4n:, the lengths of its nodes: bend=4n:&rubato', 'after bend=4n:');
    let depth;
    let depthMoves = null;
    if (s.peek() === ':') {
        s.i++;
        const vs = s.i;
        depthMoves = readMoving(s, 'depth', vs);
        if (depthMoves)
            depth = depthMoves.range ? depthMoves.range[0] : 1;
        else
            depth = s.num(`a depth after bend=${level}:&${table.name}:, how far its table applies (1 as written, 0 even, -1 inverted): bend=${level}:&${table.name}:.5`, NUMBER_PLACES.depth).value;
    }
    b.bend = { level: level, table, ...(depth !== undefined ? { depth } : {}), ...(depthMoves ? { depthMoves } : {}) };
    b.paramSpans.bend = s.place(at);
};
const COMPRESSOR_FIELDS = ['compressorRatio', 'compressorKnee', 'compressorAttack', 'compressorRelease'];
const readCompressor = (s, b, word) => {
    const vs = s.i;
    if (word !== 'compressor') {
        if (b.params[word] !== undefined)
            s.fail(`${word}= is given twice: compressor= sets it too, its ${['second', 'third', 'fourth', 'fifth'][COMPRESSOR_FIELDS.indexOf(word)]} value`);
        return readParam(s, b, word);
    }
    const all = s.text.slice(s.i).match(/^(-?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+))((?::(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+))+)(?![0-9.:])/);
    if (!all)
        return readParam(s, b, word);
    const rest = all[2].slice(1).split(':');
    if (rest.length > COMPRESSOR_FIELDS.length)
        s.fail(`compressor= is five values at most, the threshold, ratio, knee, attack and release: compressor=-20:4:10:.002:.1`, vs, all[0].length);
    s.i += all[0].length;
    b.params.compressor = parseFloat(all[1]);
    b.paramSpans.compressor = s.span(vs);
    rest.forEach((v, i) => {
        const name = COMPRESSOR_FIELDS[i];
        if (b.params[name] !== undefined)
            s.fail(`${name}= is given twice: compressor=${all[0]} sets it too`, vs, all[0].length);
        b.params[name] = parseFloat(v);
        b.paramSpans[name] = s.span(vs);
    });
};
const readLevels = (s, b, word) => {
    if (!/^[1-9][0-9]*(?:n\.?|t):/.test(s.text.slice(s.i)))
        return readParam(s, b, word);
    const vs = s.i;
    const levels = [];
    for (;;) {
        const level = s.match(/[1-9][0-9]*(?:n\.?|t)(?=:)/y);
        if (level === null)
            s.fail(`a level after the comma, a note value and a share: ${word}=8n:.6,16n:.55`);
        s.i++;
        let share;
        const moving = word === 'swing' ? readMoving(s, 'swing', s.i) : null;
        if (moving) {
            if (levels.length || s.peek() === ',' || s.peek() === ':')
                s.fail(`a share moved by cells is one level alone: swing=8n:&lean, swing=8n:.5...75 * &k`, vs, s.i - vs);
            b.swingMoves = { level: level, ...moving };
            levels.push({ level: level, share: moving.range ? moving.range[0] : 0.5 });
            break;
        }
        const f = s.free(word === 'swing' ? NUMBER_PLACES.share : NUMBER_PLACES.legatoShare, word);
        const free = f !== null;
        if (free) {
            share = f.value;
            if (levels.length || s.peek() === ',')
                s.fail(`a share left free(…) is one level alone: ${word}=8n:free(.5, .5..75)`, vs, s.i - vs);
        }
        else if (word === 'legato') {
            const n = s.match(/(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)(?![0-9.])/y);
            if (n === null)
                s.fail(`a share after ${level}:, of each note's held length (.5 staccato, 1 as written): legato=${level}:.5`);
            share = parseFloat(n);
        }
        else {
            const at = s.i;
            const frac = s.match(/[0-9]+\/[0-9]+(?![0-9.])/y);
            if (frac !== null) {
                const [num, den] = frac.split('/').map(Number);
                if (den === 0)
                    s.fail(`a share's denominator can't be 0: swing=${level}:2/3`, at, frac.length);
                if (num > den)
                    s.fail(`a share is from 0 to 1, and ${frac} is above it: swing=${level}:2/3`, at, frac.length);
                share = num / den;
            }
            else {
                const n = s.match(/(?:0?\.[0-9]+|0|1(?:\.0+)?)(?![0-9])/y);
                if (n === null)
                    s.fail(`a share after ${level}:, from 0 to 1, a decimal or a fraction (.5 straight, .67 or 2/3 the triplet swing): swing=${level}:2/3`);
                share = parseFloat(n);
            }
        }
        if (s.peek() === ':') {
            const at = s.i;
            s.i++;
            const named = s.match(/[a-z]+/y);
            s.fail(`a share takes no word after it: a swing leans a level's pairs alone and keeps its groups of three straight (swing=${level}:2/3)`, at, 1 + (named?.length ?? 0));
        }
        levels.push({ level: level, share });
        if (s.peek() !== ',')
            break;
        s.i++;
    }
    if (word === 'legato')
        b.legato = levels;
    else {
        b.swing = levels;
        b.params[word] = levels[0].share;
    }
    b.paramSpans[word] = s.span(vs);
};
function readSound(s, what) {
    const vs = s.i;
    const close = s.text.indexOf(')', s.i);
    const inner = close < 0 ? '' : s.text.slice(s.i + 6, close);
    if (close < 0 || !readSoundRef(inner))
        s.fail(`${what} names a recording: by its hash, sound(sha256:<64 hex digits>); by a name, sound(breakbeat); or by a URI, sound(https://…)`, vs, (close < 0 ? s.text.length : close + 1) - vs);
    s.i = close + 1;
    return `sound(${inner})`;
}
function readLength(s, key) {
    const rest = s.text.slice(s.i);
    const n = /^([0-9]+(?:\.[0-9]+)?|\.[0-9]+)(s|hz|bpm)(?![A-Za-z0-9_.])/.exec(rest);
    if (n) {
        s.i += n[0].length;
        const v = parseFloat(n[1]);
        if (n[2] === 's')
            return v;
        if (!(v > 0))
            s.fail(`${key}=${n[0]}: a rate is above 0`, s.i - n[0].length, n[0].length);
        return 1 / perSecond(v, n[2]);
    }
    const word = /^[0-9.]+[a-z]+(?![A-Za-z0-9_.])/.exec(rest)?.[0];
    if (word && !atTap(s)) {
        const seconds = word.endsWith('ms') ? parseFloat(word) / 1000 : 0.5;
        s.fail(`${key}=${word} is no length: seconds (${key}=${seconds}), a note value (${key}=8n) or a rate's turn (${key}=120bpm)`, s.i, word.length);
    }
    const clock = CLOCKED_PARAMS.has(key) ? /^&/ : /^&[A-Za-z_]\w*(?::|\s*[*/]\s*(?:[0-9.]|free\())/;
    return atTap(s) || rest.startsWith('cycle(') || clock.test(rest) ? parseStep(s, false) : null;
}
function readParam(s, b, key) {
    const vs = s.i;
    if (key === 'level' && (s.peek() === '&' || /^(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+|free\([^()]*\))\s*\*/.test(s.text.slice(s.i)))) {
        const factors = [];
        let gain = 1;
        for (let first = true;; first = false) {
            const save = s.i;
            if (!first) {
                s.skipSpace();
                if (s.peek() !== '*') {
                    s.i = save;
                    break;
                }
                s.i++;
                s.skipSpace();
            }
            const f = s.freeNumber(NUMBER_PLACES.level);
            const n = f === null ? s.match(/(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)/y) : String(f);
            if (n !== null)
                gain *= parseFloat(n);
            else
                factors.push(s.cellRef('a level cell or a number, like level=&accent*&duck*.4', 'in level='));
        }
        b.paramCells[key] = { range: null, factors, span: s.span(vs) };
        if (gain !== 1)
            b.params[key] = gain;
        b.paramSpans[key] = s.span(vs);
        return;
    }
    if (TIME_PARAMS.has(key) || (b.map?.kind === 'adsr' && TIME_SLOTS.has(key))) {
        const length = readLength(s, key);
        if (length !== null) {
            if (typeof length === 'number')
                b.params[key] = length;
            else
                b.paramClocks[key] = length;
            b.paramSpans[key] = s.span(vs);
            return;
        }
    }
    if ((key === 's' || key === 'at') && s.text.startsWith('sound(', s.i)) {
        b.params[key] = readSound(s, `${key}=sound(…)`);
        b.paramSpans[key] = s.span(vs);
        return;
    }
    if (key === 's' && s.text.startsWith('input(', s.i)) {
        const close = s.text.indexOf(')', s.i);
        const name = close < 0 ? '' : s.text.slice(s.i + 6, close);
        if (close < 0 || inputOf(`input(${name})`) === null)
            s.fail('s=input(…) names a live input of the host: a letter, then letters, digits, _ . or -, s=input(EP-133)', vs, (close < 0 ? s.text.length : close + 1) - vs);
        s.i = close + 1;
        b.params[key] = `input(${name})`;
        b.paramSpans[key] = s.span(vs);
        return;
    }
    const blend = key === 's' ? s.text.slice(s.i).match(/^([A-Za-z]+)\.\.([A-Za-z]+)/) : null;
    if (blend) {
        s.i += blend[0].length;
        const factors = [];
        for (;;) {
            const save = s.i;
            s.skipSpace();
            if (s.peek() !== '*') {
                s.i = save;
                break;
            }
            s.i++;
            s.skipSpace();
            factors.push(s.cellRef(`a cell after *, like s=${blend[0]} * &style[bite]`, 'in s='));
        }
        if (factors.length === 0)
            s.fail(`s=${blend[0]}: a blend of two waves is moved by cells, the share of the second: s=${blend[0]} * &style[bite]`, vs, s.i - vs);
        b.params.s = blend[1];
        b.paramCells.s = { range: [0, 1], factors, span: s.span(vs), to: blend[2] };
        b.paramSpans.s = s.span(vs);
        return;
    }
    const moving = readMoving(s, key, vs);
    if (moving) {
        b.paramCells[key] = moving;
        b.paramSpans[key] = s.span(vs);
        return;
    }
    const f = s.free(NUMBER_PLACES.param, key);
    if (f !== null) {
        b.params[key] = f.value;
        b.paramSpans[key] = s.span(vs);
        return;
    }
    const v = s.match(/-?[A-Za-z0-9_.]+/y);
    if (v === null)
        s.fail(`Expected a value after ${key}=`);
    const value = /^-?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)$/.test(v) ? parseFloat(v) : v;
    const knob = typeof value === 'number' ? s.text.slice(s.i).match(/^\s*\+\s*(-?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+))\.\.(-?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+))/) : null;
    if (knob && typeof value === 'number') {
        const at = (x) => +(value + parseFloat(x)).toFixed(12);
        const by = s.text
            .slice(s.i + knob[0].length)
            .match(/^(?:\s*\*\s*&[A-Za-z_]\w*)+/)?.[0]
            .replace(/\s*\*\s*/g, ' * ') ?? ' * &lfo';
        s.fail(`${key}=${v} + ${knob[1]}..${knob[2]}: a knob plus a CV is the range from the knob (decision 079) — ${key}=${at(knob[1])}..${at(knob[2])}${by}`, vs, s.i + knob[0].length - vs);
    }
    b.params[key] = key === 'ftype' && typeof value === 'number' ? (filterModel(value) ?? value) : value;
    b.paramSpans[key] = s.span(vs);
}
function readMoving(s, key, vs) {
    const range = readRange(s, key);
    if (s.peek() === '(')
        sumInParens(s, key, range, vs);
    if (s.peek() !== '&' && !range)
        return null;
    const factors = [];
    if (!range)
        factors.push(s.cellRef(`a cell after ${key}=`, `in ${key}=`));
    for (;;) {
        const save = s.i;
        s.skipSpace();
        if (s.peek() !== '*') {
            s.i = save;
            break;
        }
        s.i++;
        s.skipSpace();
        if (s.peek() === '(')
            sumInParens(s, key, range, vs);
        factors.push(s.cellRef(`a cell after *, like ${key}=200..3000 * &fenv`, `in ${key}=`));
    }
    if (range && factors.length === 0)
        s.fail(`${key}=${s.text.slice(vs, s.i)}: a range is scaled by cells — ${key}=${s.text.slice(vs, s.i)} * &fenv`, vs, s.i - vs);
    if (!range && factors.length > 1)
        s.fail(`${key}=: several cells multiply a range — ${key}=200..3000 * &a * &b`, vs, s.i - vs);
    return { range, factors, span: s.span(vs) };
}
function sumInParens(s, key, range, vs) {
    const close = s.text.indexOf(')', s.i);
    const inner = (close < 0 ? s.text.slice(s.i + 1) : s.text.slice(s.i + 1, close)).trim();
    const before = range ? s.text.slice(vs, s.i) : '200..3000 * ';
    s.fail(`${key}=: a sum of cells is a cell of its own (decision 079), inline or named — ${key}=${before}&([${inner}]), or &cv [${inner}] then ${key}=${before}&cv`, s.i, close < 0 ? 1 : close + 1 - s.i);
}
const RETIRED_KEYS = {
    init: 'init= is now shift=',
    out: 'out= is now a command: out(voice, &cell) / step(&meter, bpm=…)',
    time: 'time= is now a command: out(voice, &cell) / step(&meter, bpm=…)',
    rung: 'rung= is retired: a piece’s tier is `tier:` in its file’s frontmatter',
    title: 'title= is retired: a piece’s title is `title:` in its file’s frontmatter',
    tier: 'tier= is retired: a piece’s tier is `tier:` in its file’s frontmatter',
    cycle: 'cycle= is retired (decision 113): a clock comes round with % (step=1m%4m after four bars, step=cycle(&theme)%12 after twelve steps), a table read through with % on its reader (over=&key%2: two laps, then round; %0 its first entry), a grid’s size is its map’s (map=edo(19))',
    ...RETIRED_PARAMS,
};
export const WORD_CHOICES = {
    off: ['on', 'switched off'],
    ramp: ['steps', 'ramps from each value to the next'],
    hold: ['notes', 'holds its values, starting no notes'],
    mirror: ['once', 'plays there and back'],
    gaps: ['latch', 'rests where the harmony rests'],
    edge: ['round', 'holds a ramp’s last value to the end of its lap'],
    tie: ['strike', 'holds a tone two steps share'],
    lead: ['jump', 'leads each tone to the octave nearest the chord before'],
    each: ['lowest', 'builds a chord on every note held'],
};
export const LINE_SYNTAX = [
    syntax('line', '&name …', 'A cell: one per line, its name first, then its attributes (key=value) and its braid, in any order.', ['&theme over=&major step=&bar 0 2 4 5'], 'cell.md'),
    syntax('line', '&name label="…"', 'A note: a cell with only a label= (and tags=, about=) explains, in the graph; it does nothing.', ['&why label="The bass walks down a fifth each bar."'], 'display.md'),
    syntax('line', 'ramp', 'Values ramp from each to the next instead of holding: a glide, a fade, a triangle (#782; map=lin before). In a mix it is plain: a volume in a product, a pitch in a sum.', ['&swell ramp loop=cycle(&bar)/2 .2 1', '&fade ramp step=1m/4 1 0'], 'sound.md'),
    syntax('line', 'hold', 'Values held, a signal that starts no notes: chord changes under a melody, a stepped vibrato, a stepped wave (#1027). Without it (or ramp) a line with written steps starts notes, whether its rate is step= or loop=; a voice and a wave (an audio rate) read their loop= as a frequency, a meter and the sound card as a rate, and need none.', ['&changes hold loop=cycle(&bar)/8 0 0 -5 0', '&vibrato hold loop=5 0 .1 0 -.1'], 'time.md'),
    syntax('line', 'mirror', "The braid there and back (#1030): each lap the other way, its ends once each. Held steps reflect at the end of the braid, so each end sounds twice (0 1 2 plays 0 1 2 2 1 0); ramped values are points, reflected at the last one and come round (0 1 2 ramps up to 2 and back down to 0). Two laps of the braid's steps; on a lap rate (loop=), out and back is one lap.", ['&arp mirror step=8n 0 2 4 7', '&arc ramp mirror step=1m 0 .5 1'], 'sound.md'),
    syntax('line', 'gaps', 'A reader of a harmony that rests where the harmony rests (decision 120): without it a rest between stacks keeps the chord struck before it in force (#1052), an arpeggiator latched; with it, unlatched, silent until the next chord.', ['&arp over=&chords gaps step=16n up(2)'], 'time.md'),
    syntax('line', 'word=n', 'A line\'s word as a choice (decision 143, point 6; gaps= first, #1222): word=1 is the word, word=0 the line without it, so a performer\'s control switches between them: gaps=free(1, 0..1, "latch gaps"), mirror=free(0, 0..1, "once mirror"). Every word: off, ramp, hold, mirror, gaps, edge, tie, lead, each. Read as the piece is built.', ['&arp over=&chords gaps=free(1, 0..1, "latch gaps") step=16n up(2)', '&run mirror=free(0, 0..1, "once mirror") step=8n 0 2 4 7', '&fade ramp=1 edge=0 step=1m/4 1 0'], 'time.md'),
    syntax('line', 'tie', "A tone the step before sounds up to this step's start held on, not struck again (#1244): over C then Am only the A is struck; a step that keeps its chord strikes nothing. The default on a line stepped by the keys held (a live host's stepless line, #1235), where tie=0 strikes each change anew.", ['&chord over=&key on=&in step=&in tie [0,2,4]', '&m tie step=8n 0 0 2 2'], 'time.md'),
    syntax('line', 'lead', 'Voice leading (#1243): each tone of a new chord at the octave that moves the voices least from the chord before, within an octave either side of the chord as written; the first chord as written. Over the keys held, a load leads from the chord sounding.', ['&chord over=&key on=&in step=&in lead [0,2,4,6]'], 'time.md'),
    syntax('line', 'lead=lo..hi', "The range lead's voices keep to, two notes an octave or more apart (#1243): lead=C3..C5, where lead alone keeps an octave either side of the chord as written.", ['&chord over=&key on=&in step=&in lead=C3..C5 [0,2,4,6]'], 'time.md'),
    syntax('line', 'each', 'A chord on every note the line on= reads holds, not only the lowest (#1245): a melody harmonized over a bass, two lines in parallel; a tone two chords share sounds once.', ['&chord over=&key on=&in each step=&in [0,2,4]'], 'time.md'),
    syntax('line', 'edge', "A ramp that stops at its edge: its last value holds to the end of the lap, and the next lap starts again as a step: a fade, a riser, an envelope restarted by each note (loop=&tune). Without it a ramp comes round, its last step ramping to the next lap's first, as that lap draws it (#1030; a one-step chance cell so ramped is a smooth random value).", ['&fade ramp edge step=1m/4 1 0', '&pluck ramp edge loop=&tune 1 .4 0'], 'sound.md'),
    syntax('line', 'off', 'Switched off: it, and everything that reads through it or plays it, is silent (and hidden from the graph).', ['&drums off over=&kit step=&bar 0 1'], 'cell.md'),
    syntax('line', '# … · // …', 'A comment, to the end of the line: # at the start of a line or after a space (a # glued to a number is a sharp), // anywhere.', ['&tune step=2 0 2 4  # the opening'], 'cell.md'),
    syntax('line', '… + · … * · … , · … [', 'A line ending in +, *, a comma or [ continues on the next one (a long mix).', [], 'cell.md'),
    syntax('line', '&x from id(name=…) … · &a, &b from id · * from id', "Where a line's cells come from (decision 065): a fragment by its id, the id a word or in double quotes, the host's resolver finding it. A template (a fragment with a signature) gives a copy, its head named as the line names it, its named arguments in parentheses and its main one the rest of the line; attributes before `from` are the head's, each head's after its name where the line takes several (#684). A collection gives the cells it names by their names, or every line (`*`). `&new=old` takes the fragment's `old` under the piece's name, a collection's cell or one of a template's heads (decision 075). With no id, a fragment's signature: its head, its optional parameters in parentheses, its main one after them. `use &a, &b from id` is retired: an error, which Migrate rewrites (#387).", [
        '&key from harmonic_minor D',
        '&bar swing=8n:.64 from bar 120bpm',
        '&drums, &drumsOut show=mix from drums_performer &drumlines',
        '&bd, &sd from gm_kit',
        '&kick=bd, &snare=sd from gm_kit',
        '* from gm_kit',
        '&bar from (&swing) &tempo',
    ], 'use.md'),
    syntax('line', '… through id(cell=…)', "At the end of a voice's line, once for each: what the piece plays on the voice goes through a processor of notes, in order, and is heard where the voice was (decision 148). In parentheses, a cell of the processor's or one attribute of it; its sliders are the piece's controls, `x_id_cell/…`. `&lead loop=C4 from synthlead through chords through arpeggiator(arp.legato=.3)`, the processors the host's texts.", [], 'processors.md'),
    syntax('line', '&sections step=&bar &a &b', 'Sections of an arrangement (decision 016): a stepped table of names declares them, each stepped as the table is. What a section steps plays while a selector reading the table picks it (`over=&sections`), from its top each time.', ['&sections step=&bar &verseBar &chorusBar'], 'time.md'),
];
function parseFreeBraid(s) {
    const start = s.i;
    s.i += 'free('.length;
    if (s.peek() === '"')
        s.fail('free("…") is a text, for spell(…): a braid left free is steps, free(0 2 4 ~)', start, 6);
    const close = s.text.indexOf(')', s.i);
    if (close < 0)
        s.fail(`')' to close free(…)`, start, s.i - start);
    const inner = s.within(s.text.slice(s.i, close), s.i);
    const tokens = [];
    for (;;) {
        inner.skipSpace();
        if (inner.done())
            break;
        const at = inner.i;
        const t = parseToken(inner);
        if (leaves(t.atom).some((a) => a.kind !== 'note' && a.kind !== 'rest' && a.kind !== 'chord' && a.kind !== 'choice'))
            inner.fail('A braid left free holds steps: numbers, rests (~), chords ([0,4]), choices ([0|4]) and subsequences of them ([0 2]), held (@n) or repeated (!n)', at, inner.i - at);
        pushStep(inner, tokens, t);
    }
    if (!tokens.length)
        s.fail('free(…) around a braid needs steps: free(0 2 4 ~)', start, close - start + 1);
    s.i = close + 1;
    const length = tokens.reduce((n, t) => n + t.repeat * t.elongate, 0);
    s.frees.push({ key: 'braid', value: 0, unit: '', lo: 0, hi: length, span: s.place(start), braid: inner.text.trim().replace(/\s+/g, ' ') });
    return { kind: 'list', tokens };
}
export function parseBody(s, head) {
    const b = {
        over: null,
        base: null,
        shift: null,
        step: null,
        map: null,
        stride: null,
        env: null,
        pitch: null,
        on: null,
        snap: null,
        show: null,
        label: null,
        laps: null,
        helix: null,
        tags: null,
        about: null,
        style: null,
        reach: null,
        chance: null,
        seed: null,
        size: null,
        swing: null,
        bend: null,
        swingMoves: null,
        legato: null,
        params: {},
        paramSpans: {},
        paramCells: {},
        paramClocks: {},
        playMove: null,
        read: null,
        playAt: null,
    };
    const seen = new Map();
    let off = false;
    let edge = null;
    let gaps = null;
    let tie = null;
    let lead = null;
    let leadOff = false;
    let each = null;
    let eachOff = false;
    let mirror = null;
    let ramp = null;
    let hold = null;
    let oneshot = false;
    const tokens = [];
    let generator = null;
    let scaleKey = null;
    let fifthsShift = null;
    let freeBraid = false;
    let fill = null;
    let freeEnd = -1;
    let freeSteps = '';
    const axes = new Map();
    const adsr = new Map();
    let text = null;
    const strip = [];
    let sum = null;
    while (!s.done()) {
        const at = s.i;
        const slot = b.map?.kind === 'adsr' && !adsr.size && !generator ? ADSR_SLOTS[tokens.length] : undefined;
        if (slot !== undefined && TIME_SLOTS.has(slot) && /^(?:pulse|beat|cycle\(|&\w+(?::|[*/])|[0-9.]+[a-z])/.test(s.text.slice(s.i))) {
            readParam(s, b, slot);
            const inner = s.within(String(b.params[slot] ?? 0), at);
            delete b.params[slot];
            if (!s.atBoundary())
                s.fail(`Unexpected '${s.peek()}'`);
            pushStep(inner, tokens, parseToken(inner));
            continue;
        }
        if (s.peek() === '[' && b.map?.kind === 'style' && !tokens.length && !generator && !sum) {
            sum = readStyleSum(s);
            continue;
        }
        if (s.peek() === '"') {
            const quoted = s.match(/"[^"]*"/y);
            if (quoted === null)
                s.fail('A text in quotes ends with a quote: "3/4"', at, 1);
            if (text !== null || generator || tokens.length)
                s.fail('A text cell is one text alone, &meter "3/4": a cell has one braid', at, quoted.length);
            if (!s.atBoundary())
                s.fail(`Unexpected '${s.peek()}'`);
            text = quoted.slice(1, -1);
            continue;
        }
        const word = s.match(IDENT);
        if (word !== null && s.peek() === '=') {
            s.i++;
            if (word === 'lead' && s.noteName() !== null) {
                if (lead || leadOff)
                    s.fail('lead is given twice', at, word.length);
                s.i = at + 'lead='.length;
                const lo = s.noteName();
                if (s.peek() !== '.' || s.text[s.i + 1] !== '.')
                    s.fail('lead=lo..hi: the range its voices keep to, two notes, lead=C3..C5');
                s.i += 2;
                const hi = s.noteName();
                if (hi === null)
                    s.fail('lead=lo..hi: the range its voices keep to, two notes, lead=C3..C5');
                if (hi - lo < 12)
                    s.fail(`${s.text.slice(at, s.i)}: the range spans at least an octave, so every tone has a place in it`, at, s.i - at);
                if (!s.atBoundary())
                    s.fail(`Unexpected '${s.peek()}'`);
                lead = { at, len: s.i - at, range: [lo, hi] };
                continue;
            }
            if (Object.hasOwn(WORD_CHOICES, word)) {
                const given = { off, ramp, hold, mirror, gaps, edge, tie, lead: lead || leadOff, each: each || eachOff }[word];
                if (given)
                    s.fail(`${word} is given twice`, at, word.length);
                const [no, yes] = WORD_CHOICES[word];
                const on = s.int(`${word}=1 (${yes}) or ${word}=0 (${no}), or free(1, 0..1, "${no} ${word}")`, NUMBER_PLACES.word, word);
                if (on !== 0 && on !== 1)
                    s.fail(`${word}=${on}: 1 ${yes}, 0 ${no}`, at, s.i - at);
                const where = { at, len: s.i - at };
                if (on === 1) {
                    if (word === 'off')
                        off = true;
                    else if (word === 'ramp')
                        ramp = where;
                    else if (word === 'hold')
                        hold = where;
                    else if (word === 'mirror')
                        mirror = where;
                    else if (word === 'gaps')
                        gaps = where;
                    else if (word === 'tie')
                        tie = { ...where, on: true };
                    else if (word === 'lead')
                        lead = where;
                    else if (word === 'each')
                        each = where;
                    else
                        edge = where;
                }
                else if (word === 'tie')
                    tie = { ...where, on: false };
                else if (word === 'lead')
                    leadOff = true;
                else if (word === 'each')
                    eachOff = true;
                continue;
            }
            const key = word in KEYS || word in PARAMS ? word : (PARAM_ALIASES[word] ?? null);
            if (key === null && ADSR_SLOTS.includes(word)) {
                if (adsr.has(word))
                    s.fail(`${word}= is given twice`, at, word.length);
                adsr.set(word, at);
                readParam(s, b, word);
                if (!s.atBoundary())
                    s.fail(`Unexpected '${s.peek()}'`);
                continue;
            }
            if (key === null && AXIS_NAMES.includes(word)) {
                if (axes.has(word))
                    s.fail(`${word}= is given twice`, at, word.length);
                const vat = s.i;
                const reachOnly = /^(-?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+))\s*(?:±|\+-)\s*([0-9]+(?:\.[0-9]+)?|\.[0-9]+)(?![0-9.])(?!\s*\*)/.exec(s.text.slice(s.i));
                if (reachOnly) {
                    axes.set(word, { value: reachOnly[1], at });
                    b.reach = { ...(b.reach ?? {}), [word]: parseFloat(reachOnly[2]) };
                    s.i += reachOnly[0].length;
                    if (!s.atBoundary())
                        s.fail(`Unexpected '${s.peek()}'`);
                    continue;
                }
                const breadth = /^(-?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+))\s*\.\.\s*(-?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+))(?![0-9.])(?!\s*\*)/.exec(s.text.slice(s.i));
                if (breadth) {
                    const [lo, hi] = [parseFloat(breadth[1]), parseFloat(breadth[2])];
                    const [alo, ahi] = AXES.find((a) => a.name === word).range;
                    if (!(lo <= hi))
                        s.fail(`${word}=${breadth[1]}..${breadth[2]}: a breadth's ends run low to high, ${word}=${breadth[2]}..${breadth[1]}`, vat, breadth[0].length);
                    if (lo < alo || hi > ahi)
                        s.fail(`${word}= is an area within the axis, ${alo} to ${ahi}: ${word}=${Math.max(alo, lo)}..${Math.min(ahi, hi)}`, vat, breadth[0].length);
                    const [centre, reach] = breadthOf(lo, hi);
                    axes.set(word, { value: String(centre), at });
                    b.reach = { ...(b.reach ?? {}), [word]: reach };
                    s.i += breadth[0].length;
                    if (!s.atBoundary())
                        s.fail(`Unexpected '${s.peek()}'`);
                    continue;
                }
                const ranged = /^(?:free\([^)]*\)|-?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+))\s*(?:\.\.|±|\+-)/.test(s.text.slice(s.i));
                if (s.text.startsWith('free(', s.i) && !ranged)
                    axes.set(word, { value: String(readAxisFree(s, word).value), at });
                else if (s.peek() === '&' || ranged) {
                    const frees = s.frees.length;
                    readParam(s, b, word);
                    const pc = b.paramCells[word];
                    if (!pc)
                        s.fail(`${word}=: a moving axis is a range within it and the cell that moves it, ${word}=0..1 * &walk`, vat, s.i - vat);
                    const [alo, ahi] = AXES.find((a) => a.name === word).range;
                    for (const f of s.frees.slice(frees))
                        if (f.param !== `${word} reach` && (f.lo < alo || f.hi > ahi))
                            s.fail(`${word}=: a window's end moves within the axis, ${alo} to ${ahi}: free(${f.value}, ${Math.max(alo, f.lo)}..${Math.min(ahi, f.hi)})`, vat, s.i - vat);
                    const reach = /±|\+-/.test(s.text.slice(vat, s.i));
                    let [lo, hi] = pc.range ?? [alo, ahi];
                    if (reach)
                        [lo, hi] = [Math.min(ahi, Math.max(alo, lo)), Math.min(ahi, Math.max(alo, hi))];
                    else if (!(lo >= alo && lo <= ahi && hi >= alo && hi <= ahi))
                        s.fail(`${word}= moves within the axis, ${alo} to ${ahi}: ${word}=${alo}..${ahi} * &walk`, vat, s.i - vat);
                    if (pc.range)
                        b.paramCells[word] = { ...pc, range: [lo, hi] };
                    axes.set(word, { value: String(lo), at });
                }
                else {
                    s.num(`a number after ${word}= (an axis of a style, 0 to 1), or a slider, ${word}=free(.3, 0..1)`, NUMBER_PLACES.axis, word);
                    axes.set(word, { value: s.text.slice(vat, s.i), at });
                }
                if (!s.atBoundary())
                    s.fail(`Unexpected '${s.peek()}'`);
                continue;
            }
            if (key === null) {
                if (word in RETIRED_KEYS)
                    s.fail(RETIRED_KEYS[word], at, word.length);
                const near = nearestAttribute(word);
                s.fail(`Unknown attribute ${word}=${near ? ` — did you mean ${near}=?` : ''} (a cell: ${Object.keys(CORE).join(' ')}; a sound or a physical cell: ${paramNames().join(' ')})`, at, word.length);
            }
            const slot = key === 'loop' ? 'step' : key;
            if (seen.has(slot)) {
                const first = seen.get(slot);
                s.fail(slot === 'step' && b.step.whole !== (word === 'loop')
                    ? 'step= and loop= say the same thing two ways — pick one'
                    : first !== word
                        ? `${word}= and ${first}= are one parameter, ${key}= — given twice`
                        : `${word}= is given twice`, at, word.length);
            }
            seen.set(slot, word);
            if (word === 'clip')
                s.warn("clip= is Strudel's name for legato= — write legato= (Normalise rewrites it)", at, word.length);
            const read = KEYS[key]?.read ??
                (key === 'swing' || key === 'legato'
                    ? readLevels
                    : key === 'bend'
                        ? readBend
                        : CELL_PARAMS.has(key)
                            ? readCellParam
                            : key.startsWith('compressor')
                                ? readCompressor
                                : readParam);
            read(s, b, key, at);
            if (!s.atBoundary())
                s.fail(`Unexpected '${s.peek()}'`);
            continue;
        }
        if (word === 'free' && s.peek() === '(' && b.map?.kind === 'style' && /^\(\s*[^,()]*,/.test(s.text.slice(s.i))) {
            const axis = AXIS_NAMES[tokens.length];
            if (axis === undefined)
                s.fail(`A style has ${AXIS_NAMES.length} axes (${AXIS_NAMES.join(' ')}): this value is one more`, at, word.length);
            s.i = at;
            const inner = s.within(String(readAxisFree(s, axis).value), at);
            pushStep(inner, tokens, parseToken(inner));
            continue;
        }
        if (word === 'free' && s.peek() === '(' && FREE_NUMBER.test(s.text.slice(s.i))) {
            if (generator)
                s.fail(freeBraid ? FREE_BRAID_WHOLE : 'A cell has one braid: a generator or a list of steps', at, word.length);
            s.i = at;
            pushStep(s, tokens, parseToken(s));
            continue;
        }
        if (word === 'free' && s.peek() === '(') {
            if (generator || tokens.length)
                s.fail(FREE_BRAID_WHOLE, at, word.length);
            s.i = at;
            generator = parseFreeBraid(s);
            freeBraid = true;
            freeEnd = s.i;
            freeSteps = s.text.slice(at + 'free('.length, s.i - 1).trim();
            continue;
        }
        if (word === 'sound' && s.peek() === '(') {
            if (generator || tokens.length || text !== null)
                s.fail(STRIP_WHOLE, at, word.length);
            s.i = at;
            strip.push(readSound(s, 'sound(…) in a braid'));
            if (!s.atBoundary())
                s.fail(`Unexpected '${s.peek()}'`);
            continue;
        }
        if (word === 'fill' && s.peek() === '(') {
            if (generator || tokens.length)
                s.fail('A cell has one braid: fill() is all of it', at, word.length);
            s.i++;
            const args = [];
            for (;;) {
                s.skipSpace();
                if (s.peek() === ')')
                    break;
                const from = s.i;
                while (s.i < s.text.length && !/[\s,)]/.test(s.text[s.i]))
                    s.i++;
                if (s.i === from)
                    s.fail("fill(…): a fragment's id, a fill's name and the clock it reads, by commas", from, 1);
                args.push(s.text.slice(from, s.i));
                s.skipSpace();
                if (s.peek() === ',')
                    s.i++;
            }
            s.i++;
            if (args.length > 3 || (args[2] !== undefined && !args[2].startsWith('&')))
                s.fail('fill(id, name, &clock): at most three, the clock a cell', at, s.i - at);
            fill = { fragment: args[0] ?? null, name: args[1] ?? null, clock: args[2]?.slice(1) ?? null };
            continue;
        }
        if (word !== null && isGenerator(word) && s.peek() === '(') {
            if (strip.length)
                s.fail(STRIP_WHOLE, at, word.length);
            if (generator || tokens.length || text !== null)
                s.fail(freeBraid ? FREE_BRAID_WHOLE : 'A cell has one braid: a generator or a list of steps', at, word.length);
            if (word === 'fifths') {
                const f = parseFifths(s, at);
                generator = f.braid;
                fifthsShift = f.shift;
            }
            else if (word === 'scale') {
                const sc = parseScale(s, at);
                generator = { kind: 'scan', steps: sc.steps, span: sc.span, ...(sc.mode ? { mode: sc.mode } : {}), ...(sc.even ? { even: sc.even } : {}) };
                scaleKey = sc.key;
            }
            else
                generator = parseGeneratorCall(s, word, at);
            continue;
        }
        if (word !== null && OPERATIONS.includes(word) && s.peek() === '(') {
            if (generator)
                s.fail(freeBraid ? FREE_BRAID_WHOLE : 'A cell has one braid: a generator or a list of steps');
            s.i = at;
            pushStep(s, tokens, parseToken(s));
            continue;
        }
        if (word === 'off' && s.atBoundary()) {
            if (off)
                s.fail('off is given twice', at, word.length);
            off = true;
            continue;
        }
        if (word === 'ramp' && s.atBoundary()) {
            if (ramp)
                s.fail('ramp is given twice', at, word.length);
            ramp = { at, len: word.length };
            continue;
        }
        if (word === 'hold' && s.atBoundary()) {
            if (hold)
                s.fail('hold is given twice', at, word.length);
            hold = { at, len: word.length };
            continue;
        }
        if (word === 'wrap' && s.atBoundary()) {
            s.fail('wrap is gone: a ramp comes round now (#1030); write ramp alone, or ramp edge to hold its last value', at, word.length);
            continue;
        }
        if (word === 'mirror' && s.atBoundary()) {
            if (mirror)
                s.fail('mirror is given twice', at, word.length);
            mirror = { at, len: word.length };
            continue;
        }
        if (word === 'gaps' && s.atBoundary()) {
            if (gaps)
                s.fail('gaps is given twice', at, word.length);
            gaps = { at, len: word.length };
            continue;
        }
        if (word === 'tie' && s.atBoundary()) {
            if (tie)
                s.fail('tie is given twice', at, word.length);
            tie = { at, len: word.length, on: true };
            continue;
        }
        if (word === 'lead' && s.atBoundary()) {
            if (lead || leadOff)
                s.fail('lead is given twice', at, word.length);
            lead = { at, len: word.length };
            continue;
        }
        if (word === 'each' && s.atBoundary()) {
            if (each || eachOff)
                s.fail('each is given twice', at, word.length);
            each = { at, len: word.length };
            continue;
        }
        if (word === 'edge' && s.atBoundary()) {
            if (edge)
                s.fail('edge is given twice', at, word.length);
            edge = { at, len: word.length };
            continue;
        }
        if (word !== null && (/^[A-G](?:b?-?[0-9]*)$/.test(word) || word === '_' || Object.hasOwn(MODE_WORDS, word)))
            s.i = at;
        else if (word !== null)
            s.fail(`Unexpected '${word}'`, at, word.length);
        if (generator && freeBraid && s.peek() === ')')
            s.fail(`A ')' with nothing to close: free(${freeSteps}) ends at its first ')'`, at, 1);
        if (generator && at === freeEnd && /[@!*/?:]/.test(s.peek())) {
            const mod = /^\S+/.exec(s.text.slice(at))[0];
            s.fail(`free(${freeSteps})${mod}: a modifier goes on its steps, inside the parentheses: free([${freeSteps}]${mod})`, at, mod.length);
        }
        if (generator)
            s.fail(freeBraid ? FREE_BRAID_WHOLE : 'A cell has one braid: a generator or a list of steps', at, 1);
        if (text !== null)
            s.fail('A text cell is one text alone, &meter "3/4": a cell has one braid', at, 1);
        if (strip.length)
            s.fail(STRIP_WHOLE, at, 1);
        pushStep(s, tokens, parseToken(s));
    }
    if (sum && (axes.size || tokens.length || generator || text !== null))
        s.fail('A style is its axes or a sum, not both: what moves an axis is a term, [&pop + &(map=style harm=.05)]', 0, s.text.trimEnd().length);
    if (axes.size) {
        const [first, { at }] = [...axes][0];
        if (b.map?.kind !== 'style')
            s.fail(`${first}= is an axis of a style: it goes on a map=style cell (&funk map=style sync=.3 harm=.45 bite=.55 mood=.5)`, at, first.length);
        if (generator || tokens.length)
            s.fail('A style writes its axes by name (sync=.3) or in order (.3 .45 .55 .5), not both', at, first.length);
        const missing = AXIS_NAMES.filter((n) => !axes.has(n));
        if (missing.length)
            s.fail(`A style names every axis: ${missing.map((n) => `${n}=`).join(' ')} ${missing.length === 1 ? 'is' : 'are'} missing (its axes: ${AXIS_NAMES.join(' ')})`, at, first.length);
        for (const name of AXIS_NAMES) {
            const { value, at: where } = axes.get(name);
            const inner = s.within(value, where + name.length + 1);
            pushStep(inner, tokens, parseToken(inner));
        }
    }
    if (adsr.size) {
        const [first, at] = [...adsr][0];
        if (b.map?.kind !== 'adsr')
            s.fail(RETIRED_KEYS[first] ?? `${first}= is a slot of an envelope: it goes on a map=adsr cell`, at, first.length);
        if (generator || tokens.length)
            s.fail('An envelope writes its slots by name (attack=.01) or in order (.01 .3 .5 .4), not both', at, first.length);
        const missing = ADSR_SLOTS.filter((n) => !adsr.has(n));
        if (missing.length)
            s.fail(`An envelope names every slot: ${missing.map((n) => `${n}=`).join(' ')} ${missing.length === 1 ? 'is' : 'are'} missing (its slots: ${ADSR_SLOTS.join(' ')})`, at, first.length);
        for (const name of ADSR_SLOTS) {
            const where = adsr.get(name);
            const moving = b.paramCells[name];
            const value = moving ? String(moving.range?.[0] ?? 0) : b.paramClocks[name] ? 0 : b.params[name];
            if (typeof value !== 'number' && typeof value !== 'string')
                s.fail(`${name}= takes a number, a range scaled by cells, or a cell`, where, name.length);
            delete b.params[name];
            const inner = s.within(String(value), where + name.length + 1);
            pushStep(inner, tokens, parseToken(inner));
        }
    }
    let braid = generator ?? (tokens.length ? { kind: 'list', tokens } : { kind: 'blank' });
    if (b.params.oneshot !== undefined) {
        const at = b.paramSpans.oneshot;
        const v = b.params.oneshot;
        if (v !== 0 && v !== 1)
            s.fail('oneshot= is 1 (each note played through) or 0 (as its step, the default)', at ? at.col - 1 : 0, 7);
        if (oneshot)
            s.fail('oneshot is given twice: write oneshot=1 alone', at ? at.col - 1 : 0, 7);
        oneshot = v === 1;
        delete b.params.oneshot;
        delete b.paramSpans.oneshot;
    }
    let drumNote;
    if (b.params.note !== undefined) {
        const at = b.paramSpans.note;
        const v = b.params.note;
        if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > 127)
            s.fail('note= is a MIDI note, a whole number from 0 to 127 (36 a kick, 38 a snare)', at ? at.col - 1 : 0, 4);
        drumNote = v;
        delete b.params.note;
        delete b.paramSpans.note;
    }
    for (const [key, top, what] of [
        ['program', 127, 'program= is a MIDI program, a whole number from 0 to 127'],
        ['bank', 16383, 'bank= is a MIDI bank, a whole number from 0 to 16383 (sent as controllers 0 and 32)'],
    ]) {
        const v = b.params[key];
        if (v === undefined)
            continue;
        const at = b.paramSpans[key];
        if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > top)
            s.fail(what, at ? at.col - 1 : 0, key.length);
    }
    for (const key of Object.keys(b.params).filter((k) => /^cc\d+$/.test(k))) {
        const v = b.params[key];
        const at = b.paramSpans[key];
        if (typeof v !== 'number' || v < 0 || v > 1)
            s.fail(`${key}= is a controller's share, from 0 to 1 (sent as 0 to 127): ${key}=.5, or moved, ${key}=&sweep`, at ? at.col - 1 : 0, key.length);
    }
    for (const [key, pc] of Object.entries(b.paramCells))
        if (/^cc\d+$/.test(key) && pc.range && (Math.min(...pc.range) < 0 || Math.max(...pc.range) > 1)) {
            const at = b.paramSpans[key];
            s.fail(`${key}= moves within a share, 0 to 1: ${key}=0..1 * &sweep`, at ? at.col - 1 : 0, key.length);
        }
    if (oneshot && (b.paramCells.glide || (typeof b.params.glide === 'number' && b.params.glide > 0))) {
        const at = b.paramSpans.glide;
        s.fail('oneshot or glide=: a voice plays each note through, or ties them as one', at ? at.col - 1 : 0, 5);
    }
    if (fifthsShift !== null && fifthsShift !== 0) {
        if (b.shift !== null)
            s.fail('fifths(n) turns it already: write fifths() and shift=, or fifths(n) alone');
        b.shift = fifthsShift;
    }
    if (scaleKey) {
        if (b.over)
            s.fail('scale(…) reads through a key of its own: drop over=, or write the key as a cell (&mode over=&key scan(…))', b.over.span.col - 1, b.over.span.len);
        b.over = scaleKey;
    }
    if (hold && (ramp || b.map?.kind === 'lin'))
        s.fail('hold or ramp, not both: a line reads its values one way', hold.at, hold.len);
    if (ramp) {
        const span = { ...s.place(ramp.at), len: ramp.len };
        if (b.map?.kind === 'lin')
            s.fail('ramp and map=lin say one thing: write ramp', ramp.at, ramp.len);
        else if (b.map && b.map.kind !== 'amp')
            s.fail(`ramp ramps a level as written: with map=${b.map.kind === 'table' ? '&' + b.map.table.name : b.map.kind} it isn't read yet — write ramp alone`, ramp.at, ramp.len);
        b.map = { kind: 'lin', span };
    }
    else if (b.map?.kind === 'lin' && !hold)
        s.warn('map=lin is ramp now (#782): write ramp (Migrate rewrites it)', b.mapAt ?? 0, 'map=lin'.length);
    if (mirror) {
        if (braid.kind !== 'list')
            s.fail('mirror reflects a list of steps: this braid is a generator or empty', mirror.at, mirror.len);
        else if (ramp && edge)
            s.fail('mirror ramps back to where it began, so it has no edge: write mirror alone', mirror.at, mirror.len);
        else {
            const ts = braid.tokens;
            const back = ramp ? ts.slice(1, -1).reverse() : [...ts].reverse();
            braid = { ...braid, tokens: [...ts, ...back] };
        }
    }
    if (gaps && !b.over)
        s.fail('gaps rests where the harmony it reads rests: it needs over=&harmony', gaps.at, gaps.len);
    if (each && !b.on)
        s.fail('each builds a chord on every note the line on= reads holds: it needs on=, like over=&key on=&in each', each.at, each.len);
    if (b.on && !b.over)
        s.fail(`on=&${b.on.name} counts the degrees of the table a line reads from the note it holds: it needs over=, like over=&key on=&${b.on.name}`, b.on.span.col - 1, b.on.span.len);
    if (b.snap && !b.over)
        s.fail('snap= moves what a mix plays onto the table it reads: it needs over=, like &locked over=&key snap=0 [&in * &lead]', b.snap.at, b.snap.len);
    else if (b.snap && !(braid.kind === 'list' && braid.tokens.length === 1 && braid.tokens[0].atom.kind === 'mix'))
        s.fail('snap= moves what a mix plays onto its table: its braid is one mix, like &locked over=&key snap=0 [&in * &lead]', b.snap.at, b.snap.len);
    if (braid.kind === 'list' && braid.figure && !b.over)
        s.fail(`${braid.figure.kind}(${braid.figure.laps}) plays over the chord in force: it needs over=&harmony`, braid.tokens[0].span.col - 1, braid.tokens[0].span.len);
    if (b.helix !== null && edge)
        s.fail('edge holds the last value, and helix= climbs on from it: a line has one end, write one', edge.at, edge.len);
    if (b.read && braid.kind !== 'blank')
        s.fail('read= is a read head’s, which has no braid: a gate plays its notes with play= (&out play=&tune &lead)', b.read.at, b.read.len);
    if (!b.read && typeof b.params.play === 'string' && braid.kind === 'blank') {
        s.warn(`play= on a read head is read= now (#782): read=&${b.params.play} (Migrate rewrites it); play= is a gate's alone`, b.playAt ?? 0, 'play='.length);
    }
    if (b.playMove && braid.kind === 'blank')
        s.warn(`${b.playMove.as} after play=: [>>n], ^ and ^$ move what a gate plays (one with a braid: &out play=${b.playMove.as} &lead); a read head reads the tape itself, so the move is ignored`, b.playMove.at, b.playMove.len);
    const playMove = b.playMove && braid.kind !== 'blank'
        ? {
            ...(b.playMove.shift ? { shift: b.playMove.shift } : {}),
            ...(b.playMove.transpose ? { transpose: b.playMove.transpose } : {}),
            ...(b.playMove.degree ? { degree: b.playMove.degree } : {}),
        }
        : null;
    const { over, base, shift, step, map, stride, env, pitch, show, label, tags, about, style, laps, chance, seed, size, swing, bend, swingMoves, legato, params, paramSpans, paramCells, paramClocks, } = b;
    return {
        name: head.name,
        span: head.span,
        over,
        ...(base ? { base } : {}),
        ...(b.reach ? { reach: b.reach } : {}),
        ...(sum ? { sum } : {}),
        shift,
        off,
        ...(edge ? { edge: true } : {}),
        ...(gaps ? { gaps: true } : {}),
        ...(b.on ? { on: b.on } : {}),
        ...(b.snap ? { snap: b.snap.n, ...(b.snap.from ? { snapFrom: b.snap.from } : {}) } : {}),
        ...(tie ? { tie: tie.on } : {}),
        ...(lead ? { lead: lead.range ? { range: lead.range } : {} } : {}),
        ...(each ? { each: true } : {}),
        ...(hold ? { hold: true } : {}),
        ...(mirror ? { mirror: true } : {}),
        ...(oneshot ? { oneshot } : {}),
        ...(drumNote !== undefined ? { drumNote } : {}),
        step,
        map,
        stride,
        bound: null,
        env,
        pitch,
        show,
        label,
        tags,
        about: about ?? undefined,
        ...(style ? { style } : {}),
        ...(b.helix !== null ? { helix: b.helix } : {}),
        laps,
        chance,
        ...(b.chanceFrom ? { chanceFrom: b.chanceFrom } : {}),
        seed,
        size,
        ...(swing ? { swing } : {}),
        ...(bend ? { bend } : {}),
        ...(swingMoves ? { swingMoves } : {}),
        ...(legato ? { legato } : {}),
        params,
        paramSpans,
        paramCells,
        paramClocks,
        ...(playMove ? { playMove } : {}),
        ...(b.read ? { readHead: true } : {}),
        braid,
        ...(fill ? { fill } : {}),
        ...(text !== null ? { text } : {}),
        ...(strip.length ? { strip } : {}),
        frees: [...s.frees],
    };
}
export function parseCell(s) {
    s.skipSpace();
    if (s.text.startsWith('&(', s.i))
        s.fail('An unnamed cell &( … ) goes where a cell is used; a line declares a named one: &name …');
    const head = s.cellRef('a cell name like &theme', 'names the line');
    if (head.digit)
        s.fail(`&${head.name}.${head.digit} is a digit of &${head.name}, read where it is used; a line names a cell: &name …`, head.span.col - 1, head.span.len);
    if (head.pick || head.shift)
        s.fail('Brackets go where a cell is used (&x[0], &x[<<]), not where it is named — use shift= here', head.span.col - 1, head.span.len);
    if (s.peek() === '(')
        s.fail(`&name(…) is gone — write over=&…`);
    return parseBody(s, head);
}
