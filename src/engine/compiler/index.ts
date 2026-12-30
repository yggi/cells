/**
 * compile(): a parsed piece as cells over grids, clocks and outputs, in phases run in this order
 * (the order of the diagnostics too). Each takes what it reads and returns what it makes; the cells
 * pass from phase to phase, each refining phase handing on a new map. They share only the
 * diagnostics and the environment (context.ts).
 */
import type { ParseResult, Span } from '../ast';
import { soundOf } from '../sounds';
import type { AudioTape, CompileResult, Env, ResolvedCell } from '../program';
import type { ShowPlugin } from '../plugins';
import { context } from './context';
import { declare } from './declare';
import { builtinCard } from './builtin';
import { sortOfCells, sorts, soundsIn } from './sorts';
import { resolveCells } from './resolve';
import { bindVoices } from './bindings';
import { clockCells } from './clocks';
import { checkCells, checkSplices, checkStrikes } from './checks';
import { outputsOf } from './outputs';
import { displayCells } from './display';
import { checkRoles } from './roles';
import { checkLimits } from './limits';
import { sectioned } from './sections';
import { banded, bandsOf, checkBands, performersOf } from './band';
import { readSlots } from './slots';
import { readDigits } from './digits';
import { readBounds } from './bounds';
import { readTurns } from './turns';
import { finestOf, readSumLines } from './sumlines';
import { restingParts, unplayed } from './parts';
import { checkInstruments, instrumentsOf } from './instruments';

/** The plugins a piece carries, its own blocks (decision 011): a frontend's own plugins are the frontend's (decision 086). */
const pluginsOf = (parsed: ParseResult): ReadonlyMap<string, ShowPlugin> => new Map((parsed.plugins ?? []).map((p) => [p.name, p]));

/** A parsed piece, compiled; `used` names the cells a `from` line gave it (decision 054), which the built-in card doesn't hear. */
export function compile(written: ParseResult, env: Env, used: ReadonlySet<string> = new Set(), starts?: ReadonlyMap<string, string>): CompileResult {
  // (a pick by name, &env[sustain], read as its slot's position first: decision 063; a digit by name, &bar.beat, as the
  // unnamed cell that counts it: decision 111)
  // (and a part of a cell a number is moved by, as a cell of its own: decision 151)
  // (and a part a gate plays that no line writes rests: decision 063 §4)
  // (and a named sum of notes the line it is: decision 153)
  const read = readBounds(readDigits(readSlots(written)));
  const summed = readSumLines(read, (decls) => soundsIn(decls, context(read, env).rateOf), starts ?? new Map());
  const { parsed, rested } = restingParts(readTurns(summed));
  const ctx = context(parsed, env);
  // (a part that rests is declared nowhere all the same: a hole, as an unknown name is, but no error)
  for (const [name, span] of rested) ctx.unknown.set(name, [span]);
  // (no card written: the built-in one, decision 028)
  const declared = builtinCard(ctx, declare(ctx), used);
  const { decls, builtin } = declared;
  const typed = sorts(ctx, decls);
  const sortOf = sortOfCells(ctx, decls);
  // (tables of performers a selector switches: decision 061)
  const bands = bandsOf(ctx, decls);
  const resolved = resolveCells(ctx, declared, typed, sortOf);
  const bound = bindVoices(ctx, decls, resolved, typed);
  const timed = clockCells(ctx, decls, bound.cells);
  const { clocks } = timed;
  // (a sum of notes is the line of its finest term, which only the clocks say: where another was taken, compiled again)
  const sums = finestOf(decls, timed.cells, clocks);
  if (!starts && sums.starts.size) return compile(written, env, used, sums.starts);
  for (const [d, a, b] of sums.even)
    ctx.error(`&${d.name} adds &${a} and &${b}, which would both start its notes, at the same rate: make one coarser (it then holds under the other)`, d.span);
  checkCells(ctx, decls, timed.cells, declared.sections, bands);
  checkSplices(ctx, decls, timed.cells, clocks);
  checkStrikes(ctx, decls, timed.cells, clocks);
  checkBands(ctx, decls, timed.cells, bands);
  const made = outputsOf(ctx, decls, timed.cells, clocks, bound);
  // (decision 016) what a section steps plays while a selector reading its table picks it
  // (decision 061) what a performer in a band plays sounds while a selector reading the band picks it
  const outputs = banded(sectioned(made.outputs, timed.cells, declared.sections), timed.cells, bands);
  checkLimits(ctx, decls, timed.cells, clocks, outputs);
  // (a line nothing plays or reads is silent, and said: decision 063 §4)
  unplayed(ctx, decls, timed.cells, outputs, clocks, new Set(parsed.offers ?? []));
  // (an instrument's sound parameters act on its sum: decision 067)
  const instruments = instrumentsOf([...outputs, ...made.rings], timed.cells);
  checkInstruments(ctx, decls, instruments);
  const cells = displayCells(timed.cells);
  checkRoles(ctx, declared, cells, clocks, pluginsOf(parsed), bands, instruments);
  // (the gates, as performers, and their roles: decisions 058 and 061)
  const performers = performersOf(ctx, decls, declared.implicit);

  const { diagnostics } = ctx;
  const ok = !diagnostics.some((x) => x.severity === 'error');
  diagnostics.sort((a, b) => a.span.line - b.span.line || a.span.col - b.span.col);
  // (by first use, as the messages read once the diagnostics are sorted)
  const byPlace = (a: Span, b: Span) => a.line - b.line || a.col - b.col;
  const unknown = [...ctx.unknown].map(([name, at]) => ({ name, at: [...at].sort(byPlace) })).sort((a, b) => byPlace(a.at[0]!, b.at[0]!));
  const off = new Set([...cells.values()].filter((c) => c.off).map((c) => `cell:${c.name}`));
  // sound tapes: a tape whose write= is a mix — its loop, its colour, its heads
  const num = (c: ResolvedCell, k: string, d: number) => (typeof c.params[k] === 'number' ? (c.params[k] as number) : d);
  const tapes: AudioTape[] = [...cells.values()]
    .filter((c) => typeof c.params.write === 'string' && !!cells.get(c.params.write as string)?.mix)
    .map((c) => ({
      name: c.name,
      source: c.params.write as string,
      length: num(c, 'length', 0),
      erase: Math.min(1, Math.max(0, num(c, 'erase', 1))),
      tone: num(c, 'tone', 7000),
      drive: num(c, 'drive', 0.15),
      hiss: num(c, 'hiss', 0),
      print: num(c, 'print', 0),
      printgap: num(c, 'printgap', 0.6),
      dropout: num(c, 'dropout', 0),
      ...(c.strip ? { strip: c.strip.map((x) => soundOf(x)!) } : {}),
      heads: [...cells.values()]
        .filter((h) => h.params.play === c.name)
        .map((h) => ({
          head: h.name,
          at: num(h, 'at', 0),
          ...(soundOf(h.params.at) !== null ? { start: soundOf(h.params.at)! } : {}),
          wander: num(h, 'wander', 0),
          wanderhz: num(h, 'wanderhz', 0.2),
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
    rings: made.rings,
    plugins,
    performers,
    sections: declared.sections,
    ...(timed.mainMeter ? { mainMeter: timed.mainMeter } : {}),
    ...(timed.meters.length > 1 ? { meters: timed.meters } : {}),
    ...(declared.mainKey ? { mainKey: declared.mainKey } : {}),
    ...(builtin ? { builtinCard: builtin } : {}),
  };
}
