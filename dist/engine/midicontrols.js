import { clocking } from "./clocking.js";
import { mainMeter } from "./midiclock.js";
import { paramTracks } from "./series.js";
const sent = (share) => Math.round(127 * Math.min(1, Math.max(0, share)));
function valueAt(track, t) {
    if (track.kind === 'env')
        return track.from;
    const pts = track.points;
    let i = -1;
    for (let k = 0; k < pts.length && pts[k].at <= t + 1e-9; k++)
        i = k;
    if (i < 0)
        return pts[0]?.value ?? 0;
    const p = pts[i];
    const next = pts[i + 1];
    if (next?.ramp && next.at > p.at && !Number.isNaN(p.value) && !Number.isNaN(next.value))
        return p.value + ((next.value - p.value) * (t - p.at)) / (next.at - p.at);
    return p.value;
}
function sixteenths(p) {
    const meter = mainMeter(p.result);
    if (!meter)
        return { at: (j) => j * 0.125, index: (t) => Math.floor(t / 0.125 + 1e-9) };
    const map = clocking(p.result, p.statics).played(meter.cell);
    const per = meter.beat / 4;
    return { at: (j) => map.q(j * per), index: (t) => Math.floor(map.stepAt(Math.max(0, t)) / per + 1e-9) };
}
export function midiControls(p, table, from, to) {
    const out = [];
    if (!(to > from))
        return out;
    const grid = sixteenths(p);
    const lanes = new Map();
    for (const { voice, channel, port } of table.voices) {
        const c = p.result.cells.get(voice);
        if (!c?.voice)
            continue;
        const where = { channel, port };
        if (from <= 0 && to > 0) {
            const bank = c.params.bank;
            if (typeof bank === 'number') {
                out.push({ at: 0, ...where, kind: 'control', controller: 0, value: (bank >> 7) & 0x7f });
                out.push({ at: 0, ...where, kind: 'control', controller: 32, value: bank & 0x7f });
            }
            if (typeof c.params.program === 'number')
                out.push({ at: 0, ...where, kind: 'program', program: c.params.program });
        }
        const controllers = [...new Set([...Object.keys(c.params), ...Object.keys(c.paramCells ?? {})].filter((k) => /^cc\d+$/.test(k)))].sort((a, b) => +a.slice(2) - +b.slice(2));
        if (!controllers.length)
            continue;
        if (!lanes.has(voice)) {
            const a = Math.max(0, grid.at(Math.max(0, grid.index(from) - 1)));
            lanes.set(voice, paramTracks(p, voice, a, Math.max(0, to - a) + 1, true));
        }
        const tracks = lanes.get(voice);
        for (const key of controllers) {
            const controller = +key.slice(2);
            const fixed = c.params[key];
            const track = tracks?.[key];
            if (!track) {
                if (typeof fixed === 'number' && from <= 0 && to > 0)
                    out.push({ at: 0, ...where, kind: 'control', controller, value: sent(fixed) });
                continue;
            }
            if (from <= 0 && to > 0 && !Number.isNaN(valueAt(track, 0)))
                out.push({ at: 0, ...where, kind: 'control', controller, value: sent(valueAt(track, 0)) });
            for (let j = Math.max(1, grid.index(from));; j++) {
                const at = grid.at(j);
                if (!(at > grid.at(j - 1)) || at >= to - 1e-9)
                    break;
                if (at < from - 1e-9)
                    continue;
                const v = valueAt(track, at);
                if (Number.isNaN(v))
                    continue;
                const value = sent(v);
                if (value !== sent(valueAt(track, grid.at(j - 1))))
                    out.push({ at, ...where, kind: 'control', controller, value });
            }
        }
    }
    const rank = (m) => (m.kind === 'program' ? 1 : m.controller === 0 || m.controller === 32 ? 0 : 2);
    return out.sort((x, y) => x.at - y.at || x.port - y.port || x.channel - y.channel || rank(x) - rank(y) || (x.kind === 'control' && y.kind === 'control' ? x.controller - y.controller : 0));
}
