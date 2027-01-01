import { parse } from "./parser/index.js";
import { topTokens } from "./parser/use.js";
import { throughLines } from "./references.js";
import { splitComment } from "./edit.js";
import { clocking } from "./clocking.js";
import { pieceTime } from "./duration.js";
import { stepsPerPulse } from "./meter.js";
import { MAX_HELD } from "./heldnotes.js";
import { parametersOf, playsInput } from "./parameters.js";
import { codeShifts } from "./program.js";
import { eventsBetween, plan, voiceFor } from "./realize.js";
import { readsAsValue, resolvedHash, signatureOf } from "./use.js";
import { MAX_REPS } from "./parser/scanner.js";
const DIVISIONS = [1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 96];
const NEAR = 0.002;
export const CHANCE_BARS = 16;
export const LONGEST_READ = 1800;
export const hasThrough = (text) => /^\s*[&*].*\sthrough(?:\s|$)/m.test(text) && throughLines(text).length > 0;
const HEAD_OF = /^\s*&([A-Za-z_][A-Za-z0-9_]*)/;
const STAND_INS = ['in', 'inLevel', 'inNotes', 'bar'];
const semis = (freq, a4) => 12 * Math.log2(freq / a4) + 9;
function templateOf(id, page, compile, a4) {
    const lines = page.split('\n');
    const codeOf = (l) => splitComment(l)[0];
    const nameOf = (l) => /^\s*&([A-Za-z_][A-Za-z0-9_]*)(?=\s|$)/.exec(codeOf(l))?.[1];
    const signature = signatureOf(page);
    if (signature?.main)
        return overMain(id, page, signature, compile, a4);
    const isCard = (l) => /\smap=(?:sample|midi(?:\([^)]*\))?)(?=\s|$)/.test(codeOf(l));
    const heads = signature ? signature.names.map((n) => n.slice(1)) : lines.filter(isCard).map((l) => nameOf(l));
    const head = heads.length ? heads[0] : lines.some((l) => nameOf(l) === 'out') ? 'out' : undefined;
    if (head === undefined || heads.length > 1)
        return { problem: `"${id}" is no processor: it plays out through ${heads.length > 1 ? 'more than one cell' : 'nothing'} (docs/language/processors.md)` };
    const body = lines.map((l) => {
        if (nameOf(l) !== head || readFromLine(l))
            return l;
        const bare = codeOf(l)
            .replace(/\smap=(?:sample|midi(?:\([^)]*\))?)(?=\s|$)/, '')
            .trimEnd();
        return bare.replace(/\s(&[A-Za-z_][A-Za-z0-9_]*)$/, (whole, ref) => (topTokens(bare).length === 2 ? ` [${ref}]` : whole));
    });
    const defined = new Set(lines.flatMap((l) => nameOf(l) ?? []));
    const input = signature ? undefined : parse(page).cells.find(playsInput)?.name;
    const text = signature
        ? body.join('\n')
        : [
            `&${head} from (${(input === undefined ? STAND_INS : [input, 'bar'])
                .filter((n) => defined.has(n))
                .map((n) => `&${n}`)
                .join(', ')})`,
            ...body,
        ].join('\n');
    const params = new Map();
    for (const p of parametersOf(text))
        if (!params.has(p.kind))
            params.set(p.kind, p.name);
    if (params.has('sound'))
        return { text, head, params, main: null, line: false, voices: [], root: 0 };
    if (!params.has('harmony') && !params.has('notes'))
        return { problem: `"${id}" is no processor: no parameter of it stands for a harmony (&in), for notes (&inNotes) or for a sound (&in s=input(mic))` };
    if (!params.has('harmony'))
        return { text, head, params, main: null, line: false, voices: [], root: 0 };
    const alone = compile(page);
    const voices = [...new Set(alone.outputs.filter((o) => !o.kit).map((o) => o.voice))];
    if (!voices.length || voices.some((v) => !defined.has(v)))
        return { problem: `"${id}" plays on no voice of its own for the piece's to take the place of` };
    return {
        text,
        head,
        params,
        main: null,
        line: false,
        voices,
        root: rootOf(alone, voices[0], a4),
    };
}
const rootOf = (r, voice, a4) => Math.round(semis(voiceFor(r, r.outputs.find((o) => o.voice === voice), 0).freq, a4));
function overMain(id, page, signature, compile, a4) {
    const [name] = signature.names;
    if (signature.names.length !== 1 || !name)
        return { problem: `"${id}" is no processor: it plays out through more than one cell (docs/language/processors.md)` };
    const main = signature.main.slice(1);
    const taken = (given) => compile(['&meter meter("4/4") step=120bpm', given, '&sine s=sine loop=C4', `&probe from "${id}" &given`, '&card map=sample [&probe]'].join('\n'));
    const base = { text: page, head: name.slice(1), voices: [], root: 0 };
    const chord = taken('&given step=1m [0,4,7]');
    const lines = (chord.expanded ?? '').split('\n').map((l) => splitComment(l)[0]);
    if (lines.some((l) => HEAD_OF.exec(l)?.[1] !== 'given' && readsAsValue(l.replace(/\s(?:write|excite|compressorkey)=\S+/g, ''), 'given'))) {
        const params = new Map([['harmony', main]]);
        const voices = [...new Set(chord.outputs.map((o) => o.voice))];
        if (!voices.length && chord.cells.get('probe')?.map?.kind === 'amp')
            return { problem: `"${id}" is no processor: it gives levels, not notes` };
        if (!voices.length)
            return { ...base, params, main: 'harmony', line: true };
        if (voices.some((v) => !v.startsWith('probe_')))
            return { problem: `"${id}" plays on no voice of its own for the piece's to take the place of` };
        return { ...base, params, main: 'harmony', line: false, voices: voices.map((v) => v.slice('probe_'.length)), root: rootOf(chord, voices[0], a4) };
    }
    const note = taken('&given [&(step=1m 0) * &sine]');
    const heard = note.outputs.filter((o) => o.voice === 'sine');
    if (!heard.length)
        return { problem: `"${id}" is no processor: what goes into its &${main} doesn't come out of it (docs/language/processors.md)` };
    const kind = heard.some((o) => o.mods.length || o.locks?.length) ? 'notes' : 'sound';
    return { ...base, params: new Map([[kind, main]]), main: kind, line: false };
}
const readFromLine = (l) => topTokens(splitComment(l)[0]).some((t) => t.text === 'from');
function sweeps(result, cell) {
    const c = result.cells.get(cell);
    return !!c && (c.loops || c.map?.kind === 'lin' || c.map?.kind === 'adsr');
}
const lineOf = (o) => JSON.stringify([o.voice, o.ring, o.cell, o.pick, o.shift, o.sign, o.offset, o.mods, o.levels, o.locks]);
const brief = (n, digits) => String(+n.toFixed(digits));
function notesOf(result, outputs, meter, a4, before) {
    const seen = new Set();
    const heard = outputs.filter((o) => {
        if (o.voice !== outputs[0].voice)
            return false;
        const line = lineOf(o);
        return !seen.has(line) && !!seen.add(line);
    });
    const own = result.cells.get(outputs[0].voice)?.pitch;
    const plays = (t) => t.cell !== own && !sweeps(result, t.cell);
    const mine = {
        ...result,
        cells: new Map([...result.cells].map(([n, c]) => [n, 'varispeed' in c.params || c.glide || c.oneshot ? { ...c, glide: undefined, oneshot: undefined, params: { ...c.params, varispeed: undefined } } : c])),
        outputs: heard.map((o) => ({ ...o, tape: undefined, levels: o.levels.filter(plays), mods: o.mods.filter(plays) })),
    };
    const statics = codeShifts(mine);
    const clock = clocking(mine, statics).played(meter);
    const { perStep, bar: pulses } = pulsesOf(result, meter);
    const at = (seconds) => clock.stepAt(seconds) * perStep;
    const time = pieceTime(mine);
    const bar = clock.q(pulses / perStep);
    const round = time.cycle !== null && Number.isFinite(time.cycle) ? time.cycle : (time.longest ?? bar);
    const events = plan(mine, statics, result.off);
    const playedIn = (from, to) => eventsBetween(events, from, to, true).filter((e) => e.at >= from - 1e-6 && e.at < to - 1e-6);
    const near = (a, b) => Math.abs(a - b) < 0.005;
    const repeats = (after) => {
        const [first, next] = [playedIn(0, after), playedIn(after, 2 * after)];
        return (first.length === next.length &&
            first.every((e, i) => near(next[i].at - after, e.at) && near(next[i].freq / e.freq, 1) && near(next[i].levels[0]?.level ?? 1, e.levels[0]?.level ?? 1)));
    };
    let whole = time.ends ?? round;
    if (time.ends === null) {
        if (before !== null && !time.chance && repeats(before))
            whole = before;
        else {
            const barsIn = (x) => at(x) / pulses;
            while (whole <= LONGEST_READ && Math.abs(barsIn(whole) - Math.round(barsIn(whole))) > 1e-3)
                whole += round;
            const rounds = Math.ceil((CHANCE_BARS * bar) / whole - 1e-6);
            if (rounds > 1 && (time.chance || !repeats(whole)))
                whole *= rounds;
        }
    }
    const cut = !(whole <= LONGEST_READ);
    const seconds = cut ? Math.max(1, Math.floor(LONGEST_READ / bar)) * bar : whole;
    const loud = Math.max(...heard.map(levelOf));
    const gains = new Map(heard.map((o) => [o.id, loud > 0 ? levelOf(o) / loud : 1]));
    const root = semis(voiceFor(result, heard[0], 0)?.freq ?? a4, a4);
    const c4 = Math.round(root);
    const raw = playedIn(0, seconds).map((e) => ({
        from: at(e.at),
        to: at(Math.min(seconds, e.at + e.dur)),
        key: +(semis(e.freq, a4) - root).toFixed(2) + c4,
        level: (e.levels[0]?.level ?? 1) * (gains.get(e.output) ?? 1),
    }));
    const end = at(seconds);
    const on = (x, per) => Math.abs(x * per - Math.round(x * per)) <= NEAR * per;
    const per = DIVISIONS.find((d) => on(end, d) && raw.every((n) => on(n.from, d) && on(n.to, d))) ?? DIVISIONS.at(-1);
    const step = (x) => Math.round(x * per);
    const length = Math.max(1, step(end));
    const notes = raw
        .map((n) => ({ from: step(n.from), to: Math.min(length, Math.max(step(n.from) + 1, step(n.to))), key: n.key, level: n.level }))
        .filter((n) => n.from < length)
        .sort((a, b) => a.from - b.from || a.key - b.key);
    return { notes, per, length, ends: time.ends !== null, cut, seconds };
}
function pulsesOf(result, meter) {
    const m = result.cells.get(meter)?.meter;
    return m ? { value: `${m.unit}n`, perStep: 1 / stepsPerPulse(m), bar: m.pulses } : { value: '4n', perStep: 1, bar: 4 };
}
function braid(values, length) {
    const out = [];
    const hold = (text, n) => {
        for (let k = 0; k < n; k += MAX_REPS) {
            const m = Math.min(MAX_REPS, n - k);
            const word = k && text !== '~' ? '_' : text;
            out.push(m === 1 ? word : `${word}@${m}`);
        }
    };
    let now = 0;
    for (const v of values) {
        if (v.from > now)
            hold('~', v.from - now);
        hold(v.text, v.to - v.from);
        now = v.to;
    }
    if (length > now)
        hold('~', length - now);
    return out.join(' ');
}
function changesOf(values, length) {
    const sizes = [];
    const texts = [];
    const put = (size, text) => {
        if (size <= 0)
            return;
        sizes.push(size);
        texts.push(text);
    };
    let now = 0;
    for (const v of values) {
        put(v.from - now, '~');
        put(v.to - v.from, v.text);
        now = v.to;
    }
    put(length - now, '~');
    return { sizes, texts };
}
function harmonyOf(notes, length) {
    const starts = new Set(notes.map((n) => n.from));
    const changes = [...new Set(notes.flatMap((n) => [n.from, n.to]))].sort((a, b) => a - b);
    const stacks = [];
    const levels = [];
    let first = 0;
    const open = [];
    for (const [i, c] of changes.entries()) {
        while (first < notes.length && notes[first].from <= c)
            open.push(notes[first++]);
        for (let k = open.length - 1; k >= 0; k--)
            if (open[k].to <= c)
                open.splice(k, 1);
        const to = changes[i + 1] ?? length;
        if (!open.length || to <= c)
            continue;
        const keys = [...new Set(open.map((n) => n.key))];
        const low = new Set([...keys].sort((a, b) => a - b).slice(0, MAX_HELD));
        const text = `[${keys.filter((k) => low.has(k)).join(',')}]`;
        const last = stacks.at(-1);
        if (last && last.to === c && last.text === text && !starts.has(c)) {
            last.to = to;
            levels.at(-1).to = to;
            continue;
        }
        stacks.push({ from: c, to, text });
        levels.push({ from: c, to, text: brief(Math.max(...open.map((n) => n.level)), 3) });
    }
    return { stacks, levels };
}
function lanesOf(notes) {
    const lanes = [];
    for (const n of notes) {
        const free = lanes.find((l) => l.at(-1).to <= n.from);
        if (free)
            free.push(n);
        else
            lanes.push([n]);
    }
    return lanes;
}
function readUnder(text, name) {
    const reads = new Map();
    for (const raw of text.split('\n')) {
        const names = [...splitComment(raw)[0].matchAll(/&([A-Za-z_][A-Za-z0-9_]*)/g)].map((m) => m[1]);
        if (names.length)
            reads.set(names[0], names.slice(1));
    }
    const out = new Set();
    for (const queue = [name]; queue.length;)
        for (const n of reads.get(queue.pop()) ?? [])
            if (!out.has(n)) {
                out.add(n);
                queue.push(n);
            }
    return out;
}
const BOUND = 'is what the voice gives it: it has no value on a through';
export function compileThrough(text, options, a4, compile, alone) {
    const clauses = throughLines(text);
    const own = text.split('\n').length;
    const plain = compile([], options);
    if (!plain.ok || !clauses.length)
        return plain;
    const said = [];
    const added = [];
    const pages = new Map();
    const spans = [];
    const cards = new Set();
    const takes = new Map();
    const add = (line, span) => {
        added.push(line);
        spans.push(span);
    };
    const withPages = { ...options, resolve: (id, hash) => pages.get(id) ?? options.resolve?.(id, hash) ?? null };
    const names = new Set(plain.cells.keys());
    const fresh = (name) => {
        let n = name;
        for (let k = 2; names.has(n); k++)
            n = `${name}${k}`;
        names.add(n);
        return n;
    };
    const moved = [];
    let now = plain;
    for (const { voices, through, span } of clauses) {
        const say = (message, severity = 'error') => said.push({ severity, message, span });
        const [voice] = voices;
        if (voice === undefined || voices.length > 1) {
            say('A line that takes several cells has no one voice to put through a processor: give the voice its own line');
            continue;
        }
        const before = plain.outputs.filter((o) => o.voice === voice || o.through.includes(voice));
        if (plain.cells.get(voice)?.off)
            continue;
        const stagesOf = [];
        let problem = null;
        for (const p of through) {
            const page = resolvedHash(p.id, options);
            const template = page && templateOf(p.id, page.text, (t) => alone(t, options), a4);
            if (!page || !template)
                problem = options.resolve ? `No fragment "${p.id}" to go through` : `No library to take "${p.id}" from: compileSource(text, env, { resolve })`;
            else if ('problem' in template)
                problem = template.problem;
            else if (!template.params.has('sound') && stagesOf.at(-1)?.template.params.has('sound'))
                problem = `"${p.id}" is a processor of notes, and "${stagesOf.at(-1).p.id}" before it gives sound: put it before the processors of sound`;
            else {
                if (page.changed)
                    say(`"${p.id}" has changed since this piece was saved: its current version plays`, 'warning');
                stagesOf.push({ p, page, template });
                continue;
            }
            break;
        }
        if (problem !== null) {
            say(problem);
            continue;
        }
        const ofNotes = stagesOf.some((x) => !x.template.params.has('sound'));
        if (!before.length || before.some((o) => o.kit || (o.drone && ofNotes))) {
            const kit = plain.outputs.some((o) => o.kit && [...(plain.cells.get(o.voice)?.units ?? [])].some((u) => u.atom.kind === 'ref' && u.atom.name === voice));
            say(kit || before.some((o) => o.kit)
                ? `&${voice} is played as a kit's drum, and drums go past a processor on their line: put the kit's mix through it (&loud from echo(in=&drums))`
                : `&${voice} plays no notes to put through a processor: a line plays on it (&theme * &${voice})`);
            continue;
        }
        const under = readUnder(plain.expanded ?? text, voice);
        const written = before.find((o) => o.voice !== voice && under.has(o.cell));
        if (written) {
            say(`&${voice} is a mix with notes of its own (&${written.cell}), not the voice they play on: put &${written.voice} through the processor, or its sound through one of sound (&loud from echo(in=&${voice}))`);
            continue;
        }
        if (ofNotes && before.some((o) => plain.cells.get(o.cell)?.fill)) {
            say(`&${voice} plays what a plugin writes a lap at a time, with no lap of its own for a processor to read`);
            continue;
        }
        if (parted(before, ofNotes ? placeOf : heardAt)) {
            say(`&${voice} plays one line in one place and another in another (its instruments or its cards), and what a processor makes of them has one: give each its own voice`);
            continue;
        }
        const meter = plain.mainMeter;
        if (!meter && ofNotes) {
            say(`A processor plays on the piece's meter, and this piece has none: &bar meter("4/4") step=120bpm`);
            continue;
        }
        let playing = before;
        const passes = [];
        let lasted = null;
        let failed = false;
        let sound = null;
        const take = (k, p, hash, template, given) => {
            const head = fresh(`${voice}_${p.id.replace(/[^A-Za-z0-9_]+/g, '_')}`);
            const id = `through:${takes.size}`;
            pages.set(id, template.text);
            takes.set(id, { id: p.id, hash, index: k, head: template.head, span });
            const main = template.main && template.params.get(template.main);
            const named = [...[...given].filter(([n]) => n !== main).map(([n, v]) => `${n}=&${v}`), ...(p.args ?? []).map((a) => `${a.name}=${a.value}`)];
            add(`&${head} from "${id}"${named.length ? `(${named.join(', ')})` : ''}${main ? ` &${given.get(main)}` : ''}`, span);
            return head;
        };
        const hear = (cell) => {
            if (plain.builtinCard)
                return;
            const card = fresh(`${cell}_card`);
            cards.add(card);
            add(`&${card} map=sample [&${cell}]`, span);
        };
        for (const [k, { p, page, template }] of stagesOf.entries()) {
            const bound = (p.args ?? []).find((a) => template.voices.includes(a.name.split('.')[0]) || [...template.params].some(([kind, n]) => kind !== 'value' && n === a.name.split('.')[0]));
            if (bound) {
                say(`"${p.id}"'s ${bound.name}= ${BOUND}`);
                failed = true;
                break;
            }
            const source = template.params.get('sound');
            if (source !== undefined) {
                if (sound === null) {
                    const [one, dry] = [fresh(`${voice}_dryOne`), fresh(`${voice}_dry`)];
                    add(`&${one} step=${meter ? `&${meter}:1m` : 1} 0`, span);
                    add(`&${dry} [&${one} * &${voice}]`, span);
                    sound = { dry, head: dry };
                }
                const bar = template.params.get('meter');
                sound.head = take(k, p, page.hash, template, new Map([[source, sound.head], ...(bar && meter ? [[bar, meter]] : [])]));
                continue;
            }
            if (!meter)
                break;
            const read = notesOf(now, playing, meter, a4, lasted);
            lasted = read.seconds;
            if (read.cut)
                say(`&${voice}'s notes are read for ${LONGEST_READ / 60} minutes, then come round: they are back together later than that, or never`, 'warning');
            const { value } = pulsesOf(plain, meter);
            const once = read.ends ? ' laps=1' : '';
            const step = `legato=1 step=&${meter}:${value}${read.per === 1 ? '' : `*${read.per}`}${once}`;
            const args = new Map();
            let levels = null;
            const harmony = template.params.get('harmony');
            const level = template.params.get('level');
            const notes = template.params.get('notes');
            const bar = template.params.get('meter');
            let line = '';
            if (harmony) {
                const { stacks, levels: loud } = harmonyOf(read.notes, read.length);
                const { sizes, texts } = changesOf(stacks, read.length);
                const time = fresh(`${voice}_inTime`);
                add(`&${time} scan(${sizes.join(' ')}) step=&${meter}:${value}*${sizes.length * read.per}/${read.length}`, span);
                const change = `legato=1 step=&${time}:pulse${once}`;
                line = fresh(`${voice}_in`);
                add(`&${line} ${change} ${texts.join(' ')}`, span);
                args.set(harmony, line);
                if (level || template.main) {
                    levels = fresh(`${voice}_inLevel`);
                    add(`&${levels} map=amp ${change} ${changesOf(loud, read.length).texts.join(' ')}`, span);
                    if (level)
                        args.set(level, levels);
                }
            }
            if (notes) {
                const mix = fresh(`${voice}_inNotes`);
                const terms = (read.notes.length ? lanesOf(read.notes) : [[]]).map((lane) => {
                    const [n, l] = [fresh(`${voice}_note`), fresh(`${voice}_noteLevel`)];
                    line ||= n;
                    add(`&${n} ${step} ${braid(lane.map((x) => ({ from: x.from, to: x.to, text: brief(x.key, 2) })), read.length)}`, span);
                    add(`&${l} map=amp ${step} ${braid(lane.map((x) => ({ from: x.from, to: x.to, text: brief(x.level, 3) })), read.length)}`, span);
                    return `&${n} * &${l} * &${voice}`;
                });
                add(`&${mix} [${terms.join(', ')}]`, span);
                args.set(notes, mix);
            }
            if (bar)
                args.set(bar, meter);
            for (const v of template.voices)
                args.set(v, voice);
            let head = take(k, p, page.hash, template, args);
            if (template.main && levels) {
                const played = fresh(`${head}_played`);
                add(`&${played} [&${head} * &${levels}${template.line ? ` * &${voice}` : ''}]`, span);
                head = played;
            }
            hear(head);
            passes.push({ cell: head, index: k, id: p.id, root: template.root, ends: read.ends ? line : null });
            if (k === through.length - 1)
                break;
            now = compile(added, withPages);
            if (!now.ok)
                break;
            const after = retuned(now, voice, template.root);
            playing = after.outputs.filter((o) => (o.voice === voice || o.through.includes(voice)) && o.through.includes(head));
            now = after;
            if (!playing.length)
                break;
        }
        if (failed)
            continue;
        const [ref, one] = [fresh(`${voice}_reference`), fresh(`${voice}_one`)];
        add(`&${one} step=${meter ? `&${meter}:1m` : 1} 0`, span);
        add(`&${ref} [&${one} * &${voice}]`, span);
        hear(ref);
        if (sound !== null)
            hear(sound.head);
        moved.push({ voice, before, passes, sound, reference: ref });
        now = plain;
    }
    const all = added.length ? compile(added, withPages) : plain;
    const placed = (d) => (d.span.line > own && d.span.line <= own + spans.length ? { ...d, span: spans[d.span.line - own - 1] } : d);
    const diagnostics = [...all.diagnostics.map(placed), ...said].sort((a, b) => a.span.line - b.span.line || a.span.col - b.span.col);
    const written = (line) => (line > own ? (spans[line - own - 1]?.line ?? line) : line);
    const from = (x) => (x.id === null ? { ...x, line: written(x.line) } : { ...x, id: takes.get(x.id)?.id ?? x.id });
    const lent = [...all.cells.values()].flatMap((c) => c.span.line > own && c.span.line <= own + spans.length && !cards.has(c.name) ? [[c.name, [{ id: null, line: written(c.span.line) }]]] : []);
    return {
        ...all,
        ...(moved.length ? routed(all, moved, a4) : {}),
        ...(cards.size ? { cells: new Map([...all.cells].filter(([n]) => !cards.has(n))) } : {}),
        ok: !diagnostics.some((d) => d.severity === 'error'),
        diagnostics,
        ...(all.takes
            ? {
                takes: all.takes.map((t) => {
                    const mine = takes.get(t.id);
                    return mine ? { ...t, id: mine.id, hash: mine.hash, span: mine.span, through: { index: mine.index, head: mine.head } } : t;
                }),
            }
            : {}),
        ...(all.origins || added.length ? { origins: new Map([...lent, ...[...(all.origins ?? [])].map(([n, o]) => [n, o.map(from)])]) } : {}),
    };
}
function retuned(result, voice, root, a4 = 440) {
    return {
        ...result,
        outputs: result.outputs.map((o) => {
            if (o.voice !== voice && !o.through.includes(voice))
                return o;
            return { ...o, offset: o.offset + root - Math.round(semis(voiceFor(result, o, 0)?.freq ?? a4, a4)) };
        }),
    };
}
const levelOf = (o) => loudest(o.gains) || Math.max(0, ...(o.midi ?? []).map((m) => m.gain));
const loudest = (g) => Math.max(...g.map(Math.abs));
const by = (a, b) => [a[0] * b[0], a[1] * b[1]];
const over = (a, b) => [a[0] / (b[0] || b[1] || 1), a[1] / (b[1] || b[0] || 1)];
const entered = (x, k) => ({
    ...x,
    gains: by(x.gains, k),
    parts: x.parts.map((p) => ({ ...p, gains: by(p.gains, k), ...(p.last && !x.places?.length ? { last: by(p.last, k) } : {}) })),
    ...(x.places ? { places: x.places.map((p, i) => (i ? p : { ...p, gains: by(p.gains, k) })) } : {}),
    ...(x.mixes ? { mixes: x.mixes.map((m) => (m.after ? m : { ...m, gains: by(m.gains, k) })) } : {}),
});
function along(first, then) {
    const behind = first.places?.length ?? 0;
    const next = entered(then, behind ? (first.parts[0]?.last ?? [0, 0]) : first.gains);
    const places = [...(first.places ?? []), ...(next.places ?? [])];
    const mixes = [...(first.mixes ?? []).filter((m) => !m.read), ...(next.mixes ?? []).map((m) => ({ ...m, ...(behind ? { after: (m.after ?? 0) + behind } : {}) }))];
    return {
        ...first,
        gains: by(first.gains, then.gains),
        parts: then.parts.map((p, i) => ({ ...p, gains: by(p.gains, first.gains), ...(places.length ? { last: then.places?.length ? p.last : next.parts[i].gains } : {}) })),
        through: [...then.through, ...first.through],
        places: places.length ? places : undefined,
        mixes: mixes.length ? mixes : undefined,
    };
}
function readOf(x) {
    const mixes = (x.mixes ?? []).filter((m) => m.read);
    return mixes.length ? [{ ...x, parts: [], mixes }] : [];
}
function routed(all, moved, a4) {
    const of = (voice) => (o) => o.voice === voice || o.through.includes(voice);
    const out = all.outputs.filter((o) => !moved.some((m) => of(m.voice)(o) || (m.sound !== null && o.through.includes(m.sound.head))));
    const rings = all.rings.filter((x) => !moved.some((m) => m.sound !== null && x.through.includes(m.sound.head)));
    const stages = [];
    for (const { voice, before, passes, sound, reference } of moved) {
        const its = all.outputs.filter(of(voice));
        const unit = (v) => its.find((o) => o.voice === v && o.through.includes(reference))?.gains ?? [1, 1];
        const zero = Math.round(semis(voiceFor(all, before[0], 0)?.freq ?? a4, a4));
        for (const { cell, index, id, root, ends } of passes)
            stages.push({
                voice,
                index,
                id,
                cell,
                a4,
                outputs: its
                    .filter((o) => o.through.includes(cell))
                    .map((o) => ({ ...entered(o, over([1, 1], unit(o.voice))), offset: o.offset + root - zero, ...(ends ? { endsWith: ends } : {}) })),
            });
        const last = passes.at(-1);
        const played = last === undefined
            ? before
            : its
                .filter((o) => o.through.includes(last.cell))
                .flatMap((p) => {
                const k = loudest(p.gains) / Math.max(1e-9, loudest(unit(p.voice)));
                return placesOf(before.filter((o) => o.voice === p.voice), placeOf).map((b, i) => {
                    const way = entered(b, [k, k]);
                    return {
                        ...p,
                        id: `${p.id}:${last.cell}${i ? `:${i}` : ''}`,
                        offset: p.offset + last.root - zero,
                        gains: way.gains,
                        parts: way.parts,
                        places: way.places,
                        mixes: way.mixes,
                        levels: [...p.levels, ...b.levels.filter((t) => sweeps(all, t.cell))],
                        mods: p.locks ? p.mods : [...p.mods, ...b.mods.filter((t) => sweeps(all, t.cell) && t.cell !== all.cells.get(p.voice)?.pitch)],
                        select: [],
                        through: b.through,
                        via: b.via,
                        envelope: b.envelope,
                        envelopeCell: b.envelopeCell,
                        span: b.span,
                        ...(b.midi ? { midi: b.midi.map((x) => ({ ...x, gain: x.gain * k })) } : {}),
                        ...(b.silent ? { silent: true } : {}),
                        ...(b.tape ? { tape: b.tape } : {}),
                        ...(last.ends ? { endsWith: last.ends } : {}),
                    };
                });
            });
        if (sound === null) {
            out.push(...played);
            continue;
        }
        const heard = played.filter((o) => loudest(levelIn(o)) > 0);
        out.push(...played.filter((o) => !heard.includes(o)));
        if (!heard.length)
            continue;
        const spots = placesOf(heard.filter((o) => o.voice === heard[0].voice), heardAt);
        const ways = spots.map((b) => entered(b, over([1, 1], unit(b.voice))));
        const into = its.filter((o) => o.through.includes(sound.dry));
        for (const o of heard) {
            if (heardAt(o) !== heardAt(spots[0]))
                continue;
            const k = over(over(levelIn(o), unit(o.voice)), over(levelIn(spots[0]), unit(spots[0].voice)));
            for (const [j, p] of into.filter((x) => x.voice === o.voice).entries()) {
                const { gains, parts, through, mixes, places } = entered(p, k);
                const mine = { ...o, gains, parts, through, mixes, places, id: `${o.id}:${sound.head}${j ? `:${j}` : ''}` };
                out.push(...readOf(mine).map((x) => ({ ...x, silent: true, midi: undefined, id: `${mine.id}:read` })));
                if (!p.silent)
                    out.push(...ways.map((way, i) => ({ ...along(mine, way), ...(i ? { id: `${mine.id}:way${i}` } : {}), ...(i || j ? { midi: undefined } : {}) })));
            }
        }
        for (const p of all.outputs)
            if (p.through.includes(sound.head) && !of(voice)(p)) {
                out.push(...readOf(p).map((x) => ({ ...x, silent: true })));
                out.push(...ways.map((way, i) => ({ ...along(p, way), id: `${p.id}:way${i}`, ...(spots[i].silent ? { silent: true } : {}) })));
            }
        for (const x of all.rings)
            if (x.through.includes(sound.head))
                rings.push(...readOf(x), ...ways.map((way) => along(x, way)));
    }
    return { outputs: out, rings, ...(stages.length ? { stages } : {}) };
}
const levelIn = (o) => (loudest(o.gains) ? o.gains : ((o.mixes ?? []).find((m) => m.read)?.gains ?? [0, 0]));
const heardAt = (o) => JSON.stringify([o.parts.map((x) => x.sink), o.through, o.silent]);
const placeOf = (o) => JSON.stringify([o.parts.map((x) => x.sink), o.through, o.tape?.head, o.silent, (o.midi ?? []).map((m) => [m.card, m.mix])]);
function placesOf(outputs, placeOf) {
    const by = new Map();
    for (const o of outputs) {
        const was = by.get(placeOf(o));
        if (!was || levelOf(o) > levelOf(was))
            by.set(placeOf(o), o);
    }
    return [...by.values()];
}
function parted(outputs, placeOf) {
    const lines = new Map();
    for (const o of outputs)
        lines.set(`${o.voice} ${placeOf(o)}`, (lines.get(`${o.voice} ${placeOf(o)}`) ?? new Set()).add(lineOf(o)));
    const all = new Map();
    for (const o of outputs)
        all.set(o.voice, (all.get(o.voice) ?? new Set()).add(lineOf(o)));
    return [...lines].some(([k, l]) => l.size !== all.get(k.split(' ')[0]).size);
}
