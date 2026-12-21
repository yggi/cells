import { groupingOf, meterLevels } from "./parser/generators.js";
const WEIGHT = { '*': 1, '+': 0.8, '-': 0.6, ':': 0.6, ';': 0.6, '.': 0.4, ',': 0.2 };
const GRADE = '*+-.,';
function gradesOfLevels(levels, steps) {
    const n = levels.length;
    const total = steps || n * (levels.includes(3) ? 2 : 4);
    const k = total / n;
    if (!Number.isInteger(k) || (k & (k - 1)) !== 0)
        return null;
    const depth = Math.log2(k);
    return levels
        .flatMap((v) => Array.from({ length: k }, (_, j) => {
        if (j === 0)
            return GRADE[v];
        const d = depth - Math.log2(j & -j);
        return GRADE[Math.max(v + 1, 4 - (depth - d))];
    }))
        .join('');
}
export function meterGrades(meter, steps = 0) {
    const levels = meter.trim().split(/\s+/);
    if (levels.every((v) => /^[0-4]$/.test(v)))
        return gradesOfLevels(levels.map(Number), steps);
    const g = groupingOf(meter.trim());
    if (!g)
        return null;
    const total = steps || (g.pulses * 16) / g.unit;
    const sub = total / g.pulses;
    if (!Number.isInteger(sub) || sub < 1)
        return null;
    const grades = meterLevels(meter.trim(), sub);
    return grades.length === total ? grades : null;
}
export function metricWeights(meter, steps = 0) {
    const grades = meterGrades(meter, steps);
    return grades ? [...grades].map((g) => WEIGHT[g]) : null;
}
