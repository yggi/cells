/**
 * A part of a cell read for its value (decision 151): `lpf=&k[>>1]`, `swing=8n:&lean[2]`. Before anything else compiles,
 * the reference becomes one to an unnamed sum of that one term, `[&k[>>1] + 0]`, named `k[>>1]`, a name no line can write,
 * so what reads a number reads a whole cell, and a tool that writes the piece out writes `&k[>>1]` again. A gate's level is
 * a mix's, which takes a part itself, unless a range scales it: that is the sum it says, `lo..hi * &g` as `[&g * (hi − lo) + lo]`.
 */
import { refLabel, type CellDecl, type Diagnostic, type ParamCells, type ParseResult, type Ref } from '../ast';
import { readsOf } from '../reads';
import { valueCell, valueSumOf } from '../valuesum';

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
  const parts = <T extends ParamCells>(pc: T): T => (pc.factors.some((f) => f.shift || f.pick) ? { ...pc, factors: pc.factors.map(part) } : pc);
  /** A range moved by cells, as the one cell it is. */
  const ranged = (pc: ParamCells): ParamCells => {
    if (!pc.range) return pc;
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
    const { swing, level, ...rest } = c.paramCells ?? {};
    const moved = Object.fromEntries(Object.entries(rest).map(([k, pc]) => [k, parts(pc)]));
    return {
      ...c,
      ...(c.paramCells ? { paramCells: { ...moved, ...(swing ? { swing } : {}), ...(level ? { level: ranged(level) } : {}) } } : {}),
      ...(c.swingMoves ? { swingMoves: parts(c.swingMoves) } : {}),
      ...(c.bend?.depthMoves ? { bend: { ...c.bend, depthMoves: parts(c.bend.depthMoves) } } : {}),
      ...(c.step?.kind === 'rate' && c.step.moves ? { step: { ...c.step, moves: parts(c.step.moves) } } : {}),
    };
  });
  return made.size || diagnostics.length ? { ...parsed, cells: [...cells, ...made.values()], diagnostics: [...parsed.diagnostics, ...diagnostics] } : parsed;
}
