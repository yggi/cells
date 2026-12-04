/**
 * A digit by name (decision 111): `&bar.beat`, the beat of the bar it is on, 0 on the downbeat. The parser reads the name
 * (`Ref.digit`); before anything else compiles, the reference becomes one to an unnamed cell that counts the digit,
 * `step=&bar:beat 0 1 … k−1` for a meter of k beats, held (no note starts on it): a step on each beat, the bar's k beats
 * its braid, so it comes round with the bar. So no phase after this one reads a digit. The cell is named `bar.beat`, a
 * name no line can write, so a tool that writes the piece out writes `&bar.beat` again. One per cell and digit, however
 * many places read it.
 *
 * The first of decision 111's digits (#51's first step); the others (`.pulse`, `.bar`, a cell's `.step`, `.sub`,
 * `.phase`, a pitch's `.degree`) come one at a time, each its own rule here. A name that isn't one yet, or a cell that
 * isn't a meter, is an error that says what there is; the reference is then read as the cell itself.
 */
import type { CellDecl, Diagnostic, ParseResult, Span } from '../ast';
import { parse } from '../parser';
import { meterOf } from './resolve';

/** The digits a reference can read by name, so far. */
export const DIGITS = ['beat'] as const;

/** The unnamed cell's name: never one a text can write (a dot can't be in a name). */
export const digitCell = (name: string, digit: string) => `${name}.${digit}`;

/** The piece with every digit by name read as the unnamed cell that counts it, and an error for each that can't be. */
export function readDigits(parsed: ParseResult): ParseResult {
  const decls = new Map(parsed.cells.map((c) => [c.name, c]));
  const diagnostics: Diagnostic[] = [];
  const made = new Map<string, CellDecl>();
  const make = (name: string, digit: string, span: Span): string | null => {
    const key = digitCell(name, digit);
    if (made.has(key)) return key;
    const d = decls.get(name);
    // (a cell declared nowhere: compile says it is unknown where it reads it)
    if (!d) return null;
    const fail = (message: string) => (diagnostics.push({ severity: 'error', message, span }), null);
    if (!(DIGITS as readonly string[]).includes(digit))
      return fail(`&${name}.${digit}: no digit is called ${digit}; so far a meter has .beat (decision 111; the others come one at a time, #51)`);
    const m = meterOf(d);
    if (!m) return fail(`&${name}.${digit}: .${digit} is a meter's digit, and &${name} is no meter (meter(…) or scan(…))`);
    const k = Math.max(1, m.beats.length);
    const body = `step=&${name}:beat ${Array.from({ length: k }, (_, i) => i).join(' ')}`;
    const cell = parse(`&digit ${body}`).cells[0];
    if (!cell?.step) return fail(`&${name}.${digit}: its counting cell didn't parse (a bug: say so)`);
    // (held, as loop= holds, so it starts no notes, a step each beat: the tap loop= will take, #1030 (a). No body is
    // kept (`lambda`): written out, its name is `&bar.beat` again, which reads the same)
    made.set(key, { ...cell, name: key, span, step: { ...cell.step, whole: true } });
    return key;
  };
  // (every reference, wherever it is: a braid's step, an attribute's cell, a mix's term; untouched where it has no digit)
  const visit = (x: unknown): unknown => {
    if (Array.isArray(x)) {
      let changed = false;
      const out = x.map((v) => {
        const w = visit(v);
        if (w !== v) changed = true;
        return w;
      });
      return changed ? out : x;
    }
    if (x === null || typeof x !== 'object') return x;
    const o = x as Record<string, unknown>;
    let out: Record<string, unknown> | null = null;
    for (const [k, v] of Object.entries(o)) {
      const w = visit(v);
      if (w !== v) (out ??= { ...o })[k] = w;
    }
    const r = out ?? o;
    if (typeof r.digit !== 'string' || typeof r.name !== 'string') return r;
    const { digit, ...rest } = r as { digit: string; name: string; span?: Span };
    const at = (rest.span as Span | undefined) ?? { line: 0, col: 0, len: 0 };
    const cell = make(rest.name, digit, at);
    return cell ? { ...rest, name: cell } : rest;
  };
  let changed = false;
  const cells = parsed.cells.map((c) => {
    const v = visit(c) as CellDecl;
    if (v !== c) changed = true;
    return v;
  });
  if (!changed && !diagnostics.length) return parsed;
  return { ...parsed, cells: [...cells, ...made.values()], diagnostics: [...parsed.diagnostics, ...diagnostics] };
}
