import { eventsBetween, plan } from "./realize.js";
const plans = new WeakMap();
export function stagePlans(p) {
    let known = plans.get(p);
    if (!known) {
        known = (p.result.stages ?? []).map(({ voice, index, id, a4, outputs }) => ({ voice, index, id, a4, plan: plan({ ...p.result, outputs, rings: [] }, p.statics, p.muted) }));
        plans.set(p, known);
    }
    return known;
}
export function stageNotes(p, from, to) {
    return stagePlans(p).flatMap(({ voice, index, id, a4, plan: own }) => eventsBetween(own, from, to).map((e) => ({
        voice,
        stage: { index, id, key: +(12 * Math.log2(e.freq / a4) + 9).toFixed(6) },
        at: e.at,
        end: e.at + e.dur,
        freq: e.freq,
        level: Math.max(...e.gains.map(Math.abs)) * (e.levels[0]?.level ?? 1),
    })));
}
