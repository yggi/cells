/**
 * A digit by name (decision 111): `&bar.beat`, the beat of the bar it is on, 0 on the downbeat. The parser reads the name
 * (`Ref.digit`); before anything else compiles, the reference becomes one to an unnamed cell that counts the digit,
 * `step=&bar:beat 0 1 … k−1` for a meter of k beats, held (no note starts on it): a step on each beat, the bar's k beats
 * its braid, so it comes round with the bar. So no phase after this one reads a digit. The cell is named `bar.beat`, a
 * name no line can write, so a tool that writes the piece out writes `&bar.beat` again. One per cell and digit, however
 * many places read it.
 *
 * Decision 111's first digits (#51): a meter's `.beat` and `.pulse` (the pulse of its beat, the next digit down), and any
 * stepped line's `.step` (which entry, on the line's own clock) and `.hit` (which hit, decision 143: a lane's first hit
 * accented); and the two that grow, a meter's `.bar` and a line's
 * `.lap`, each a step each time round on a helix of 1 (decision 113). The others (`.sub`, `.phase`, a pitch's `.degree`)
 * come one at a time, each its own rule here. A name that isn't one yet, or a cell that
 * isn't a meter, is an error that says what there is; the reference is then read as the cell itself.
 */
import type { Atom, CellDecl, Diagnostic, ParseResult, Span, Token } from '../ast';
import { leaves } from '../subseq';
import { parse } from '../parser';
import { meterOf } from './resolve';

/**
 * The digits a reference can read by name, so far: a meter's `.bar`, `.beat` and `.pulse`, any stepped line's `.step`,
 * `.hit` and `.lap`. The two that grow (`.bar`, `.lap`) count on a helix (`helix=1`, decision 113): from 0, one higher each time round.
 */
export const DIGITS = ['bar', 'beat', 'pulse', 'step', 'hit', 'lap'] as const;

/** A meter's digit: its counting body (a tap and the braid it counts), or null where the cell is no meter. */
function meterDigit(d: CellDecl, name: string, digit: 'beat' | 'pulse'): string | null {
  const m = meterOf(d);
  if (!m) return null;
  const beats = m.beats.length ? m.beats : [1];
  // (.beat: which beat of the bar; .pulse: which pulse of its beat, the next digit down, so 6/8's is 0 1 2 0 1 2)
  const counts = digit === 'beat' ? beats.map((_, i) => i) : beats.flatMap((w) => Array.from({ length: Math.max(1, w) }, (_, i) => i));
  return `step=&${name}:${digit} ${counts.join(' ')}`;
}

/**
 * A line's `.step` or `.hit`, as its braid: its entries numbered from 0, as long as each is (a repeat `x!n` is n entries;
 * a subsequence one). `.step` numbers every entry; `.hit` the entries that strike (any that isn't a rest), a rest holding
 * the hit before it, and the rests before the first counting with it, 0. A line whose laps differ, a generator moving at
 * its lap (`<[lap 0] [lap 1]>@n`, declare.ts), counts each lap's own entries.
 */
export function countedTokens(tokens: readonly Token[], digit: 'step' | 'hit', joined?: readonly number[]): Token[] {
  // (laps of different lengths, one after another: each its own count, decision 156)
  if (joined) {
    let from = 0;
    return joined.flatMap((n) => countedTokens(tokens.slice(from, (from += n)), digit));
  }
  const lap = lapsOf(tokens);
  if (lap) {
    const [alternation, laps] = lap;
    const counted = laps.map((t) => ({ ...t, atom: { kind: 'seq' as const, layers: [countedTokens((t.atom as Extract<Atom, { kind: 'seq' }>).layers[0]!, digit)] } }));
    return [{ ...alternation, atom: { kind: 'seq', layers: [counted], mode: 'alt' } }];
  }
  const out: Token[] = [];
  let hits = 0;
  for (const t of tokens)
    for (let r = 0; r < Math.max(1, t.repeat); r++) {
      const strikes = leaves(t.atom).some((a) => a.kind !== 'rest');
      const value = digit === 'step' ? out.length : strikes ? hits++ : Math.max(0, hits - 1);
      out.push({ atom: { kind: 'note', value, alter: 0 }, repeat: 1, subdivide: t.subdivide, elongate: t.elongate, span: t.span });
    }
  return out;
}

/** A braid that is one alternation of whole laps, `<[…] […]>@n` as declare.ts writes a generator moving at its lap: it and its laps, or null. */
function lapsOf(tokens: readonly Token[]): [Token, readonly Token[]] | null {
  const t = tokens.length === 1 ? tokens[0]! : null;
  if (!t || t.atom.kind !== 'seq' || t.atom.mode !== 'alt' || t.atom.layers.length !== 1) return null;
  const laps = t.atom.layers[0]!;
  return laps.every((l) => l.atom.kind === 'seq' && !l.atom.mode && l.atom.layers.length === 1) ? [t, laps] : null;
}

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
      return fail(
        `&${name}.${digit}: no digit is called ${digit}; so far a meter has .bar, .beat and .pulse, a stepped line .step, .hit and .lap (decision 111; the others come one at a time, #51)`,
      );
    let cell: CellDecl | undefined;
    if (digit === 'lap' || digit === 'bar') {
      // (they grow: a step each time round, its one value a lap higher each, decision 113's helix. .lap: each time the
      //  line's braid comes round, cycle(&line); .bar: each bar of a meter, its tap of the bar)
      if (digit === 'bar' && !meterOf(d)) return fail(`&${name}.bar: .bar is a meter's digit, and &${name} is no meter (meter(…) or scan(…)); a line counts its laps, .lap`);
      if (digit === 'lap' && !d.step) return fail(`&${name}.lap: .lap counts the times a line comes round, and &${name} has no clock (step= or loop=)`);
      const base = parse(`&digit step=${digit === 'bar' ? `&${name}:1m` : `cycle(&${name})`} 0`).cells[0];
      cell = base ? { ...base, helix: 1 } : undefined;
    } else if (digit === 'step' || digit === 'hit') {
      if (!d.step || d.braid.kind !== 'list')
        return fail(
          `&${name}.${digit}: .${digit} numbers a stepped line's ${digit === 'step' ? 'entries' : 'hits'}, and &${name} ${d.step ? 'is no list of steps (a scan, a noise)' : 'has no clock (step= or loop=)'}`,
        );
      // (a generator whose arguments read cells is filled later, and its digits with it: declare.ts)
      const base = parse('&digit 0').cells[0];
      const { deferred: _filledLater, ...braid } = d.braid;
      cell = base ? { ...base, step: d.step, braid: { ...braid, tokens: countedTokens(d.braid.tokens, digit, d.braid.laps) } } : undefined;
    } else {
      const body = meterDigit(d, name, digit as 'beat' | 'pulse');
      if (!body) return fail(`&${name}.${digit}: .${digit} is a meter's digit, and &${name} is no meter (meter(…) or scan(…))`);
      cell = parse(`&digit ${body}`).cells[0];
    }
    if (!cell?.step) return fail(`&${name}.${digit}: its counting cell didn't parse (a bug: say so)`);
    // (held, so it starts no notes, #1027's (a); a line's digits turn as the line does, by its own step= or loop=. No body is
    // kept (`lambda`): written out, its name is `&bar.beat` again, which reads the same)
    made.set(key, { ...cell, name: key, span, hold: true });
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
