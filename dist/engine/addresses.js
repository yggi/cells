import { ATTRIBUTES } from "./attributes.js";
import { freeList } from "./held.js";
const what = (f) => (f.key === 'param' ? `param:${f.param ?? ''}` : f.key);
function keyOf(f) {
    if (f.sets !== undefined)
        return f.sets;
    switch (f.key) {
        case 'param':
            return f.param ?? 'value';
        case 'step':
        case 'loop':
            return f.unit === 'bpm' ? 'bpm' : f.key;
        case 'interval':
            return 'ratio';
        case 'gain':
            return 'level';
        default:
            return f.key;
    }
}
function labelOf(f) {
    if (f.label !== undefined)
        return f.label;
    if ((f.key === 'step' || f.key === 'loop') && f.unit === 'bpm')
        return 'tempo';
    return keyOf(f);
}
function stepOf(f) {
    return f.whole || f.key === 'shift' || f.key === 'stride' || f.key === 'tonic' || f.hi - f.lo >= 20 ? 1 : (f.hi - f.lo) / 100;
}
function scaleOf(f) {
    if (f.key === 'text' || f.key === 'braid')
        return 'text';
    if (f.labels)
        return 'choice';
    const rate = f.key === 'param' ? f.unit === 'hz' || !!(f.param && ATTRIBUTES[f.param]?.hz) : (f.key === 'step' || f.key === 'loop') && f.unit !== 'bpm';
    return rate && f.lo > 0 && f.hi / f.lo >= 8 ? 'log' : 'linear';
}
function stepsOf(f, scale) {
    if (scale === 'text')
        return 0;
    if (scale === 'choice')
        return Math.max(1, f.labels.length - 1);
    if (scale === 'log')
        return 1000;
    return Math.max(1, Math.ceil((f.hi - f.lo) / stepOf(f) - 1e-9));
}
const inText = (lines, f) => (lines[f.span.line - 1] ?? '').slice(f.span.col - 1).startsWith('free(');
export function controlsOf(result, source) {
    const lines = source.split('\n');
    const cellOf = new Map();
    for (const c of result.cells.values())
        for (const f of c.frees)
            cellOf.set(f, c.name);
    return freeList(result).map((f, index) => {
        const cell = cellOf.get(f) ?? '';
        const own = result.cells.get(cell)?.frees ?? [];
        const nth = own.slice(0, own.indexOf(f)).filter((g) => what(g) === what(f)).length;
        const address = `${cell}/${what(f)}${nth ? `#${nth}` : ''}`;
        const scale = scaleOf(f);
        return {
            address,
            index,
            cell,
            key: keyOf(f),
            label: labelOf(f),
            value: f.value,
            lo: f.lo,
            hi: f.hi,
            unit: f.unit,
            scale,
            step: stepOf(f),
            steps: stepsOf(f, scale),
            ...(f.labels ? { choices: f.labels } : {}),
            played: !!f.played,
            written: inText(lines, f),
            spec: f,
        };
    });
}
export const controlAt = (controls, address) => controls.find((c) => c.address === address);
const clean = (v) => Math.round(v * 1e9) / 1e9;
export function controlValue(c, t) {
    if (c.scale === 'text')
        return c.value;
    const at = Math.min(1, Math.max(0, t));
    if (at <= 0)
        return c.lo;
    if (at >= 1)
        return c.hi;
    switch (c.scale) {
        case 'choice': {
            const n = c.choices.length;
            return clean(c.lo + Math.min(n - 1, Math.floor(at * n)) * ((c.hi - c.lo) / Math.max(1, n - 1)));
        }
        case 'log': {
            const v = c.lo * (c.hi / c.lo) ** at;
            return clean(Math.min(c.hi, Math.max(c.lo, c.lo + Math.round((v - c.lo) / c.step) * c.step)));
        }
        default:
            return clean(Math.min(c.hi, c.lo + Math.round((at * (c.hi - c.lo)) / c.step) * c.step));
    }
}
export function controlPosition(c, v) {
    if (c.scale === 'text' || c.hi === c.lo)
        return 0;
    const at = (x) => Math.min(1, Math.max(0, x));
    switch (c.scale) {
        case 'choice': {
            const n = c.choices.length;
            const i = Math.round((v - c.lo) / ((c.hi - c.lo) / Math.max(1, n - 1)));
            return at((Math.min(n - 1, Math.max(0, i)) + 0.5) / n);
        }
        case 'log':
            return at(Math.log(Math.max(c.lo, v) / c.lo) / Math.log(c.hi / c.lo));
        default:
            return at((v - c.lo) / (c.hi - c.lo));
    }
}
