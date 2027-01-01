import { LIVE_KNOBS } from "./attributes.js";
import { compileSource } from "./compile.js";
import { asWritten, cellsIn } from "./knobs.js";
import { knobNumber } from "./render.js";
import { noteOf } from "./midi.js";
import { noteFrequency } from "./program.js";
import { bodyOf, signatureOf } from "./use.js";
import { splitComment, withFromArgs } from "./edit.js";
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
export function knobLive(result, cell) {
    const not = (why) => ({ live: false, why });
    const w = knobNumber(result, cell);
    if (w === null)
        return not('it is no single number');
    let moves = false;
    for (const c of result.cells.values())
        for (const [k, pc] of Object.entries(c.paramCells ?? {})) {
            const mine = pc.factors.filter((f) => reads(result, f, cell));
            if (!mine.length)
                continue;
            const envelope = c.map?.kind === 'adsr';
            if (!envelope && !LIVE_KNOBS.has(k))
                return not(`it moves ${k}=, which is read as the piece is built: a load moves it`);
            const beside = (envelope ? pc.factors : mine).find((f) => asWritten(result, f) === null);
            if (beside)
                return not(`it moves ${k}= together with a line that moves (&${beside}), not as a number of its own: a load moves it`);
            if (envelope && inSum(result, c.name))
                return not(`it moves ${k}= of &${c.name}, an envelope read in a sum: a load moves it`);
            moves = true;
        }
    const levels = [...result.cells.values()].filter((c) => c.mix && c.mix.some((b) => b.dials?.includes(cell)));
    const added = [...result.cells.values()].some((c) => c.mix && c.units.some(({ atom }) => atom.kind === 'mix' && atom.exprs.some((e) => addedIn(e, cell))));
    if (added)
        return not('it is semitones added to the notes a mix plays, read as the piece is built: a load moves it');
    if (levels.length) {
        if (w === 0)
            return not('it is a level written 0, which plays nothing to turn up: written a little above (.001), a renderer turns it');
        if (result.outputs.some((o) => o.fixed?.includes(cell)))
            return not('it is a level past a mix read by its name, or other on each way the sound goes: a load moves it');
        if (!result.outputs.some((o) => o.dials?.some((d) => d.includes(cell))))
            return not('it is the level of something no card plays');
        moves = true;
    }
    return moves ? { live: true } : not('it reaches no parameter a renderer moves and no level: it is read as the piece is built, and a load moves it');
}
const reads = (result, name, cell, depth = 0) => {
    if (name === cell)
        return true;
    const c = result.cells.get(name);
    return !!c && depth <= 16 && c.units.flatMap(({ atom }) => cellsIn(atom)).some((n) => reads(result, n, cell, depth + 1));
};
const addedIn = (e, cell) => e.k === 'sum' ? e.items.some((it) => (it.e.k === 'ref' ? it.e.ref.name === cell : addedIn(it.e, cell))) : e.k === 'prod' && e.factors.some((f) => addedIn(f, cell));
const inSum = (result, envelope) => [...result.cells.values()].some((c) => c.sum?.terms.some((t) => t.factors.some((f) => f.cell === envelope)));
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
export { withFromArgs } from "./edit.js";
