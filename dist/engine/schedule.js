import { clocking, tapeMotion } from "./clocking.js";
import { eventsBetween, retimedParams } from "./realize.js";
import { joined, levelSeries, paramAt, paramTracks, product } from "./series.js";
import { ticksBetween } from "./midiclock.js";
export const ringId = (r) => [r.cell, ...r.levels.map((l) => l.cell)].join('*');
const SPEED_STEP = 0.05;
export function tapeSpeeds(p, from, to) {
    if (!p.result.tapes.length)
        return [];
    const clk = clocking(p.result, p.statics);
    const out = [];
    for (const tp of p.result.tapes) {
        const motion = tapeMotion(p.result, clk, tp.name);
        if (!motion.moving && !tp.dropout && !tp.heads.some((h) => h.wander > 0))
            continue;
        const points = [];
        for (let k = Math.floor(from / SPEED_STEP + 1e-6); k <= Math.ceil(to / SPEED_STEP - 1e-6); k++) {
            const x = k * SPEED_STEP;
            points.push({ at: x, speed: motion.speed(x) });
        }
        out.push({ tape: tp.name, points });
    }
    return out;
}
export function motionsOf(p, from, to) {
    const { cells, rings, outputs } = p.result;
    const out = [];
    const within = (at) => at === from || (at > from && at < to);
    for (const c of cells.values()) {
        const mv = c.tuneMoves;
        if (!mv || typeof c.params.body !== 'string')
            continue;
        const prm = p.movingOf(mv);
        const times = new Set([from]);
        for (const m of prm.series)
            for (const x of levelSeries(p, m, from, to))
                if (within(x.at))
                    times.add(x.at);
        out.push({ cell: c.name, param: 'tune', points: [...times].sort((a, b) => a - b).map((at) => ({ at, value: paramAt(p, prm, at) })) });
    }
    for (const r of rings) {
        if (!r.levels.length || out.some((x) => x.cell === ringId(r)))
            continue;
        const series = r.levels.map((l) => levelSeries(p, p.seriesOf(l.cell, l.pick, l.shift), from, to));
        out.push({
            cell: ringId(r),
            param: 'level',
            points: joined(series, product, from),
        });
    }
    const struck = new Set(outputs.flatMap((o) => [o.voice, ...o.through]));
    for (const name of new Set(rings.flatMap((r) => [r.cell, ...r.through])))
        if (!struck.has(name))
            for (const [param, t] of Object.entries(paramTracks(p, name, from, to - from) ?? {}))
                if (t.kind === 'points')
                    out.push({ cell: name, param, points: t.points });
    return out;
}
const motionsIn = (motions) => (motions.length ? { motions } : {});
export function windowAt(p, from, length, held = {}) {
    return {
        from,
        to: from + length,
        events: eventsBetween(p, from, from + length, true, held),
        tapes: tapeSpeeds(p, from, from + length + 1e-9),
        ...motionsIn(motionsOf(p, from, from + length)),
        clock: ticksBetween(p, from, from + length),
    };
}
export function isPhysical(result) {
    for (const c of result.cells.values())
        if (typeof c.params.motor === 'number' || typeof c.params.belt === 'number')
            return true;
    return false;
}
export function retime(w, time, scale) {
    const at = (x) => time + (x - w.from) * scale;
    return {
        events: w.events.map((e) => ({
            ...e,
            at: at(e.at),
            code: e.code ?? e.at,
            dur: e.dur * scale,
            bends: e.bends.map((b) => ({ at: at(b.at), cents: b.cents, ramp: b.ramp })),
            levels: e.levels.map((l) => ({ at: at(l.at), level: l.level, ramp: l.ramp })),
            ...retimedParams(e, at),
            ...(e.legato && {
                legato: {
                    glide: e.legato.glide * scale,
                    notes: e.legato.notes.map((n) => ({
                        ...n,
                        at: at(n.at),
                        dur: n.dur * scale,
                        ...(n.glide === undefined ? {} : { glide: n.glide * scale }),
                        bends: n.bends.map((b) => ({ ...b, at: at(b.at) })),
                    })),
                },
            }),
        })),
        tapes: w.tapes.map((t) => ({ tape: t.tape, points: t.points.map((p) => ({ at: at(p.at), speed: p.speed })) })),
        ...(w.motions ? { motions: w.motions.map((m) => ({ ...m, points: m.points.map((p) => ({ ...p, at: at(p.at) })) })) } : {}),
        clock: w.clock ? { first: w.clock.first, at: w.clock.at.map(at), before: at(w.clock.before) } : null,
    };
}
