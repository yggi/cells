import { compileSource } from "./compile.js";
import { knobNumber } from "./render.js";
import { noteOf } from "./midi.js";
import { noteFrequency } from "./program.js";
import { bodyOf, signatureOf } from "./use.js";
import { splitComment } from "./edit.js";
import { readFrom } from "./parser/use.js";
function engineOf(text, head) {
    const ids = new Set();
    for (const raw of text.split('\n')) {
        const form = readFrom(splitComment(raw)[0].trim());
        if (form?.kind !== 'use')
            continue;
        if (form.names?.includes(`&${head}`))
            return form.id;
        ids.add(form.id);
    }
    return ids.size === 1 ? [...ids][0] : null;
}
const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const nameOf = (midi) => `${NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
const MOVED = new Set(['lpf', 'lpq', 'hpf', 'hpq', 'bpf', 'bpq', 'delay', 'room']);
export function knobLive(result, cell) {
    const w = knobNumber(result, cell);
    if (w === null)
        return { live: false, why: 'it is no single number' };
    const uses = [...result.cells.values()].flatMap((c) => Object.entries(c.paramCells ?? {}).flatMap(([k, pc]) => (pc.factors.includes(cell) ? [{ c, k, pc }] : [])));
    if (!uses.length)
        return { live: false, why: 'it multiplies no moving parameter: it is read as the piece is built, and a load moves it' };
    const built = uses.find(({ c, k, pc }) => !MOVED.has(k) || !pc.range || c.inherited?.[k]);
    if (built)
        return { live: false, why: `it moves ${built.k}=, which is read as the piece is built: a load moves it` };
    return { live: true };
}
export function instrumentOf(text, options = {}) {
    const signature = signatureOf(text);
    const body = bodyOf(text);
    const r = compileSource(body, undefined, options);
    const voices = [...r.cells.values()].filter((c) => c.voice);
    const heads = signature ? signature.names.map((n) => n.replace(/^&/, '')) : voices.map((c) => c.name);
    const refOf = (name, semis = 0) => {
        const hz = r.cells.get(name).freq * 2 ** (semis / 12);
        const { note, cents } = noteOf(hz);
        return { voice: name, hz, midi: note, cents, note: nameOf(note) };
    };
    const mixed = (name, semis, depth = 0) => {
        const c = r.cells.get(name);
        if (!c || depth > 16)
            return [];
        if (c.voice || !c.mix)
            return c.voice ? [refOf(name, semis)] : [];
        const parts = c.mix.flatMap((b) => mixed(b.voice.name, semis + b.offset, depth + 1));
        const first = parts[0];
        const moved = c.clock === name && first ? 12 * Math.log2(c.freq / first.hz) : 0;
        return moved ? parts.map((x) => refOf(x.voice, Math.log2(x.hz / r.cells.get(x.voice).freq) * 12 + moved)) : parts;
    };
    const references = heads.flatMap((h) => {
        const c = r.cells.get(h);
        if (c?.voice)
            return [refOf(h)];
        const got = c?.mix ? mixed(h, 0) : [];
        return got.length ? got : voices.map((v) => refOf(v.name));
    });
    const problems = [];
    let range = null;
    for (const h of heads) {
        const said = r.cells.get(h)?.params.range;
        if (typeof said !== 'string')
            continue;
        const m = /^(.+)\.\.(.+)$/.exec(said);
        const [lo, hi] = m ? [noteFrequency(m[1]), noteFrequency(m[2])] : [null, null];
        if (lo === null || hi === null || lo > hi)
            problems.push(`&${h}'s range=${said} is not two notes, low to high (range=E1..G3)`);
        else
            range = { lo: noteOf(lo).note, hi: noteOf(hi).note };
    }
    const panel = (signature?.optional ?? []).flatMap((o) => {
        const name = o.replace(/^&/, '');
        const value = knobNumber(r, name);
        return value === null ? [] : [{ name, value, ...knobLive(r, name) }];
    });
    return { heads, references, range, panel, problems, engine: heads[0] && signature ? engineOf(body, heads[0]) : null };
}
export function knobsOf(result) {
    return (result.takes ?? []).flatMap((t, take) => {
        const head = (t.names?.[0] ?? t.gave[0] ?? '').replace(/^&/, '');
        return Object.entries(t.knobs ?? {}).flatMap(([name, cell]) => {
            const value = knobNumber(result, cell);
            return value === null ? [] : [{ address: `${head}.${name}`, cell, take, name, value, ...knobLive(result, cell) }];
        });
    });
}
const written = (v) => String(+v.toFixed(4));
export function withKnobs(source, result, held) {
    const lines = source.split('\n');
    const byLine = new Map();
    for (const k of knobsOf(result)) {
        if (!held.has(k.cell))
            continue;
        const t = result.takes[k.take];
        const at = byLine.get(t.span.line) ?? { id: t.id, args: [] };
        at.args.push([k.name, held.get(k.cell)]);
        byLine.set(t.span.line, at);
    }
    for (const [line, { id, args }] of byLine) {
        const text = lines[line - 1];
        if (text !== undefined)
            lines[line - 1] = withFromArgs(text, id, args.map(([name, value]) => [name, written(value)]));
    }
    return lines.join('\n');
}
export function withFromArgs(line, id, args) {
    const m = new RegExp(`\\bfrom\\s+("?)${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\1`).exec(line);
    if (!m)
        return line;
    const end = m.index + m[0].length;
    let inner = [];
    let rest = line.slice(end);
    if (line[end] === '(') {
        let depth = 0;
        let close = end;
        for (; close < line.length; close++) {
            if (line[close] === '(')
                depth++;
            else if (line[close] === ')' && --depth === 0)
                break;
        }
        let part = '';
        depth = 0;
        for (const ch of line.slice(end + 1, close)) {
            if (ch === '(')
                depth++;
            if (ch === ')')
                depth--;
            if (ch === ',' && depth === 0)
                (inner.push(part.trim()), (part = ''));
            else
                part += ch;
        }
        if (part.trim())
            inner.push(part.trim());
        rest = line.slice(close + 1);
    }
    for (const [name, value] of args) {
        const i = inner.findIndex((a) => a.split('=')[0].trim() === name);
        if (i >= 0)
            inner[i] = `${name}=${value}`;
        else
            inner = [...inner, `${name}=${value}`];
    }
    return `${line.slice(0, end)}(${inner.join(', ')})${rest}`;
}
