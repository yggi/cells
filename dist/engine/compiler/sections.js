export function selectsOf(name, cells, sections) {
    let c = cells.get(name);
    for (let guard = 0; c?.step && guard < 32; guard++) {
        const section = c.step.driver;
        const table = sections.get(section);
        if (table) {
            const entry = cells.get(table).units.findIndex((u) => u.atom.kind === 'ref' && u.atom.name === section);
            const selectors = [...cells.values()].filter((x) => x.over === table && x.clock);
            return { table, section, select: selectors.map((s) => ({ cell: s.name, entry, part: section })) };
        }
        c = cells.get(section);
    }
    return null;
}
export function sectioned(outputs, cells, sections) {
    if (!sections.size)
        return [...outputs];
    return outputs.map((o) => {
        const by = selectsOf(o.cell, cells, sections);
        if (!by?.select.length)
            return o;
        const via = [...new Set([...o.via, ...by.select.map((x) => x.cell), by.table, by.section])];
        return { ...o, via, select: [...o.select, ...by.select] };
    });
}
