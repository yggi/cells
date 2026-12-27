import { refLabel } from "../ast.js";
import { readsOf } from "../reads.js";
import { isValueLine, numberCellOf, valueCell, valueSumOf } from "../valuesum.js";
import { mapMoves } from "./moves.js";
export function readTurns(parsed) {
    const decls = new Map(parsed.cells.map((c) => [c.name, c]));
    const diagnostics = [];
    const made = new Map();
    const cellFor = (name, cell) => {
        if (!made.has(name))
            made.set(name, cell());
        return name;
    };
    const part = (r) => {
        if ((!r.shift && !r.pick) || r.slot || !decls.has(r.name))
            return r;
        const text = `${r.name}${refLabel({ pick: r.pick, shift: r.shift })}`;
        const name = cellFor(text, () => valueCell(text, r.span, [{ ref: r, weight: 1 }], 0));
        return { ...r, name, pick: null, shift: 0 };
    };
    const parts = (pc) => (pc.factors.some((f) => f.shift || f.pick) ? { ...pc, factors: pc.factors.map(part) } : pc);
    const levelOf = (pc) => {
        if (!pc.range) {
            const plain = (r) => !decls.get(r.name)?.map && numberCellOf(decls.get(r.name)) === null && !valueSumOf(r.name, decls) && isValueLine(r.name, decls);
            return {
                ...pc,
                factors: pc.factors.map((r) => !r.shift && !r.pick && plain(r) ? { ...r, name: cellFor(`${r.name}+0`, () => valueCell(`${r.name}+0`, r.span, [{ ref: r, weight: 1 }], 0)) } : part(r)),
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
                    message: `&${ref.name}${refLabel(ref)}: &${ref.name} is a sum of values, with no steps of its own to turn or pick: turn the cells it adds, &${ref.name} [&a${refLabel(ref)} * .5 + &b]`,
                    span: 'span' in ref ? ref.span : c.span,
                });
        return mapMoves(c, (pc, key) => (key === 'level' ? levelOf(pc) : pc === c.paramCells?.swing ? pc : parts(pc)));
    });
    return made.size || diagnostics.length ? { ...parsed, cells: [...cells, ...made.values()], diagnostics: [...parsed.diagnostics, ...diagnostics] } : parsed;
}
