import { SCALES } from "../theory/modes.js";
import { progressionBraid } from "./vary/progression.js";
const MODES = ['aeolian', 'dorian', 'ionian', 'mixolydian', 'phrygian', 'lydian', 'locrian'];
const TRANSITIONS = {
    aeolian: {
        0: { 5: 3, 3: 3, 6: 2, 4: 1, 2: 1 },
        1: { 4: 3, 6: 1 },
        2: { 5: 2, 6: 2, 3: 2, 0: 1 },
        3: { 0: 2, 4: 2, 6: 2, 5: 1 },
        4: { 0: 4, 5: 1 },
        5: { 6: 3, 2: 2, 3: 2, 4: 1 },
        6: { 0: 3, 2: 3, 5: 1 },
    },
    dorian: {
        0: { 3: 4, 6: 2, 4: 1, 2: 1 },
        1: { 0: 2, 3: 1 },
        2: { 3: 2, 0: 1 },
        3: { 0: 4, 6: 1 },
        4: { 0: 2, 3: 1 },
        5: { 0: 1, 3: 1 },
        6: { 0: 3, 3: 1 },
    },
    ionian: {
        0: { 3: 3, 4: 3, 5: 3, 1: 1 },
        1: { 4: 4, 6: 1 },
        2: { 5: 3, 3: 2 },
        3: { 4: 3, 0: 2, 1: 2 },
        4: { 0: 4, 5: 2 },
        5: { 3: 3, 1: 2, 4: 1 },
        6: { 0: 3 },
    },
    mixolydian: {
        0: { 6: 4, 3: 3, 4: 1 },
        1: { 0: 1, 6: 1 },
        2: { 3: 1 },
        3: { 0: 3, 6: 1 },
        4: { 0: 2 },
        5: { 6: 1, 3: 1 },
        6: { 0: 3, 3: 2 },
    },
    phrygian: {
        0: { 1: 3, 6: 2, 3: 2, 5: 1 },
        1: { 0: 4, 6: 1 },
        2: { 1: 2, 3: 2, 0: 1 },
        3: { 1: 2, 0: 2, 6: 1 },
        4: { 1: 1, 0: 1 },
        5: { 1: 2, 6: 2, 3: 1 },
        6: { 0: 3, 1: 2 },
    },
    lydian: {
        0: { 1: 4, 4: 2, 5: 2, 6: 1 },
        1: { 0: 4, 4: 1 },
        2: { 1: 2, 5: 2 },
        3: { 0: 1, 1: 1 },
        4: { 0: 3, 1: 2 },
        5: { 1: 2, 4: 2 },
        6: { 0: 2, 1: 1 },
    },
    locrian: {
        0: { 1: 4, 4: 2, 6: 2 },
        1: { 0: 4, 6: 1 },
        2: { 1: 2, 6: 1 },
        3: { 1: 2, 0: 1 },
        4: { 1: 2, 0: 2 },
        5: { 1: 2, 4: 2 },
        6: { 0: 3, 1: 2 },
    },
};
const CADENCE = { aeolian: 4, dorian: 4, ionian: 4, mixolydian: 6, phrygian: 1, lydian: 4, locrian: 1 };
const VAMPS = {
    aeolian: [[0], [0, 6], [0, 3], [0, 5]],
    dorian: [[0, 3], [0], [0, 6]],
    ionian: [
        [0, 3],
        [0, 4],
        [0, 5],
    ],
    mixolydian: [
        [0, 6],
        [0, 3],
    ],
    phrygian: [[0, 1], [0], [0, 6]],
    lydian: [[0, 1], [0], [0, 4]],
    locrian: [
        [0, 1],
        [0, 6],
    ],
};
const heights = (mode) => SCALES[mode].steps.slice(0, 6).reduce((h, step) => [...h, h[h.length - 1] + step], [0]);
const VAMP_HARM = 0.33;
const VAMP_WIDE = 0.15;
const THEME_STREAM = 6;
const QUANTUM = 2 ** -16;
const FUEL = 64;
function keyed(seed, ...keys) {
    let h = seed >>> 0;
    for (const k of keys)
        h = Math.imul(h ^ (k | 0), 2654435761) >>> 0;
    let a = h | 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const chance = (draw, p) => draw < Math.round(p / QUANTUM) * QUANTUM;
function pick(draw, weights) {
    const counts = weights.map((w) => Math.round(w / QUANTUM));
    let left = Math.floor(draw * counts.reduce((a, b) => a + b, 0));
    for (let i = 0; i < counts.length - 1; i++) {
        left -= counts[i];
        if (left < 0)
            return i;
    }
    return counts.length - 1;
}
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const mod = (x, n) => ((x % n) + n) % n;
const flattened = (row, entropy) => [0, 1, 2, 3, 4, 5, 6].map((d) => Math.pow(row[d] ?? 0.0001, 1 - 0.7 * entropy) + entropy * 0.35);
const height = (mode, degree) => 12 * Math.floor(degree / 7) + heights(mode)[mod(degree, 7)];
const triad = (degree) => [0, 2, 4].map((k) => ({ degree: degree + k, alter: 0 }));
function secondaryDominant(mode, target) {
    const degree = (target + 4) % 7;
    const fifth = height(mode, target) + 7;
    return [0, 4, 7, 10].map((above, k) => {
        const d = degree + 2 * k;
        return { degree: d, alter: mod(fifth + above - height(mode, d) + 6, 12) - 6 };
    });
}
const KINDS = ['a', 'b', 'build'];
function bars({ mode, kind, harmony: harm, entropy, seed, section, avoid }, fuel) {
    let n = 0;
    const next = () => keyed(seed, 0, THEME_STREAM, section, n++);
    const bar = (degree) => [triad(degree)];
    if (harm < VAMP_HARM) {
        const vamps = VAMPS[mode];
        let vamp = Math.floor(next() * vamps.length);
        if (kind !== 'a' && vamp === avoid)
            vamp = (vamp + 1) % vamps.length;
        const chords = vamps[vamp];
        const each = harm < VAMP_WIDE ? 4 : 2;
        const first = [0, 1, 2, 3].map((b) => bar(chords[Math.floor(b / each) % chords.length]));
        const second = each === 4 ? [0, 1, 2, 3].map(() => bar(chords[1 % chords.length])) : first;
        return [...first, ...second];
    }
    const table = TRANSITIONS[mode];
    let d = kind === 'b' ? (next() < 0.5 ? 5 : 3) : kind === 'build' ? 3 : 0;
    const byFifths = clamp01((harm - 0.4) * 1.6);
    const degrees = [d];
    for (let i = 1; i < 4; i++) {
        if (i === 3 && chance(next(), harm * (1 - entropy * 0.5)))
            d = CADENCE[mode];
        else if (chance(next(), byFifths)) {
            d = (d + 3) % 7;
            if (d === 6 && mode === 'ionian' && harm < 0.85)
                d = 4;
        }
        else {
            const weights = flattened(table[d] ?? { 0: 1 }, entropy);
            weights[d] *= 0.2;
            d = pick(next(), weights);
        }
        if (d === degrees[i - 1])
            d = (d + 3) % 7;
        degrees.push(d);
    }
    const first = degrees.map(bar);
    const split = clamp01((harm - 0.7) / 0.3) * 0.7;
    for (let b = 0; b < 4; b++) {
        const here = degrees[b];
        const target = b < 3 ? degrees[b + 1] : 0;
        if (!chance(next(), split))
            continue;
        if (b === 3 && here === 4) {
            first[b] = [triad(1), triad(4)];
            continue;
        }
        const root = height(mode, target);
        const diminished = height(mode, target + 4) - root === 6;
        const alreadyItsDominant = mod(root + 7, 12) === mod(height(mode, here), 12);
        if (target !== here && !diminished && !alreadyItsDominant)
            first[b] = [...first[b], secondaryDominant(mode, target)];
    }
    const second = [...first];
    if (chance(next(), 0.25 + entropy * 0.5))
        second[3] = bar(pick(next(), flattened(table[degrees[2]] ?? { 0: 1 }, entropy)));
    if (n > fuel)
        return { refused: `${n} draws need more than its fuel, ${fuel}` };
    return [...first, ...second];
}
const unit = (args, name) => {
    const x = Number(args[name]);
    return x >= 0 && x <= 1 ? x : `${name}=${args[name]} is out of 0 to 1`;
};
const whole = (args, name, least) => {
    const x = Number(args[name]);
    return Number.isInteger(x) && x >= least ? x : `${name}=${args[name]} is no whole number from ${least}`;
};
function given(args) {
    const mode = args.mode ?? 'aeolian';
    if (!MODES.includes(mode))
        return { refused: `mode=${mode} is none of ${MODES.join(', ')}` };
    const kind = KINDS[Number(args.kind ?? 0)] ?? args.kind ?? 'a';
    if (!KINDS.includes(kind))
        return { refused: `kind=${args.kind} is none of ${KINDS.join(', ')}, nor 0 to 2` };
    const read = {
        harmony: unit(args, 'harmony'),
        entropy: unit(args, 'entropy'),
        seed: whole(args, 'seed', 0),
        section: whole(args, 'section', 0),
        avoid: whole(args, 'avoid', -1),
    };
    for (const v of Object.values(read))
        if (typeof v === 'string')
            return { refused: v };
    return { mode: mode, kind: kind, ...read };
}
export const PROGRESSION = {
    id: 'progression',
    fragment: 'progression',
    fills: { harm: { fuel: FUEL } },
    origin: 0,
    cycle: 0,
    stepSeconds: 0,
    fill(name, _lap, args, fuel = FUEL) {
        if (name !== 'harm')
            return { refused: `it has no fill ${name}` };
        const g = given(args);
        if ('refused' in g)
            return g;
        const laid = bars(g, fuel);
        return 'refused' in laid ? laid : progressionBraid(laid).join(' ');
    },
};
