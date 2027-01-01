/** compile(): a parsed piece as a program (program.ts), in phases (compiler/). */
import { spoken } from './spoken';
import type { ParseResult } from './ast';
import { parse } from './parser';
import { compile as compileIn } from './compiler';
import { fillBuilt } from './compiler/built';
import { readBrackets } from './compiler/brackets';
import { readSlots } from './compiler/slots';
import { clocking } from './clocking';
import { mainLength, pieceTime } from './duration';
import { codeShifts, DEFAULT_ENV, type CompileOptions, type CompileResult, type Env } from './program';
import { readStyles, type Scope } from './styles';
import { expansion, hasFrom } from './use';
import { compileThrough, hasThrough } from './through';
import { splitComment } from './edit';
import { chordCell, readingLines, type ReadingOption, type ReadingVoices } from './reading';

/** A parsed piece, compiled: the phases are in compiler/ (index.ts says their order). */
function compile(parsed: ParseResult, env: Env = DEFAULT_ENV, used?: ReadonlySet<string>): CompileResult {
  // a style a voice reads by axis (decision 063, styles.ts): its picks read first, then a cell for each
  // (a number read from a cell as the piece is built is written into its line first, decision 107)
  const slotted = readBrackets(readSlots(fillBuilt(parsed)));
  const held = readStyles(slotted, null);
  const first = compileIn(held.parsed, env, used);
  if (!held.glides) return first;
  // (a range of styles glides over the piece: compiled with its start held, the piece's length read, compiled again)
  const scope = scopeOf(first);
  return scope ? compileIn(readStyles(slotted, scope).parsed, env, used) : first;
}

/** The piece's length (`mainLength`), in bars of its meter where it has one, else in seconds; null where it has none. */
function scopeOf(result: CompileResult): Scope | null {
  const seconds = result.ok ? mainLength(pieceTime(result)) : null;
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return null;
  const meter = result.mainMeter;
  if (!meter || !result.clocks.has(meter)) return { seconds };
  // (a bar is the meter's own steps: meter("5/4") five of them)
  const perBar = result.cells.get(meter)?.units.length ?? 0;
  if (!perBar) return { seconds };
  const bars = clocking(result, codeShifts(result)).map(meter).stepAt(seconds) / perBar;
  return Math.abs(bars - Math.round(bars)) < 1e-6 && Math.round(bars) > 0 ? { bars: Math.round(bars) } : { seconds };
}

/**
 * A piece's text, compiled. Its `from` lines (decision 054) are read through `options.resolve`, and its lockfile's hashes
 * (`options.locked`): what compiles is the expansion (`use.ts`), and what a used line says is said on the `from` line it
 * came through.
 */
export function compileSource(written: string, env: Env = DEFAULT_ENV, options: CompileOptions = {}): CompileResult {
  const result = said(options.reading ? withReading(written, env, options, options.reading) : compiled(written, env, options));
  const trim = options.trim;
  if (trim === undefined || trim === 1) return result;
  if (!(Number.isFinite(trim) && trim > 0)) throw new RangeError(`a trim is the loudness check's gain, a number above 0, not ${trim}`);
  return { ...result, trim };
}

/**
 * A text compiled with the reading's lines after it (#917, `reading.ts`), and the voices they sound on. A chord cell the text
 * doesn't define, `from` lines included, is read as none: the text is compiled again without its lines.
 */
function withReading(written: string, env: Env, options: CompileOptions, reading: ReadingOption): CompileResult {
  const go = (readChord: boolean) => {
    let voices: ReadingVoices = { bars: '', chords: null };
    const result = compiled(written, env, options, (text) => {
      // (a text that writes no card is heard through the built-in one: the reading's lines write none either, or it would have none)
      const card = parse(text).cells.some((c) => c.map?.kind === 'sample' || c.map?.kind === 'midi');
      const made = readingLines(written, reading, readChord, card);
      voices = made.voices;
      return made.lines;
    });
    return { result, voices };
  };
  let made = go(true);
  const cell = chordCell(reading.chord);
  if (made.voices.chords && made.result.unknown.some((u) => u.name === cell)) made = go(false);
  return { ...made.result, reading: made.voices };
}

/** A result whose messages say a generated name as where its cell is written, never as the name (#744, `spoken`). */
function said(result: CompileResult): CompileResult {
  if (!result.diagnostics.some((d) => d.message.includes('λ'))) return result;
  return { ...result, diagnostics: result.diagnostics.map((d) => ({ ...d, message: spoken(d.message) })) };
}

function compiled(written: string, env: Env, options: CompileOptions, after?: (text: string) => readonly string[]): CompileResult {
  // (a voice through processors, decision 148: each a from line after the text, over what the voice was given)
  if (hasThrough(written))
    return compileThrough(
      written,
      options,
      env.A4,
      (lines, opts) => inFull([written, ...lines].join('\n'), env, opts, after),
      (page, opts) => inFull(page, env, opts),
    );
  return inFull(written, env, options, after);
}

/** A text compiled as its lines say, with what its voices go through left aside. */
function inFull(written: string, env: Env, options: CompileOptions, after?: (text: string) => readonly string[]): CompileResult {
  // (lines after the text, the reading's: after its expansion too, so no line of the text's, or of a fragment's, moves)
  const plus = (text: string) => (after ? [text, ...after(text)].join('\n') : text);
  const source = written;
  if (!hasFrom(source)) {
    const text = plus(source);
    return withCodes(compile(parse(text), env), text, options.plugins);
  }
  const x = expansion(source, options);
  const text = plus(x.text);
  const result = withCodes(compile(parse(text), env, x.given), text, options.plugins);
  const diagnostics = [...x.diagnostics, ...result.diagnostics.map((d) => ({ ...d, span: x.through(d.span.line) ?? d.span }))].sort(
    (a, b) => a.span.line - b.span.line || a.span.col - b.span.col,
  );
  return { ...result, ok: !diagnostics.some((d) => d.severity === 'error'), diagnostics, takes: x.takes, expanded: text, ...(x.origins.size ? { origins: x.origins } : {}) };
}

/**
 * A program with each cell's line of code, where it has fills: what realize compiles a stream's laps from (#792); and the
 * host's plugins it was compiled with, which realize plays them with (6e).
 */
function withCodes(result: CompileResult, text: string, plugins: CompileOptions['plugins'] = []): CompileResult {
  if (![...result.cells.values()].some((c) => c.fill)) return result;
  const lines = text.split('\n');
  const codes = new Map([...result.cells.values()].map((c) => [c.name, splitComment(lines[c.span.line - 1] ?? '')[0].trim()] as const));
  return { ...result, codes, ...(plugins.length ? { pluginFragments: new Map(plugins.map((f) => [f.fragment, f] as const)) } : {}) };
}
