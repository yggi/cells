/**
 * A bound on a lookup (decision 113): `over=&key%2`, a read past the table's end climbs two laps, then comes round;
 * `over=&key%0` reads its first entry. The reader owns it, not the table: two readers of one key can bound it
 * differently. Before anything else compiles, the reference becomes one to an unnamed copy of the table that carries the
 * bound, named `key%2`, a name no line can write, so a tool that writes the piece out writes `&key%2` again. One per
 * table and bound, however many readers write it. So no phase after this one reads a bound off a reference.
 */
import type { CellDecl, Diagnostic, ParseResult } from '../ast';

/** The unnamed copy's name: never one a text can write (a % can't be in a name). */
export const boundCell = (name: string, bound: number) => `${name}%${bound}`;

/** The piece with every bounded lookup read through the unnamed copy that carries its bound. */
export function readBounds(parsed: ParseResult): ParseResult {
  if (!parsed.cells.some((c) => c.over?.bound !== undefined)) return parsed;
  const decls = new Map(parsed.cells.map((c) => [c.name, c]));
  const diagnostics: Diagnostic[] = [];
  const made = new Map<string, CellDecl>();
  const cells = parsed.cells.map((c) => {
    const ref = c.over;
    if (ref?.bound === undefined) return c;
    const { bound, ...rest } = ref;
    const d = decls.get(ref.name);
    // (a table declared nowhere: compile says it is unknown where it reads it)
    if (!d) return { ...c, over: rest };
    if (d.over === null && (d.braid.kind === 'blank' || d.map?.kind === 'edo' || d.map?.kind === 'ratios')) {
      diagnostics.push({
        severity: 'error',
        message: `&${ref.name} is a grid: it has no end to come round at, so %${bound} bounds nothing — a bound goes on a table read through, over=&key%2`,
        span: ref.span,
      });
      return { ...c, over: rest };
    }
    const name = boundCell(ref.name, bound);
    // (no body is kept (`lambda`): written out, its name is `&key%2` again, which reads the same)
    if (!made.has(name)) made.set(name, { ...d, name, span: ref.span, bound, lambda: undefined });
    return { ...c, over: { ...rest, name } };
  });
  return { ...parsed, cells: [...cells, ...made.values()], diagnostics: [...parsed.diagnostics, ...diagnostics] };
}
