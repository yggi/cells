import { clocking, TEMPO_GRID } from "./clocking.js";
import { mainMeter } from "./midiclock.js";
function beatClock(p) {
    if (!p.result.ok)
        return null;
    const meter = mainMeter(p.result);
    if (meter)
        return meter.cell;
    const first = p.tracks[0]?.clock;
    return first && p.result.clocks.has(first) ? first : null;
}
export function keepBeat(before, after, seconds) {
    const was = beatClock(before);
    const now = beatClock(after);
    if (!was || !now || !(seconds > 0))
        return seconds;
    const steps = clocking(before.result, before.statics).map(was).stepAt(seconds);
    const at = clocking(after.result, after.statics).map(now).q(steps);
    return Number.isFinite(at) && at >= 0 ? at : seconds;
}
const GRAIN = 24;
function barSteps(p, clock) {
    const levels = p.result.cells.get(clock)?.meter?.levels.length;
    return Math.max(1, levels ?? clocking(p.result, p.statics).map(clock).beats);
}
function warped(before, was, after, now, b, bar) {
    const old = clocking(before.result, before.statics);
    const next = clocking(after.result, after.statics);
    if (old.map(was).speed || next.map(now).speed) {
        const bend = (p, clock) => JSON.stringify(p.result.cells.get(clock)?.bend ?? null);
        return JSON.stringify(old.swingOf(was, b)) !== JSON.stringify(next.swingOf(now, b)) || bend(before, was) !== bend(after, now);
    }
    const shares = (clk, clock) => {
        const map = clk.played(clock);
        const start = map.q(b * bar);
        const length = map.q((b + 1) * bar) - start;
        return Array.from({ length: bar * GRAIN - 1 }, (_, i) => (map.q(b * bar + (i + 1) / GRAIN) - start) / length);
    };
    const was$ = shares(old, was);
    const now$ = shares(next, now);
    return !was$.every((x, i) => Math.abs(x - now$[i]) < 1e-9);
}
export function keepBar(before, after, seconds) {
    const was = beatClock(before);
    const now = beatClock(after);
    if (!was || !now || !(seconds > 0))
        return null;
    const bar = barSteps(before, was);
    if (barSteps(after, now) !== bar)
        return null;
    const old = clocking(before.result, before.statics).map(was);
    const steps = old.stepAt(seconds);
    if (!Number.isFinite(steps))
        return null;
    const b = Math.floor(steps / bar + 1e-9);
    const next = (b + 1) * bar;
    if (Math.abs(steps - b * bar) < 1e-9)
        return null;
    if (!warped(before, was, after, now, b, bar))
        return tempoMoved(before, was, after, now, b, bar) || tuneMoved(before, after) ? atNode(before, after, was, bar, seconds) : null;
    const line = old.q(next);
    return Number.isFinite(line) && line > seconds ? { line, at: keepBeat(before, after, line) } : null;
}
function tuneMoved(before, after) {
    for (const c of after.result.cells.values()) {
        if (typeof c.params.body !== 'string')
            continue;
        const was = before.result.cells.get(c.name);
        if (was && typeof was.params.body === 'string' && was.freq !== c.freq)
            return true;
    }
    return false;
}
function tempoMoved(before, was, after, now, b, bar) {
    const length = (p, clock) => {
        const map = clocking(p.result, p.statics).map(clock);
        return map.q((b + 1) * bar) - map.q(b * bar);
    };
    const x = length(before, was);
    const y = length(after, now);
    return Number.isFinite(x) && Number.isFinite(y) && Math.abs(x - y) > 1e-9 * Math.max(x, y);
}
function atNode(before, after, was, bar, seconds) {
    const c = before.result.cells.get(was);
    const m = c?.meter;
    if (!m && !(c && !c.step?.whole && before.result.clocks.get(was) && !before.result.clocks.get(was).tap))
        return null;
    const nodes = m ? Math.max(1, Math.round((TEMPO_GRID * m.pulses) / m.unit)) : bar;
    const sigma = bar / nodes;
    const played = clocking(before.result, before.statics).played(was);
    const w = played.stepAt(seconds) / sigma;
    const n = Math.floor(w + 1e-9);
    if (Math.abs(w - n) < 1e-9)
        return null;
    const line = played.q((n + 1) * sigma);
    return Number.isFinite(line) && line > seconds ? { line, at: keepBeat(before, after, line) } : null;
}
