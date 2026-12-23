import { pickedUnits, ROOT } from "../program.js";
import { scan as scanOf } from "../../theory/modes.js";
import { leaves } from "../subseq.js";
import { noiseValues, waveValues } from "../parser/generators.js";
export const IMPLICIT = { line: 1, col: 1, len: 1 };
export const isRootDecl = (d) => d.over === null && ((d.braid.kind === 'blank' && (d.name === ROOT || d.map?.kind === 'edo')) || d.map?.kind === 'ratios');
export const tableOf = (d) => (isRootDecl(d) ? null : (d.over?.name ?? ROOT));
export const gridSteps = (d) => d.map?.kind === 'ratios' && d.braid.kind === 'list' ? Math.max(1, d.braid.tokens.length - 1) : ((d.map?.kind === 'edo' ? d.map.steps : null) ?? 12);
export const lengthOf = (decls, name, guard = 0) => {
    const d = decls.get(name);
    if (!d || guard > 64)
        return 12;
    if (tableOf(d) === null)
        return gridSteps(d);
    const b = d.braid;
    if (b.kind === 'scan')
        return b.steps.length;
    if (b.kind === 'wave' || b.kind === 'noise')
        return b.n;
    if (b.kind === 'list')
        return b.tokens.reduce((s, t) => s + leaves(t.atom).reduce((n, a) => n + (a.kind === 'note' ? 1 : a.kind === 'chord' ? a.notes.length : 0), 0), 0);
    return lengthOf(decls, tableOf(d), guard + 1);
};
export const unitsOf = (decls, d) => {
    const plain = (atom) => ({ atom, repeat: 1, subdivide: 1, elongate: 1 });
    const note = (value) => plain({ kind: 'note', value, alter: 0 });
    const b = d.braid;
    const o = tableOf(d);
    if (o === null)
        return Array.from({ length: gridSteps(d) }, (_, i) => note(i));
    if (b.kind === 'list')
        return b.tokens.map(({ atom, repeat, subdivide, elongate, chance, chanceFrom, subdivideBy, level }) => ({
            atom,
            repeat,
            subdivide,
            elongate,
            ...(chance !== undefined ? { chance } : {}),
            ...(chanceFrom !== undefined ? { chanceFrom } : {}),
            ...(subdivideBy !== undefined ? { subdivideBy } : {}),
            ...(level !== undefined ? { level } : {}),
        }));
    if (b.kind === 'scan')
        return scanOf(b.steps).positions.map(note);
    if (b.kind === 'wave')
        return waveValues(b.shape, b.n, b.range).map(note);
    if (b.kind === 'noise')
        return noiseValues(b.color, b.n, d.seed ?? 0, b.step, b.range, b.from).map(note);
    return Array.from({ length: lengthOf(decls, o) }, (_, i) => note(i));
};
export const stepsIn = (decls, d, guard = 0) => unitStepsIn(decls, d, guard).reduce((a, b) => a + b, 0);
const unitStepsIn = (decls, d, guard) => unitsOf(decls, d).map((u) => {
    const child = u.atom.kind === 'ref' && guard < 16 ? decls.get(u.atom.name) : undefined;
    let unit = 1;
    if (child && u.atom.kind === 'ref') {
        const steps = unitStepsIn(decls, child, guard + 1);
        const taken = u.atom.pick ? pickedUnits(steps.length, u.atom.pick, child.shift ?? 0) : null;
        unit = u.atom.pick ? (taken?.reduce((a, i) => a + steps[i], 0) ?? 1) : steps.reduce((a, b) => a + b, 0);
    }
    return unit * u.elongate * u.repeat;
});
