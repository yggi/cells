/**
 * A text's references (yggi/cell-studio#621, rung C1, #638): each `from` line that takes from a fragment, read as the
 * parser reads it (`readFrom`) and never resolved, with the span of its id, so a frontend can paint the id as a link,
 * complete it, or draw what a text takes from, without compiling. A signature line (a `from` with no id) is not a
 * reference, nor a `from` inside a comment or a label's quotes. Pure.
 */
import type { Span } from './ast';
import { splitComment } from './edit';
import { leftOf, readFrom, readThrough, throughAt, throughText, topTokens, type ThroughForm } from './parser/use';
export { throughText, type ThroughForm } from './parser/use';

/** One `from` line's reference to a fragment. */
export interface Reference {
  /** The fragment's id as written: a word (`gm_kit`), or what double quotes hold (`"my riff"`). */
  readonly id: string;
  /** Where the id is written: its line (1-based), its column (1-based) and its length, quotes included where it has them. */
  readonly span: Span;
  /** The names the line binds (`&bd`, `&sd`; the piece's `&kick` of `&kick=bd`), or null for `*` (every line). */
  readonly names: readonly string[] | null;
  /** What each of `names` takes from the fragment, in the same order (`&bd` of `&kick=bd`; the name itself where the line renames none), or null for `*`. */
  readonly takes: readonly string[] | null;
  /** The attributes written before `from` (`label="my key"`, the flag `off`), as written: the head's, or among several the last one's. */
  readonly head: readonly string[];
  /** Each name's attributes, in the order of `names`, where the line takes several and some carry any (#684). */
  readonly each?: readonly (readonly string[])[];
  /** The named arguments, in parentheses (`swing=8n:.64`), as written; null where there are none. */
  readonly args: readonly { readonly name: string; readonly value: string }[] | null;
  /** The main argument as written (`&key`, `D`), or null. */
  readonly main: string | null;
  /** The processors its voice's notes go through, in order (`through arpeggiator`, decision 148); absent for none. */
  readonly through?: readonly ThroughForm[];
}

/** Every `from` line of a text that takes from a fragment, in the order written. */
export function references(text: string): Reference[] {
  return text.split('\n').flatMap((raw, i): Reference[] => {
    const code = splitComment(raw)[0];
    const trimmed = code.trim();
    const form = readFrom(trimmed);
    if (!form || form.kind !== 'use') return [];
    const lead = code.length - code.trimStart().length;
    // (the id is the token after `from`: a word, `id(args)` glued, or a quoted string)
    const tokens = topTokens(trimmed);
    const at = tokens.findIndex((t) => t.text === 'from');
    const token = tokens[at + 1];
    if (at < 0 || !token) return [];
    const len = token.text.startsWith('"') ? form.id.length + 2 : form.id.length;
    return [
      {
        id: form.id,
        span: { line: i + 1, col: lead + token.at + 1, len },
        names: form.names,
        takes: form.takes,
        head: form.head,
        ...(form.each ? { each: form.each } : {}),
        args: form.args,
        main: form.main,
        ...(form.through ? { through: form.through } : {}),
      },
    ];
  });
}

/** What a `from` line says, as `fromLine` writes it: a reference without its place in a text, everything but the id and the names optional. */
export type FromLine = Pick<Reference, 'id' | 'names'> & Partial<Pick<Reference, 'takes' | 'head' | 'each' | 'args' | 'main' | 'through'>>;

/** An id as a `from` line writes it: a word bare (`gm_kit`), any other in double quotes (`"funk_drums~2"`). */
const idOf = (id: string): string => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(id) ? id : `"${id}"`);

/**
 * A `from` line written (#714), the inverse of `references`: the names, renamed where they take another
 * (`&kick=bd`), or `*`, each with its attributes (#684); the id; the named arguments in parentheses; the main argument.
 * `references(fromLine(r))` reads `r` back, its span aside, for every `from` line a text writes. A frontend writes
 * what it took so, `&bassline from funk_bass &harm`, rather than the lines written out. Pure.
 */
export function fromLine({ names, takes = names, head = [], each, id, args = null, main = null, through }: FromLine): string {
  const written = args?.length ? `(${args.map((a) => `${a.name}=${a.value}`).join(', ')})` : '';
  return [leftOf(names, takes, each), ...head, 'from', `${idOf(id)}${written}`, ...(main ? [main] : [])].join(' ') + throughText(through);
}

/** A line whose voice goes through processors (decision 148). */
export interface ThroughLine {
  /** The voices the line declares or takes, bare: one, where it can play. */
  readonly voices: readonly string[];
  /** The processors, in order. */
  readonly through: readonly ThroughForm[];
  /** From the first `through` to the line's code's end. */
  readonly span: Span;
}

/**
 * Every line of a text that puts its voice through processors, in the order written, a cell's own line or a `from` line: a
 * frontend that saves a piece saves the processors it names too, and rewrites the clause at its span with `throughText`.
 */
export function throughLines(text: string): ThroughLine[] {
  return text.split('\n').flatMap((raw, i): ThroughLine[] => {
    const code = splitComment(raw)[0].trimEnd();
    const at = throughAt(code);
    const through = at < 0 ? null : readThrough(code.slice(at));
    if (!through) return [];
    const taking = readFrom(code.slice(0, at).trim());
    const own = /^\s*&([A-Za-z_][A-Za-z0-9_]*)/.exec(code)?.[1];
    const voices = taking?.kind === 'use' ? (taking.names ?? []).map((n) => n.slice(1)) : own === undefined || taking !== undefined ? [] : [own];
    return [{ voices, through, span: { line: i + 1, col: at + 1, len: code.length - at } }];
  });
}
