import { compileSource } from "../engine/compile.js";
import { renameCell, splitComment } from "../engine/edit.js";
import { fromLine } from "../engine/references.js";
import { expansion, fragmentHashE2, signatureOf } from "../engine/use.js";
import { parse, readFrom } from "../engine/parser/index.js";
import { braidReadsOf } from "../engine/compiler/builtin.js";
import { readsOf } from "../engine/reads.js";
import { kindsOf } from "../engine/kinds.js";
import { clockNeeds, holesOf, linesRead, meterMeets, readOnlyAsSound, standIn } from "./holes.js";
const HEAD = /^\s*&([A-Za-z_][A-Za-z0-9_]*)(?=\s|$)/;
const CONTINUES = /[+*,[]\s*$/;
export function declarations(text) {
    const out = [];
    let carry = null;
    for (const raw of text.split('\n')) {
        const code = splitComment(raw)[0];
        carry ??= { written: [], code: [] };
        carry.written.push(raw);
        carry.code.push(code);
        if (CONTINUES.test(code))
            continue;
        const whole = carry.code.join(' ').trim().split(/\s+/).join(' ');
        const name = HEAD.exec(whole)?.[1];
        if (name && readFrom(whole) === undefined)
            out.push({ name, written: carry.written.join('\n'), code: whole });
        carry = null;
    }
    return out;
}
function lru(limit, make) {
    const cache = new Map();
    return (key) => {
        if (cache.has(key)) {
            const hit = cache.get(key);
            cache.delete(key);
            cache.set(key, hit);
            return hit;
        }
        const made = make(key);
        cache.set(key, made);
        if (cache.size > limit)
            cache.delete(cache.keys().next().value);
        return made;
    };
}
const declared = lru(512, (text) => {
    const lines = declarations(text);
    return { lines, byName: new Map(lines.map((l) => [l.name, l])) };
});
const collisions = (lines, bench) => lines.filter((l) => bench.has(l.name) && bench.get(l.name).code !== l.code).map((l) => l.name);
export const collides = (fragment, workbench) => collisions(declared(fragment).lines, declared(workbench).byName).length > 0;
const namesIn = (text) => new Set(text
    .split('\n')
    .flatMap((line) => [...splitComment(line)[0].matchAll(/&([A-Za-z_][A-Za-z0-9_]*)/g)])
    .map((m) => m[1] ?? ''));
const useLines = (text) => text
    .split('\n')
    .map((raw) => splitComment(raw)[0].trim().split(/\s+/).join(' '))
    .filter((code) => readFrom(code)?.kind === 'use');
export function unionOf(fragment, workbench) {
    return unionByName(fragment, workbench);
}
function unionByName(fragment, workbench) {
    const bench = declared(workbench).byName;
    const taken = new Set([...namesIn(workbench), ...namesIn(fragment)]);
    const renamed = new Map();
    for (;;) {
        let text = fragment;
        for (const [from, to] of renamed)
            text = renameCell(text, from, to);
        const lines = declarations(text);
        const collide = collisions(lines, bench);
        if (!collide.length) {
            const shared = lines.filter((l) => bench.has(l.name)).map((l) => l.name);
            const benchUses = new Set(useLines(workbench));
            const uses = useLines(fragment).filter((u) => !benchUses.has(u));
            const kept = [...uses, ...lines.filter((l) => !shared.includes(l.name)).map((l) => l.written)];
            const head = workbench.replace(/\s+$/, '');
            const amp = (names) => names.map((n) => `&${n}`);
            return {
                text: [...(head ? [head] : []), ...kept].join('\n'),
                renamed: new Map([...renamed].map(([from, to]) => [`&${from}`, `&${to}`])),
                shared: amp(shared),
                names: amp([...new Set(lines.map((l) => l.name))]),
            };
        }
        for (const name of collide) {
            let k = 2;
            while (taken.has(`${name}${k}`))
                k++;
            taken.add(`${name}${k}`);
            renamed.set(name, `${name}${k}`);
        }
    }
}
function meets(result, { need, tap }) {
    const name = need.meter ? need.meter.slice(1) : result.mainMeter;
    const meter = name === undefined ? null : result.cells.get(name)?.meter;
    return !!meter && meterMeets(need, meter, tap);
}
const unknownCells = (result) => result.unknown.map((u) => `&${u.name}`);
const STAND_IN_SAID = /^(&\w+) (?:is only on a MIDI card: its sound|is named as General MIDI's drum)/;
const sameDiagnostic = (a, b) => a.severity === b.severity && a.message === b.message && a.span.line === b.span.line && a.span.col === b.span.col;
function fitByName(fragment, workbench, compiledBy, resolve) {
    const compiled = compiledBy ?? ((text) => compileSource(text, undefined, resolve ? { resolve } : {}));
    const holes = holesOf(fragment, compiled, resolve);
    const bench = compiled(workbench);
    const benchNames = new Set([...declarations(workbench).map((l) => `&${l.name}`), ...(bench.takes ?? []).flatMap((u) => u.gave)]);
    const unfilled = holes.uses.filter((name) => (name === 'key' ? !bench.mainKey : !benchNames.has(name)));
    const sounds = unfilled.filter((name) => holes.sounds.includes(name));
    const missing = unfilled.filter((name) => !sounds.includes(name));
    const read = linesRead(fragment, resolve);
    const sound = readOnlyAsSound(parse(read).cells);
    const union = unionByName(fragment, workbench);
    const aloneStand = holes.sounds.map(standIn);
    const alone = clockNeeds([read, ...aloneStand].join('\n'), compiled([fragment, ...aloneStand].join('\n')));
    const unmet = alone.filter((t) => !meets(bench, t)).map((t) => t.need);
    const failed = { fits: false, union, missing, sounds, unmet };
    if (missing.length || unmet.length)
        return failed;
    const benchDecls = parse(workbench).cells;
    const benchSound = readOnlyAsSound(benchDecls);
    const benchHoles = [...new Set(benchDecls.flatMap((d) => braidReadsOf(d)).map((n) => `&${n}`))].filter((n) => !benchNames.has(n) && !union.names.includes(n) && benchSound(n));
    const benchStand = benchHoles.map(standIn);
    const benchResult = benchStand.length ? compiled([workbench, ...benchStand].join('\n')) : bench;
    const judged = () => [union.text, ...new Set([...sounds.map(standIn), ...benchStand])].join('\n');
    let result = compiled(judged());
    for (;;) {
        const more = unknownCells(result).filter((n) => sound(n) && !sounds.includes(n) && !benchNames.has(n) && !union.names.includes(n));
        if (!more.length)
            break;
        sounds.push(...more);
        result = compiled(judged());
    }
    sounds.sort();
    const before = [...benchResult.diagnostics];
    const standNames = new Set([...sounds, ...benchStand.map((l) => l.split(' ')[0])].map((n) => (n.startsWith('&') ? n : `&${n}`)));
    const diagnostics = result.diagnostics.filter((d) => {
        const m = STAND_IN_SAID.exec(d.message);
        if (m && standNames.has(m[1]))
            return false;
        const i = before.findIndex((b) => sameDiagnostic(b, d));
        if (i < 0)
            return true;
        before.splice(i, 1);
        return false;
    });
    const bare = (names) => new Set(names.map((n) => n.slice(1)));
    const own = bare(union.names.filter((n) => !union.shared.includes(n)));
    const unmetThere = clockNeeds(judged(), result, bare(union.names), own)
        .filter((t) => !meets(result, t))
        .map((t) => t.need);
    return { fits: !diagnostics.length && !unmetThere.length, union, missing, sounds, unmet: unmetThere, diagnostics };
}
export const cachedCompile = (limit = 512) => lru(limit, (text) => compileSource(text));
export function cachedFit(resolve, limit = 512) {
    const own = new Map();
    const resolving = (id, hash) => own.get(id) ?? resolve(id, hash);
    const compiled = lru(limit, (text) => compileSource(text, undefined, { resolve: resolving }));
    const fit = lru(limit, (key) => {
        const { id, workbench, main } = JSON.parse(key);
        return fitsAs(id, workbench, { resolve: resolving, compiled, ...(main === null ? {} : { main }) });
    });
    return (text, workbench, main) => {
        const id = `fit_${fragmentHashE2(text).slice(3)}`;
        own.set(id, text);
        return fit(JSON.stringify({ id, workbench, main: main ?? null }));
    };
}
function refOf(ref, options) {
    if (typeof ref === 'string')
        return { id: ref, options };
    const id = `fit_${fragmentHashE2(ref.text).slice(3)}`;
    const resolve = (other, hash) => (other === id ? ref.text : options.resolve(other, hash));
    return { id, options: { ...options, resolve, ...(ref.head === undefined ? {} : { head: ref.head }) } };
}
const ID_ARGS = /^([^(]*)\((.*)\)$/;
const PART = /^([^(/]+)\/([^(]+)$/;
function takeLine(given, whole, args, main) {
    const part = PART.exec(whole);
    const id = part ? part[1] : whole;
    const heads = part && given.length === 1 && given[0] !== `&${part[2]}` && !given[0].includes('=') ? [`${given[0]}=${part[2]}`] : given;
    const m = ID_ARGS.exec(id);
    const own = m ? listed(m[2]) : [];
    const named = (pair) => ({ name: pair.slice(0, pair.indexOf('=')).trim(), value: pair.slice(pair.indexOf('=') + 1).trim() });
    return fromLine({
        names: heads.map((h) => h.split('=')[0]),
        takes: heads.map((h) => (h.includes('=') ? `&${h.split('=')[1]}` : h)),
        id: m ? m[1] : id,
        args: [...own.map(named), ...Object.entries(args ?? {}).map(([name, value]) => ({ name, value }))],
        main,
    });
}
function listed(inner) {
    const out = [];
    let depth = 0;
    let quoted = false;
    let start = 0;
    for (let i = 0; i <= inner.length; i++) {
        const c = inner[i];
        if (c === undefined || (c === ',' && !quoted && depth === 0)) {
            if (inner.slice(start, i).trim())
                out.push(inner.slice(start, i).trim());
            start = i + 1;
        }
        else if (c === '"')
            quoted = !quoted;
        else if (!quoted && '([{'.includes(c))
            depth++;
        else if (!quoted && ')]}'.includes(c))
            depth--;
    }
    return out;
}
const compilerOf = (resolve, compiled) => (text) => compiled ? compiled(text, resolve) : compileSource(text, undefined, { resolve });
function newDiagnostics(result, before) {
    const left = [...before];
    return result.diagnostics.filter((d) => {
        const i = left.findIndex((b) => sameDiagnostic(b, d));
        if (i < 0)
            return true;
        left.splice(i, 1);
        return false;
    });
}
function mainOn(bench, id, heads, args, compiled, stand, resolve) {
    const alone = compiled([bench, ...stand].join('\n'));
    const standNames = new Set(stand.map((l) => l.split(' ')[0]));
    const compiles = (cell) => !newDiagnostics(compiled([bench, takeLine(heads, id, args, cell), ...stand].join('\n')), alone.diagnostics).filter((d) => !standNames.has(STAND_IN_SAID.exec(d.message)?.[1] ?? '')).length;
    const seen = workbenchKinds.get(alone) ?? { written: new Map(parse(bench).cells.map((d) => [d.name, d])), kindOf: kindsOf(alone) };
    workbenchKinds.set(alone, seen);
    const { written, kindOf } = seen;
    const kind = (name) => {
        const d = written.get(name);
        if ((name === alone.mainMeter && d?.step && !d.step.whole) || (d?.braid.kind === 'list' && d.braid.perBeat !== undefined))
            return 'meter';
        const k = kindOf(name);
        return k === 'meter' ? 'table' : k;
    };
    let paths = null;
    const readsOfMain = () => {
        if (paths)
            return paths;
        const byResolve = mainReadsCache.get(resolve) ?? new Map();
        mainReadsCache.set(resolve, byResolve);
        const key = `${id}\u0000${JSON.stringify(args ?? null)}`;
        paths = byResolve.get(key) ?? mainReads(takeLine(heads, id, args, `&${MAIN_STAND_IN}`), resolve);
        byResolve.set(key, paths);
        return paths;
    };
    const stack = (name) => {
        const b = written.get(name)?.braid;
        return b?.kind === 'list' && b.tokens.length === 1 && b.tokens[0].atom.kind === 'chord';
    };
    const meets = (cell) => readAsItIs(kind(cell.slice(1)), alone.cells.get(cell.slice(1))?.steps ?? 0, stack(cell.slice(1)), readsOfMain) && compiles(cell);
    const offers = parse(bench).offers;
    const named = offers?.length ? offers.map((n) => `&${n}`) : declarations(bench).map((l) => `&${l.name}`);
    const meeting = [];
    for (const n of named)
        if (!heads.includes(n) && meets(n) && meeting.push(n) > 1)
            return null;
    return meeting[0] ?? null;
}
const CLOCK = /^(step|paramClocks)(\.|$)/;
const TABLE = /^over$/;
const workbenchKinds = new WeakMap();
const mainReadsCache = new WeakMap();
const MAIN_STAND_IN = 'fitMainArgument';
function mainReads(text, resolve) {
    const own = new Set(parse(text).cells.map((d) => d.name));
    const copy = parse(expansion(text, { resolve }).text).cells.filter((d) => !own.has(d.name));
    const played = (d) => (typeof d.params.play === 'string' && /^&?([A-Za-z_]\w*)/.exec(d.params.play)?.[1] === MAIN_STAND_IN ? ['play'] : []);
    const readers = new Map();
    for (const d of copy)
        for (const r of readsOf(d))
            if (r.path.startsWith('braid.'))
                readers.set(r.name, [...(readers.get(r.name) ?? []), { by: d.name, spliced: !r.path.includes('.exprs.') }]);
    const held = (name, seen = new Set()) => {
        if (seen.has(name))
            return false;
        seen.add(name);
        return (readers.get(name) ?? []).some((r) => r.spliced || held(r.by, seen));
    };
    return copy.flatMap((d) => [
        ...readsOf(d)
            .filter((r) => r.name === MAIN_STAND_IN)
            .map((r) => (r.path.includes('.exprs.') && held(d.name) ? `${r.path}${HELD}` : r.path)),
        ...played(d),
    ]);
}
const HELD = '#held';
function readAsItIs(kind, steps, stack, paths) {
    if (kind === 'text')
        return false;
    if (kind === 'table' || kind === 'line' || kind === 'blank' || (kind === 'steps' && steps > 1))
        return true;
    const read = paths();
    if (kind === 'meter')
        return read.length > 0 && read.every((p) => CLOCK.test(p) || (p.includes('.exprs.') && !p.endsWith(HELD)));
    if (kind === 'steps' && steps === 1)
        return read.every((p) => p === 'tonic' || (stack && TABLE.test(p)));
    return read.every((p) => !TABLE.test(p) && p !== 'play');
}
function clearOf(bench, name) {
    const taken = namesIn(bench);
    const bare = name.replace(/^&/, '');
    if (!taken.has(bare))
        return `&${bare}`;
    let k = 2;
    while (taken.has(`${bare}${k}`))
        k++;
    return `&${bare}${k}`;
}
export function useOn(bench, ref, options) {
    const { id, options: read } = refOf(ref, options);
    return useById(bench, id, read);
}
function useById(bench, id, options) {
    const compiled = compilerOf(options.resolve, options.compiled);
    const text = options.resolve(id);
    const head = bench.replace(/\s+$/, '');
    const written = (line) => [...(head ? [head] : []), line].join('\n');
    const usedBy = (whole) => compiled(whole).takes?.at(-1) ?? null;
    const signature = text === null ? null : signatureOf(text);
    if (text === null || !signature) {
        const line = `* from ${id}`;
        return { text: written(line), line, heads: [], main: null, used: text === null ? null : usedBy(written(line)), resolve: options.resolve };
    }
    const heads = signature.names.length === 1 ? [options.head ?? clearOf(bench, signature.names[0])] : signature.names.map((h) => clearOf(bench, h));
    const stand = holesOf(text, compiled, options.resolve)
        .sounds.filter((s) => !namesIn(bench).has(s.slice(1)))
        .map(standIn);
    const main = options.main ?? (signature.main ? mainOn(bench, id, heads, options.args, compiled, stand, options.resolve) : null);
    const left = signature.names.length === 1 ? heads : heads.map((h, i) => (h === signature.names[i] ? h : `${h}=${signature.names[i].slice(1)}`));
    const line = takeLine(left, id, options.args, main);
    return { text: written(line), line, heads, main, used: usedBy(written(line)), resolve: options.resolve };
}
export function fitsAs(ref, bench, options) {
    const { id, options: read } = refOf(ref, options);
    return fitsById(id, bench, read);
}
function fitsById(id, bench, options) {
    const compiled = compilerOf(options.resolve, options.compiled);
    const text = options.resolve(id);
    if (text === null)
        return { fits: false, text: bench, use: null, missing: [], sounds: [], unmet: [], resolve: options.resolve };
    const signature = signatureOf(text);
    if (!signature) {
        const f = fitByName(text, bench, compiled, options.resolve);
        return {
            fits: f.fits,
            text: f.union.text,
            use: null,
            union: f.union,
            missing: f.missing,
            sounds: f.sounds,
            unmet: f.unmet,
            ...(f.diagnostics ? { diagnostics: f.diagnostics } : {}),
            resolve: options.resolve,
        };
    }
    const use = useById(bench, id, { ...options, compiled });
    if (signature.main && use.main === null)
        return { fits: false, text: use.text, use, missing: [signature.main], sounds: [], unmet: [], resolve: options.resolve };
    const benchNames = new Set(namesIn(bench));
    const sounds = holesOf(text, compiled, options.resolve)
        .sounds.filter((s) => !benchNames.has(s.slice(1)))
        .sort();
    const stand = sounds.map(standIn);
    const judged = [use.text, ...stand].join('\n');
    const result = compiled(judged);
    const standNames = new Set(sounds);
    const diagnostics = newDiagnostics(result, compiled([bench, ...stand].join('\n')).diagnostics).filter((d) => {
        const m = STAND_IN_SAID.exec(d.message);
        return !(m && standNames.has(m[1]));
    });
    const gave = new Set((use.used?.gave ?? []).map((n) => n.slice(1)));
    const unmet = clockNeeds(expansion(judged, { resolve: options.resolve }).text, result, gave, gave)
        .filter((t) => !meets(result, t))
        .map((t) => t.need);
    return { fits: !diagnostics.length && !unmet.length, text: use.text, use, missing: [], sounds, unmet, diagnostics, resolve: options.resolve };
}
