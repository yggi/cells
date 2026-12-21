/**
 * free() values moved by hand: what plays, not what's written, until they are kept. They are held by
 * their place among the code's free()s (the first, the second … in reading order), so rewriting the
 * code around them can't lose them.
 */
import type { FreeSpec } from './ast';
import type { CompileResult } from './program';
import { attrValue, declWords, setAttr, setFree, withFromArgs } from './edit';

/** Held values by their place among the code's free()s. */
export type Held = ReadonlyMap<number, number | string>;

/** Every free() in the code, in reading order. */
export const freeList = (r: CompileResult) => [...r.cells.values()].flatMap((c) => c.frees).sort((a, b) => a.span.line - b.span.line || a.span.col - b.span.col);

/** The place of the free() written at a span, or −1. */
export const freeIndex = (r: CompileResult, spec: { span: { line: number; col: number } }) =>
  freeList(r).findIndex((f) => f.span.line === spec.span.line && f.span.col === spec.span.col);

/**
 * The code with the held values written in. A free() of a copy's (decision 143, point 7, #1264), written in its template,
 * not here, is written on the copy's `from` line: a head's attribute before `from` (decision 065 §4, `&lead lpq=free(…)
 * from synth`), any other cell's braid as a keyword by the template's name for it (`from lane(notes=free(0 ~ 0 ~))`), so
 * the copy's line has it, as a parameter's default does. One in another place of a cell's line (an attribute of a cell
 * but a head's, a braid of several words) has no keyword: it is left as it plays.
 */
export function withHeld(src: string, r: CompileResult, held: Held): string {
  const fs = freeList(r);
  const lines = src.split('\n');
  const here = (f: FreeSpec) => (lines[f.span.line - 1] ?? '').slice(f.span.col - 1).startsWith('free(');
  const expanded = r.expanded?.split('\n') ?? [];
  let out = src;
  // (a copy's lines, by the line of the expanded text each is on, each with its held values written in)
  const copied = new Map<number, string>();
  // (from the end backwards: each rewrite leaves the earlier places where they were)
  for (let i = fs.length - 1; i >= 0; i--) {
    if (!held.has(i)) continue;
    const f = fs[i]!;
    if (here(f)) out = setFree(out, f, held.get(i)!);
    else if (expanded[f.span.line - 1] !== undefined) {
      const line = copied.get(f.span.line) ?? expanded[f.span.line - 1]!;
      copied.set(f.span.line, setFree(line, { ...f, span: { ...f.span, line: 1 } }, held.get(i)!));
    }
  }
  for (const [n, line] of [...copied].sort(([a], [b]) => a - b)) {
    const name = /^&([A-Za-z_][A-Za-z0-9_]*)/.exec(line)?.[1];
    if (name === undefined) continue;
    // (the from line it came through, and the template's name for it: a copy's own names are `<head>_<name>`)
    const take = r.takes?.find((t) => t.span.line === r.origins?.get(name)?.[0]?.line);
    if (!take) continue;
    const heads = (take.names ?? []).map((h) => h.replace(/^&/, ''));
    if (heads.includes(name)) {
      const before = expanded[n - 1]!;
      for (const f of fs) {
        if (f.span.line !== n || here(f)) continue;
        const key = attributeOf(before, f.span.col);
        const v = key && attrValue(line, key);
        if (!v) continue;
        const value = line.slice(v.start, v.end);
        const set = setAttr(out, name, key!, value);
        // (a copy that passes no argument reads as a collection's use to setAttr: its head's attribute goes after its name)
        out = set !== out ? set : headAttr(out, name, key!, value);
      }
      continue;
    }
    const own = heads.map((h) => new RegExp(`^${h}\\d*_(.+)$`).exec(name)?.[1]).find((x) => x !== undefined);
    const braid = declWords(line, name)?.braid ?? [];
    if (own === undefined || braid.length !== 1) continue;
    const at = take.span.line - 1;
    out = out
      .split('\n')
      .map((l, i) => (i === at ? withFromArgs(l, take.id, [[own, braid[0]!]]) : l))
      .join('\n');
  }
  return out;
}

/** The attribute a column of a line of code is in (`lpq` for a free() in `lpq=free(4, 1..12)`), or null where it is in none. */
function attributeOf(code: string, col: number): string | null {
  let found: string | null = null;
  for (const m of code.matchAll(/(?:^|\s)([a-z][a-z0-9]*)=/g)) {
    const at = m.index! + m[0].length;
    const v = attrValue(code, m[1]!);
    if (v && at <= col - 1 && col - 1 < v.end) found = m[1]!;
  }
  return found;
}

/** A head's attribute on its copy's from line (`&lead lpq=… from synth`): moved where the line writes it, else added after its name. */
function headAttr(source: string, name: string, key: string, value: string): string {
  const lines = source.split('\n');
  const i = lines.findIndex((l) => new RegExp(`^&${name}\\b[^\\n]*\\sfrom\\s`).test(l));
  if (i < 0) return source;
  const line = lines[i]!;
  const from = line.search(/\sfrom\s/);
  const head = line.slice(0, from);
  const v = attrValue(head, key);
  lines[i] = (v ? head.slice(0, v.start) + value + head.slice(v.end) : `&${name} ${key}=${value}${head.slice(name.length + 1)}`) + line.slice(from);
  return lines.join('\n');
}
