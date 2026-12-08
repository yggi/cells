import { compileSource } from "./compile.js";
import { knobNumber } from "./render.js";
import { noteOf } from "./midi.js";
import { noteFrequency } from "./program.js";
import { bodyOf, signatureOf } from "./use.js";
const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const nameOf = (midi) => `${NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
const MOVED = new Set(['lpf', 'lpq', 'hpf', 'hpq', 'bpf', 'bpq', 'delay', 'room']);
export function knobLive(result, cell) {
    const w = knobNumber(result, cell);
    if (w === null)
        return { live: false, why: 'it is no single number' };
    if (w === 0)
        return { live: false, why: 'it is written 0, so what it multiplies is at its range’s bottom whatever moves it: a load moves it' };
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
    const refOf = (name) => {
        const c = r.cells.get(name);
        const { note, cents } = noteOf(c.freq);
        return { voice: name, hz: c.freq, midi: note, cents, note: nameOf(note) };
    };
    const references = heads.flatMap((h) => (r.cells.get(h)?.voice ? [refOf(h)] : voices.map((v) => refOf(v.name))));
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
    return { heads, references, range, panel, problems };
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
        if (text === undefined)
            continue;
        const m = new RegExp(`\\bfrom\\s+("?)${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\1`).exec(text);
        if (!m)
            continue;
        const end = m.index + m[0].length;
        let inner = [];
        if (text[end] === '(') {
            let depth = 0;
            let close = end;
            for (; close < text.length; close++) {
                if (text[close] === '(')
                    depth++;
                else if (text[close] === ')' && --depth === 0)
                    break;
            }
            let part = '';
            depth = 0;
            for (const ch of text.slice(end + 1, close)) {
                if (ch === '(')
                    depth++;
                if (ch === ')')
                    depth--;
                if (ch === ',' && depth === 0) {
                    inner.push(part.trim());
                    part = '';
                }
                else
                    part += ch;
            }
            if (part.trim())
                inner.push(part.trim());
            lines[line - 1] = text.slice(0, end) + '\u0000' + text.slice(close + 1);
        }
        else
            lines[line - 1] = text.slice(0, end) + '\u0000' + text.slice(end);
        for (const [name, value] of args) {
            const i = inner.findIndex((a) => a.split('=')[0].trim() === name);
            if (i >= 0)
                inner[i] = `${name}=${written(value)}`;
            else
                inner = [...inner, `${name}=${written(value)}`];
        }
        lines[line - 1] = lines[line - 1].replace('\u0000', `(${inner.join(', ')})`);
    }
    return lines.join('\n');
}
