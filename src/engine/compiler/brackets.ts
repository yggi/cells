/**
 * A bracket of names, read as steps where it is steps (#1329, decision 155). `[&a]` and `[&a, &b]` are written alike for a
 * mix of sounds and for steps, and what the names are says which: of sounds, a mix, or in a line of steps a chord of voices
 * (`compiler/declare.ts` reads it into the piece's kit); of anything else, steps, as `[0 4]` and `[0, 4]` are, each name's
 * own squeezed into the bracket's. Lines on clocks of their own, stacked on a line with none, stay the stack a gate plays.
 */
import type { Atom, CellDecl, Expr, ParseResult, Ref, Token } from '../ast';
import { isHeadDecl, makesVoice } from '../attributes';
import { valueSumOf } from '../valuesum';

/** A name in a bracket, as it is or so many times over (`[&a*2]`, a ratchet where the bracket is a step). */
type Named = { readonly ref: Ref; readonly level?: number; readonly times: number };

const named = (e: Expr): Named | null => {
  if (e.k === 'ref') return { ref: e.ref, level: e.level, times: 1 };
  if (e.k !== 'prod' || e.factors.length !== 2) return null;
  const [of, n] = e.factors;
  return of!.k === 'ref' && n!.k === 'num' && Number.isInteger(n!.value) && n!.value > 0 ? { ref: of!.ref, level: of!.level, times: n!.value } : null;
};

/** A bracket of names alone. */
const bare = (a: Atom) => a.kind === 'mix' && a.exprs.every((e) => e.k === 'ref');

/** A name in a bracket as the step it is. */
function stepOf({ ref, level, times }: Named): Token {
  const { span, degree, bound: _bound, ...at } = ref;
  return {
    atom: { kind: 'ref', ...at, ...(degree ? { values: { mul: 1, add: degree } } : {}) },
    repeat: 1,
    subdivide: times,
    elongate: 1,
    ...(level === undefined ? {} : { level }),
    span,
  };
}

/** The lines of a piece with each bracket of names that is steps read as steps. */
export function readBrackets(parsed: ParseResult): ParseResult {
  const decls = new Map(parsed.cells.map((d) => [d.name, d]));
  const memo = new Map<string, boolean>();
  // (what sounds: a voice, a card, a gate, a read head, a mix; never a step but a voice, which strikes)
  const sounds = (name: string): boolean => {
    const known = memo.get(name);
    if (known !== undefined) return known;
    memo.set(name, true);
    const d = decls.get(name);
    const a = d?.braid.kind === 'list' && d.braid.tokens.length === 1 ? d.braid.tokens[0]!.atom : null;
    const is = !d || makesVoice(d) || isHeadDecl(d) || entries(d) || (a?.kind === 'mix' && valueSumOf(name, decls) === null && !brackets(a, true));
    memo.set(name, is);
    return is;
  };
  // (a line whose brackets are its entries or what it plays: a card's channels, a role's gates, a gate's voices)
  const entries = (d: CellDecl) => d.map?.kind === 'sample' || d.map?.kind === 'midi' || d.map?.kind === 'role' || d.params.play !== undefined;
  // (a bracket's steps, or null where it is a mix or a chord of voices; alone on its line, &a*2 is a value times 2)
  const brackets = (a: Atom, alone: boolean): Atom | null => {
    const names = a.kind === 'mix' ? a.exprs.map(named) : [];
    if (!names.length || !names.every((e) => e !== null)) return null;
    const over = names.some((e) => e.times > 1);
    // (alone on a line with no clock: lines on clocks of their own are a stack a gate plays, #287)
    if (alone ? over || names.some((e) => sounds(e.ref.name) || decls.get(e.ref.name)?.step) : names.some((e) => sounds(e.ref.name) && !makesVoice(decls.get(e.ref.name))))
      return null;
    return !over && names.every((e) => makesVoice(decls.get(e.ref.name))) ? null : { kind: 'seq', layers: names.map((e) => [stepOf(e)]) };
  };
  const read = (t: Token, alone: boolean): Token => {
    if (t.atom.kind !== 'seq') {
      const atom = brackets(t.atom, alone);
      return atom ? { ...t, atom } : t;
    }
    const layers = t.atom.layers.map((l) => l.map((x) => read(x, false)));
    return layers.some((l, i) => l.some((x, j) => x !== (t.atom as { layers: readonly (readonly Token[])[] }).layers[i]![j])) ? { ...t, atom: { ...t.atom, layers } } : t;
  };
  const cells = parsed.cells.map((d) => {
    if (d.braid.kind !== 'list' || entries(d)) return d;
    const was = d.braid.tokens;
    const tokens = was.map((t) => read(t, was.length === 1 && t.repeat * t.subdivide * t.elongate === 1 && !(d.step && bare(t.atom))));
    return tokens.some((t, i) => t !== was[i]) ? { ...d, braid: { ...d.braid, tokens } } : d;
  });
  return { ...parsed, cells };
}
