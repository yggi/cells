import { parse } from "../parser/index.js";
import { AXES, AXIS_NAMES } from "../style.js";
import { TEMPI } from "../parser/free.js";
import { isNote } from "../ast.js";
import { compileSource } from "../compile.js";
import { soundsIdentical } from "../sameness.js";
import { noteValue } from "../meter.js";
import { noteFrequency } from "../program.js";
import { expansion } from "../use.js";
import { readFrom } from "../parser/use.js";
import { declLine, declWords, deleteCell, replaceSpan, splitComment } from "../edit.js";
import { styleSumText } from "../parser/stylesum.js";
import { waveValues } from "../parser/generators.js";
const num = (x) => String(x);
const AREA = new RegExp(`\\b(${AXIS_NAMES.join('|')})=(-?[0-9]*\\.?[0-9]+)\\s*(?:±|\\+-)\\s*([0-9]*\\.?[0-9]+)(?![0-9.])(?!\\s*\\*)`, 'g');
function textArguments(text, keep) {
    const texts = new Map();
    for (const raw of text.split('\n')) {
        const m = /^\s*&([A-Za-z_]\w*)\s+("[^"]*")\s*$/.exec(splitComment(raw)[0]);
        if (m && !keep?.has(m[1]))
            texts.set(m[1], m[2]);
    }
    if (!texts.size)
        return text;
    const fill = (arg) => {
        const m = /^(\s*)&([A-Za-z_]\w*)(\s*)$/.exec(arg);
        return m && texts.has(m[2]) ? `${m[1]}${texts.get(m[2])}${m[3]}` : arg;
    };
    const TEXT_ARGS = { meter: [0], spell: [0, 2] };
    return codeWise(text, (c) => c.replace(/\b(meter|spell)\(([^()]*)\)/g, (all, g, args) => {
        const parts = args.split(',');
        return `${g}(${parts.map((a, i) => (TEXT_ARGS[g].includes(i) ? fill(a) : a)).join(',')})`;
    }));
}
const withoutControlLabels = (code) => code.replace(/("[^"]*"\s*|[^"\s]\s*),\s*label="[^"]*"\s*(?=\))/g, '$1');
export function sumsWritten(text) {
    if (!/\bmap=style\b[^\n]*\[/.test(text))
        return text;
    const lines = text.split('\n');
    return parse(text).cells.reduce((now, c) => {
        const numbers = styleSumText(c);
        if (numbers === null)
            return now;
        const { line, col, len } = c.sum.span;
        const written = lines[line - 1].slice(col - 1);
        return written.length < len ? now : replaceSpan(now, c.sum.span, numbers);
    }, text);
}
const codeWise = (text, f) => text
    .split('\n')
    .map((raw) => {
    const [code, comment] = splitComment(raw);
    const parts = code.split(/("(?:[^"\\]|\\.)*")/);
    const done = parts.map((p, i) => (i % 2 ? p : f(p))).join('');
    return comment ? `${done}${comment}` : done;
})
    .join('\n');
const UNIT = { bpm: 1 / 60, hz: 1, min: 1 / 60, h: 1 / 3600, d: 1 / 86400, wk: 1 / 604800, k: 1000 };
export const FAMILIES = [
    {
        key: 'comments',
        rows: '5 `#` `//`',
        rewrite: (text) => text
            .split('\n')
            .map((raw) => splitComment(raw)[0].replace(/\s+$/, ''))
            .filter((l) => l.trim())
            .join('\n'),
    },
    {
        key: 'inert',
        rows: '2, 85–90 a note, `label=` `show=` `size=` `tags=` `about=`; a collection’s declaration, `* from` with no id (089)',
        rewrite: (text) => inert(text),
    },
    {
        key: 'from',
        rows: '7 `from`',
        rewrite: (text, options) => (options.resolve ? inPlace(text, options.resolve, options.plugins) : text),
    },
    {
        key: 'control labels',
        rows: 'a control’s own name, `free(…, label="…")` (decision 147)',
        rewrite: (text) => text
            .split('\n')
            .map((raw) => {
            const [code, comment] = splitComment(raw);
            return /\bfree\(/.test(code) ? withoutControlLabels(code) + comment : raw;
        })
            .join('\n'),
    },
    {
        key: 'style sums',
        rows: 'a style as its genre plus an offset, `map=style [&x + &(map=style …)] ± r` (decision 146)',
        rewrite: (text) => sumsWritten(text),
    },
    {
        key: 'text cells',
        rows: 'a generator’s text argument read from a text cell, `meter(&m)` with `&m "4/4"` (decision 101)',
        rewrite: (text, options) => textArguments(text, options.keep),
    },
    {
        key: 'units',
        rows: '58–64 `bpm` `hz` `min` `h` `d` `wk` `k`',
        rewrite: (text) => codeWise(text, (c) => c
            .split(/(\bfree\([^)]*(?:\)|$))/)
            .map((part, i) => (i % 2 ? part : part.replace(/(?<=[=(,\s*])(-?\d*\.?\d+)(bpm|hz|min|h|d|wk|k)(?![A-Za-z0-9_])/g, (_, n, u) => num(+n * UNIT[u]))))
            .join('')),
    },
    {
        key: 'sliders',
        rows: '58–64 a unit in `free(…)`',
        rewrite: (text) => codeWise(text, (c) => c
            .replace(/\bfree\((-?[0-9]*\.?[0-9]+)(bpm|hz|min|h|d|wk|k),\s*(-?[0-9]*\.?[0-9]+)\.\.(-?[0-9]*\.?[0-9]+)/g, (_, n, u, lo, hi) => `free(${num(+n * UNIT[u])}, ${num(+lo * UNIT[u])}..${num(+hi * UNIT[u])}, unit=${u}`)
            .replace(/\bfree\(([a-z]+)\)/g, (written, word) => {
            const range = TEMPI[word];
            if (!range)
                return written;
            const [lo, hi] = range;
            return `free(${num(Math.round((lo + hi) / 2) / 60)}, ${num(lo / 60)}..${num(hi / 60)}, unit=bpm)`;
        })),
    },
    {
        key: 'reach',
        rows: 'centre ± reach (decision 079)',
        rewrite: (text) => codeWise(text, (c) => c
            .replace(/(?<=[=\s])(-?[0-9]*\.?[0-9]+)\s*(?:±|\+-)\s*([0-9]*\.?[0-9]+)(?=\s*\*)/g, (_, cs, rs) => `${num(Math.max(0, +cs - +rs))}..${num(+cs + +rs)}`)
            .replace(AREA, (written, axis, cs, rs) => {
            const [lo, hi] = [+cs - +rs, +cs + +rs].map((x) => Math.round(x * 1e9) / 1e9);
            const [alo, ahi] = AXES.find((a) => a.name === axis).range;
            return lo >= alo && hi <= ahi ? `${axis}=${num(lo)}..${num(hi)}` : written;
        })),
    },
    {
        key: 'note names',
        rows: '50 `loop=NAME`',
        rewrite: (text) => codeWise(text, (c) => c.replace(/(?<=\bloop=)([A-Ga-g](?:#|b)?-?\d+)(?![A-Za-z0-9_])/g, (name) => {
            const f = noteFrequency(name);
            return f === null ? name : num(f);
        })),
    },
    {
        key: 'unnamed cells',
        rows: '36 `&( … )`',
        rewrite: (text) => {
            const lifted = [];
            let now = text;
            for (let at = innermost(now); at; at = innermost(now)) {
                const name = `_c${lifted.length + 1}`;
                lifted.push(`&${name} ${at.body.trim()}`);
                now = now.slice(0, at.start) + `&${name}` + now.slice(at.end);
            }
            return lifted.length ? `${now.replace(/\s+$/, '')}\n${lifted.join('\n')}` : text;
        },
    },
    {
        key: 'repeats',
        rows: '21 `x!n`',
        rewrite: (text) => {
            const read = unitRead(text);
            for (const d of parse(text).cells)
                if (d.step?.restart)
                    read.add(d.name);
            return tokenWise(text, (tok, cell) => (read.has(cell) ? tok : repeated(tok)));
        },
    },
    {
        key: 'short tables',
        rows: '`sin(n)` `saw(n)` `tri(n)` `square(n)`, `spell("text", …)`, `map=db`, `map=ed(r)` `map=edo(n)` (decision 136)',
        rewrite: (text, options) => shortTables(text, options),
    },
    {
        key: 'scans',
        rows: '37 `scan(i …)`',
        rewrite: (text) => codeWise(text, (c) => /\bstep=/.test(c)
            ? c
            : c.replace(/\bscan\(([-\d.\s]+)\)/g, (written, body) => {
                const steps = body.trim().split(/\s+/).map(Number);
                if (steps.some((s) => !Number.isFinite(s)))
                    return written;
                let at = 0;
                return steps.map((s) => ((at += s), num(at - s))).join(' ');
            })),
    },
    {
        key: 'copies',
        rows: '79 `base=` (a copy that writes no braid of its own)',
        rewrite: (text, options) => copies(text, options.keep),
    },
    {
        key: 'keys',
        rows: '40 `scale(name)` `scale(name, tonic)` `scale(&mode, &tonic)`',
        rewrite: (text, options) => keys(text, options),
    },
    {
        key: 'gates',
        rows: '111–113 `play=` `level=` `[&a, &b]`',
        rewrite: (text, options) => gates(text, options),
    },
    {
        key: 'pitch',
        rows: '88 `pitch=&x`',
        rewrite: (text) => pitches(text),
    },
    {
        key: 'meters',
        rows: '42 `meter("sig")`',
        rewrite: (text, options) => meters(text, options),
    },
    {
        key: 'meter scans',
        rows: '37 `scan(i …)` on a stepped line',
        rewrite: (text, options) => meterScans(text, options),
    },
    {
        key: 'taps',
        rows: '54–55 `step=16n` `8t` `4n.` `1m`',
        rewrite: (text, options) => taps(text, options),
    },
    {
        key: 'subsequences',
        rows: '16, 22 `[a b]` `x*n`, and `@` on the line’s finest grid',
        rewrite: (text, options) => subsequences(text, options),
    },
    {
        key: 'chains',
        rows: '53 `step=&x*n/d` as one ratio',
        rewrite: (text) => codeWise(text, chains),
    },
    {
        key: 'copy steps',
        rows: '14 `=` over a base’s steps',
        rewrite: (text, options) => copySteps(text, options),
    },
    {
        key: 'splice subdivisions',
        rows: '22 `&x*n`',
        rewrite: (text, options) => spliceSubdivisions(text, options),
    },
    {
        key: 'euclids',
        rows: '25 `euclid(k, n)`',
        rewrite: (text) => euclids(text),
    },
    {
        key: 'counts',
        rows: '21, 22 a run as `x!n`, `x*n` as `[x!n]`',
        rewrite: (text) => counts(text),
    },
];
const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));
const ratio = (n, d) => {
    const g = gcd(n, d) || 1;
    return [n / g, d / g];
};
const times = (a, b) => ratio(a[0] * b[0], a[1] * b[1]);
function leaves(tokens, lines, dur) {
    const foot = (t) => t.elongate * t.repeat;
    const all = tokens.reduce((s, t) => s + foot(t), 0);
    if (!all || tokens.some((t) => !Number.isInteger(t.elongate)))
        return null;
    const out = [];
    for (const t of tokens) {
        const each = times(dur, ratio(t.elongate, all));
        for (let r = 0; r < t.repeat; r++) {
            const a = t.atom;
            if (a.kind === 'seq') {
                if (a.layers.length !== 1 || a.mode || a.euclid || a.slow || a.bare)
                    return null;
                const inner = leaves(a.layers[0], lines, each);
                if (!inner)
                    return null;
                for (let s = 0; s < t.subdivide; s++)
                    out.push(...inner.map((x) => ({ ...x, dur: times(x.dur, ratio(1, t.subdivide)) })));
                continue;
            }
            if (a.kind !== 'note' && a.kind !== 'rest' && a.kind !== 'ref' && a.kind !== 'chord')
                return null;
            const written = lines[t.span.line - 1]?.substr(t.span.col - 1, t.span.len) ?? '';
            const text = written.replace(/(?:@[0-9.]+|![0-9]+|\*[0-9]+)+$/, '').replace(/(?:@[0-9.]+|![0-9]+|\*[0-9]+)(?=[?:]|$)/g, '');
            if (!text || /[@!*]/.test(text.replace(/^&[A-Za-z_][A-Za-z0-9_]*/, '')))
                return null;
            for (let s = 0; s < t.subdivide; s++)
                out.push({ text, dur: times(each, ratio(1, t.subdivide)) });
        }
    }
    return out;
}
function subsequences(text, options) {
    const r = compileSource(text, undefined, options);
    if (!r.ok)
        return text;
    const lines = text.split('\n');
    const spliced = new Set([...r.cells.values()].flatMap((c) => c.units.flatMap((u) => (u.atom.kind === 'ref' ? [u.atom.name] : []))));
    const read = unitRead(text);
    for (const d of parse(text).cells) {
        if (d.braid.kind !== 'list' || !d.step || spliced.has(d.name) || read.has(d.name))
            continue;
        const tokens = d.braid.tokens;
        if (!tokens.some((t) => t.atom.kind === 'seq' || t.subdivide > 1))
            continue;
        const i = d.span.line - 1;
        const [code, comment] = splitComment(lines[i] ?? '');
        if (/[?|]/.test(code) || /\bchance=/.test(code))
            continue;
        if (d.step.kind === 'tap' && r.cells.get(d.step.meter?.name ?? r.mainMeter ?? '')?.meter?.legato)
            continue;
        const ls = leaves(tokens, lines, [tokens.reduce((n, t) => n + t.elongate * t.repeat, 0), 1]);
        if (!ls || tokens.some((t) => t.span.line - 1 !== i))
            continue;
        const k = ls.reduce((l, x) => (l * x.dur[1]) / gcd(l, x.dur[1]), 1);
        const braid = ls.map((x) => {
            const n = (x.dur[0] * k) / x.dur[1];
            return n === 1 ? x.text : `${x.text}@${n}`;
        });
        const step = /\bstep=(\S+)/.exec(code);
        if (!step)
            continue;
        const value = step[1];
        const finer = /^-?[0-9.]+$/.test(value) ? num(+value * k) : /^(?:&|pulse|beat|[0-9]+[ntm])/.test(value) && !value.startsWith('cycle(') ? `${value}*${k}` : null;
        if (!finer)
            continue;
        const first = tokens[0].span.col - 1;
        const last = tokens.at(-1);
        const end = last.span.col - 1 + last.span.len;
        const tail = code.slice(end).replace(/^(?:\s+_)+/, '');
        const head = code.slice(0, first).replace(/\bstep=\S+/, `step=${finer}`);
        const next = `${head}${braid.join(' ')}${tail}`;
        lines[i] = comment ? `${next}${comment}` : next;
    }
    return lines.join('\n');
}
function chainOf(k) {
    const near = (x) => Math.abs(x - Math.round(x)) < 1e-9;
    if (near(k))
        return Math.round(k) === 1 ? '' : `*${Math.round(k)}`;
    if (near(1 / k))
        return `/${Math.round(1 / k)}`;
    for (let q = 2; q <= 64; q++)
        if (near(k * q))
            return `*${Math.round(k * q)}/${q}`;
    return `*${num(k)}`;
}
function taps(text, options) {
    const r = compileSource(text, undefined, options);
    if (!r.ok)
        return text;
    const lines = text.split('\n');
    for (const d of parse(text).cells) {
        const st = d.step;
        if (st?.kind !== 'tap')
            continue;
        const word = st.tap.written;
        const meter = r.cells.get(st.meter?.name ?? r.mainMeter ?? '')?.meter;
        if (!meter)
            continue;
        const bars = /^([1-9][0-9]*)m$/.exec(word);
        const length = bars ? (+bars[1] * meter.pulses) / meter.unit : noteValue(word);
        if (length === null)
            continue;
        const i = d.span.line - 1;
        const [code, comment] = splitComment(lines[i] ?? '');
        const pattern = new RegExp(`(\\b(?:step|loop)=(?:&[A-Za-z_][A-Za-z0-9_]*:)?)${word.replace('.', '\\.')}(?=[*/\\s]|$|%([0-9]+)(m?)(?![A-Za-z0-9_.]))`);
        const m = pattern.exec(code);
        if (!m || (m[2] !== undefined && !m[3] && word !== '1m'))
            continue;
        const round = m[2] !== undefined && !m[3] ? { from: `%${m[2]}`, to: `%${m[2]}m` } : null;
        const at = m.index + m[0].length;
        const next = `${code.slice(0, m.index)}${m[1]}pulse${chainOf(1 / meter.unit / length)}${round ? code.slice(at).replace(round.from, round.to) : code.slice(at)}`;
        if (next !== code)
            lines[i] = comment ? `${next}${comment}` : next;
    }
    return lines.join('\n');
}
function inPlace(text, resolve, plugins) {
    const x = expansion(text, { resolve, ...(plugins ? { plugins } : {}) });
    const own = text.split('\n');
    const added = x.text.split('\n').slice(own.length);
    const kept = new Set(x.takes.filter((u) => u.hash === null).map((u) => u.span.line));
    const at = new Map();
    added.forEach((l, k) => {
        const line = x.through(own.length + k + 1)?.line;
        if (line !== undefined)
            at.set(line, [...(at.get(line) ?? []), l]);
    });
    return own
        .flatMap((raw, i) => {
        const code = splitComment(raw)[0];
        const taken = readFrom(code.trim())?.kind === 'use' && !kept.has(i + 1);
        return taken ? (at.get(i + 1) ?? []) : [raw];
    })
        .join('\n');
}
const repeated = (tok) => {
    const m = /^(.*)!(\d+)$/.exec(tok);
    return m ? Array.from({ length: +m[2] }, () => m[1]).join(' ') : tok;
};
function copySteps(text, options) {
    let now = text;
    for (const d of parse(text).cells) {
        const copy = declWords(now, d.name);
        const head = copy?.attrs.find((a) => a.startsWith('base='));
        const m = head ? /^base=&([A-Za-z_][A-Za-z0-9_]*)(?:\^\$(-?[0-9]+))?$/.exec(head) : null;
        if (!copy || !m || copy.attrs.some((a) => !/^(base|tags)=/.test(a)) || options.keep?.has(m[1]))
            continue;
        const base = declWords(now, m[1]);
        if (!base || base.attrs.some((a) => !/^tags=/.test(a)))
            continue;
        const by = +(m[2] ?? 0);
        const steps = [];
        let plain = true;
        for (const w of base.braid) {
            const t = /^(-?[0-9]*\.?[0-9]+)(@[0-9]+)?(?:!([0-9]+))?$/.exec(w);
            if (!t)
                plain = false;
            else
                for (let k = 0; k < +(t[3] ?? 1); k++)
                    steps.push({ v: +t[1], at: t[2] ?? '' });
        }
        if (!plain)
            continue;
        const out = [];
        let i = 0;
        for (const w of copy.braid) {
            const keep = /^=(@[0-9]+)?(?:!([0-9]+))?$/.exec(w);
            const n = keep ? +(keep[2] ?? 1) : 1;
            for (let k = 0; k < n; k++, i++) {
                const b = steps[i];
                if (keep && !b)
                    plain = false;
                else
                    out.push(keep ? `${num(b.v + by)}${keep[1] ?? b.at}` : w.replace(/!([0-9]+)$/, ''));
            }
            if (!keep && /!([0-9]+)$/.test(w)) {
                const c = +/!([0-9]+)$/.exec(w)[1];
                for (let k = 1; k < c; k++, i++)
                    out.push(w.replace(/!([0-9]+)$/, ''));
            }
        }
        if (!plain)
            continue;
        for (; i < steps.length; i++)
            out.push(`${num(steps[i].v + by)}${steps[i].at}`);
        const line = declLine(now, d.name);
        const lines = now.split('\n');
        lines[line] = [...copy.head, ...copy.attrs.filter((a) => !a.startsWith('base=')), ...out].join(' ');
        const next = lines.join('\n');
        if (soundsIdentical(now, next, undefined, options))
            now = next;
    }
    return now;
}
function spliceSubdivisions(text, options) {
    let now = text;
    const lines = text.split('\n');
    for (const d of parse(text).cells) {
        if (d.braid.kind !== 'list')
            continue;
        const edits = d.braid.tokens.flatMap((t) => {
            const w = lines[t.span.line - 1]?.substr(t.span.col - 1, t.span.len) ?? '';
            const m = /^(&[A-Za-z_][A-Za-z0-9_]*)\*([0-9]+)(!([0-9]+))?$/.exec(w);
            return m && t.atom.kind === 'ref' && t.subdivide > 1 ? [{ span: t.span, to: `[${Array.from({ length: +m[2] }, () => m[1]).join(' ')}]${m[3] ?? ''}` }] : [];
        });
        if (!edits.length)
            continue;
        const next = now.split('\n');
        for (const e of [...edits].sort((a, b) => b.span.line - a.span.line || b.span.col - a.span.col)) {
            const l = next[e.span.line - 1];
            next[e.span.line - 1] = l.slice(0, e.span.col - 1) + e.to + l.slice(e.span.col - 1 + e.span.len);
        }
        const candidate = next.join('\n');
        if (candidate.split('\n').length === lines.length && soundsIdentical(now, candidate, undefined, options))
            now = candidate;
    }
    return now;
}
function euclids(text) {
    const lines = text.split('\n');
    for (const d of parse(text).cells) {
        if (d.braid.kind !== 'list' || !d.braid.tokens.length)
            continue;
        const first = d.braid.tokens[0].span;
        const call = lines[first.line - 1]?.substr(first.col - 1, first.len) ?? '';
        if (!/^euclid\(/.test(call))
            continue;
        const plain = d.braid.tokens.every((t) => t.span.col === first.col &&
            t.span.line === first.line &&
            t.repeat === 1 &&
            t.subdivide === 1 &&
            t.elongate === 1 &&
            (t.atom.kind === 'rest' || (t.atom.kind === 'note' && t.atom.alter === 0)));
        if (!plain)
            continue;
        const steps = d.braid.tokens.map((t) => (t.atom.kind === 'note' ? num(t.atom.value) : '~')).join(' ');
        const l = lines[first.line - 1];
        lines[first.line - 1] = l.slice(0, first.col - 1) + steps + l.slice(first.col - 1 + first.len);
    }
    return lines.join('\n');
}
export function counts(text) {
    const lines = text.split('\n');
    const read = unitRead(text);
    const edits = [];
    const written = (t) => lines[t.span.line - 1]?.substr(t.span.col - 1, t.span.len) ?? '';
    const unit = (t, inside) => {
        if (t.span.col - 1 + t.span.len > (lines[t.span.line - 1]?.length ?? 0))
            return null;
        if (inside && t.atom.kind === 'ref')
            return null;
        let w = written(t);
        if (t.repeat > 1) {
            if (!w.endsWith(`!${t.repeat}`))
                return null;
            w = w.slice(0, -`!${t.repeat}`.length);
        }
        const star = /^([^\s*!@]+)\*([0-9]+)$/.exec(w);
        return { base: star && t.subdivide > 1 && t.atom.kind !== 'ref' ? `[${star[1]}!${star[2]}]` : w, n: t.repeat };
    };
    const walk = (tokens, inside) => {
        for (let i = 0; i < tokens.length;) {
            const first = tokens[i];
            const u = unit(first, inside);
            let j = i + 1;
            let n = u?.n ?? 1;
            if (u)
                for (; j < tokens.length; j++) {
                    const t = tokens[j];
                    const v = unit(t, inside);
                    const prev = tokens[j - 1];
                    const after = t.span.line === prev.span.line && t.span.col >= prev.span.col + prev.span.len;
                    const between = after ? lines[t.span.line - 1].slice(prev.span.col - 1 + prev.span.len, t.span.col - 1) : null;
                    if (!v || v.base !== u.base || between === null || between.trim())
                        break;
                    n += v.n;
                }
            const last = tokens[j - 1];
            const to = u ? `${u.base}${n > 1 ? `!${n}` : ''}` : null;
            const len = last.span.col - 1 + last.span.len - (first.span.col - 1);
            if (to !== null && last.span.line === first.span.line && to !== lines[first.span.line - 1].substr(first.span.col - 1, len))
                edits.push({ line: first.span.line, col: first.span.col, len, to });
            else if (j === i + 1 && first.atom.kind === 'seq')
                for (const layer of first.atom.layers)
                    walk(layer, true);
            i = j;
        }
    };
    const args = new Set(['adsr', 'ratios', 'role', 'style', 'table']);
    for (const d of parse(text).cells)
        if (d.braid.kind === 'list' && !read.has(d.name) && !d.step?.restart && !(d.map && args.has(d.map.kind)))
            walk(d.braid.tokens, false);
    edits.sort((a, b) => b.line - a.line || b.col - a.col);
    for (const e of edits) {
        const l = lines[e.line - 1];
        lines[e.line - 1] = l.slice(0, e.col - 1) + e.to + l.slice(e.col - 1 + e.len);
    }
    return lines.join('\n');
}
const unitRead = (text) => new Set([...text.matchAll(/&([A-Za-z_][A-Za-z0-9_]*)\[/g)].map((m) => m[1]));
function chains(code) {
    return code.replace(/(\bstep=(?:&[A-Za-z_][A-Za-z0-9_]*:)?(?:pulse|beat|&[A-Za-z_][A-Za-z0-9_]*|[0-9]+[ntm]\.?))((?:[*/][0-9]+(?:\.[0-9]+)?)+)(?![0-9A-Za-z_.])/g, (_, head, chain) => {
        let k = 1;
        for (const m of chain.matchAll(/([*/])([0-9]+(?:\.[0-9]+)?)/g))
            k = m[1] === '*' ? k * +m[2] : k / +m[2];
        return `${head}${chainOf(k)}`;
    });
}
function copies(text, keep = new Set()) {
    let now = text;
    for (const d of parse(text).cells) {
        if (!d.base || d.base.pick || d.base.shift || keep.has(d.base.name))
            continue;
        const own = declWords(now, d.name);
        const base = declWords(now, d.base.name);
        if (!own || !base || own.braid.length || base.attrs.some((a) => a.startsWith('base=')))
            continue;
        const set = new Set(own.attrs.map((a) => a.split('=')[0]));
        const attrs = [...base.attrs.filter((a) => !set.has(a.split('=')[0])), ...own.attrs.filter((a) => !a.startsWith('base='))];
        const i = declLine(now, d.name);
        const lines = now.split('\n');
        const [, comment] = splitComment(lines[i]);
        const next = [...own.head, ...base.braid, ...attrs].join(' ');
        lines[i] = comment ? `${next} ${comment.trim()}` : next;
        now = lines.join('\n');
    }
    return now;
}
function shortTables(text, options) {
    let now = text;
    for (const d of parse(text).cells) {
        const i = declLine(now, d.name);
        if (i < 0)
            continue;
        const lines = now.split('\n');
        const [code, comment] = splitComment(lines[i]);
        let next = code;
        if (d.braid.kind === 'wave') {
            const call = callOf(code, d.braid.shape);
            if (call)
                next = code.replace(call[0], waveValues(d.braid.shape, d.braid.n, d.braid.range).map(num).join(' '));
        }
        else if (d.braid.kind === 'list' && /\bspell\("/.test(code)) {
            const call = callOf(code, 'spell');
            const picks = d.braid.tokens.map((t) => (t.atom.kind === 'ref' && t.atom.pick?.kind === 'at' ? `&${t.atom.name}[$${t.atom.pick.i}]` : '~'));
            if (call)
                next = code.replace(call[0], picks.join(' '));
        }
        else if (d.map?.kind === 'db' && d.braid.kind === 'list') {
            const plain = d.braid.tokens.every((t) => t.atom.kind === 'note' && !t.atom.alter && t.repeat === 1 && t.subdivide === 1 && t.elongate === 1);
            const words = declWords(now, d.name);
            if (plain && words) {
                const values = d.braid.tokens.map((t) => (t.atom.kind === 'note' ? num(10 ** (t.atom.value / 20)) : '0'));
                next = [...words.head, ...words.attrs.map((a) => (a === 'map=db' ? 'map=amp' : a)), ...values].join(' ');
            }
        }
        else if (d.map?.kind === 'edo' && d.map.steps !== null && d.braid.kind === 'blank') {
            const { period, steps } = d.map;
            const ratios = Array.from({ length: steps + 1 }, (_, k) => (k === steps ? period : period ** (k / steps)));
            next = code.replace(/\bmap=(?:edo|ed)\([^()]*\)/, `map=ratios ${ratios.map(num).join(' ')}`);
        }
        if (next === code)
            continue;
        lines[i] = comment ? `${next} ${comment.trim()}` : next;
        const after = lines.join('\n');
        if (soundsIdentical(now, after, undefined, options))
            now = after;
    }
    return now;
}
function callOf(code, g) {
    const at = new RegExp(`\\b${g}\\(`).exec(code);
    if (!at)
        return null;
    let depth = 0;
    for (let i = at.index + g.length; i < code.length; i++) {
        if (code[i] === '(')
            depth++;
        else if (code[i] === ')' && --depth === 0)
            return Object.assign([code.slice(at.index, i + 1), code.slice(at.index + g.length + 1, i)], { index: at.index });
    }
    return null;
}
const oneNumber = (d, keep) => !!d && !keep?.has(d.name) && !d.fill && !d.step && d.braid.kind === 'list' && d.braid.tokens.length === 1 && d.braid.tokens[0].subdivide <= 1;
function keys(written, options) {
    const text = named(written);
    const r = compileSource(text, undefined, options);
    if (!r.ok)
        return text;
    const lines = text.split('\n');
    const tables = [];
    const taken = new Set([...text.matchAll(/&([A-Za-z_][A-Za-z0-9_]*)/g)].map((m) => m[1]));
    const decls = parse(text).cells;
    for (const d of decls) {
        const c = r.cells.get(d.name);
        if (d.braid.kind !== 'scan' || !c?.scan)
            continue;
        const key = d.over ? decls.find((k) => k.name === d.over.name) : undefined;
        const shift = d.over ? (r.cells.get(d.over.name)?.shift ?? 0) : c.shift;
        const i = d.span.line - 1;
        const [code, comment] = splitComment(lines[i] ?? '');
        const call = callOf(code, 'scale');
        if (!call || /over=$/.test(code.slice(0, call.index)) || /free\(/.test(call[1]))
            continue;
        const mode = /^\s*&([A-Za-z_][A-Za-z0-9_]*)/.exec(call[1])?.[1];
        const held = mode ? decls.find((m) => m.name === mode) : undefined;
        if (held?.braid.kind === 'list' && held.braid.tokens.length > 1)
            continue;
        if (/^\s*even\(\s*-?[0-9]+\s*,\s*[0-9]+\s*(?:,\s*-?[0-9]+\s*)?\)\s*(?:,|$)/.test(call[1]))
            continue;
        const generated = /^\s*even\(/.test(call[1]) ? [...topLevel(call[1], ',')[0].matchAll(/&([A-Za-z_][A-Za-z0-9_]*)/g)].map((m) => m[1]) : [];
        if (generated.some((n) => !oneNumber(decls.find((m) => m.name === n), options.keep)))
            continue;
        let at = 0;
        const table = c.scan.steps.slice(0, -1).map((s) => (at += s));
        const tonic = key?.tonic ? `, &${key.tonic.name}` : shift ? `, ${num(shift)}` : '';
        const necklace = necklaceOf([0, ...table]);
        if (necklace) {
            const next = code.replace(call[0], `scale(${necklace}${tonic})`);
            lines[i] = comment ? `${next}${comment}` : next;
            continue;
        }
        let name = `_m${tables.length + 1}`;
        while (taken.has(name))
            name = `_m${tables.length + taken.size + 1}`;
        taken.add(name);
        tables.push(`&${name} ${[0, ...table].map(num).join(' ')}`);
        const next = code.replace(call[0], `scale(&${name}${tonic})`);
        lines[i] = comment ? `${next}${comment}` : next;
    }
    const now = lines.join('\n');
    return tables.length ? `${now.replace(/\s+$/, '')}\n${tables.join('\n')}` : now === text ? written : now;
}
let NECKLACES;
function necklaceOf(table) {
    if (!NECKLACES) {
        NECKLACES = new Map();
        for (const k of [7, 5])
            for (let p = 0; p < k; p++) {
                const form = `even(${k}, 12, ${p})`;
                const c = compileSource(`&k scale(${form})`).cells.get('k');
                if (!c?.scan)
                    continue;
                let at = 0;
                const t = [0, ...c.scan.steps.slice(0, -1).map((x) => (at += x))];
                if (!NECKLACES.has(t.join(' ')))
                    NECKLACES.set(t.join(' '), form);
            }
    }
    return NECKLACES.get(table.join(' '));
}
function named(text) {
    const keys = [];
    const taken = new Set([...text.matchAll(/&([A-Za-z_][A-Za-z0-9_]*)/g)].map((m) => m[1]));
    const next = codeWise(text, (c) => c.replace(/\bover=scale\(([^()]*)\)/g, (_, args) => {
        let name = `_k${keys.length + 1}`;
        while (taken.has(name))
            name = `_k${keys.length + taken.size + 1}`;
        taken.add(name);
        keys.push(`&${name} scale(${args})`);
        return `over=&${name}`;
    }));
    return keys.length ? `${next.replace(/\s+$/, '')}\n${keys.join('\n')}` : text;
}
const INERT = /^(?:label|show|size|about)=/;
const PLAYED = /^(?:part|role)=/;
function inert(text) {
    let now = text;
    for (const d of parse(text).cells)
        if (isNote(d))
            now = deleteCell(now, d.name);
    return (now
        .split('\n')
        .filter((raw) => readFrom(splitComment(raw)[0].trim())?.kind !== 'declaration')
        .map((raw) => {
        const name = HEAD_NAME.exec(splitComment(raw)[0])?.[1];
        const w = name ? declWords(raw, name) : null;
        const cut = (a) => INERT.test(a) || (PLAYED.test(a) && !w?.attrs.includes('map=role'));
        if (!w || !w.attrs.some(cut))
            return raw;
        const [code, comment] = splitComment(raw);
        let next = code;
        for (const a of w.attrs.filter(cut)) {
            const at = next.indexOf(a);
            if (at > 0)
                next = (next.slice(0, at).trimEnd() + ' ' + next.slice(at + a.length).trimStart()).trimEnd();
        }
        return comment ? `${next} ${comment.trim()}` : next;
    })
        .join('\n'));
}
const HEAD_NAME = /^\s*&([A-Za-z_][A-Za-z0-9_]*)(?=\s|$)/;
function mixEntries(code, f) {
    let out = '';
    let depth = 0;
    let open = -1;
    for (let i = 0; i < code.length; i++) {
        const ch = code[i];
        if (ch === '[' && depth === 0) {
            open = i;
            depth = 1;
            continue;
        }
        if (open < 0) {
            out += ch;
            continue;
        }
        if (ch === '[' || ch === '(')
            depth++;
        else if (ch === ']' || ch === ')')
            depth--;
        if (depth === 0) {
            const body = code.slice(open + 1, i);
            const entries = [];
            let d = 0;
            let from = 0;
            for (let j = 0; j <= body.length; j++) {
                const c = body[j];
                if (c === '(' || c === '[')
                    d++;
                else if (c === ')' || c === ']')
                    d--;
                if (j === body.length || (c === ',' && d === 0)) {
                    entries.push(body.slice(from, j));
                    from = j + 1;
                }
            }
            const rim = /^(?:\s|\uE000\d+\uE001)*|(?:\s|\uE000\d+\uE001)*$/g;
            out += `[${entries
                .flatMap((e) => {
                if (!e.trim())
                    return [e];
                const [lead = '', tail = ''] = e.match(rim) ?? [];
                const made = f(e.slice(lead.length, e.length - tail.length));
                return made.map((x, k) => (k ? ' ' : lead) + x + (k === made.length - 1 ? tail : ''));
            })
                .join(',')}]`;
            open = -1;
        }
    }
    return open < 0 ? out : code;
}
const factorOf = (name) => new RegExp(`&${name}(?![A-Za-z0-9_\\[:^])`);
function masked(text) {
    const kept = [];
    const hide = (s) => `\uE000${kept.push(s) - 1}\uE001`;
    const code = text
        .split('\n')
        .map((raw) => {
        const [c, comment] = splitComment(raw);
        return c.replace(/"(?:[^"\\]|\\.)*"/g, hide) + (comment ? hide(comment) : '');
    })
        .join('\n');
    return { code, back: (c) => c.replace(/\uE000(\d+)\uE001/g, (_, i) => kept[+i]) };
}
const mixesOf = (text, f) => {
    const m = masked(text);
    return m.back(mixEntries(m.code, f));
};
function onlyInMixes(text, name) {
    const { code } = masked(text);
    const ref = new RegExp(`&${name}(?![A-Za-z0-9_])`, 'g');
    const factor = new RegExp(factorOf(name).source, 'g');
    const own = code.split('\n')[declLine(text, name)] ?? '';
    const head = new RegExp(`^\\s*&${name}(?![A-Za-z0-9_])`).test(own) ? 1 : 0;
    const total = (code.match(ref) ?? []).length - head;
    let seen = 0;
    mixEntries(code, (e) => {
        const n = (e.match(ref) ?? []).length;
        if (n && (e.match(factor) ?? []).length === n)
            seen += n;
        return [e];
    });
    return seen === total;
}
function gates(text, options) {
    const keep = options.keep ?? new Set();
    let now = text;
    for (const d of parse(text).cells)
        if (d.map?.kind === 'role' && !keep.has(d.name))
            now = deleteCell(now, d.name);
    for (const d of parse(now).cells) {
        if (keep.has(d.name))
            continue;
        const words = declWords(now, d.name);
        const play = words?.attrs.find((w) => w.startsWith('play='));
        if (!words || !play || words.attrs.some((a) => !/^(play|level|label|tags)=/.test(a)))
            continue;
        const notes = /^play=&([A-Za-z_][A-Za-z0-9_]*)(?:\^\$(-?[0-9]+))?$/.exec(play);
        if (!notes)
            continue;
        const level = words.attrs.find((w) => w.startsWith('level='))?.slice('level='.length) ?? '';
        const factors = level ? level.split('*') : [];
        if (factors.some((f) => !/^(?:&[A-Za-z_][A-Za-z0-9_]*|-?[0-9]*\.?[0-9]+)$/.test(f)))
            continue;
        const braid = words.braid.join(' ');
        const chord = /^\[((?:&[A-Za-z_][A-Za-z0-9_]*,?\s*)+)\]$/.exec(braid);
        const receivers = chord ? [...chord[1].matchAll(/&([A-Za-z_][A-Za-z0-9_]*)/g)].map((m) => m[1]) : /^&[A-Za-z_][A-Za-z0-9_]*$/.test(braid) ? [braid.slice(1)] : [];
        if (!receivers.length || !onlyInMixes(now, d.name))
            continue;
        const kit = receivers.length === 1 ? kitOf(now, receivers[0]) : false;
        if (kit) {
            const line = declLine(now, d.name);
            const theirs = declWords(now, notes[1]);
            if (notes[2] || line < 0 || !theirs || theirs.attrs.some((a) => a.startsWith('over=')))
                continue;
            const lines = now.split('\n');
            lines[line] = [`&${d.name}`, `over=&${receivers[0]}`, ...theirs.attrs.filter((a) => !/^(label|tags)=/.test(a)), ...theirs.braid].join(' ');
            const next = factors.length
                ? mixesOf(lines.join('\n'), (e) => [factorOf(d.name).test(e) ? e.replace(factorOf(d.name), [`&${d.name}`, ...factors].join(' * ')) : e])
                : lines.join('\n');
            if (soundsIdentical(now, next, undefined, options))
                now = next;
            continue;
        }
        const head = notes[2] ? `(&${notes[1]} + ${notes[2]})` : `&${notes[1]}`;
        const product = (r) => [head, ...factors, `&${r}`].join(' * ');
        const next = mixesOf(deleteCell(now, d.name), (e) => {
            if (!factorOf(d.name).test(e))
                return [e];
            if (/\+/.test(e))
                return receivers.length === 1 ? [e.replace(factorOf(d.name), `(${product(receivers[0])})`)] : [e];
            return receivers.map((r) => e.replace(factorOf(d.name), product(r)));
        });
        if (soundsIdentical(now, next, undefined, options))
            now = next;
    }
    return now;
}
function kitOf(text, name) {
    const d = parse(text).cells.find((c) => c.name === name);
    return !!d && d.braid.kind === 'list' && d.braid.tokens.length > 0 && d.braid.tokens.every((t) => t.atom.kind === 'ref') && !Object.keys(d.params).length && !d.map;
}
function topLevel(text, sep) {
    const parts = [];
    let depth = 0;
    let from = 0;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (c === '(' || c === '[')
            depth++;
        else if (c === ')' || c === ']')
            depth--;
        else if (c === sep && depth === 0) {
            parts.push(text.slice(from, i));
            from = i + 1;
        }
    }
    return [...parts, text.slice(from)];
}
function withPitch(entry, x, voice, pitchLike) {
    if (!factorOf(voice).test(entry))
        return entry;
    const factors = topLevel(entry, '*').map((f) => f.trim());
    const sum = factors.find((f) => /^\(.*\)$/.test(f) && topLevel(f.slice(1, -1), '+').length > 1);
    if (sum)
        return factors.map((f) => (f === sum ? `(${f.slice(1, -1)} + &${x})` : f)).join(' * ');
    const first = factors.find((f) => {
        const m = /^&([A-Za-z_][A-Za-z0-9_]*)(?:\[[^\]]*\]|\^\$?-?[0-9]+)*$/.exec(f);
        return !!m && m[1] !== voice && pitchLike(m[1]);
    });
    return (first ? factors.map((f) => (f === first ? `(${f} + &${x})` : f)) : factors.map((f) => (factorOf(voice).test(f) && f === `&${voice}` ? `(&${x} + 0) * ${f}` : f))).join(' * ');
}
function pitches(text) {
    let now = text;
    const decls = parse(text).cells;
    const pitchLike = (name) => {
        const c = decls.find((k) => k.name === name);
        return !!c && !c.gate && !Object.keys(c.params).some((k) => k === 's') && !(c.map && ['amp', 'db', 'lin', 'adsr', 'sample', 'midi'].includes(c.map.kind));
    };
    for (const d of decls) {
        const x = d.pitch;
        if (!x || x.pick || x.shift || declLine(now, x.name) < 0 || !onlyInMixes(now, d.name))
            continue;
        let summed = false;
        mixesOf(now, (e) => {
            if (factorOf(d.name).test(e) && topLevel(e, '+').length > 1)
                summed = true;
            return [e];
        });
        if (summed)
            continue;
        const own = declLine(now, d.name);
        if (own < 0)
            continue;
        const lines = now.split('\n');
        const [code, comment] = splitComment(lines[own]);
        lines[own] = code.replace(new RegExp(`\\s+pitch=&${x.name}(?![A-Za-z0-9_])`), '') + comment;
        now = mixesOf(lines.join('\n'), (e) => [withPitch(e, x.name, d.name, pitchLike)]);
    }
    return now;
}
const LEVEL = ['*', '+', '-', '.', ','];
const played = (m) => {
    const step = m.pulses / (m.unit * m.levels.length);
    return JSON.stringify([m.levels, +step.toFixed(9), m.beats.map((b) => +(b / m.unit).toFixed(9))]);
};
function meters(text, options) {
    const r = compileSource(text, undefined, options);
    if (!r.ok)
        return text;
    const meterOf = (braid) => {
        const c = compileSource(`&m ${braid}`);
        return c.ok ? (c.cells.get('m')?.meter ?? null) : null;
    };
    const asLevels = (m) => {
        const levels = m.levels.map((l) => LEVEL[Math.min(l, LEVEL.length - 1)]).join('');
        const bare = meterOf(`meter("${levels}")`);
        if (bare && played(bare) === played(m))
            return `meter("${levels}")`;
        const value = (m.unit * m.levels.length) / m.pulses;
        if (!Number.isInteger(value))
            return null;
        const valued = meterOf(`meter("${levels}", ${value}n)`);
        return valued && played(valued) === played(m) ? `meter("${levels}", ${value}n)` : null;
    };
    const each = (c) => {
        const name = /^\s*&([A-Za-z_][A-Za-z0-9_]*)/.exec(c)?.[1];
        const meter = name ? r.cells.get(name)?.meter : null;
        if (!meter || meter.written !== 'meter')
            return c;
        return c.replace(/\bmeter\("([^"]*)"(?:,\s*[0-9]+)?\)/, (written, sig) => (/^[*+\-.,:;]+$/.test(sig) ? written : (asLevels(meter) ?? written)));
    };
    return text
        .split('\n')
        .map((raw) => {
        const [code, comment] = splitComment(raw);
        const next = each(code);
        return next === code ? raw : comment ? `${next}${comment}` : next;
    })
        .join('\n');
}
function meterScans(text, options) {
    let now = text;
    for (const d of parse(text).cells) {
        const r = compileSource(now, undefined, options);
        const c = r.ok ? r.cells.get(d.name) : undefined;
        const line = declLine(now, d.name);
        if (!c?.meter || c.meter.written !== 'scan' || !c.scan || line < 0)
            continue;
        const lines = now.split('\n');
        const [code, comment] = splitComment(lines[line]);
        if (!/\bstep=(?!cycle\()/.test(code) || /\bover=/.test(code))
            continue;
        const ref = new RegExp(`&${d.name}(?![A-Za-z0-9_:])`);
        const asTable = new RegExp(`\\bover=&${d.name}(?![A-Za-z0-9_])`, 'g');
        if (lines.some((l, i) => i !== line &&
            ref.test(splitComment(l)[0]
                .replace(/\bstep=&[A-Za-z_][A-Za-z0-9_]*(?![A-Za-z0-9_:*/(])/g, '')
                .replace(asTable, ''))))
            continue;
        const call = /\bscan\(((?:[^()]|\([^()]*\))*)\)/.exec(code);
        if (!call)
            continue;
        const tabled = lines.some((l, i) => i !== line && asTable.test(splitComment(l)[0]));
        const k = c.meter.pulses;
        const pulse = /\bpulse=(\S+)/.exec(code)?.[1];
        const whole = pulse ? noteValue(pulse) : 1 / 4;
        const per = whole ? Math.round(1 / 4 / whole) : 0;
        if (pulse && (per < 1 || k % per !== 0))
            continue;
        const bar = pulse ? `meter("+${','.repeat(per - 1)}", ${pulse})` : `meter("${'+'.repeat(k)}")`;
        const laps = /\blaps=([0-9]+)\b/.exec(code);
        const table = /^(?:\s|free\([^()]*\)|-?[0-9]*\.?[0-9]+(?:![0-9]+)?)*$/.test(call[1]) ? call[1].trim() : c.scan.steps.join(' ');
        const fresh = (stem, taken) => {
            let n = `${stem}1`;
            for (let i = 2; new RegExp(`&${n}(?![A-Za-z0-9_])`).test(taken); i++)
                n = `${stem}${i}`;
            return n;
        };
        const name = fresh('_s', now);
        const tableName = tabled ? fresh('_t', now) : null;
        if (tableName)
            for (let i = 0; i < lines.length; i++)
                if (i !== line)
                    lines[i] = lines[i].replace(asTable, `over=&${tableName}`);
        let next = code.replace(call[0], bar).replace(/\s+pulse=\S+/, '');
        if (pulse && laps)
            next = next.replace(laps[0], `laps=${(+laps[1] * k) / per}`);
        lines[line] = `${next.trimEnd()} bend=${pulse ?? '4n'}:&${name}${comment ? ` ${comment.trim()}` : ''}`;
        const candidate = `${lines.join('\n').replace(/\s+$/, '')}\n&${name} ${table}${tableName ? `\n&${tableName} ${call[0]}` : ''}`;
        if (soundsIdentical(now, candidate, undefined, options))
            now = candidate;
    }
    return now;
}
function innermost(written) {
    const text = written.replace(/"(?:[^"\\]|\\.)*"/g, (q) => q.replace(/[^"]/g, ' '));
    for (let i = text.indexOf('&('); i >= 0; i = text.indexOf('&(', i + 1)) {
        let depth = 0;
        for (let j = i + 1; j < text.length; j++) {
            if (text[j] === '(')
                depth++;
            else if (text[j] === ')' && --depth === 0) {
                if (!text.slice(i + 2, j).includes('&('))
                    return { start: i, end: j + 1, body: written.slice(i + 2, j) };
                break;
            }
        }
    }
    return null;
}
function tokenWise(text, f) {
    const lines = text.split('\n');
    const parsed = parse(text);
    const edits = [];
    for (const d of parsed.cells)
        if (d.braid.kind === 'list')
            for (const t of d.braid.tokens) {
                const written = lines[t.span.line - 1]?.substr(t.span.col - 1, t.span.len);
                if (written === undefined)
                    continue;
                const to = f(written, d.name);
                if (to !== written)
                    edits.push({ ...t.span, to });
            }
    edits.sort((a, b) => b.line - a.line || b.col - a.col);
    for (const e of edits) {
        const l = lines[e.line - 1];
        lines[e.line - 1] = l.slice(0, e.col - 1) + e.to + l.slice(e.col - 1 + e.len);
    }
    return lines.join('\n');
}
const OWN_METER = /^(?![^\n]*\bstep=(?:&\w+:)?\d+[ntm]\.?(?![A-Za-z0-9_]))[^\n]*\bmeter\(|^\s*&[A-Za-z_]\w*\s[^\n]*\bscan\([^\n]*\b(?:step|loop)=/m;
export const stillWritten = (row, text) => {
    const code = text
        .split('\n')
        .map((l) => splitComment(l)[0].replace(/"(?:[^"\\]|\\.)*"/g, '""'))
        .join('\n');
    return typeof row.test === 'function' ? row.test(code) : row.test.test(code);
};
export const LEFT = [
    {
        key: 'taps',
        rows: '54–56 `step=16n` `8t` `4n.` `1m` on a line that wasn’t rewritten',
        test: (text) => /step=(?:&\w+:)?(?:\d+[ntm]\.?)(?![A-Za-z0-9_])/.test(text) && OWN_METER.test(text),
        why: 'a tap of a note value is the meter’s pulse with its chain (`pulse*4`), where the line plays the same written so; one whose meter is its piece’s, not the text’s own, is core (decision 134)',
    },
    {
        key: 'sliders',
        rows: '58–64 a unit in `free(…)`, or a tempo marking, left as written',
        test: /\bfree\((?:-?\d*\.?\d+(?:bpm|hz|min|h|d|wk|k)\b|[a-z]+\))/,
        why: 'a slider whose unit is written after its number, or a marking (free(andante)): its numbers in the core’s, the unit an argument',
    },
    {
        key: 'keys',
        rows: '40 `scale(name)` left as written',
        test: /\bscale\((?!&|even\()/,
        why: 'a key whose mode is a name or a necklace: written as its table where it can be; one with a slider for a tonic, or a necklace whose mode is stepped, a fill or a parameter, stays',
    },
    {
        key: 'short tables',
        rows: '`sin(n)` `saw(n)` `tri(n)` `square(n)`, `spell("text", …)`, `map=db`, `map=ed(r)` `map=edo(n)` left as written',
        test: /\b(?:sin|saw|tri|square)\([0-9]|\bspell\("|\bmap=(?:db\b|edo?\()/,
        why: 'a generator of a short, fixed table is sugar (decision 136): written as its table where the piece plays the same so',
    },
    {
        key: 'meters',
        rows: '42 `meter("sig")` left as written',
        test: /\bmeter\("[^"]*[0-9/][^"]*"/,
        why: 'a signature’s levels are the grouping rule (#17): written out where the piece plays the same so',
    },
    {
        key: 'copies',
        rows: '14, 79 `=` `base=`',
        test: /\bbase=/,
        why: 'the base’s braid written over, step by step: left where the base reads a table (`^$n` its grid steps), sets attributes, or its steps are more than numbers',
    },
    {
        key: 'processors',
        rows: '`through` a processor of events',
        test: /\sthrough(?=\s)/,
        why: 'what a processor plays is worked out from the piece and the library’s page, its sliders the piece’s (decision 148): a reader with no library reads the voice without it',
    },
];
