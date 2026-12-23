import { spoken } from "./spoken.js";
import { commaSplit, readFrom, throughAt, topTokens } from "./parser/use.js";
export function splitComment(line) {
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (c === '"')
            quoted = !quoted;
        else if (!quoted && ((c === '/' && line[i + 1] === '/') || (c === '#' && (i === 0 || /\s/.test(line[i - 1])))))
            return [line.slice(0, i), line.slice(i)];
    }
    return [line, ''];
}
export function splitThrough(code) {
    const at = throughAt(code);
    return at < 0 ? [code, ''] : [code.slice(0, at), code.slice(at)];
}
const headOf = (name) => new RegExp(`^(\\s*&${name})(?=\\s|$)`);
export function declLine(source, name) {
    const head = headOf(name);
    return source.split('\n').findIndex((l) => head.test(splitComment(l)[0]) && readFrom(splitComment(l)[0].trim()) === undefined);
}
function sectionLine(lines, name) {
    return lines.findIndex((l) => {
        const words = splitWords(splitComment(l)[0]);
        if (!/^&\w+$/.test(words[0] ?? '') || !words.some((w) => w.startsWith('step=')))
            return false;
        const rest = words.slice(1).filter((w) => !isAttrWord(w));
        return rest.length > 0 && rest.every((w) => /^&\w+$/.test(w)) && rest.includes(`&${name}`);
    });
}
function copyHead(lines, name) {
    for (let i = 0; i < lines.length; i++) {
        const code = splitComment(lines[i].replace(/\r$/, ''))[0];
        const form = readFrom(code);
        if (!form || form.kind !== 'use' || !form.names?.includes(`&${name}`))
            continue;
        if (form.args === null && form.main === null)
            return null;
        let at = 0;
        let from = -1;
        for (const w of splitWords(code)) {
            at = code.indexOf(w, at);
            if (w === 'from') {
                from = at;
                break;
            }
            at += w.length;
        }
        if (from < 0)
            return null;
        const bounds = [0];
        let depth = 0;
        let quoted = false;
        for (let j = 0; j < from; j++) {
            const c = code[j];
            if (c === '"')
                quoted = !quoted;
            else if (!quoted && '([{'.includes(c))
                depth++;
            else if (!quoted && ')]}'.includes(c))
                depth--;
            else if (c === ',' && !quoted && depth === 0)
                bounds.push(j + 1);
        }
        bounds.push(from + 1);
        const k = form.names.indexOf(`&${name}`);
        if (bounds.length !== form.names.length + 1)
            return null;
        return { line: i, start: bounds[k], end: bounds[k + 1] - 1 };
    }
    return null;
}
const takenFrom = (lines, name) => lines.some((l) => {
    const form = readFrom(splitComment(l)[0]);
    return form?.kind === 'use' && form.names?.includes(`&${name}`) === true;
});
function editDecl(source, name, f, onCopy = false) {
    const lines = source.split('\n');
    let i = declLine(source, name);
    if (i < 0 && onCopy) {
        const copy = copyHead(lines, name);
        if (copy) {
            const cr = lines[copy.line].endsWith('\r') ? '\r' : '';
            const line = cr ? lines[copy.line].slice(0, -1) : lines[copy.line];
            const lead = /^\s*/.exec(line.slice(copy.start))[0];
            const span = line.slice(copy.start + lead.length, copy.end).replace(/\s+$/, '');
            const rest = line.slice(copy.end);
            lines[copy.line] = `${line.slice(0, copy.start)}${lead}${f(span, headOf(name))}${rest.startsWith(',') ? '' : ' '}${rest}${cr}`;
            return lines.join('\n');
        }
    }
    const table = i < 0 && takenFrom(lines, name) ? -1 : sectionLine(lines, name);
    if (i < 0) {
        if (table < 0)
            return source;
        lines.splice(table + 1, 0, `&${name}${lines[table].endsWith('\r') ? '\r' : ''}`);
        i = table + 1;
    }
    const cr = lines[i].endsWith('\r') ? '\r' : '';
    const [whole, comment] = splitComment(cr ? lines[i].slice(0, -1) : lines[i]);
    const [code, through] = splitThrough(whole);
    let next = f(code, headOf(name));
    if (through)
        next = `${next.trimEnd()} ${through}`;
    if (table >= 0 && !comment && next.trim() === `&${name}`) {
        lines.splice(i, 1);
        return lines.join('\n');
    }
    if (comment) {
        const before = whole.length;
        const trimmed = next.replace(/\s+$/, '');
        next = trimmed + ' '.repeat(Math.max(1, before - trimmed.length));
    }
    lines[i] = next + comment + cr;
    return lines.join('\n');
}
export function wordAt(code, i) {
    let depth = 0;
    let quoted = false;
    let j = i;
    for (; j < code.length; j++) {
        const c = code[j];
        if (c === '"')
            quoted = !quoted;
        if (quoted)
            continue;
        if (c === '[' || c === '(')
            depth++;
        else if (c === ']' || c === ')')
            depth = Math.max(0, depth - 1);
        else if (/\s/.test(c) && depth === 0)
            break;
    }
    return { text: code.slice(i, j), end: j };
}
export function attrValue(code, key) {
    const m = new RegExp(`(^|\\s)${key}=`).exec(code);
    if (!m)
        return null;
    const start = m.index + m[0].length;
    const first = wordAt(code, start);
    const factors = [];
    let end = first.end;
    for (;;) {
        const times = /^\s*\*\s*/.exec(code.slice(end));
        if (!times)
            break;
        const term = wordAt(code, end + times[0].length);
        if (!term.text)
            break;
        factors.push(term.text);
        end = term.end;
    }
    return { base: first.text, factors, start, end };
}
export function setAttr(source, name, key, value) {
    return editDecl(source, name, (code, head) => {
        const v = attrValue(code, key);
        if (!v)
            return value === null ? code : code.replace(head, `$1 ${key}=${value}`);
        if (value !== null)
            return code.slice(0, v.start) + value + code.slice(v.end);
        const at = v.start - key.length - 1;
        const from = /\s/.test(code[at - 1] ?? '') ? at - 1 : at;
        return code.slice(0, from) + code.slice(v.end);
    }, true);
}
export function renameAttr(source, name, from, to) {
    return editDecl(source, name, (code) => code.replace(new RegExp(`(\\s)${from}=`), `$1${to}=`), true);
}
function setFlag(source, name, flag, on, after) {
    return editDecl(source, name, (code, head) => {
        const re = new RegExp(`\\s${flag}(?=\\s|$)`);
        if (re.test(code))
            return on ? code : code.replace(re, '');
        if (!on)
            return code;
        const beside = new RegExp(`(\\s${after})(?=\\s|$)`);
        return code.replace(after && beside.test(code) ? beside : head, `$1 ${flag}`);
    }, true);
}
const FIFTHS = ['C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#', 'Ab', 'Eb', 'Bb', 'F'];
export function setShift(source, name, shift) {
    const lines = source.split('\n');
    const own = declLine(source, name);
    if (sectionLine(lines, name) >= 0 && (own < 0 || (splitWords(splitComment(lines[own])[0]).slice(1).every(isAttrWord) && !/\sshift=/.test(lines[own]))))
        return source;
    let circle = false;
    const turned = editDecl(source, name, (code) => {
        const m = /\bfifths\(([^)]*)\)/.exec(code);
        if (!m || /\sshift=/.test(code))
            return code;
        circle = true;
        if (m[1].includes('('))
            return code;
        const byName = /^\s*[A-G]/.test(m[1]);
        const arg = shift === 0 && !byName ? '' : byName ? FIFTHS[((shift % 12) + 12) % 12] : String(shift);
        return code.replace(m[0], `fifths(${arg})`);
    });
    return circle ? turned : setAttr(source, name, 'shift', shift === 0 ? null : String(shift));
}
export const setOff = (source, name, off) => setFlag(source, name, 'off', off);
export function offProblem(source, name) {
    if (setOff(source, name, true) !== source || setOff(source, name, false) !== source)
        return null;
    for (const raw of source.split('\n')) {
        const form = readFrom(splitComment(raw)[0]);
        if (form?.kind !== 'use' || !(form.names?.includes(`&${name}`) ?? true))
            continue;
        return spoken(`&${name} is ${form.id}'s cell, given by a from line: take it in first (its own line) and switch that off`);
    }
    return spoken(`&${name} is no cell of this piece's to switch off`);
}
export function splitWords(code) {
    const out = [];
    let depth = 0;
    let angle = 0;
    let quoted = false;
    let cur = '';
    for (const ch of code) {
        if (ch === '"')
            quoted = !quoted;
        if (!quoted && (ch === '[' || ch === '('))
            depth++;
        if (!quoted && (ch === ']' || ch === ')'))
            depth = Math.max(0, depth - 1);
        if (!quoted && depth === 0 && ch === '<')
            angle++;
        if (!quoted && depth === 0 && ch === '>')
            angle = Math.max(0, angle - 1);
        if (/\s/.test(ch) && depth === 0 && angle === 0 && !quoted) {
            if (cur)
                out.push(cur);
            cur = '';
        }
        else
            cur += ch;
    }
    if (cur)
        out.push(cur);
    return out;
}
const isAttrWord = (w) => /^[a-z][a-zA-Z]*=/.test(w) || w === 'off';
function withFactors(words) {
    const out = [];
    for (let k = 0; k < words.length; k++) {
        const w = words[k];
        const last = out[out.length - 1];
        const open = last !== undefined && isAttrWord(last) && last.includes('=');
        if (open && (w === '*' || w.startsWith('*') || last.endsWith('*'))) {
            const joined = w === '*' && k + 1 < words.length ? `${w} ${words[++k]}` : w;
            out[out.length - 1] = `${last} ${joined}`;
        }
        else
            out.push(w);
    }
    return out;
}
export function spansLines(source, name) {
    const i = declLine(source, name);
    return i >= 0 && /[+*,[]\s*$/.test(splitComment(source.split('\n')[i])[0]);
}
export function declWords(source, name) {
    const i = declLine(source, name);
    if (i < 0)
        return null;
    const words = withFactors(splitWords(splitThrough(splitComment(source.split('\n')[i])[0])[0]));
    const head = words.slice(0, 1);
    const rest = words.slice(head.length);
    return { head, attrs: rest.filter(isAttrWord), braid: rest.filter((w) => !isAttrWord(w)) };
}
export function attrsOf(source, name) {
    const out = new Map();
    for (const a of declWords(source, name)?.attrs ?? headAttrs(source, name)) {
        const eq = a.indexOf('=');
        if (eq < 0)
            out.set(a, '');
        else
            out.set(a.slice(0, eq), a.slice(eq + 1));
    }
    return out;
}
function headAttrs(source, name) {
    const lines = source.split('\n');
    const copy = copyHead(lines, name);
    if (!copy)
        return [];
    const span = lines[copy.line].replace(/\r$/, '').slice(copy.start, copy.end);
    return withFactors(splitWords(span)).slice(1).filter(isAttrWord);
}
export function setBraid(source, name, braid) {
    const w = declWords(source, name);
    if (!w || spansLines(source, name))
        return source;
    const free = w.braid.length === 1 && /^free\(\s*[^"\s]/.test(w.braid[0]) && braid.length > 0;
    return editDecl(source, name, (code) => {
        const indent = /^\s*/.exec(code)[0];
        return indent + [...w.head, ...w.attrs, ...(free ? [`free(${braid.join(' ')})`] : braid)].join(' ');
    });
}
export function setReading(source, name, reading) {
    const out = attrsOf(source, name).get('map') === 'lin' ? setAttr(source, name, 'map', null) : source;
    const ramped = setFlag(setFlag(out, name, 'hold', reading === 'hold'), name, 'ramp', reading === 'ramp' || reading === 'ramp edge');
    return setFlag(ramped, name, 'edge', reading === 'ramp edge', 'ramp');
}
export function setTiming(source, name, key, value) {
    const other = key === 'step' ? 'loop' : 'step';
    return setAttr(setAttr(source, name, other, null), name, key, value);
}
export function deleteCell(source, name) {
    const lines = source.split('\n');
    const i = declLine(source, name);
    if (i < 0)
        return source;
    let end = i;
    while (end + 1 < lines.length && /[+*,[]\s*$/.test(splitComment(lines[end])[0]))
        end++;
    lines.splice(i, end - i + 1);
    return lines.join('\n');
}
export function usersOf(source, name) {
    const re = new RegExp(`&${name}(?![A-Za-z0-9_])`);
    const users = [];
    for (const line of source.split('\n')) {
        const code = splitComment(line)[0];
        const head = /^\s*&([A-Za-z_][A-Za-z0-9_]*)/.exec(code);
        if (!head || head[1] === name || readFrom(code) !== undefined)
            continue;
        if (re.test(code.slice(head[0].length)))
            users.push(head[1]);
    }
    return users;
}
export function freshName(source, stem = 'cell') {
    for (let k = 1;; k++)
        if (declLine(source, `${stem}${k}`) < 0)
            return `${stem}${k}`;
}
export function addCell(source) {
    const name = freshName(source);
    const body = source.replace(/\s*$/, '');
    return { source: `${body}\n&${name}\n`, name };
}
export function nameProblem(source, name, current) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name))
        return 'Letters, digits and _ only, starting with a letter';
    if (name !== current && declLine(source, name) >= 0)
        return `&${name} already exists`;
    return null;
}
export function renameCell(source, from, to) {
    if (from === to || nameProblem(source, to, from))
        return source;
    const re = new RegExp(`&${from}(?![A-Za-z0-9_])`, 'g');
    return source
        .split('\n')
        .map((line) => {
        const [code, comment] = splitComment(line);
        return code.replace(re, `&${to}`) + comment;
    })
        .join('\n');
}
export function splitToken(token) {
    const m = /^(.*)@(\d+)$/.exec(token);
    if (m && +m[2] > 1) {
        const n = +m[2];
        const a = Math.floor(n / 2);
        const b = n - a;
        const w = (k) => (k === 1 ? m[1] : `${m[1]}@${k}`);
        return [w(a), w(b)];
    }
    return [token, token];
}
export function replaceSpan(source, span, text) {
    const lines = source.split('\n');
    const l = lines[span.line - 1];
    if (l === undefined)
        return source;
    lines[span.line - 1] = l.slice(0, span.col - 1) + text + l.slice(span.col - 1 + span.len);
    return lines.join('\n');
}
export function setFree(source, spec, value) {
    if (spec.braid !== undefined)
        return replaceSpan(source, spec.span, `free(${String(value).replace(/[()]/g, '').trim() || spec.braid})`);
    const label = spec.label === undefined ? '' : `, label="${spec.label}"`;
    if (typeof value === 'string')
        return replaceSpan(source, spec.span, `free("${value.replace(/"/g, '')}"${label})`);
    const v = Math.min(spec.hi, Math.max(spec.lo, value));
    if (spec.byName) {
        const names = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
        const own = spec.labels && spec.labels.join(' ') !== names.join(' ') ? `, "${spec.labels.join(' ')}"` : '';
        return replaceSpan(source, spec.span, `free(${names[Math.round(v) % 12]}${own}${label})`);
    }
    const range = spec.hi - spec.lo;
    const digits = spec.labels ? 0 : range >= 20 ? 0 : range >= 2 ? 1 : 2;
    const named = spec.labels ? `, "${spec.labels.join(' ')}"` : '';
    const text = `free(${+v.toFixed(digits)}${spec.unit}, ${spec.lo}..${spec.hi}${named}${label})`;
    return replaceSpan(source, spec.span, text);
}
export function withFromArgs(line, id, args) {
    return withArgsAfter(line, new RegExp(`\\bfrom\\s+("?)${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\1`).exec(line), args);
}
export function withThroughArgs(line, n, args) {
    const at = throughAt(splitComment(line)[0]);
    if (at < 0)
        return line;
    const starts = topTokens(line.slice(at)).filter((t) => t.text === 'through');
    const start = starts[n];
    if (!start)
        return line;
    const m = /^through\s+(?:"[^"]*"|[A-Za-z_][A-Za-z0-9_]*)/.exec(line.slice(at + start.at));
    if (!m)
        return line;
    return withArgsAfter(line, { index: at + start.at, 0: m[0] }, args);
}
function withArgsAfter(line, m, args) {
    if (!m)
        return line;
    const end = m.index + m[0].length;
    const list = /^\s*\(/.test(line.slice(end)) ? topTokens(line.slice(end))[0] : null;
    let inner = list ? commaSplit(list.text.slice(1, -1)).filter(Boolean) : [];
    for (const [name, value] of args) {
        const i = inner.findIndex((a) => a.split('=')[0].trim() === name);
        if (i >= 0)
            inner[i] = `${name}=${value}`;
        else
            inner = [...inner, `${name}=${value}`];
    }
    return `${line.slice(0, end)}(${inner.join(', ')})${line.slice(list ? end + list.at + list.text.length : end)}`;
}
