import { CORE, PARAMS } from "../attributes.js";
import { DOUGH_SOURCES } from "../dough-params.js";
import { GENERATORS } from "../parser/generators.js";
import { MAP_KINDS } from "../parser/values.js";
import { RATE_UNITS } from "../parser/units.js";
import { BODIES } from "../program.js";
import { controlsOf } from "../addresses.js";
import { compileSource } from "../compile.js";
import { parse } from "../parser/index.js";
import { signatureOf } from "../use.js";
export const BYTECODE_VERSION = 2;
const LINE_WORDS = [
    'ramp',
    'edge',
    'mirror',
    'hold',
    'gaps',
    'inverse',
    'degree',
    'from',
    'fill',
    'free',
    'pulse',
    'beat',
    'cycle',
    'scale',
    'sound',
    'input',
    'major',
    'minor',
    'ionian',
    'dorian',
    'phrygian',
    'lydian',
    'mixolydian',
    'aeolian',
    'locrian',
    'harmonic',
    'melodic',
    'pentatonic',
    'minorpentatonic',
    'blues',
    'wholetone',
    'resume',
    'restart',
    'none',
    'unit',
    'style',
    'facet',
    'sync',
    'harm',
    'bite',
    'mood',
    'role',
    'part',
    'kick',
    'backbeat',
    'ghost',
    'hat',
    'pedal',
    'euclid',
    'ostinato',
    'clave',
    'bass',
    'pad',
    'stab',
    'lead',
    'drums',
    'ladder',
    '12db',
    '24db',
    'invert',
    'drop',
    'spread',
    'tie',
    'each',
];
export const DICTIONARY = [
    ...new Set([
        ...Object.keys(CORE),
        ...Object.keys(PARAMS),
        ...Object.keys(GENERATORS),
        ...Object.keys(MAP_KINDS),
        ...Object.keys(DOUGH_SOURCES),
        ...Object.keys(BODIES),
        ...Object.keys(RATE_UNITS),
        ...LINE_WORDS,
    ]),
];
export function dictionaryHash(words = DICTIONARY) {
    let h = 0x811c9dc5;
    for (const w of words) {
        for (let i = 0; i < w.length; i++)
            h = Math.imul(h ^ w.charCodeAt(i), 0x01000193) >>> 0;
        h = Math.imul(h ^ 0, 0x01000193) >>> 0;
    }
    return h >>> 0;
}
const MARKS = [
    ['^$', 'SHIFT_GRID'],
    ['..', 'RANGE'],
    ['<<', 'ROT_LEFT'],
    ['>>', 'ROT_RIGHT'],
    ['[', 'OPEN'],
    [']', 'CLOSE'],
    ['(', 'CALL_OPEN'],
    [')', 'CALL_CLOSE'],
    [',', 'AND'],
    ['*', 'MUL'],
    ['+', 'ADD'],
    ['-', 'NEG'],
    ['/', 'SLOW'],
    ['@', 'DILATE'],
    ['!', 'COUNT'],
    ['^', 'SHIFT'],
    ['$', 'ABS'],
    ['?', 'MAYBE'],
    ['|', 'CHOOSE'],
    ['<', 'ALT_OPEN'],
    ['>', 'ALT_CLOSE'],
    [':', 'AT'],
    ['%', 'ROUND'],
    ['~', 'REST'],
    ['_', 'HOLD'],
    ['=', 'IS'],
    ['.', 'DIGIT'],
    ['±', 'REACH'],
    ['#', 'SHARP'],
];
export const OP = {
    SPACES: 0,
    LINE: 1,
    ...Object.fromEntries(MARKS.map(([, name], i) => [name, 2 + i])),
    CHAR: 31,
    NAME: 32,
    WORD: 33,
    KEY: 34,
    POOL_WORD: 35,
    INT: 36,
    NUMBER: 37,
    TEXT: 38,
    DOUBLE: 39,
    DECIMAL: 40,
    SMALL_INT: 45,
    SHORT_NAME: 61,
    SHORT_WORD: 85,
    RESERVED: 127,
};
const SMALL_INTS = 16;
const SHORT_NAMES = 24;
const DECIMALS = 5;
export const SHORT_WORDS = [
    'step=',
    'map=',
    'adsr',
    's=',
    'env=',
    'loop=',
    'from',
    'over=',
    'pulse',
    'style=',
    'tags=',
    'bite=',
    'style',
    'note=',
    'sync=',
    'harm=',
    'sine',
    'lpf=',
    'hpf=',
    'white',
    'meter',
    'seed=',
    'sample',
    'postgain=',
    'free',
    'ramp',
    'mood=',
    'saw',
    'pitch=',
    'tri',
    'unit=',
    'bpm',
    'room=',
    'lpq=',
    'amp',
    'even',
    'gain=',
    'scale',
    'square',
    'pan=',
    'distort=',
    'range=',
];
const SPACED = 0x80;
export const FORMS = {
    [OP.SPACES]: 'spaces',
    [OP.LINE]: 'a line end',
    ...Object.fromEntries(MARKS.map(([mark, name]) => [OP[name], `\`${mark}\` (${name.toLowerCase().replace('_', ' ')})`])),
    [OP.NAME]: 'a cell’s name',
    [OP.WORD]: 'a word of the dictionary',
    [OP.KEY]: 'an attribute, its word and `=`',
    [OP.POOL_WORD]: 'a word of the piece',
    [OP.INT]: 'a whole number',
    [OP.NUMBER]: 'a number as spelled',
    [OP.TEXT]: 'a text in quotes',
    [OP.DOUBLE]: 'a number as a double',
    ...Object.fromEntries(Array.from({ length: DECIMALS }, (_, k) => [OP.DECIMAL + k, `a number with ${k + 1} fractional digit${k ? 's' : ''}`])),
    [OP.CHAR]: 'a character no form names',
    ...Object.fromEntries(Array.from({ length: SMALL_INTS }, (_, k) => [OP.SMALL_INT + k, `the whole number ${k}`])),
    ...Object.fromEntries(Array.from({ length: SHORT_NAMES }, (_, k) => [OP.SHORT_NAME + k, `the name ${k}`])),
    ...Object.fromEntries(SHORT_WORDS.map((w, k) => [OP.SHORT_WORD + k, `\`${w}\``])),
};
const PROFILE_WORDS = [
    [
        4,
        /^(?:body|ring|hard|board|couple|coupling|excite|write|read|length|erase|tone|hiss|print|printgap|dropout|at|wander|wanderhz|motor|mass|friction|wind|belt|damping|slip|sound|input|begin|end|root)$/,
    ],
    [3, /^(?:ramp|edge|mirror|lin|bend|swing|helix|wow|varispeed)$/],
    [2, /^(?:free|chance|shift|stride|cycle|white|pink|brown|pick|degree|inverse|invert|drop|spread|licence|accents|up|down|updown|played|figure|gaps|on|tie|lead|each|snap)$/],
    [1, /^(?:step|over|meter|scale|even|scan|euclid|pulse|beat|laps|hold)$/],
];
const PROFILE_MARKS = { SHIFT: 2, SHIFT_GRID: 2, ROT_LEFT: 2, ROT_RIGHT: 2, MAYBE: 2, CHOOSE: 2, ALT_OPEN: 1, DILATE: 1, SLOW: 1, COUNT: 1 };
const VOICE_KEY = 's';
const CONTROL_KINDS = ['number', 'choice', 'note', 'braid', 'text'];
const PARAMETER_KINDS = ['meter', 'level', 'notes', 'harmony', 'value'];
const LETTERS = 'C D E F G A B'.split(' ');
const SEMIS = [0, 2, 4, 5, 7, 9, 11];
function midiOf(note) {
    const m = /^([A-G])(#|b)?(-?[0-9])$/.exec(note);
    if (!m)
        return null;
    return 12 * (+m[3] + 1) + SEMIS[LETTERS.indexOf(m[1])] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}
function tokens(text) {
    const out = [];
    let i = 0;
    const words = new Map(DICTIONARY.map((w, k) => [w, k]));
    while (i < text.length) {
        const c = text[i];
        const rest = text.slice(i);
        let m;
        if (c === '\n') {
            out.push({ op: OP.LINE });
            i++;
        }
        else if (c === ' ') {
            let n = 1;
            while (text[i + n] === ' ')
                n++;
            const last = out[out.length - 1];
            if (n === 1 && last && !last.spaced)
                last.spaced = true;
            else
                out.push({ op: OP.SPACES, arg: n });
            i += n;
        }
        else if ((m = /^&([A-Za-z_][A-Za-z0-9_]*)/.exec(rest))) {
            out.push({ op: OP.NAME, arg: m[1] });
            i += m[0].length;
        }
        else if ((m = /^"([^"]*)"/.exec(rest))) {
            out.push({ op: OP.TEXT, arg: m[1] });
            i += m[0].length;
        }
        else if ((m = /^(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)(?:e-?[0-9]+)?(?![A-Za-z_])/.exec(rest))) {
            const s = m[0];
            const d = /^([1-9][0-9]*)?\.([0-9]+)$/.exec(s);
            if (/^(?:0|[1-9][0-9]{0,14})$/.test(s))
                out.push({ op: OP.INT, arg: +s });
            else if (d && d[2].length <= DECIMALS && s.length <= 16)
                out.push({ op: OP.DECIMAL + d[2].length - 1, arg: +((d[1] ?? '') + d[2]) });
            else if (String(+s) === s)
                out.push({ op: OP.DOUBLE, arg: +s });
            else
                out.push({ op: OP.NUMBER, arg: s });
            i += s.length;
        }
        else if ((m = /^[A-Za-z_0-9][A-Za-z0-9_]*/.exec(rest))) {
            const w = m[0];
            const key = text[i + w.length] === '=' && words.has(w);
            out.push(words.has(w) ? { op: key ? OP.KEY : OP.WORD, arg: words.get(w) } : { op: OP.POOL_WORD, arg: w });
            i += w.length + (key ? 1 : 0);
        }
        else {
            const mark = MARKS.find(([s]) => rest.startsWith(s));
            if (mark) {
                out.push({ op: OP[mark[1]] });
                i += mark[0].length;
            }
            else {
                out.push({ op: OP.CHAR, arg: c.codePointAt(0) });
                i += c.length;
            }
        }
    }
    return out;
}
function instrumentsOf(text) {
    const instruments = [];
    for (const line of text.split('\n')) {
        const name = /^&([A-Za-z_][A-Za-z0-9_]*)\s/.exec(line)?.[1];
        if (!name)
            continue;
        const range = /\brange=([A-G][#b]?-?[0-9])\.\.([A-G][#b]?-?[0-9])/.exec(line);
        const oneshot = /\boneshot=(-?[0-9]*\.?[0-9]+)/.exec(line);
        const lo = range ? midiOf(range[1]) : null;
        const hi = range ? midiOf(range[2]) : null;
        if ((lo !== null && hi !== null) || oneshot)
            instruments.push({ name, ...(lo !== null && hi !== null ? { range: [lo, hi] } : {}), ...(oneshot ? { oneshot: +oneshot[1] } : {}) });
    }
    return instruments;
}
function kindOf(d) {
    if (!d)
        return 'value';
    const b = d.braid;
    if (b.kind === 'list' && b.perBeat !== undefined)
        return 'meter';
    if (d.map?.kind === 'amp')
        return 'level';
    if (b.kind === 'list' && b.tokens.length === 1 && b.tokens[0].atom.kind === 'mix')
        return 'notes';
    if (!d.step && b.kind === 'list' && b.tokens.length === 1 && b.tokens[0].atom.kind === 'note')
        return 'value';
    return 'harmony';
}
function parametersOf(text) {
    const sig = signatureOf(text);
    if (!sig)
        return [];
    const decls = new Map(parse(text).cells.map((d) => [d.name, d]));
    const bare = (n) => n.replace(/^&/, '');
    return [...sig.optional, ...(sig.main ? [sig.main] : [])].map(bare).map((name) => ({ name, kind: kindOf(decls.get(name)) }));
}
function controlsIn(text) {
    let result;
    try {
        result = compileSource(text);
    }
    catch {
        return [];
    }
    return controlsOf(result, text).map((c) => {
        const f = c.spec;
        const kind = f.key === 'braid' ? 'braid' : f.key === 'text' ? 'text' : f.byName ? 'note' : c.choices ? 'choice' : 'number';
        return {
            address: c.address,
            kind,
            value: c.value,
            lo: c.lo,
            hi: c.hi,
            unit: c.unit,
            played: c.played,
            whole: !!f.whole,
            log: c.scale === 'log',
            ...(c.choices ? { choices: c.choices } : {}),
            ...(f.braid !== undefined ? { braid: f.braid } : {}),
            ...(f.text !== undefined ? { text: f.text } : {}),
        };
    });
}
function profileOf(ts) {
    return profileWhy(ts).profile;
}
function profileWhy(ts) {
    let p = 0;
    let why;
    const marks = Object.fromEntries(Object.entries(OP).map(([k, v]) => [v, k]));
    const word = (t) => (t && (t.op === OP.WORD || t.op === OP.KEY) ? DICTIONARY[t.arg] : undefined);
    let signature = false;
    ts.forEach((t, i) => {
        if (t.op === OP.LINE)
            signature = false;
        if (word(t) === 'from' && t.op === OP.WORD && (ts[i + 1]?.op === OP.CALL_OPEN || (ts[i + 1]?.op === OP.KEY && word(ts[i + 1]) === 'style')))
            signature = true;
        if (signature)
            return;
        if (t.op === OP.WORD || t.op === OP.KEY) {
            const w = DICTIONARY[t.arg];
            const before = ts[i - 1];
            if (t.op === OP.WORD && before?.op === OP.KEY && DICTIONARY[before.arg] === VOICE_KEY)
                return;
            for (const [level, re] of PROFILE_WORDS)
                if (level > p && re.test(w)) {
                    p = level;
                    why = w;
                }
        }
        else {
            const level = PROFILE_MARKS[marks[t.op]] ?? 0;
            if (level > p) {
                p = level;
                why = marks[t.op].toLowerCase();
            }
        }
    });
    return { profile: p, ...(why ? { why } : {}) };
}
export function profileNeeds(core) {
    return profileWhy(tokens(core));
}
class Writer {
    bytes = [];
    byte(b) {
        this.bytes.push(b & 0xff);
    }
    varint(n) {
        let v = n;
        while (v >= 0x80) {
            this.byte((v & 0x7f) | 0x80);
            v = Math.floor(v / 0x80);
        }
        this.byte(v);
    }
    zigzag(n) {
        this.varint(n < 0 ? -2 * n - 1 : 2 * n);
    }
    text(s) {
        const b = new TextEncoder().encode(s);
        this.varint(b.length);
        for (const x of b)
            this.byte(x);
    }
    number(x) {
        const m = /^(-?)([0-9]*)\.?([0-9]*)$/.exec(String(x));
        const k = m ? m[3].length : 0;
        const mantissa = m ? +(m[1] + m[2] + m[3]) : NaN;
        if (m && k < 255 && Number.isSafeInteger(mantissa)) {
            this.byte(k);
            this.zigzag(mantissa);
            return;
        }
        this.byte(255);
        this.double(x);
    }
    double(x) {
        const v = new DataView(new ArrayBuffer(8));
        v.setFloat64(0, x, true);
        for (let i = 0; i < 8; i++)
            this.byte(v.getUint8(i));
    }
}
class Reader {
    bytes;
    i = 0;
    constructor(bytes) {
        this.bytes = bytes;
    }
    byte() {
        if (this.i >= this.bytes.length)
            throw new Error('bytecode: it ends before its body does');
        return this.bytes[this.i++];
    }
    varint() {
        let n = 0;
        let scale = 1;
        for (;;) {
            const b = this.byte();
            n += (b & 0x7f) * scale;
            if (b < 0x80)
                return n;
            scale *= 0x80;
        }
    }
    zigzag() {
        const v = this.varint();
        return v % 2 ? -(v + 1) / 2 : v / 2;
    }
    text() {
        const n = this.varint();
        const s = new TextDecoder().decode(this.bytes.subarray(this.i, this.i + n));
        this.i += n;
        return s;
    }
    number() {
        const k = this.byte();
        if (k !== 255)
            return this.zigzag() / 10 ** k;
        return this.double();
    }
    double() {
        const v = new DataView(this.bytes.buffer, this.bytes.byteOffset + this.i, 8);
        this.i += 8;
        return v.getFloat64(0, true);
    }
}
const MAGIC = [0x43, 0x45, 0x4c, 0x42];
function pool(ts, op) {
    return [...new Set(ts.filter((t) => t.op === op).map((t) => t.arg))];
}
export function encode(core, options = {}) {
    const ts = tokens(core);
    const names = pool(ts, OP.NAME);
    const words = pool(ts, OP.POOL_WORD);
    const numbers = pool(ts, OP.NUMBER);
    const texts = pool(ts, OP.TEXT);
    const instruments = instrumentsOf(core);
    const parameters = parametersOf(core);
    const controls = controlsIn(core);
    const w = new Writer();
    for (const b of MAGIC)
        w.byte(b);
    w.byte(BYTECODE_VERSION);
    w.varint(dictionaryHash());
    w.byte(profileOf(ts));
    w.text(options.cells ?? '');
    for (const p of [names, words, numbers, texts]) {
        w.varint(p.length);
        for (const s of p)
            w.text(s);
    }
    const index = (p) => new Map(p.map((s, k) => [s, k]));
    const at = { [OP.NAME]: index(names), [OP.POOL_WORD]: index(words), [OP.NUMBER]: index(numbers), [OP.TEXT]: index(texts) };
    w.varint(instruments.length);
    for (const e of instruments) {
        w.varint(at[OP.NAME].get(e.name) ?? 0);
        w.byte((e.range ? 1 : 0) | (e.oneshot !== undefined ? 2 : 0));
        if (e.range) {
            w.zigzag(e.range[0]);
            w.zigzag(e.range[1]);
        }
        if (e.oneshot !== undefined)
            w.number(e.oneshot);
    }
    w.varint(parameters.length);
    for (const p of parameters) {
        w.varint(at[OP.NAME].get(p.name) ?? 0);
        w.byte(PARAMETER_KINDS.indexOf(p.kind));
    }
    w.varint(controls.length);
    for (const c of controls) {
        w.text(c.address);
        w.byte(CONTROL_KINDS.indexOf(c.kind));
        w.byte((c.played ? 1 : 0) | (c.whole ? 2 : 0) | (c.log ? 4 : 0));
        w.number(c.value);
        w.number(c.lo);
        w.number(c.hi);
        w.text(c.unit);
        if (c.kind === 'choice' || c.kind === 'note') {
            w.varint(c.choices?.length ?? 0);
            for (const name of c.choices ?? [])
                w.text(name);
        }
        else if (c.kind === 'braid')
            w.text(c.braid ?? '');
        else if (c.kind === 'text')
            w.text(c.text ?? '');
    }
    const shortWords = new Map(SHORT_WORDS.map((s, k) => [s, k]));
    for (const t of ts) {
        const flag = t.spaced ? SPACED : 0;
        const k = t.op === OP.NAME ? at[OP.NAME].get(t.arg) : -1;
        const short = t.op === OP.WORD || t.op === OP.KEY ? shortWords.get(DICTIONARY[t.arg] + (t.op === OP.KEY ? '=' : '')) : undefined;
        if (short !== undefined)
            w.byte((OP.SHORT_WORD + short) | flag);
        else if (t.op === OP.DOUBLE) {
            w.byte(t.op | flag);
            w.double(t.arg);
        }
        else if (t.op >= OP.DECIMAL && t.op < OP.DECIMAL + DECIMALS) {
            w.byte(t.op | flag);
            w.varint(t.arg);
        }
        else if (t.op === OP.INT && t.arg < SMALL_INTS)
            w.byte((OP.SMALL_INT + t.arg) | flag);
        else if (t.op === OP.NAME && k < SHORT_NAMES)
            w.byte((OP.SHORT_NAME + k) | flag);
        else {
            w.byte(t.op | flag);
            if (t.op === OP.NAME)
                w.varint(k);
            else if (t.op === OP.SPACES || t.op === OP.WORD || t.op === OP.KEY || t.op === OP.INT || t.op === OP.CHAR)
                w.varint(t.arg);
            else if (t.arg !== undefined)
                w.varint(at[t.op].get(t.arg));
        }
    }
    return new Uint8Array(w.bytes);
}
export function header(bytes) {
    return read(bytes).header;
}
function read(bytes) {
    const r = new Reader(bytes);
    for (const b of MAGIC)
        if (r.byte() !== b)
            throw new Error('bytecode: no CELB at its start');
    const version = r.byte();
    if (version !== BYTECODE_VERSION)
        throw new Error(`bytecode: version ${version}, this reader reads ${BYTECODE_VERSION}`);
    const dictionary = r.varint();
    if (dictionary !== dictionaryHash())
        throw new Error(`bytecode: its dictionary (${dictionary.toString(16)}) is another cells version's than this reader's (${dictionaryHash().toString(16)})`);
    const profile = r.byte();
    const cells = r.text();
    const pools = [];
    for (let p = 0; p < 4; p++) {
        const n = r.varint();
        const out = [];
        for (let k = 0; k < n; k++)
            out.push(r.text());
        pools.push(out);
    }
    const instruments = [];
    for (let k = r.varint(); k > 0; k--) {
        const name = pools[0][r.varint()] ?? '';
        const flags = r.byte();
        const range = flags & 1 ? [r.zigzag(), r.zigzag()] : undefined;
        const oneshot = flags & 2 ? r.number() : undefined;
        instruments.push({ name, ...(range ? { range } : {}), ...(oneshot !== undefined ? { oneshot } : {}) });
    }
    const parameters = [];
    for (let k = r.varint(); k > 0; k--) {
        const name = pools[0][r.varint()] ?? '';
        const kind = PARAMETER_KINDS[r.byte()];
        if (!kind)
            throw new Error(`bytecode: parameter &${name} has a kind this reader doesn't know`);
        parameters.push({ name, kind });
    }
    const controls = [];
    for (let k = r.varint(); k > 0; k--) {
        const address = r.text();
        const kind = CONTROL_KINDS[r.byte()];
        if (!kind)
            throw new Error(`bytecode: control ${address} has a kind this reader doesn't know`);
        const flags = r.byte();
        const value = r.number();
        const lo = r.number();
        const hi = r.number();
        const unit = r.text();
        const choices = [];
        if (kind === 'choice' || kind === 'note')
            for (let n = r.varint(); n > 0; n--)
                choices.push(r.text());
        const braid = kind === 'braid' ? r.text() : undefined;
        const text = kind === 'text' ? r.text() : undefined;
        controls.push({
            address,
            kind,
            value,
            lo,
            hi,
            unit,
            played: !!(flags & 1),
            whole: !!(flags & 2),
            log: !!(flags & 4),
            ...(kind === 'choice' || kind === 'note' ? { choices } : {}),
            ...(braid !== undefined ? { braid } : {}),
            ...(text !== undefined ? { text } : {}),
        });
    }
    return { header: { version, dictionary, profile, cells, instruments, parameters, controls }, pools, body: r };
}
export function decode(bytes) {
    const { pools, body: r } = read(bytes);
    const [names, words, numbers, texts] = pools;
    const marks = new Map(MARKS.map(([mark, name]) => [OP[name], mark]));
    let out = '';
    while (r.i < r.bytes.length) {
        const b = r.byte();
        const op = b & ~SPACED;
        if (op >= OP.SHORT_WORD && op < OP.RESERVED)
            out += SHORT_WORDS[op - OP.SHORT_WORD];
        else if (op >= OP.SHORT_NAME && op < OP.SHORT_WORD)
            out += `&${names[op - OP.SHORT_NAME]}`;
        else if (op >= OP.DECIMAL && op < OP.DECIMAL + DECIMALS) {
            const k = op - OP.DECIMAL + 1;
            const digits = String(r.varint()).padStart(k, '0');
            out += `${digits.slice(0, -k)}.${digits.slice(-k)}`;
        }
        else if (op >= OP.SMALL_INT && op < OP.SMALL_INT + SMALL_INTS)
            out += String(op - OP.SMALL_INT);
        else if (op === OP.SPACES)
            out += ' '.repeat(r.varint());
        else if (op === OP.LINE)
            out += '\n';
        else if (op === OP.DOUBLE)
            out += String(r.double());
        else if (marks.has(op))
            out += marks.get(op);
        else if (op === OP.NAME)
            out += `&${names[r.varint()]}`;
        else if (op === OP.WORD)
            out += DICTIONARY[r.varint()];
        else if (op === OP.KEY)
            out += `${DICTIONARY[r.varint()]}=`;
        else if (op === OP.POOL_WORD)
            out += words[r.varint()];
        else if (op === OP.INT)
            out += String(r.varint());
        else if (op === OP.NUMBER)
            out += numbers[r.varint()];
        else if (op === OP.TEXT)
            out += `"${texts[r.varint()]}"`;
        else if (op === OP.CHAR)
            out += String.fromCodePoint(r.varint());
        else
            throw new Error(`bytecode: opcode ${op} at byte ${r.i - 1} is no form this reader knows`);
        if (b & SPACED)
            out += ' ';
    }
    return out;
}
