import { LOOSENESS_FLOOR, distance, leastCost, snapToValues, valueOf } from "./lattice.js";
import { BAR_4_4 } from "./style.js";
export function clockOf(bar) {
    const n = bar.pulses.length;
    const barAt = (position) => Math.floor(position / bar.steps);
    const beatAt = (position) => {
        const b = barAt(position);
        const within = position - b * bar.steps;
        let i = 0;
        while (i + 1 < n && bar.pulses[i + 1] <= within)
            i++;
        return b * n + i;
    };
    const beatStart = (beat) => {
        const b = Math.floor(beat / n);
        return b * bar.steps + bar.pulses[beat - b * n];
    };
    return { barAt, barStart: (b) => b * bar.steps, barSteps: () => bar.steps, beatAt, beatStart };
}
export const CLOCK_4_4 = clockOf(BAR_4_4);
const QUANTUM = 2 ** -16;
const quantize = (x) => Math.round(x / QUANTUM) * QUANTUM;
export const EMPTY_BAR = BAR_4_4.steps - 1;
const emptyBar = (clock, at) => clock.barSteps(clock.barAt(at)) - 1;
export const BEAT_EVIDENCE = 1.8;
export const REST_VALUES = [1, 2, 3, 4, 6, 8, 12, 16];
export const REST_MARGIN = 3;
export const ARTICULATION_CEILING = 0.3;
const reach = (n) => n.end ?? n.position;
export function phrasesOf(notes, clock = CLOCK_4_4) {
    const sorted = [...notes].sort((a, b) => a.position - b.position);
    const phrases = [];
    let sounding = -Infinity;
    for (const n of sorted) {
        if (n.position - sounding >= emptyBar(clock, n.position))
            phrases.push([]);
        phrases.at(-1).push(n);
        sounding = Math.max(sounding, reach(n));
    }
    return phrases;
}
function shrunkOffset(residuals) {
    return residuals.reduce((sum, r) => sum + r, 0) / (residuals.length + 1);
}
export const LATENCY_MEAN = 0.2;
export const LATENCY_SPREAD = 0.5;
export const PHASES = [0, -0.5, 0.5];
export const LATEST = 0.75;
export const EARLIEST = 0.6;
export const PHASED_FEWEST = 3;
export const A_HAND = {
    latency: LATENCY_MEAN,
    spread: LATENCY_SPREAD,
    phases: PHASES,
    earliest: -EARLIEST,
    latest: LATEST,
};
export function offsetOf(xs, clock, hand = A_HAND) {
    const readings = phaseReadings(xs, clock, hand);
    let best = 0;
    readings.forEach((r, i) => {
        if (r.cost < readings[best].cost && r.offset <= hand.latest && r.offset >= hand.earliest)
            best = i;
    });
    const { offset, looseness, shrunk } = readings[best];
    return { offset: best === 0 ? shrunk : offset, looseness };
}
export function phaseReadings(xs, clock, hand = A_HAND) {
    const spreadAbout = (residuals, offset) => Math.max(LOOSENESS_FLOOR, Math.sqrt(residuals.reduce((sum, r) => sum + (r - offset) ** 2, 0) / residuals.length));
    const onBeat = (step) => clock.beatStart(clock.beatAt(step)) === step;
    const readings = [];
    for (const phase of xs.length < PHASED_FEWEST ? [0] : [0, ...hand.phases.filter((p) => p !== 0)]) {
        const steps = xs.map((x) => (phase < 0 ? -Math.round(phase - x) : Math.round(x - phase)));
        const key = steps.join();
        if (readings.some((r) => r.key === key))
            continue;
        const residuals = xs.map((x, i) => x - steps[i]);
        readings.push({ key, steps, residuals, shrunk: shrunkOffset(residuals) });
    }
    return readings.map(({ steps, residuals, shrunk }, i) => {
        const mean = residuals.reduce((sum, r) => sum + r, 0) / residuals.length;
        const looseness = spreadAbout(residuals, i > 0 && hand.ownMean ? mean : shrunk);
        const prior = hand.spread === Infinity ? 0 : looseness ** 2 / hand.spread ** 2;
        const offset = (residuals.reduce((sum, r) => sum + r, 0) + prior * hand.latency) / (residuals.length + prior);
        const bar = clock.barStart(clock.barAt(steps[0]));
        const cost = leastCost(xs.map((x) => x - offset - bar), looseness) +
            xs.length * quantize(Math.log(looseness)) +
            (hand.spread === Infinity ? 0 : (offset - hand.latency) ** 2 / (2 * hand.spread ** 2)) -
            (onBeat(steps[0]) ? BEAT_EVIDENCE : 0);
        return { offset, looseness, cost, shrunk };
    });
}
const margin = (x, value) => Math.max(0, 1 - (2 * distance(x, value)) / value);
export function readPhraseWithMargins(phrase, clock = CLOCK_4_4, hand = A_HAND) {
    const notes = [...phrase].sort((a, b) => a.position - b.position);
    if (notes.length === 0)
        return { notes: [], margins: [] };
    const { offset, looseness } = offsetOf(notes.map((n) => n.position), clock, hand);
    const steps = notes.map((n) => Math.round(n.position - offset));
    const first = notes[0].position - offset;
    const before = clock.beatStart(clock.beatAt(first));
    const after = clock.beatStart(clock.beatAt(first) + 1);
    const beat = first - before <= after - first ? before : after;
    if (beat !== steps[0]) {
        const score = (step, evidence) => evidence - (first - step) ** 2 / (2 * looseness ** 2);
        if (score(beat, BEAT_EVIDENCE) > score(steps[0], 0))
            steps[0] = beat;
    }
    const xs = notes.map((n) => n.position - offset);
    const on = snapToValues(xs, steps[0], looseness);
    const value = valueOf(xs.slice(1), looseness);
    const margins = xs.map((x, i) => (i === 0 ? margin(x - steps[0] + on[0], 1) : margin(x, value)));
    const ends = releasesOf(notes, on, offset, looseness, clock);
    return {
        notes: notes.map((n, i) => ({ ...n, position: on[i], end: ends[i] })),
        margins,
    };
}
export function readPhrase(phrase, clock = CLOCK_4_4, hand = A_HAND) {
    return readPhraseWithMargins(phrase, clock, hand).notes;
}
function lowerQuartile(xs) {
    if (xs.length === 0)
        return 0;
    const sorted = [...xs].sort((a, b) => a - b);
    return sorted[Math.floor((sorted.length - 1) / 4)];
}
function restFor(gap, tolerance) {
    if (gap < REST_VALUES[0] / 2)
        return 0;
    const nearest = REST_VALUES.reduce((best, v) => (Math.abs(v - gap) < Math.abs(best - gap) ? v : best));
    return Math.abs(nearest - gap) <= tolerance ? nearest : Math.round(gap);
}
function releasesOf(notes, steps, offset, looseness, clock) {
    const slots = notes.map((n, i) => {
        const barEnd = clock.barStart(clock.barAt(steps[i]) + 1);
        const next = notes[i + 1] ? notes[i + 1].position - offset : Infinity;
        const nextStep = notes[i + 1] ? steps[i + 1] : Infinity;
        const start = n.position - offset;
        return {
            boundary: Math.min(nextStep, barEnd),
            slot: Math.min(next, barEnd) - start,
            gap: n.end === null ? null : Math.min(next, barEnd) - (n.end - offset),
        };
    });
    const ratios = slots.map((s) => (s.gap === null || s.slot <= 0 ? null : s.gap / s.slot));
    const shareFor = (i) => Math.min(ARTICULATION_CEILING, Math.max(0, lowerQuartile(ratios.filter((r, j) => r !== null && j !== i))));
    const spread = REST_MARGIN * looseness * Math.SQRT2;
    return notes.map((n, i) => {
        const { boundary, slot, gap } = slots[i];
        if (gap === null)
            return null;
        const excess = gap - shareFor(i) * slot;
        const rest = excess > spread ? restFor(excess, spread) : 0;
        return Math.max(steps[i] + 1, boundary - rest);
    });
}
export function readHeard(notes, clock = CLOCK_4_4, hand = A_HAND) {
    return phrasesOf(notes, clock).flatMap((phrase) => readPhrase(phrase, clock, hand));
}
export function readHeardWithMargins(notes, clock = CLOCK_4_4, hand = A_HAND) {
    const margins = new Map();
    const read = phrasesOf(notes, clock).flatMap((phrase) => {
        const reading = readPhraseWithMargins(phrase, clock, hand);
        reading.notes.forEach((n, i) => margins.set(n, reading.margins[i]));
        return reading.notes;
    });
    return { notes: read, margins };
}
