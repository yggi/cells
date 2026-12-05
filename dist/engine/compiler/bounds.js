export const boundCell = (name, bound) => `${name}%${bound}`;
export function readBounds(parsed) {
    if (!parsed.cells.some((c) => c.over?.bound !== undefined))
        return parsed;
    const decls = new Map(parsed.cells.map((c) => [c.name, c]));
    const diagnostics = [];
    const made = new Map();
    const cells = parsed.cells.map((c) => {
        const ref = c.over;
        if (ref?.bound === undefined)
            return c;
        const { bound, ...rest } = ref;
        const d = decls.get(ref.name);
        if (!d)
            return { ...c, over: rest };
        if (d.over === null && (d.braid.kind === 'blank' || d.map?.kind === 'edo' || d.map?.kind === 'ratios')) {
            diagnostics.push({
                severity: 'error',
                message: `&${ref.name} is a grid: it has no end to come round at, so %${bound} bounds nothing — a bound goes on a table read through, over=&key%2`,
                span: ref.span,
            });
            return { ...c, over: rest };
        }
        const name = boundCell(ref.name, bound);
        if (!made.has(name))
            made.set(name, { ...d, name, span: ref.span, bound, lambda: undefined });
        return { ...c, over: { ...rest, name } };
    });
    return { ...parsed, cells: [...cells, ...made.values()], diagnostics: [...parsed.diagnostics, ...diagnostics] };
}
