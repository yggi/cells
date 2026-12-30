import { AXES, SLOTS } from "../style.js";
import { loopsOfSound } from "../places.js";
import { BODIES, CV_LAPS, isMidiCard } from "../program.js";
import { notesCells, sortOfCells } from "./sorts.js";
import { FILTER_MODELS, filterModel, PROCESSORS, isHeadDecl, MOVING_PARAMS, NOTE_TAPE_IGNORES, paramNames, PARAMS, stillBecause } from "../attributes.js";
import { DOUGH_SOURCES } from "../dough-params.js";
import { ownRate, refsOf } from "../readers.js";
import { leaves } from "../subseq.js";
import { strikeRatio } from "../clocking.js";
import { isStacks } from "../helix.js";
import { shapesNotes } from "../valuesum.js";
import { holdsAt, movesOf, valuesOf } from "./moves.js";
export function checkStrikes(ctx, decls, cells, clocks) {
    for (const d of decls.values()) {
        const on = d.step?.restart?.on;
        if (!on)
            continue;
        const line = cells.get(d.name);
        const c = cells.get(on.name);
        if (!line || !c)
            continue;
        if (on.name === d.name)
            ctx.error(`%&${on.name} comes round where &${on.name} strikes: a line comes round on another's (step=16n%&chords)`, on.span);
        else if (c.restartOn)
            ctx.error(`&${on.name} comes round where &${c.restartOn} strikes: %&${on.name} reads a line that keeps its own lap`, on.span);
        else if (!c.units.length)
            ctx.error(`&${on.name} has no steps to strike: %&${on.name} comes round where it strikes`, on.span);
        else if (line.clock && c.clock && strikeRatio(clocks, line, c) === null)
            ctx.error(`%&${on.name}: &${d.name} and &${on.name} keep different times, so where &${on.name} strikes falls on none of &${d.name}'s steps: tap one meter (&${on.name} step=2n, &${d.name} step=16n%&${on.name})`, on.span);
    }
}
export function checkSplices(ctx, decls, cells, clocks) {
    const perSecond = (c) => (c.clock ? (clocks.get(c.clock)?.perSecond ?? null) : null);
    const rate = (c) => {
        const p = perSecond(c);
        return p === null ? null : p * ownRate(c);
    };
    for (const d of decls.values()) {
        const host = cells.get(d.name);
        if (!d.step || d.step.whole || !host?.clock || host.loops || d.braid.kind !== 'list')
            continue;
        const at = rate(host);
        if (at === null)
            continue;
        const seen = new Set();
        for (const t of d.braid.tokens)
            for (const a of leaves(t.atom)) {
                if (a.kind !== 'ref' || seen.has(a.name))
                    continue;
                seen.add(a.name);
                const s = decls.get(a.name);
                const c = cells.get(a.name);
                if (!s?.step || s.step.whole || !c?.clock || c.loops)
                    continue;
                const own = rate(c);
                if (own === null || Math.abs(own - at) <= 1e-9 * Math.max(own, at))
                    continue;
                ctx.error(`&${a.name} step=${stepWritten(s.step)}: spliced into &${d.name}, which steps at ${stepWritten(d.step)}, it would play at that step: write step=${stepWritten(d.step)} on &${a.name}, or no step= (#973)`, s.step.span);
            }
    }
}
const AT_START = new Set(['pan', 'glide', 'begin', 'end', 'legato', 'licence', 'accents', ...SLOTS.adsr]);
function checkMoves(ctx, decls, cells) {
    const { error, warn, unknownCell } = ctx;
    const sortOf = sortOfCells(ctx, decls);
    const isNotes = notesCells(ctx, decls);
    for (const d of decls.values()) {
        for (const l of d.gate?.levels ?? [])
            if (cells.has(l.name) && (isNotes(l.name) || sortOf(l.name) === 'pitch'))
                error(isNotes(l.name)
                    ? `level=&${l.name}: &${l.name} is notes with their levels (a product with no voice), not a level: write map=amp on the lines it multiplies, and it is their product`
                    : `level=&${l.name}: &${l.name} is a melody, read through a table or spliced from notes, not a level: write map=amp on it, and it is its values`, d.paramSpans.level ?? d.span);
        for (const { at, by } of movesOf(d)) {
            const { range, factors, span } = by;
            const key = at.slice(0, at.indexOf('='));
            const slot = (d.map?.kind === 'adsr' && SLOTS.adsr.includes(key)) || (d.map?.kind === 'style' && SLOTS.style.includes(key));
            if (by.to !== undefined) {
                const waves = [d.params.s, by.to].map((w) => (typeof w === 'string' ? DOUGH_SOURCES[w] : undefined));
                if (waves.some((w) => w === undefined || w === 'white' || w === 'pink' || w === 'brown'))
                    error(`s=${d.params.s}..${by.to}: a blend is of two of the waves, sine tri saw square (or their other names)`, span);
            }
            else if (d.paramCells?.[key] === by && !MOVING_PARAMS.has(key) && !slot)
                error(`${key}= can't move: it takes ${stillBecause(key) ? `a number, since ${stillBecause(key)}` : PARAMS[key]?.value === 'word' ? 'a word' : 'a number'} (these can: ${paramNames()
                    .filter((k) => MOVING_PARAMS.has(k) || k === 'ccN')
                    .join(' ')}; on a map=adsr cell, its slots; on a map=style cell, its axes; s= as a blend of two waves, s=tri..square * &x)`, span);
            else if (key === 'drive' && typeof d.params.write === 'string')
                error(`drive= on a tape can't move: it takes a number, since ${stillBecause('erase')}; a ladder's drive= moves (ftype=ladder)`, span);
            const holds = holdsAt(d, at);
            if (range && holds && !range.every(holds.ok))
                error(`${at}${range[0]}..${range[1]}: ${holds.say}`, span);
            else if (range && d.paramCells?.[key] === by && !PARAMS[key]?.signed && !(range[0] >= 0 && range[1] >= 0))
                error(`${at}: a range of positive values, low..high`, span);
            let envs = 0;
            for (const f of factors) {
                const fc = cells.get(f.name);
                const shapes = fc?.map?.kind === 'adsr' || shapesNotes(f.name, decls);
                if (!fc)
                    unknownCell(f.name, f.span);
                else if (isNotes(f.name))
                    error(`${at}&${f.name}: &${f.name} is notes with their levels (a product with no voice), what a voice plays, not a value that moves: write map=amp on the lines it multiplies, and it is their product; or multiply it by a voice in a mix`, f.span);
                else if (sortOf(f.name) === 'signal')
                    warn(`${at}&${f.name}: &${f.name} is a sound, not a value that moves, and moves nothing here. A CV is a braid: &${f.name} loop=.5 sin(12)`, f.span);
                else if (sortOf(f.name) === 'wave' && key !== 'pitch')
                    warn(`${at}&${f.name}: &${f.name} turns at an audio rate, and ${at} follows a cell turning at most ${CV_LAPS} times a second: it is read turning at that. A sound moved at an audio rate is FM's: fm= a voice`, f.span);
                else if (shapes && (at.includes(':') || key === 'step' || key === 'loop'))
                    error(`${at}&${f.name}: an envelope is a note's, from its start, and ${at} is read where no note is: move it by a line, a ramp or a wave`, f.span);
                else if (shapes && AT_START.has(key))
                    warn(`${at}&${f.name}: ${at} is read at each note's start, where its envelope only begins, so &${f.name} stands still there: move it by a line, a ramp or a wave`, f.span);
                if (fc?.map?.kind === 'adsr')
                    envs++;
                const bad = !range && holds ? valuesOf(decls, f.name).find((v) => !holds.ok(v)) : undefined;
                if (bad !== undefined)
                    error(`${at}&${f.name}: ${holds.say}, and &${f.name} holds ${bad}`, span);
            }
            if (envs > 1)
                error(`${at}: one envelope (map=adsr) at most — the other factors scale it`, span);
            if (envs && !range && key !== 'pitch')
                error(`${at}&env: an envelope runs 0 to 1 — give it a range: ${at}200..3000 * &env`, span);
        }
    }
}
export function checkCells(ctx, decls, cells, sections = new Map(), bands = new Map()) {
    const { error, warn, unknownCell } = ctx;
    for (const d of decls.values()) {
        const t = d.tonic ? cells.get(d.tonic.name) : undefined;
        if (t?.meter)
            warn(`&${t.name} is a meter: a key's tonic is a note (&tonic D); a meter's first level is read as its pitch class`, d.tonic.span);
    }
    for (const c of cells.values()) {
        const span = (k) => decls.get(c.name)?.paramSpans?.[k] ?? decls.get(c.name).span;
        if (typeof c.params.body === 'string' && !(c.params.body in BODIES))
            error(`body=${c.params.body}: one of ${Object.keys(BODIES).join(', ')}`, span('body'));
        if (typeof c.params.board === 'string' && c.params.board !== 'none' && !(c.params.board in BODIES))
            error(`board=${c.params.board}: none, or one of ${Object.keys(BODIES).join(', ')}`, span('board'));
        if (c.params.ftype !== undefined && filterModel(c.params.ftype) === null)
            error(`ftype=${c.params.ftype}: its filters' model is one of ${FILTER_MODELS.join(', ')} (or superdough's 0, 1, 2)`, span('ftype'));
        if (typeof c.params.couple === 'string') {
            const o = cells.get(c.params.couple);
            if (!o)
                unknownCell(c.params.couple, span('couple'));
            else if (typeof o.params.body !== 'string')
                error(`couple=&${o.name}: it couples to another resonator (a cell with body=)`, span('couple'));
        }
        if (typeof c.params.compressorkey === 'string') {
            const k = cells.get(c.params.compressorkey);
            if (!k)
                unknownCell(c.params.compressorkey, span('compressorkey'));
            else if ((!c.mix || c.sink) && typeof c.params.play !== 'string')
                error(`compressorkey= is a mix's or a read head's: a compressor listens to another mix where the voices meet, so write the mix (&${c.name}Bus compressor=-30 compressorkey=&${k.name} [&${c.name}])`, span('compressorkey'));
            else if (!k.mix || k.sink)
                error(`compressorkey=&${k.name}: a compressor listens to a mix ([&${k.name}] in a line of its own)`, span('compressorkey'));
            else if (typeof c.params.compressor !== 'number')
                error(`compressorkey= does nothing without a compressor: write compressor= too, its threshold in dB`, span('compressorkey'));
        }
        if (typeof c.params.excite === 'string' && !cells.get(c.params.excite)?.mix)
            error(`excite=&${c.params.excite}: a resonator is driven by sound — a mix`, span('excite'));
    }
    for (const { cell, key, way } of loopsOfSound(cells))
        error(`${key}=&${way[way.length - 1]}: &${cell}'s sound comes back to it (${[...way, cell].map((n) => `&${n}`).join(' into ')}): a loop of sound goes through a tape, whose head is a moment behind (write=, read=)`, decls.get(cell)?.paramSpans?.[key] ?? decls.get(cell).span);
    for (const c of cells.values()) {
        const named = c.show?.startsWith('mix:&') ? c.show.slice('mix:&'.length) : null;
        if (named === null)
            continue;
        const span = decls.get(c.name)?.paramSpans?.show ?? decls.get(c.name).span;
        const g = cells.get(named);
        if (!c.mix)
            warn(`show=mix:&${named} does nothing on &${c.name}: it names the grid a mix's colours follow, and &${c.name} isn't a mix`, span);
        else if (!g)
            unknownCell(named, span);
        else if (!g.root)
            warn(`show=mix:&${named}: a mix's colours follow a grid (a cell with map=edo), not &${named}`, span);
    }
    for (const c of cells.values()) {
        const span = (k) => decls.get(c.name)?.paramSpans?.[k] ?? decls.get(c.name).span;
        if (typeof c.params.write === 'string') {
            const w = cells.get(c.params.write);
            if (!w)
                unknownCell(c.params.write, span('write'));
            else if (w.voice)
                error(`write=&${w.name}: a tape records what plays — a melody, not a voice`, span('write'));
        }
        if (typeof c.params.write === 'string' && cells.get(c.params.write) && !cells.get(c.params.write).mix)
            for (const k of NOTE_TAPE_IGNORES)
                if (c.params[k] !== undefined)
                    warn(`${k}= does nothing on &${c.name}: it records notes (write=&${c.params.write}), and ${k}= is a sound tape's wear, on a tape that records a mix`, span(k));
        if (c.strip) {
            const w = typeof c.params.write === 'string' ? cells.get(c.params.write) : undefined;
            if (!w?.mix)
                error(`sound(…) in &${c.name}'s braid lays a recording on a tape's strip: a sound tape, one that records a mix (write=&mix)`, decls.get(c.name).span);
        }
        const d = decls.get(c.name);
        if (typeof c.params.at === 'string' && c.params.at.startsWith('sound(')) {
            const t = typeof c.params.play === 'string' ? cells.get(c.params.play) : undefined;
            if (t && !t.strip?.includes(c.params.at))
                error(`at=${c.params.at}: a head starts at a recording on its tape's strip, and &${t.name}'s braid has no ${c.params.at}`, span('at'));
            else if (!t)
                error(`at=${c.params.at} starts a read head at a recording on its tape's strip: it reads a tape (read=&tape)`, span('at'));
        }
        if (typeof c.params.play === 'string' && d && isHeadDecl(d)) {
            const t = cells.get(c.params.play);
            if (!t)
                unknownCell(c.params.play, span('play'));
            else if (typeof t.params.write !== 'string')
                error(`play=&${t.name}: a read head plays a tape — a cell with write= (what it records)`, span('play'));
            const sound = !!t && typeof t.params.write === 'string' && !!cells.get(t.params.write)?.mix;
            for (const k of Object.keys(d.params)) {
                if (t && !sound && (PROCESSORS.has(k) || k === 'wander' || k === 'wanderhz'))
                    warn(`${k}= does nothing on &${c.name}: it reads a tape of notes (&${t.name}), and ${k}= is a sound head's`, span(k));
            }
            for (const k of Object.keys(d.paramCells ?? {}))
                if (PROCESSORS.has(k) && (k === 'pan' || d.paramCells[k].factors.some((f) => cells.get(f.name)?.map?.kind === 'adsr' || shapesNotes(f.name, decls))))
                    error(`${k}= is set at a note's start here, and a read head plays no notes: ${k === 'pan' ? 'write a number (pan=.3)' : 'move it by a line, a ramp or a wave, not by an envelope'}`, d.paramCells[k].span);
        }
    }
    for (const c of cells.values()) {
        const first = c.params.fm;
        if (typeof first !== 'string')
            continue;
        const span = decls.get(c.name)?.paramSpans?.fm ?? decls.get(c.name).span;
        const m = cells.get(first);
        if (!m)
            unknownCell(first, span);
        else if (!m.voice)
            error(`fm=&${first}: a modulator is a voice (s=sine ratio=…)`, span);
        else {
            const seen = new Set([c.name]);
            for (let at = first; at; at = typeof cells.get(at)?.params.fm === 'string' ? cells.get(at).params.fm : undefined) {
                if (seen.has(at)) {
                    error(`fm=&${first}: the modulators come back round to &${at} — FM chains can't loop`, span);
                    break;
                }
                seen.add(at);
            }
        }
    }
    checkMoves(ctx, decls, cells);
    for (const d of decls.values()) {
        const share = d.params.legato;
        const span = d.paramSpans.legato ?? d.span;
        const free = d.frees?.find((f) => f.key === 'param' && f.param === 'legato');
        const bad = (what) => error(`legato=${what}: a share of each note's held length is above 0 (.5 staccato, 1 as written, 1.5 into the next)`, span);
        if (typeof share === 'string')
            error(`legato=${share}: a share (.5), free(.5, .25..2.5) or a cell of shares (&artic)`, span);
        else if (typeof share === 'number' && !(share > 0))
            bad(String(share));
        else if (free && !(free.lo > 0))
            bad(`free(${free.value}, ${free.lo}..${free.hi})`);
        const low = d.legato?.find((l) => !(l.share > 0));
        if (low)
            bad(`${low.level}:${low.share}`);
        if (d.legato && !cells.get(d.name)?.meter)
            warn(`legato=${d.legato.map((l) => `${l.level}:${l.share}`).join(',')} gives the lines tapping a meter their share: &${d.name} is not a meter, so it does nothing`, span);
    }
    for (const d of decls.values())
        if (d.stride !== null && d.step?.kind !== 'driven' && d.step?.kind !== 'tap')
            warn(`stride= only matters with step=&cell or a tap (step=1m)`, d.paramSpans?.stride ?? d.span);
    for (const d of decls.values())
        if (d.oneshot && cells.get(d.name) && !cells.get(d.name).voice)
            warn(`oneshot=1 is a voice's: &${d.name} is no voice, so it does nothing (put it on the voice that plays its notes)`, d.span);
    for (const d of decls.values())
        if (d.edge && d.map?.kind !== 'lin' && /^\w+$/.test(d.name))
            warn(`edge is a ramp's: &${d.name} has no ramp, so it does nothing (write ramp edge)`, d.span);
    for (const d of decls.values()) {
        for (const [key, r] of [
            ['env', d.env],
            ['pitch', d.pitch],
            ['on', d.on ?? null],
        ]) {
            if (!r)
                continue;
            const t = cells.get(r.name);
            if (!t)
                unknownCell(r.name, r.span);
            else if (key === 'env' && t.map?.kind !== 'adsr' && t.map?.kind !== 'amp' && t.map?.kind !== 'lin' && t.map?.kind !== 'db')
                error(`env= takes a volume: a cell with map=adsr (an envelope), map=amp, map=db or ramp`, r.span);
            else if (key === 'pitch' && (t.map?.kind === 'adsr' || t.map?.kind === 'amp' || t.map?.kind === 'db'))
                error(`pitch= takes a pitch (a vibrato, ramp to glide), not a volume`, r.span);
        }
    }
    for (const d of decls.values()) {
        if (d.map?.kind !== 'adsr')
            continue;
        const vals = d.braid.kind === 'list' ? d.braid.tokens.map((t) => (t.atom.kind === 'note' ? t.atom.value : NaN)) : [];
        if (vals.length !== 4 || vals.some((v) => !(v >= 0)) || vals[2] > 1)
            error(`map=adsr takes four numbers: attack decay sustain release — seconds, and sustain a level 0…1 (map=adsr .01 .3 .5 .4)`, d.map.span);
    }
    for (const d of decls.values()) {
        if (d.map?.kind !== 'style')
            continue;
        for (const r of d.sum?.unknown ?? [])
            unknownCell(r.name, r.span);
        const vals = d.braid.kind === 'list' ? d.braid.tokens.map((t) => (t.atom.kind === 'note' ? t.atom.value : NaN)) : [];
        if (vals.length !== AXES.length || vals.some((v, i) => !(v >= AXES[i].range[0] && v <= AXES[i].range[1])))
            error(`map=style takes a value for each axis, in order: ${AXES.map((a) => `${a.name} (${a.range[0]} to ${a.range[1]})`).join(', ')} (map=style .3 .45 .55 .5, or sync=.3 harm=.45 bite=.55 mood=.5)`, d.map.span);
    }
    const readThrough = new Set([...decls.values()].flatMap((d) => (d.over ? [d.over.name] : [])));
    for (const d of decls.values()) {
        const r = d.step?.restart;
        if (!r || r.on || d.step.kind === 'tap' || readThrough.has(d.name) || [...readThrough].some((n) => n.startsWith(`${d.name}%`)))
            continue;
        warn(`%${r.n} begins a turning table's turns again, and nothing reads through &${d.name}: a line comes round on a tap, step=16n%2m (decision 113)`, r.span);
    }
    for (const d of decls.values()) {
        if (!d.helix)
            continue;
        const span = d.paramSpans.helix ?? d.span;
        if (!d.step)
            warn(`helix=${d.helix} climbs each lap &${d.name} plays, and it has no clock: give it one (step= or loop=)`, span);
        else if (readThrough.has(d.name))
            warn(`helix=${d.helix} climbs &${d.name}'s values as it plays, not as it is read through: a table read through turns with stride=`, span);
    }
    for (const d of decls.values()) {
        if (d.map?.kind !== 'ratios')
            continue;
        const vals = d.braid.kind === 'list' ? d.braid.tokens.map((t) => (t.atom.kind === 'note' ? t.atom.value : NaN)) : [];
        if (d.over !== null)
            error(`A grid (map=ratios) reads nothing: its braid is its tones`, d.map.span);
        else if (vals.length < 2 || vals.some((v, i) => !(v > 0) || (i > 0 && !(v > vals[i - 1]))))
            error(`map=ratios lists one period's tones as rising ratios, the last the period: map=ratios 1 9/8 5/4 4/3 3/2 5/3 15/8 2`, d.map.span);
    }
    for (const d of decls.values()) {
        if (d.map?.kind !== 'edo')
            continue;
        if (d.over !== null || d.braid.kind !== 'blank')
            error(`A grid (map=edo, map=ed(r)) reads nothing and has no braid: &${d.name} map=edo(19)`, d.map.span);
    }
    for (const d of decls.values()) {
        const t = d.over ? cells.get(d.over.name) : undefined;
        if (!t || t.kit || bands.has(t.name) || isStacks({ cells }, t.name))
            continue;
        const refs = refsOf(t);
        if (!refs.length || refs.every((r) => sections.get(r) === t.name) || ctx.broken.has(d.name))
            continue;
        const listed = [...new Set(refs)].map((r) => '&' + r).join(' ');
        warn(`&${t.name} is read as a table, but its cells (${listed}) aren't entries: a table is its numbers. To play cells one after another, splice them into a braid (&${d.name} ${listed}); choosing a melody per step isn't built yet (#29)`, d.over.span);
    }
    for (const [section, table] of sections)
        if (![...cells.values()].some((c) => c.step?.driver === section || Object.values(c.paramClocks).some((p) => p.driver === section)))
            warn(`&${section} is a section of &${table}, but nothing is stepped by it: step=&${section} on what it should play (or a name mistyped)`, decls.get(section).span);
    for (const d of decls.values()) {
        const t = d.map?.kind === 'table' ? cells.get(d.map.table.name) : undefined;
        if (t && (t.mix || t.sink || isMidiCard(t)))
            warn(`map=&${t.name}: a map reads a table's numbers, and &${t.name} is ${isMidiCard(t) ? 'a MIDI card' : t.sink ? 'the sound card' : 'a mix'}, which has none: nothing is mapped`, d.map.span);
    }
    for (const c of cells.values()) {
        const channel = c.map?.kind === 'midi' ? c.map.channel : null;
        if (channel === null)
            continue;
        const d = decls.get(c.name);
        const toks = d?.braid.kind === 'list' ? d.braid.tokens : [];
        toks.forEach((t) => {
            if (t.repeat > 1 && t.atom.kind !== 'rest')
                warn(`!${t.repeat} on a card with one channel (map=midi(${channel})): each note goes out ${t.repeat.toLocaleString('en')} times on it, at once — leave out the !${t.repeat}`, t.span);
        });
    }
    for (const table of new Set(sections.values()))
        if (![...decls.values()].some((d) => d.over?.name === table)) {
            const names = [...sections].filter(([, t]) => t === table).map(([section]) => section);
            const st = decls.get(names[0])?.step;
            const clock = st?.kind === 'driven' ? st.driver.name : 'bar';
            warn(`&${table} declares sections (${names.map((n) => '&' + n).join(' ')}), and nothing selects them: every part plays all the time. A selector reads the table and switches them, a step of the form at a time: &song over=&${table} step=&${clock}/16 0 [0,1]`, decls.get(table).span);
        }
    const farDegrees = Math.max(12, ...[...cells.values()].filter((c) => c.root).map((c) => c.cycle)) * FAR_OCTAVES;
    for (const c of cells.values()) {
        const d = decls.get(c.name);
        if (!d || c.implicit)
            continue;
        const toks = d.braid.kind === 'list' ? d.braid.tokens : [];
        c.units.forEach((u, i) => {
            const a = u.atom;
            if (a.kind !== 'ref' || !a.values || Math.abs(a.values.add) <= farDegrees)
                return;
            const moved = cells.get(a.name);
            warn(`degree(${moved?.lambda ? '&( … )' : '&' + a.name}, ${a.values.add}) moves it ${Math.abs(a.values.add).toLocaleString('en')} steps, over a hundred octaves: ${a.values.add > 0 ? 'its notes land above 20 kHz and are dropped' : 'its notes fall below hearing'}, nothing plays`, toks[i]?.span ?? c.span);
        });
        const laps = Math.abs(c.shift) / Math.max(1, c.units.length);
        if (laps > FAR_LAPS)
            warn(`shift=${c.shift} turns ${c.lambda ? 'an unnamed cell &( … )' : '&' + c.name} about ${Math.round(laps).toLocaleString('en')} laps, and every lap climbs a lap of the grid: its notes leave hearing`, d.paramSpans?.shift ?? d.span);
    }
}
const FAR_OCTAVES = 100;
const FAR_LAPS = 20;
export function ratioText(r) {
    if (Number.isInteger(r))
        return String(r);
    for (let q = 2; q <= 1000; q++) {
        const p = Math.round(r * q);
        if (Math.abs(p / q - r) < 1e-6)
            return `${p}/${q}`;
    }
    return String(r);
}
function stepWritten(st) {
    const chain = (ops) => ops.map((o) => `${o.op === '×' ? '*' : '/'}${o.n}`).join('');
    if (st.kind === 'tap')
        return `${st.meter ? `&${st.meter.name}:` : ''}${st.tap.written}${chain(st.chain)}`;
    if (st.kind === 'driven')
        return `${st.cycle ? `cycle(&${st.driver.name})` : `&${st.driver.name}`}${chain(st.chain)}`;
    if (st.kind === 'rate')
        return `${st.perSecond}`;
    return st.name;
}
