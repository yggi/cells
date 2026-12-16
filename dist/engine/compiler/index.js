import { HEAD_PROCESSORS } from "../attributes.js";
import { soundOf } from "../sounds.js";
import { context } from "./context.js";
import { declare } from "./declare.js";
import { builtinCard } from "./builtin.js";
import { sortOfCells, sorts } from "./sorts.js";
import { resolveCells } from "./resolve.js";
import { bindVoices } from "./bindings.js";
import { clockCells } from "./clocks.js";
import { checkCells, checkSplices, checkStrikes } from "./checks.js";
import { outputsOf } from "./outputs.js";
import { displayCells } from "./display.js";
import { checkRoles } from "./roles.js";
import { checkLimits } from "./limits.js";
import { sectioned } from "./sections.js";
import { banded, bandsOf, checkBands, performersOf } from "./band.js";
import { readSlots } from "./slots.js";
import { readDigits } from "./digits.js";
import { readBounds } from "./bounds.js";
import { restingParts, unplayed } from "./parts.js";
import { instrumentParams, instrumentsOf } from "./instruments.js";
const pluginsOf = (parsed) => new Map((parsed.plugins ?? []).map((p) => [p.name, p]));
export function compile(written, env, used = new Set()) {
    const { parsed, rested } = restingParts(readBounds(readDigits(readSlots(written))));
    const ctx = context(parsed, env);
    for (const [name, span] of rested)
        ctx.unknown.set(name, [span]);
    const declared = builtinCard(ctx, declare(ctx), used);
    const { decls, builtin } = declared;
    const typed = sorts(ctx, decls);
    const sortOf = sortOfCells(ctx, decls);
    const bands = bandsOf(ctx, decls);
    const resolved = resolveCells(ctx, declared, typed, sortOf);
    const bound = bindVoices(ctx, decls, resolved, typed);
    const timed = clockCells(ctx, decls, bound.cells);
    const { clocks } = timed;
    checkCells(ctx, decls, timed.cells, declared.sections, bands);
    checkSplices(ctx, decls, timed.cells, clocks);
    checkStrikes(ctx, decls, timed.cells, clocks);
    checkBands(ctx, decls, timed.cells, bands);
    const made = outputsOf(ctx, decls, timed.cells, clocks, bound);
    const { returns, resonances } = made;
    const outputs = banded(sectioned(made.outputs, timed.cells, declared.sections), timed.cells, bands);
    checkLimits(ctx, decls, timed.cells, clocks, outputs);
    unplayed(ctx, decls, timed.cells, outputs, clocks, new Set(parsed.offers ?? []));
    const cells = displayCells(instrumentParams(ctx, decls, timed.cells, outputs, bound.playings));
    checkRoles(ctx, declared, cells, clocks, pluginsOf(parsed), bands, instrumentsOf(outputs, cells));
    const performers = performersOf(ctx, decls, declared.implicit);
    const { diagnostics } = ctx;
    const ok = !diagnostics.some((x) => x.severity === 'error');
    diagnostics.sort((a, b) => a.span.line - b.span.line || a.span.col - b.span.col);
    const byPlace = (a, b) => a.line - b.line || a.col - b.col;
    const unknown = [...ctx.unknown].map(([name, at]) => ({ name, at: [...at].sort(byPlace) })).sort((a, b) => byPlace(a.at[0], b.at[0]));
    const off = new Set([...cells.values()].filter((c) => c.off).map((c) => `cell:${c.name}`));
    const num = (c, k, d) => (typeof c.params[k] === 'number' ? c.params[k] : d);
    const tapes = [...cells.values()]
        .filter((c) => typeof c.params.write === 'string' && !!cells.get(c.params.write)?.mix)
        .map((c) => ({
        name: c.name,
        source: c.params.write,
        length: num(c, 'length', 0),
        erase: Math.min(1, Math.max(0, num(c, 'erase', 1))),
        tone: num(c, 'tone', 7000),
        drive: num(c, 'drive', 0.15),
        hiss: num(c, 'hiss', 0),
        print: num(c, 'print', 0),
        printgap: num(c, 'printgap', 0.6),
        dropout: num(c, 'dropout', 0),
        ...(c.strip ? { strip: c.strip.map((x) => soundOf(x)) } : {}),
        heads: [...cells.values()]
            .filter((h) => h.params.play === c.name)
            .map((h) => ({
            head: h.name,
            at: num(h, 'at', 0),
            ...(soundOf(h.params.at) !== null ? { start: soundOf(h.params.at) } : {}),
            wander: num(h, 'wander', 0),
            wanderhz: num(h, 'wanderhz', 0.2),
            processors: Object.fromEntries(Object.entries(h.params).filter(([k]) => HEAD_PROCESSORS.has(k))),
        })),
    }));
    const plugins = pluginsOf(parsed);
    return {
        ok,
        cells,
        clocks,
        outputs,
        off,
        diagnostics,
        unknown,
        tapes,
        returns,
        resonances,
        plugins,
        performers,
        sections: declared.sections,
        ...(timed.mainMeter ? { mainMeter: timed.mainMeter } : {}),
        ...(timed.meters.length > 1 ? { meters: timed.meters } : {}),
        ...(declared.mainKey ? { mainKey: declared.mainKey } : {}),
        ...(builtin ? { builtinCard: builtin } : {}),
    };
}
