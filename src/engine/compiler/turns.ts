/**
 * A part of a cell read for its value (decision 151): `lpf=&k[>>1]`, `swing=8n:&lean[2]`. Before anything else compiles,
 * the reference becomes one to an unnamed sum of that one term, `[&k[>>1] + 0]`, named `k[>>1]`, a name no line can write,
 * so what reads a number reads a whole cell, and a tool that writes the piece out writes `&k[>>1]` again. A gate's level is
 * played as a mix's gain, where a plain line would be a pitch, so what it reads is written as the sum it is: a line `[&k + 0]`,
 * a range `lo..hi * &g` `[&g * (hi − lo) + lo]`.
 */
import { refLabel, type CellDecl, type Diagnostic, type ParamCells, type ParseResult, type Ref } from '../ast';
import { readsOf } from '../reads';
import { isValueLine, numberCellOf, valueCell, valueSumOf } from '../valuesum';
import { mapMoves } from './moves';

/** The piece with every number moved by a part of a cell read through an unnamed cell that is that part. */
export function readTurns(parsed: ParseResult): ParseResult {
  const decls = new Map(parsed.cells.map((c) => [c.name, c]));
  const diagnostics: Diagnostic[] = [];
  const made = new Map<string, CellDecl>();
  const cellFor = (name: string, cell: () => CellDecl): string => {
    if (!made.has(name)) made.set(name, cell());
    return name;
  };
  const part = (r: Ref): Ref => {
    // (a slot left is a style's or an envelope's that has an error of its own: styles.ts)
    if ((!r.shift && !r.pick) || r.slot || !decls.has(r.name)) return r;
    const text = `${r.name}${refLabel({ pick: r.pick, shift: r.shift })}`;
    const name = cellFor(text, () => valueCell(text, r.span, [{ ref: r, weight: 1 }], 0));
    return { ...r, name, pick: null, shift: 0 };
  };
  const parts = (pc: ParamCells): ParamCells => (pc.factors.some((f) => f.shift || f.pick) ? { ...pc, factors: pc.factors.map(part) } : pc);
  /** A gate's level: a range moved by cells as the one cell it is, a plain line as its values. */
  const levelOf = (pc: ParamCells): ParamCells => {
    if (!pc.range) {
      // (a cell of one number is the gain it is in a mix already, decision 088)
      const plain = (r: Ref) => !decls.get(r.name)?.map && numberCellOf(decls.get(r.name)) === null && !valueSumOf(r.name, decls) && isValueLine(r.name, decls);
      return {
        ...pc,
        factors: pc.factors.map((r) =>
          !r.shift && !r.pick && plain(r) ? { ...r, name: cellFor(`${r.name}+0`, () => valueCell(`${r.name}+0`, r.span, [{ ref: r, weight: 1 }], 0)) } : part(r),
        ),
      };
    }
    const [lo, hi] = pc.range;
    const text = `${lo}..${hi}${pc.factors.map((f) => ` * &${f.name}${refLabel(f)}`).join('')}`;
    const name = cellFor(text, () => valueCell(text, pc.span, [{ ref: pc.factors, weight: hi - lo }], lo));
    return { ...pc, range: null, factors: [{ name, pick: null, shift: 0, span: pc.span }] };
  };
  const cells = parsed.cells.map((c) => {
    for (const { ref } of readsOf(c))
      if ((('shift' in ref && ref.shift) || ref.pick) && valueSumOf(ref.name, decls)?.terms.length)
        diagnostics.push({
          severity: 'error',
          message: `&${ref.name}${refLabel(ref as Ref)}: &${ref.name} is a sum of values, with no steps of its own to turn or pick: turn the cells it adds, &${ref.name} [&a${refLabel(ref as Ref)} * .5 + &b]`,
          span: 'span' in ref ? ref.span : c.span,
        });
    // (swing=&x names a cell that holds a swing, read whole: `swings`)
    return mapMoves(c, (pc, key) => (key === 'level' ? levelOf(pc) : pc === c.paramCells?.swing ? pc : parts(pc)));
  });
  return made.size || diagnostics.length ? { ...parsed, cells: [...cells, ...made.values()], diagnostics: [...parsed.diagnostics, ...diagnostics] } : parsed;
}
