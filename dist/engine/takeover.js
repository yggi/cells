import { HELD_STEP } from "./compiler/clocks.js";
import { eventsBetween } from "./realize.js";
import { struckAt } from "./render.js";
export function lastingAt(p, at) {
    const clocks = p.result.clocks;
    const tracks = p.tracks.filter((t) => clocks.get(t.clock)?.held);
    if (!tracks.length || !(at > 0))
        return [];
    return struckAt(eventsBetween({ ...p, tracks, drones: [] }, Math.max(0, at - HELD_STEP), at, true, { begins: at }), at).filter((e) => e.lasting);
}
export function takeover(heard, next, at, from = at) {
    const was = lastingAt(heard, at);
    let plan = next;
    if (was.length) {
        const by = new Map();
        for (const w of was)
            if (w.output)
                by.set(w.output, [...(by.get(w.output) ?? []), 69 + 12 * Math.log2(w.freq / 440)]);
        plan = { ...next, led: new Map([...by].map(([o, notes]) => [o, { at: from, notes }])) };
    }
    const keep = [];
    const strike = lastingAt(plan, from).filter((n) => {
        const on = n.ties ? was.find((w) => w.voice === n.voice && Math.abs(1200 * Math.log2(w.freq / n.freq)) < 1) : undefined;
        if (on && !keep.includes(on))
            keep.push(on);
        return !on;
    });
    return { plan, strike, keep, release: was.filter((w) => !keep.includes(w)) };
}
