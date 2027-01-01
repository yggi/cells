/** A mix chord, `[&theme * &lead, …]`: sums and products of cells and numbers, kept as written (compile types them: algebra.ts). */
import { parseFields } from './level';
import type { Atom, Comparison, Expr } from '../ast';
import { MAX_NESTING, NUM, type LineScanner } from './scanner';
import { NUMBER_PLACES } from './numbers';
import { syntax, type Syntax } from './syntax';

/** A mix's syntax (what it means is the algebra: decision 006, mix.md). */
export const MIX_SYNTAX: readonly Syntax[] = [
  syntax(
    'mix',
    '[a, b, …]',
    'A mix: one chord of sounds, each a product or a sum. On the sound card (map=sample), one chord is mono, two are left and right.',
    ['&mix [&theme * &lead, &bass * 0.5]'],
    'mix.md',
  ),
  syntax(
    'mix',
    'p * s · v * s',
    'A pitch or a volume acting on a sound: the voice is the factor that is a sound, wherever it is written. `*` is commutative and associative; two pitches multiplied add.',
    ['&mix [&theme * &lead]', '&mix [&lead * &accent * &theme]'],
    'mix.md',
  ),
  syntax(
    'mix',
    'a + b · a - b',
    "Pitches add (subtract) in semitones; sounds mix (they can't be subtracted).",
    ['&mix [(&theme + &vibrato - 12) * &lead]', '&mix [&a * &lead + &b * &organ]'],
    'mix.md',
  ),
  syntax(
    'mix',
    'n',
    "A number takes its operator's sort: semitones in a sum (0 changes nothing), a gain in a product (1 changes nothing; a negative gain inverts the phase: * -.5 is half the level, upside down).",
    ['&mix [(&pedal + 12) * &bass * 0.8]'],
    'mix.md',
  ),
  syntax('mix', 'free(v, lo..hi)', 'A gain left to the performer.', ['&mix [&theme * &lead * free(.8, 0..1)]'], 'free.md'),
  syntax('mix', '( … )', "Grouping. By the laws, grouping and order don't change what plays.", ['&mix [&theme * (&lead + &organ) * 0.5]'], 'mix.md'),
  syntax(
    'mix',
    '(a >= b)',
    'A comparison, also >, < and <=: 1 where it holds and 0 where it does not, read at each step, one side a cell and the other a number or a cell that is one. A value, a factor of a sum of values, never a sound (#1258).',
    ['&kept [&weight * (&weight >= .3)]'],
    'mix.md',
  ),
];

/** A gate (decision 023: docs/language/mix.md, a gate): a product with a name, its notes, its level, what it plays. */
export const GATE_SYNTAX: readonly Syntax[] = [
  syntax(
    'gate',
    'play=&x',
    'A gate: it plays the notes of &x on the voices in its braid (one voice, a kit, or several), as the product [&x * &voice] does, moved as a braid moves it (&x^$-12). On a cell with no braid, play= is a read head.',
    ['&leadOut play=&tune &lead'],
    'mix.md',
  ),
  syntax(
    'gate',
    'level=&a*&b*n',
    'How loud a gate plays: the product of its level cells and a gain (level=.4 a gain alone).',
    ['&leadOut play=&tune level=&accent*&duck*.4 &lead'],
    'mix.md',
  ),
  syntax(
    'gate',
    '[&a, &b]',
    'A gate plays a chord of voices all at once; several bare voices (&a &b) are a kit, its notes picking one.',
    ['&leadOut play=&tune [&lead, &bell]'],
    'mix.md',
  ),
];

/**
 * A bracket holding cells (`[&theme * &lead, …]`, `[&bd, &sd]`) is a mix of sounds, not steps — unless one of its
 * comma-separated parts is several steps side by side, which makes it a subsequence or a stack of them (decision 027):
 * `[&a &b]`, `[&bd [&hh &hh]]`, `[&bd, &hh &hh]`. A part is a mix's term when it is one item, or its items are joined by
 * operators (`&a * &b`, `(&x + 12) * &v`). A choice (`[&a|&b]`), and a part no mix holds, a step with a chance, a repeat or
 * a hold (`[0*&r?]`), an operation on a cell, a number or a rest beside the cells (`[&a?, &b]`, `[inverse(&a)]`, `[0, &a]`), are steps too;
 * and `inside` another bracket of steps, where no mix can be, every bracket but one of bare names (which may be a chord of
 * voices: `compiler/brackets.ts` says once the names are known, #1329).
 */
export function isMixChord(text: string, at: number, inside = false): boolean {
  let depth = 0;
  let cells = false;
  // the bracket's top-level parts, each as its items (split at spaces outside brackets and parentheses)
  const parts: string[][] = [[]];
  let item = '';
  const end = () => {
    if (item) parts[parts.length - 1].push(item);
    item = '';
  };
  for (let i = at; i < text.length; i++) {
    const c = text[i];
    if (c === '&') cells = true;
    if (c === '[' || c === '(') {
      if (depth++ === 0) continue;
    } else if (c === ']' || c === ')') {
      if (--depth === 0) break;
    } else if (depth === 1 && c === '|') return false;
    else if (depth === 1 && c === ',') {
      end();
      parts.push([]);
      continue;
    } else if (depth === 1 && /\s/.test(c)) {
      end();
      continue;
    }
    item += c;
  }
  end();
  if (!cells) return false;
  const operator = (x: string) => /^[*+(-]|[*+-]$/.test(x);
  if (inside && !parts.every((p) => p.length === 1 && BARE_NAME.test(p[0]))) return false;
  const loose = parts.some((p) => p.some(operator) || p.some((x) => /^[^[]*\*/.test(x)));
  return !parts.some(
    (p) => (p.length > 1 && !p.some(operator)) || (p.length === 1 && (p[0].startsWith('[') || STEP_ALONE.test(p[0]) || (!loose && !p[0].startsWith('&') && !p[0].startsWith('(')))),
  );
}

/** A cell by name as a part of a bracket, picked, moved or at a gain, with no modifier of a step. */
const BARE_NAME = /^&[^\s!*@?/]+$/;
/** A part that is a step and no term of a mix: a name, or a number ratcheted by a cell (`0*&r?`), with a chance, a repeat or a hold. */
const STEP_ALONE = /^&[^\s*]*[!@?]|^[-\d.][^\s(]*[!@?]/;

export function parseMixChord(s: LineScanner): Atom {
  s.i++; // [
  const exprs: Expr[] = [];
  for (;;) {
    exprs.push(parseExpr(s, 0));
    s.skipSpace();
    if (s.peek() === ',') {
      s.i++;
      continue;
    }
    // (what was probably meant, when something else follows a term)
    const next = s.peek();
    if (next === '[' || next === '&')
      s.fail("',' or ']' in the mix: a mix lists its terms with commas ([&a, &b]); one term is a product or a sum, its parts joined by * or +", s.i, 1);
    s.expect(']', `',' or ']' in the mix`);
    return { kind: 'mix', exprs };
  }
}

function parseExpr(s: LineScanner, depth: number): Expr {
  const start = s.i;
  const items: { e: Expr; sign: 1 | -1 }[] = [{ e: parseProduct(s, depth), sign: 1 }];
  for (;;) {
    s.skipSpace();
    const op = s.peek();
    if (op !== '+' && op !== '-') break;
    s.i++;
    items.push({ e: parseProduct(s, depth), sign: op === '-' ? -1 : 1 });
  }
  return items.length === 1 ? items[0].e : { k: 'sum', items, span: s.span(start) };
}

function parseProduct(s: LineScanner, depth: number): Expr {
  s.skipSpace();
  const start = s.i;
  const factors: Expr[] = [parseFactor(s, depth)];
  for (;;) {
    s.skipSpace();
    if (s.peek() !== '*') break;
    s.i++;
    factors.push(parseFactor(s, depth));
  }
  return factors.length === 1 ? factors[0] : { k: 'prod', factors, span: s.span(start) };
}

function parseFactor(s: LineScanner, depth: number): Expr {
  s.skipSpace();
  const start = s.i;
  if (s.peek() === '(') {
    if (depth >= MAX_NESTING) s.fail(`Parentheses in a mix nest ${MAX_NESTING} deep at most: name a part (&part [ … ]) and use it`, start);
    s.i++;
    const e = parseExpr(s, depth + 1);
    s.skipSpace();
    // (a comparison, inside its parentheses alone: 1 where it holds, 0 where it doesn't, #1258)
    const op = s.match(/>=|<=|>|</y) as Comparison | null;
    if (op !== null) {
      const b = parseExpr(s, depth + 1);
      s.skipSpace();
      s.expect(')', `')' to close the comparison`);
      return { k: 'cmp', op, a: e, b, span: s.span(start) };
    }
    s.expect(')', `')' to close the group`);
    return e;
  }
  if (s.peek() === '&') {
    const ref = s.ref('a cell, like &theme');
    // (a drum's own gain in a groove's chord, [&bd, &hh:0:.4]: Strudel's fields)
    const level = parseFields(s);
    return level === undefined ? { k: 'ref', ref } : { k: 'ref', ref, level };
  }
  const f = s.free(NUMBER_PLACES.gain);
  if (f !== null) {
    return { k: 'num', value: f.value, span: s.span(start) };
  }
  const n = s.match(NUM);
  if (n !== null) return { k: 'num', value: parseFloat(n), span: s.span(start) };
  if (s.match(/gate\(/y)) s.fail('gate(…) is planned but not built yet: for now a stepping term articulates, hold and ramp terms bend', start, 5);
  return s.fail(`Expected a cell, a number or '(' here`);
}
