import { spoken } from "./spoken.js";
import { parse } from "./parser/index.js";
import { compile as compileIn } from "./compiler/index.js";
import { fillBuilt } from "./compiler/built.js";
import { readSlots } from "./compiler/slots.js";
import { clocking } from "./clocking.js";
import { mainLength, pieceTime } from "./duration.js";
import { codeShifts, DEFAULT_ENV } from "./program.js";
import { readStyles } from "./styles.js";
import { expansion, hasFrom } from "./use.js";
import { splitComment } from "./edit.js";
import { chordCell, readingLines } from "./reading.js";
function compile(parsed, env = DEFAULT_ENV, used) {
    const slotted = readSlots(fillBuilt(parsed));
    const held = readStyles(slotted, null);
    const first = compileIn(held.parsed, env, used);
    if (!held.glides)
        return first;
    const scope = scopeOf(first);
    return scope ? compileIn(readStyles(slotted, scope).parsed, env, used) : first;
}
function scopeOf(result) {
    const seconds = result.ok ? mainLength(pieceTime(result)) : null;
    if (!seconds || !Number.isFinite(seconds) || seconds <= 0)
        return null;
    const meter = result.mainMeter;
    if (!meter || !result.clocks.has(meter))
        return { seconds };
    const perBar = result.cells.get(meter)?.units.length ?? 0;
    if (!perBar)
        return { seconds };
    const bars = clocking(result, codeShifts(result)).map(meter).stepAt(seconds) / perBar;
    return Math.abs(bars - Math.round(bars)) < 1e-6 && Math.round(bars) > 0 ? { bars: Math.round(bars) } : { seconds };
}
export function compileSource(written, env = DEFAULT_ENV, options = {}) {
    const result = said(options.reading ? withReading(written, env, options, options.reading) : compiled(written, env, options));
    const trim = options.trim;
    if (trim === undefined || trim === 1)
        return result;
    if (!(Number.isFinite(trim) && trim > 0))
        throw new RangeError(`a trim is the loudness check's gain, a number above 0, not ${trim}`);
    return { ...result, trim };
}
function withReading(written, env, options, reading) {
    const go = (readChord) => {
        let voices = { bars: '', chords: null };
        const result = compiled(written, env, options, (text) => {
            const card = parse(text).cells.some((c) => c.map?.kind === 'sample' || c.map?.kind === 'midi');
            const made = readingLines(written, reading, readChord, card);
            voices = made.voices;
            return made.lines;
        });
        return { result, voices };
    };
    let made = go(true);
    const cell = chordCell(reading.chord);
    if (made.voices.chords && made.result.unknown.some((u) => u.name === cell))
        made = go(false);
    return { ...made.result, reading: made.voices };
}
function said(result) {
    if (!result.diagnostics.some((d) => d.message.includes('λ')))
        return result;
    return { ...result, diagnostics: result.diagnostics.map((d) => ({ ...d, message: spoken(d.message) })) };
}
function compiled(written, env, options, after) {
    const plus = (text) => (after ? [text, ...after(text)].join('\n') : text);
    const source = written;
    if (!hasFrom(source)) {
        const text = plus(source);
        return withCodes(compile(parse(text), env), text, options.plugins);
    }
    const x = expansion(source, options);
    const text = plus(x.text);
    const result = withCodes(compile(parse(text), env, x.given), text, options.plugins);
    const lines = source.split('\n');
    const inFragment = [...result.cells.values()].flatMap((c) => c.frees.filter((f) => !(lines[f.span.line - 1] ?? '').slice(f.span.col - 1).startsWith('free(')).map((f) => ({ c, f })));
    const fromFragment = inFragment.map(({ c, f }) => ({
        severity: 'warning',
        message: `&${c.name}'s free(${f.value}, …) is written inside the fragment it comes from, where nothing can hold it: declare a parameter there (&head from (&${f.param ?? f.key})) and pass the piece's own free() to it`,
        span: x.through(f.span.line) ?? f.span,
    }));
    const diagnostics = [...x.diagnostics, ...fromFragment, ...result.diagnostics.map((d) => ({ ...d, span: x.through(d.span.line) ?? d.span }))].sort((a, b) => a.span.line - b.span.line || a.span.col - b.span.col);
    return { ...result, ok: !diagnostics.some((d) => d.severity === 'error'), diagnostics, takes: x.takes, ...(x.origins.size ? { origins: x.origins } : {}) };
}
function withCodes(result, text, plugins = []) {
    if (![...result.cells.values()].some((c) => c.fill))
        return result;
    const lines = text.split('\n');
    const codes = new Map([...result.cells.values()].map((c) => [c.name, splitComment(lines[c.span.line - 1] ?? '')[0].trim()]));
    return { ...result, codes, ...(plugins.length ? { pluginFragments: new Map(plugins.map((f) => [f.fragment, f])) } : {}) };
}
