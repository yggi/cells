/**
 * Sections of an arrangement (decisions 016 and 044, declare.ts: `sections`): a stepped table of names declares them, and
 * a selector reading the table switches them. What a section steps (its cell, or a cell stepped from a cell it steps)
 * plays while a selector picks the section, starting again from its top each time it is picked: an output's `select`
 * (realize.ts).
 */
import type { Cells } from './context';
import type { Output, ResolvedCell } from '../program';

/** The selectors that switch the section a cell is stepped through, up its chain of step= drivers, and that section; null: none steps it. */
export function selectsOf(
  name: string,
  cells: ReadonlyMap<string, ResolvedCell>,
  sections: ReadonlyMap<string, string>,
): { readonly table: string; readonly section: string; readonly select: Output['select'] } | null {
  let c = cells.get(name);
  for (let guard = 0; c?.step && guard < 32; guard++) {
    const section = c.step.driver;
    const table = sections.get(section);
    if (table) {
      const entry = cells.get(table)!.units.findIndex((u) => u.atom.kind === 'ref' && u.atom.name === section);
      const selectors = [...cells.values()].filter((x) => x.over === table && x.clock);
      return { table, section, select: selectors.map((s) => ({ cell: s.name, entry, part: section })) };
    }
    c = cells.get(section);
  }
  return null;
}

/** The outputs, each one stepped through a section picked by the selectors that read its table. */
export function sectioned(outputs: readonly Output[], cells: Cells, sections: ReadonlyMap<string, string>): Output[] {
  if (!sections.size) return [...outputs];
  return outputs.map((o) => {
    const by = selectsOf(o.cell, cells, sections);
    if (!by?.select.length) return o;
    // (the selectors, the table and the section are on its way: live while it plays)
    const via = [...new Set([...o.via, ...by.select.map((x) => x.cell), by.table, by.section])];
    return { ...o, via, select: [...o.select, ...by.select] };
  });
}
