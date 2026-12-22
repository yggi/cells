/**
 * A style written as a sum (decision 146, #954): `&synthPop map=style [&pop + &(map=style harm=.05 mood=-.2)] ± .1`, a
 * sub-genre as its genre plus an offset, with an area of its own. Its terms are style cells by name and offsets inline,
 * two or more, as decision 100's sum in `style=` reads them: each axis the sum of the terms that name it, held to the
 * axis and rounded to 1e-9. `± r` is its area, one reach on every axis (decision 132); none, and it is a point, whatever
 * area its genre has.
 *
 * The sum is sugar for its numbers. The line keeps its terms (`CellDecl.sum`), and once every line of the text is read
 * each sum is worked out and written into its cell as the four numbers would have been, so whatever reads a style cell
 * (a pick, `style=`, `STYLES`, the repository's names and areas) reads one style and knows no sum.
 */
import type { CellDecl, Diagnostic, StyleSum, Token } from '../ast';
import { AXES, AXIS_NAMES, CENTRE } from '../style';
import type { LineScanner } from './scanner';

const FORM = '[&pop + &(map=style harm=.05 mood=-.2)] ± .1';
const SIGNED = /[-+]?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)(?![0-9.])/y;

/** The sum at the scanner (it's at its `[`), and its reach where it has one. */
export function readStyleSum(s: LineScanner): StyleSum {
  const start = s.i;
  s.expect('[', `a style as a sum, ${FORM}`);
  const terms: StyleSum['terms'][number][] = [];
  for (;;) {
    s.skipSpace();
    terms.push(readTerm(s));
    s.skipSpace();
    if (s.peek() !== '+') break;
    s.i++;
  }
  s.expect(']', `'+' and another term, or ']' to close the sum: ${FORM}`);
  if (terms.length < 2) s.fail(`A style as a sum has two terms or more, a style and what moves it: ${FORM}`, start, s.i - start);
  const range = /\s*(?:±|\+-)\s*/y;
  let reach: number | undefined;
  if (s.match(range) !== null) {
    const at = s.i;
    const r = s.match(SIGNED);
    if (r === null || !(parseFloat(r) >= 0)) s.fail(`± r: how far the area reaches from the sum on every axis, a number 0 or more: ${FORM}`, at, 1);
    reach = parseFloat(r!);
  }
  if (!s.atBoundary()) s.fail(`Unexpected '${s.peek()}' after a style's sum: ${FORM}`);
  return { terms, ...(reach === undefined ? {} : { reach }), span: s.place(start) };
}

/** One term: a style cell by name, or an offset, `&(map=style harm=.05)`, any of the axes by name, each a signed number. */
function readTerm(s: LineScanner): StyleSum['terms'][number] {
  if (!s.text.startsWith('&(', s.i)) {
    if (s.peek() !== '&') s.fail(`a term of a style's sum is a style cell, &pop, or an offset, &(map=style harm=.05): ${FORM}`);
    return { ref: s.cellRef('a style cell, like &pop', "in a style's sum") };
  }
  const start = s.i;
  s.i += 2;
  s.skipSpace();
  if (s.match(/map=style(?=[\s)])/y) === null) s.fail(`an offset is a style of the axes it moves, &(map=style harm=.05): ${FORM}`);
  const offset: Record<string, number> = {};
  for (;;) {
    s.skipSpace();
    if (s.peek() === ')') break;
    const at = s.i;
    const axis = s.match(/[A-Za-z_]+(?==)/y);
    if (axis === null || !AXIS_NAMES.includes(axis))
      s.fail(`an offset names the axes it moves (${AXIS_NAMES.join(' ')}), each a number: &(map=style harm=.05)`, at, Math.max(1, axis?.length ?? 1));
    if (Object.hasOwn(offset, axis!)) s.fail(`${axis}= is given twice`, at, axis!.length);
    s.i++;
    const n = s.match(SIGNED);
    if (n === null || !/[\s)]/.test(s.peek()))
      s.fail(`${axis}= in an offset is a number, ${axis}=.05 or ${axis}=-.05 (an area is the whole sum's, ± r after it)`, at, axis!.length);
    offset[axis!] = parseFloat(n!);
  }
  s.i++;
  if (!Object.keys(offset).length) s.fail('an offset moves an axis at least: &(map=style harm=.05)', start, s.i - start);
  return { offset };
}

const round = (x: number) => Math.round(x * 1e9) / 1e9;

/** Every style written as a sum, worked out: its cell with the four numbers as its braid and its reach, as if they had been written. */
export function resolveStyleSums(cells: readonly CellDecl[], diagnostics: Diagnostic[]): readonly CellDecl[] {
  if (!cells.some((c) => c.sum)) return cells;
  const byName = new Map(cells.map((c) => [c.name, c]));
  const done = new Map<string, readonly number[] | null>();
  const open = new Set<string>();
  const error = (message: string, span: Diagnostic['span']) => void diagnostics.push({ severity: 'error', message, span });

  /** A style cell's value on each axis; null where it has none, said once. */
  const pointOf = (c: CellDecl, sum: StyleSum): readonly number[] | null => {
    if (c.sum) return sumOf(c, c.sum);
    const span = sum.span;
    if (c.map?.kind !== 'style') return (error(`&${c.name} is a term of a style's sum: a term is a style cell (&${c.name} map=style .3 .45 .55 .5)`, span), null);
    if (c.frees?.length || AXIS_NAMES.some((a) => c.paramCells?.[a]))
      return (
        error(
          `&${c.name} is a term of a style's sum, and it moves: a sum of a slider or a moving axis is not yet a form (write an axis as a chain, bite=&bite with &bite [&${c.name}[bite] + .1])`,
          span,
        ),
        null
      );
    const values = c.braid.kind === 'list' ? c.braid.tokens.map((t) => (t.atom.kind === 'note' ? t.atom.value : NaN)) : [];
    // (a style that isn't one value an axis says so itself, compile's check)
    return values.length === AXES.length && values.every(Number.isFinite) ? values : null;
  };
  const sumOf = (c: CellDecl, sum: StyleSum): readonly number[] | null => {
    const known = done.get(c.name);
    if (known !== undefined) return known;
    if (open.has(c.name)) return (error(`&${c.name}'s sum comes round to &${c.name} itself`, sum.span), null);
    open.add(c.name);
    const total = AXES.map(() => 0);
    const named = new Set<string>();
    let ok = true;
    for (const t of sum.terms) {
      if ('offset' in t)
        for (const [axis, v] of Object.entries(t.offset)) {
          total[AXIS_NAMES.indexOf(axis)]! += v;
          named.add(axis);
        }
      else {
        const term = byName.get(t.ref.name);
        // (a cell no line declares is a template's hole: the compile says it, as of any unknown cell)
        const point = term ? pointOf(term, sum) : null;
        if (!point) ok = false;
        else
          AXIS_NAMES.forEach((axis, i) => {
            total[i]! += point[i]!;
            named.add(axis);
          });
      }
    }
    open.delete(c.name);
    const missing = AXIS_NAMES.filter((a) => !named.has(a));
    if (ok && missing.length) {
      error(`A style names every axis: no term of &${c.name}'s sum names ${missing.join(' ')} (a style cell names them all: ${FORM})`, sum.span);
      ok = false;
    }
    const value = ok ? total.map((v, i) => round(Math.min(AXES[i]!.range[1], Math.max(AXES[i]!.range[0], v)))) : null;
    done.set(c.name, value);
    return value;
  };

  return cells.map((c) => {
    if (!c.sum) return c;
    const { sum } = c;
    const names = sum.terms.flatMap((t) => ('ref' in t ? [t.ref.name] : []));
    // (a sum with no value has said why, or names a cell no line declares, which the compile says: its cell is the centre, so
    // that no second error follows from the first)
    const value = sumOf(c, sum);
    const values = value ?? CENTRE;
    const tokens = values.map((value): Token => ({ atom: { kind: 'note', value, alter: 0 }, repeat: 1, subdivide: 1, elongate: 1, span: sum.span }));
    return {
      ...c,
      sum: { ...sum, unknown: value ? [] : sum.terms.flatMap((t) => ('ref' in t && !byName.has(t.ref.name) ? [t.ref] : [])), ...(value ? { value } : {}) },
      braid: { kind: 'list' as const, tokens },
      ...(sum.reach === undefined ? {} : { reach: Object.fromEntries(AXIS_NAMES.map((a) => [a, sum.reach!])) }),
      valueReads: [...new Set([...(c.valueReads ?? []), ...names])],
    };
  });
}

/** A style's sum as the numbers it stands for, its axes by name: `sync=.3 harm=.45 …`, an area by its ends where they lie within the axis (decision 132). */
export function styleSumText(c: CellDecl): string | null {
  const values = c.sum?.value;
  if (!values) return null;
  return AXES.map((a, i) => {
    const [v, r] = [values[i]!, c.sum!.reach];
    if (r === undefined) return `${a.name}=${v}`;
    const [lo, hi] = [round(v - r), round(v + r)];
    return lo >= a.range[0] && hi <= a.range[1] ? `${a.name}=${lo}..${hi}` : `${a.name}=${v} ± ${r}`;
  }).join(' ');
}
