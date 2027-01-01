/**
 * A number that shapes a braid, moving at the line's lap (decision 143, point 3; decision 156 for the places and the
 * lengths): a generator's argument (`euclid(&k, 16)`), a step's euclid (`x(&k, &n, &r)`), count, length or division
 * (`x!&n`, `x@&n`, `x/&n`), a turn (`&x[<<&r]`), a pick, a move, a voicing. The cell it reads is stepped once each time
 * the line comes round (`&k step=cycle(&hits) 3 5 2`, or a walk `brown(16, .1, 0..15)`), or is a sum of numbers and such
 * cells (`[&length + &walk]`): the line is filled once a lap and its laps follow one another, in `<[lap 0] [lap 1]>@n`
 * where each is as long, one after the other where they differ. This module says what the values are and joins the laps;
 * `meters` (declare.ts) fills the generators', `fillBuilt` (built.ts) the rest.
 */
import type { Braid, CellDecl, Span, Token } from '../ast';
import { parseGenerator } from '../parser/generators';
import { LineError, LineScanner } from '../parser/scanner';
import { leaves } from '../subseq';
import { constantOf, valueSumOf } from '../valuesum';
import { unitsOf } from './tables';

type Say = (message: string, span: Span) => void;
type Decls = ReadonlyMap<string, CellDecl>;

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
export const lcm = (a: number, b: number) => (a / gcd(a, b)) * b;

/** A line steps once each time another comes round: `step=cycle(&line)`. */
const atLapOf = (c: CellDecl, line: string): boolean => c.step?.kind === 'driven' && !!c.step.cycle && c.step.driver.name === line && c.step.ratio === 1 && !c.step.restart;

/** Whether a cell is read at the laps of `line`: stepped there, or a sum that reads one that is. */
export function movesAtLap(decls: Decls, name: string, line: string): boolean {
  const c = decls.get(name);
  if (!c) return false;
  if (c.step) return atLapOf(c, line);
  return !!valueSumOf(name, decls)?.terms.some((t) => t.factors.some((f) => f.cell !== name && movesAtLap(decls, f.cell, line)));
}

/** A walk whose own numbers are cells (`brown(16, &amount)`), filled: the line its text with the numbers in would be. */
function drawn(decls: Decls, c: CellDecl): CellDecl {
  const late = c.braid.kind === 'list' ? c.braid.deferred : undefined;
  if (!late) return c;
  let call = late.call;
  for (const r of [...late.reads].sort((x, y) => y.from - x.from)) {
    const value = r.kind === 'number' ? constantOf(decls, r.ref.name) : null;
    if (value === null) return c;
    call = call.slice(0, r.from) + String(value) + call.slice(r.to);
  }
  try {
    const s = new LineScanner(call, late.at.line, late.at.col - 1);
    s.i = late.generator.length;
    return { ...c, braid: parseGenerator(s, late.generator, 0) };
  } catch (e) {
    if (!(e instanceof LineError)) throw e;
    return c;
  }
}

/**
 * The values a number takes, one a lap of `line`, unrounded: a cell stepped at its lap, its entries (a repeat `x!n` and a
 * long step `x@n` n laps) or its noise's or wave's values; a sum, its terms' at each lap, as many laps as they all take to
 * come round. Null, said, for anything else. `what` names the place.
 */
export function lapValues(say: Say, decls: Decls, line: string, what: string, name: string, at: Span): number[] | null {
  const c = decls.get(name)!;
  const form = `&${name} step=cycle(&${line}) 3 5`;
  if (!c.step) {
    const sum = valueSumOf(name, decls);
    if (!sum || sum.terms.some((t) => t.gates || t.factors.some((f) => f.shift || f.pick))) {
      say(`&${name} moves ${what}: it moves at the line's lap, a cell stepped there (${form}) or a sum of such cells and numbers`, at);
      return null;
    }
    const terms: { readonly weight: number; readonly factors: number[][] }[] = [];
    for (const t of sum.terms) {
      const factors: number[][] = [];
      for (const f of t.factors) {
        const fixed = constantOf(decls, f.cell);
        const values = fixed !== null ? [fixed] : lapValues(say, decls, line, what, f.cell, at);
        if (!values) return null;
        factors.push(values);
      }
      terms.push({ weight: t.weight, factors });
    }
    const laps = terms.flatMap((t) => t.factors).reduce((m, v) => lcm(m, v.length), 1);
    return Array.from({ length: laps }, (_, lap) => terms.reduce((s, t) => s + t.factors.reduce((p, v) => p * v[lap % v.length]!, t.weight), sum.constant));
  }
  if (!atLapOf(c, line)) {
    say(`&${name} moves ${what}: it moves at the line's lap, a step each time &${line} comes round (${form})`, at);
    return null;
  }
  const b = drawn(decls, c).braid;
  if (b.kind === 'noise' || b.kind === 'wave') return unitsOf(decls, { ...c, braid: b }).map((u) => (u.atom.kind === 'note' ? u.atom.value : 0));
  const values: number[] = [];
  for (const t of b.kind === 'list' ? b.tokens : []) {
    const a = t.atom;
    if (a.kind !== 'note' || a.pitched || a.alter !== 0 || t.subdivide !== 1 || !Number.isInteger(t.elongate) || t.chance != null || t.chanceFrom || t.subdivideBy) {
      say(`&${name} moves ${what} at its lap: each entry one number, a lap each (${form} 2)`, t.span ?? c.span);
      return null;
    }
    for (let i = 0; i < Math.max(1, t.repeat) * t.elongate; i++) values.push(a.value);
  }
  if (!values.length) {
    say(`&${name} moves ${what} at its lap and holds no value: write one a lap (${form})`, c.span);
    return null;
  }
  return values;
}

/** Values a lap as a number reads them: whole, held within the place's least and most, and as few laps as they come round in (a walk of depth 0 is one). */
export function heldValues(values: readonly number[], least = -Infinity, most = Infinity): readonly number[] {
  const whole = values.map((v) => Math.min(most, Math.max(least, Math.round(v))));
  const n = whole.length;
  for (let p = 1; p < n; p++) if (n % p === 0 && whole.every((v, i) => v === whole[i % p])) return whole.slice(0, p);
  return whole;
}

/** The least a euclid's argument may be as it moves, so a walk past its edge stops there: no fewer than no hits, one step. */
export function euclidLeast(text: string, from: number): number | undefined {
  // (which argument: the commas between its '(' and it)
  let commas = 0;
  for (let i = from - 1, depth = 0; i >= 0; i--) {
    const c = text[i]!;
    if (c === ')') depth++;
    else if (c === '(' && depth-- === 0) break;
    else if (c === ',' && depth === 0) commas++;
  }
  return commas === 0 ? 0 : commas === 1 ? 1 : undefined;
}

/**
 * A line's braids, one a lap, as one (decision 143, point 3, and 156): the alternation `<[lap 0] [lap 1] …>@n` where
 * every lap is n steps, so the line comes round each lap; where their lengths differ, or a step splices a cell (whose
 * length only the piece knows), the laps one after another, the line coming round once they all have (`laps`, the steps
 * written in each, which its digits count by). Null, said, where a lap is no list of steps.
 */
export function joined(say: Say, d: CellDecl, what: string, braids: readonly Braid[], at: Span): Braid | null {
  // (nothing moves: the line as it was filled)
  if (braids.length === 1) return braids[0]!;
  const laps: Token[][] = [];
  for (const b of braids) {
    if (b.kind === 'list' && !b.figure && !b.deferred) laps.push([...b.tokens]);
    else if (b.kind === 'noise' || b.kind === 'wave') laps.push(unitsOf(new Map(), { ...d, braid: b }).map((u) => ({ ...u, span: at })));
    else {
      say(`${what} can't move at its lap: what it writes is no list of steps`, at);
      return null;
    }
  }
  const lengths = laps.map((ts) => ts.reduce((n, t) => n + Math.max(1, t.repeat) * t.elongate, 0));
  const splices = laps.some((ts) => ts.some((t) => leaves(t.atom).some((a) => a.kind === 'ref' || a.kind === 'mix')));
  if (splices || lengths.some((n) => n !== lengths[0])) return { kind: 'list', tokens: laps.flat(), laps: laps.map((ts) => ts.length), span: at } as Braid;
  const one = (tokens: Token[]): Token => ({ atom: { kind: 'seq', layers: [tokens] }, repeat: 1, subdivide: 1, elongate: 1, span: at });
  const alternation: Token = { atom: { kind: 'seq', layers: [laps.map(one)], mode: 'alt' }, repeat: 1, subdivide: 1, elongate: lengths[0]!, span: at };
  return { kind: 'list', tokens: [alternation], span: at } as Braid;
}
