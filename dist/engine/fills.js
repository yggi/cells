import { FIVETO12 } from "./fiveto12.js";
import { PROGRESSION } from "./themes.js";
export const BUILT_IN = new Map([[FIVETO12.id, FIVETO12]]);
export const BY_FRAGMENT = new Map([...BUILT_IN.values(), PROGRESSION].map((f) => [f.fragment, f]));
export const lawOf = (params) => (typeof params?.law === 'string' && BUILT_IN.get(params.law)) || null;
export const pluginIn = (result, fragment) => result.pluginFragments?.get(fragment) ?? BY_FRAGMENT.get(fragment);
const streamsIn = (result) => [...result.cells.values()].flatMap((cell) => {
    const law = cell.fill?.fragment ? pluginIn(result, cell.fill.fragment) : undefined;
    return law && law.fills[cell.fill?.name ?? '']?.lap !== undefined ? [{ cell, law }] : [];
});
export const lawIn = (result) => streamsIn(result)[0]?.law ?? null;
export const lawAt = (result, clock) => streamsIn(result).find((x) => x.cell.fill?.clock === clock)?.law ?? null;
export const unitOf = (f) => Math.min(...Object.values(f.fills).flatMap((x) => (x.lap !== undefined && !x.mark ? [x.lap] : [])));
export function marksOf(f) {
    return Object.entries(f.fills).flatMap(([name, x]) => x.mark && x.lap ? Array.from({ length: Math.round(f.cycle / x.lap) }, (_, k) => ({ at: k * x.lap * f.stepSeconds, label: textOf(f.fill(name, k, {})) })) : []);
}
export function anchorSteps(f, anchor) {
    if (typeof anchor !== 'number')
        return 0;
    const sec = (h) => Math.floor(h) * 3600 + Math.round((h % 1) * 100) * 60;
    return Math.round(((((sec(anchor) - sec(f.origin)) % 86400) + 86400) % 86400) / f.stepSeconds);
}
export const textOf = (answer) => (typeof answer === 'string' ? answer : '');
const namedIn = (e) => e.k === 'ref'
    ? [e.ref.name]
    : e.k === 'sum'
        ? e.items.flatMap((x) => namedIn(x.e))
        : e.k === 'prod'
            ? e.factors.flatMap(namedIn)
            : e.k === 'cmp'
                ? [...namedIn(e.a), ...namedIn(e.b)]
                : [];
export function streamClockOf(cells, c) {
    if (c.fill?.fragment)
        return c.fill.clock;
    const atom = c.units.length === 1 ? c.units[0].atom : null;
    if (atom?.kind !== 'mix')
        return undefined;
    for (const e of atom.exprs)
        for (const n of namedIn(e)) {
            const f = cells.get(n)?.fill;
            if (f?.fragment)
                return f.clock;
        }
    return undefined;
}
