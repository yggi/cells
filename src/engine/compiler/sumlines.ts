/**
 * A named sum with a line of notes in it is a line of notes (decision 153, #1308): `&c [&b + 12]`, `&c [&shape + &roots]`.
 * Before anything else compiles, the cell becomes the line of its finest term, as in a mix that term starts the notes, the
 * other terms added to each of its notes as they stand when it starts (`plus`). So whatever reads a line reads it, turned or
 * spliced too; a mix that names it whole reads the sum as written, in its parentheses (law L17).
 *
 * A sum of values alone stays a value (decision 079), and one with a sound in it a mix (decision 006).
 */
import { refLabel, type CellDecl, type Expr, type ParseResult, type Ref } from '../ast';
import { makesVoice } from '../attributes';
import { parse } from '../parser';
import { inlineNumbers, valueSumOf } from '../valuesum';
import type { Clock } from '../program';
import type { Cells } from './context';

/** One term of a sum of notes: a line, turned or not, added or taken away; `via`, the named sum the line names it through. */
type Term = { readonly ref: Ref; readonly sign: 1 | -1; readonly via?: string };

/** Its terms and its constant, a named sum among them its own terms; null where it is no sum of notes. */
function termsOf(
  name: string,
  decls: ReadonlyMap<string, CellDecl>,
  sounds: (name: string) => boolean,
  seen: readonly string[] = [],
): { expr: Expr; terms: Term[]; constant: number } | null {
  const d = decls.get(name);
  const atom = d && !d.gate && !d.map && !d.over && !d.step && !makesVoice(d) && d.braid.kind === 'list' && d.braid.tokens.length === 1 ? d.braid.tokens[0]!.atom : null;
  if (atom?.kind !== 'mix' || atom.exprs.length !== 1 || seen.includes(name) || valueSumOf(name, decls)) return null;
  const expr = inlineNumbers(atom.exprs[0]!, decls);
  if (expr.k !== 'sum') return null;
  const terms: Term[] = [];
  let constant = 0;
  const add = (e: Expr, sign: 1 | -1): boolean => {
    if (e.k === 'num') constant += sign * e.value;
    else if (e.k === 'sum') return e.items.every((it) => add(it.e, (sign * it.sign) as 1 | -1));
    else if (e.k !== 'ref' || e.level !== undefined || e.ref.pick || e.ref.slot || e.ref.transpose || e.ref.degree) return false;
    else {
      const c = decls.get(e.ref.name);
      if (!c || sounds(e.ref.name) || ['amp', 'db', 'adsr', 'sample', 'midi'].includes(c.map?.kind ?? '')) return false;
      const inner = termsOf(e.ref.name, decls, sounds, [...seen, name]);
      if (inner && !e.ref.shift) {
        constant += sign * inner.constant;
        terms.push(...inner.terms.map((t) => ({ ref: t.ref, sign: (sign * t.sign) as 1 | -1, via: e.ref.name })));
      } else if (!inner && c.braid.kind === 'list' && c.braid.tokens.some((t) => t.atom.kind === 'mix')) return false;
      else terms.push({ ref: e.ref, sign });
    }
    return true;
  };
  return add(expr, 1) && terms.length ? { expr, terms, constant } : null;
}

/** The piece with each named sum of notes the line it is. `starts`: which term starts its notes, where compile has found the finest. */
export function readSumLines(parsed: ParseResult, sounds: (decls: ReadonlyMap<string, CellDecl>) => (name: string) => boolean, starts: ReadonlyMap<string, string>): ParseResult {
  const decls = new Map(parsed.cells.map((c) => [c.name, c]));
  const isSound = sounds(decls);
  const cells = parsed.cells.map((d): CellDecl => {
    const sum = termsOf(d.name, decls, isSound);
    if (!sum) return d;
    // (a line taken away can't start the notes)
    const lines = sum.terms.filter((t) => t.sign > 0 && decls.get(t.ref.name)!.map?.kind !== 'lin' && !decls.get(t.ref.name)!.hold);
    const stepped = lines.filter((t) => decls.get(t.ref.name)!.step);
    const start = stepped.find((t) => t.ref.name === starts.get(d.name)) ?? stepped[0] ?? lines[0];
    if (!start) return d;
    const of = `&${start.ref.name}`;
    const line = parse(`&x ${stepped.length ? `step=${of} ` : ''}${of}${refLabel(start.ref)}`).cells[0]!;
    const { step, braid } = line;
    const at = <T extends { span: CellDecl['span'] }>(x: T): T => ({ ...x, span: start.ref.span });
    return {
      ...d,
      step: step && at(step),
      braid: braid.kind === 'list' ? { ...braid, tokens: braid.tokens.map(at) } : braid,
      plus: {
        expr: sum.expr,
        start: start.ref.name,
        lines: stepped.map((t) => t.ref.name),
        terms: sum.terms.filter((t) => t !== start).map((t) => ({ cell: t.ref.name, shift: t.ref.shift, sign: t.sign })),
        constant: sum.constant,
        names: [...new Set(sum.terms.filter((t) => t !== start || t.via).map((t) => t.via ?? t.ref.name))],
        ...(start.via ? { lineOf: start.via } : {}),
      },
    };
  });
  return { ...parsed, cells };
}

/** The term that starts each sum's notes, the finest of its lines at the code's tempo, where it isn't the one taken; and the sums two share. */
export function finestOf(
  decls: ReadonlyMap<string, CellDecl>,
  cells: Cells,
  clocks: ReadonlyMap<string, Clock>,
): { starts: Map<string, string>; even: [CellDecl, string, string][] } {
  const rate = (name: string) => {
    const c = cells.get(name);
    return (c?.clock ? (clocks.get(c.clock)?.perSecond ?? 0) : 0) * (c?.rate ?? 0);
  };
  const starts = new Map<string, string>();
  const even: [CellDecl, string, string][] = [];
  for (const d of decls.values()) {
    const by = [...(d.plus?.lines ?? [])].filter((n) => !cells.get(n)?.loops).sort((a, b) => rate(b) - rate(a));
    if (!by.length) continue;
    if (by.length > 1 && rate(by[0]!) - rate(by[1]!) <= 1e-9 * rate(by[0]!)) even.push([d, by[0]!, by[1]!]);
    else if (by[0] !== d.plus!.start) starts.set(d.name, by[0]!);
  }
  return { starts, even };
}
