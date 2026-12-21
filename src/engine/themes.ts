/**
 * `progression` (#1217, decision 144): the harmony facet's default generator, a built-in plugin-fragment whose one fill is
 * a braid (decision 085, 090), eight bars of `&harm` written from a style's harmony and entropy, a mode, the kind of
 * section and a seed. It is what plays where no harmony fragment lies near the style: a frontend takes it by its name
 * on a miss, and plays no table of its own.
 *
 * Lifted from yggi/jambot packages/engine/src/themes.ts @ 7ad2f5d (`buildTheme`, its `TRANSITIONS`, `CADENCE` and
 * `VAMPS`, the prototype's tables and #516's for phrygian, lydian and locrian), draw for draw: the same arguments write
 * the slots Jambot's theme lays, as a lap of stacks of the key's degrees (`fixtures/jambot-themes.txt`).
 *
 * - **Under `harm` .33** a vamp: one of the mode's vamps (`VAMPS`, which `tonic_vamp` and its siblings were lifted from),
 *   drawn; under .15 its first chord four bars and its second four, from .15 two bars each, twice over. A contrast
 *   (`kind` b or build) moves off the vamp `avoid` names, its A theme's.
 * - **From .33** a progression of four bars walked through the mode's transition table (flattened by `entropy`), more
 *   motion by fifths as `harm` rises past .4, the fourth bar a cadence to the mode's dominant (`CADENCE`), and past .7 a
 *   bar's secondary dominant on its second half, or a ii–V for the fourth; the second four bars repeat the first, the
 *   last of them drawn again with a chance that grows with entropy.
 * - **The draws** are Jambot's: mulberry32 keyed by `seed`, the stream Jambot's themes draw from, `section` and the
 *   draw's count, so a section's lap is the one Jambot's band laid there.
 *
 * Pure: the same arguments answer the same text. Its work is a draw each, its fuel 64.
 */
import type { PluginFragment, Refusal } from './fills';
import { SCALES } from '../theory/modes';
import { progressionBraid, type Chord, type Slot } from './vary/progression';

const MODES = ['aeolian', 'dorian', 'ionian', 'mixolydian', 'phrygian', 'lydian', 'locrian'] as const;
type Mode = (typeof MODES)[number];

/** How often each degree follows each, per mode: the prototype's TRANS, and #516's for the last three. */
const TRANSITIONS: Readonly<Record<Mode, Readonly<Record<number, Readonly<Record<number, number>>>>>> = {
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

/** The degree a progression's fourth bar cadences to: the dominant, mixolydian's ♭VII, phrygian's and locrian's ♭II. */
const CADENCE: Readonly<Record<Mode, number>> = { aeolian: 4, dorian: 4, ionian: 4, mixolydian: 6, phrygian: 1, lydian: 4, locrian: 1 };

/** The vamps each mode plays under harm .33: the prototype's VAMPS. */
const VAMPS: Readonly<Record<Mode, readonly (readonly number[])[]>> = {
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

/** Each degree's height above the tonic in a mode, in semitones: the theory's steps summed. */
const heights = (mode: Mode): number[] => SCALES[mode]!.steps.slice(0, 6).reduce((h, step) => [...h, h[h.length - 1]! + step], [0]);

const VAMP_HARM = 0.33;
const VAMP_WIDE = 0.15;
/** The stream Jambot's themes draw from (`STREAMS.theme`), kept so the same seed and section draw the same lap. */
const THEME_STREAM = 6;
const QUANTUM = 2 ** -16;
const FUEL = 64;

/** mulberry32, keyed as Jambot's `keyedRng` keys it: the seed, then each key folded in. */
function keyed(seed: number, ...keys: number[]): number {
  let h = seed >>> 0;
  for (const k of keys) h = Math.imul(h ^ (k | 0), 2654435761) >>> 0;
  let a = h | 0;
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Whether a draw falls under p, p counted in quanta (Jambot's `chance`). */
const chance = (draw: number, p: number): boolean => draw < Math.round(p / QUANTUM) * QUANTUM;

/** The index a draw picks from weights, each counted in quanta (Jambot's `pick`). */
function pick(draw: number, weights: readonly number[]): number {
  const counts = weights.map((w) => Math.round(w / QUANTUM));
  let left = Math.floor(draw * counts.reduce((a, b) => a + b, 0));
  for (let i = 0; i < counts.length - 1; i++) {
    left -= counts[i]!;
    if (left < 0) return i;
  }
  return counts.length - 1;
}

const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));
const mod = (x: number, n: number): number => ((x % n) + n) % n;

/** A transition row as weights over the seven degrees, flattened by entropy. */
const flattened = (row: Readonly<Record<number, number>>, entropy: number): number[] =>
  [0, 1, 2, 3, 4, 5, 6].map((d) => Math.pow(row[d] ?? 0.0001, 1 - 0.7 * entropy) + entropy * 0.35);

/** A degree's height in a mode, in semitones, any degree (8 is the octave's second). */
const height = (mode: Mode, degree: number): number => 12 * Math.floor(degree / 7) + heights(mode)[mod(degree, 7)]!;

const triad = (degree: number): Chord => [0, 2, 4].map((k) => ({ degree: degree + k, alter: 0 }));

/** The secondary dominant of a degree: the dominant seventh a fifth above it, each tone the mode's degree with the accidental that makes it so. */
function secondaryDominant(mode: Mode, target: number): Chord {
  const degree = (target + 4) % 7;
  const fifth = height(mode, target) + 7;
  return [0, 4, 7, 10].map((above, k) => {
    const d = degree + 2 * k;
    return { degree: d, alter: mod(fifth + above - height(mode, d) + 6, 12) - 6 };
  });
}

/** The kinds of section a theme is built for: the groove's own (a), a contrast (b), a build. */
const KINDS = ['a', 'b', 'build'] as const;
type Kind = (typeof KINDS)[number];

/** What a call is given, read and checked. */
interface Given {
  readonly mode: Mode;
  readonly kind: Kind;
  readonly harmony: number;
  readonly entropy: number;
  readonly seed: number;
  readonly section: number;
  readonly avoid: number;
}

/** A lap's eight bars, each a slot: one stack, or two halves. */
function bars({ mode, kind, harmony: harm, entropy, seed, section, avoid }: Given, fuel: number): Slot[] | Refusal {
  let n = 0;
  const next = (): number => keyed(seed, 0, THEME_STREAM, section, n++);
  const bar = (degree: number): Slot => [triad(degree)];

  if (harm < VAMP_HARM) {
    const vamps = VAMPS[mode];
    let vamp = Math.floor(next() * vamps.length);
    if (kind !== 'a' && vamp === avoid) vamp = (vamp + 1) % vamps.length;
    const chords = vamps[vamp]!;
    const each = harm < VAMP_WIDE ? 4 : 2;
    const first = [0, 1, 2, 3].map((b) => bar(chords[Math.floor(b / each) % chords.length]!));
    const second = each === 4 ? [0, 1, 2, 3].map(() => bar(chords[1 % chords.length]!)) : first;
    return [...first, ...second];
  }

  const table = TRANSITIONS[mode];
  let d = kind === 'b' ? (next() < 0.5 ? 5 : 3) : kind === 'build' ? 3 : 0;
  const byFifths = clamp01((harm - 0.4) * 1.6);
  const degrees = [d];
  for (let i = 1; i < 4; i++) {
    if (i === 3 && chance(next(), harm * (1 - entropy * 0.5))) d = CADENCE[mode];
    else if (chance(next(), byFifths)) {
      d = (d + 3) % 7;
      if (d === 6 && mode === 'ionian' && harm < 0.85) d = 4;
    } else {
      const weights = flattened(table[d] ?? { 0: 1 }, entropy);
      weights[d]! *= 0.2;
      d = pick(next(), weights);
    }
    if (d === degrees[i - 1]) d = (d + 3) % 7;
    degrees.push(d);
  }
  const first: Slot[] = degrees.map(bar);

  // (at the top of the harmony axis a bar may lead into the next through its secondary dominant on its second half, or
  // the fourth bar become a ii–V)
  const split = clamp01((harm - 0.7) / 0.3) * 0.7;
  for (let b = 0; b < 4; b++) {
    const here = degrees[b]!;
    const target = b < 3 ? degrees[b + 1]! : 0;
    if (!chance(next(), split)) continue;
    if (b === 3 && here === 4) {
      first[b] = [triad(1), triad(4)];
      continue;
    }
    const root = height(mode, target);
    const diminished = height(mode, target + 4) - root === 6;
    const alreadyItsDominant = mod(root + 7, 12) === mod(height(mode, here), 12);
    if (target !== here && !diminished && !alreadyItsDominant) first[b] = [...first[b]!, secondaryDominant(mode, target)];
  }

  const second: Slot[] = [...first];
  if (chance(next(), 0.25 + entropy * 0.5)) second[3] = bar(pick(next(), flattened(table[degrees[2]!] ?? { 0: 1 }, entropy)));
  if (n > fuel) return { refused: `${n} draws need more than its fuel, ${fuel}` };
  return [...first, ...second];
}

/** A number argument in [0, 1], or why not. */
const unit = (args: Readonly<Record<string, string>>, name: string): number | string => {
  const x = Number(args[name]);
  return x >= 0 && x <= 1 ? x : `${name}=${args[name]} is out of 0 to 1`;
};
/** A whole-number argument, or why not. */
const whole = (args: Readonly<Record<string, string>>, name: string, least: number): number | string => {
  const x = Number(args[name]);
  return Number.isInteger(x) && x >= least ? x : `${name}=${args[name]} is no whole number from ${least}`;
};

/** What a call's arguments say, or why they say nothing it can write. */
function given(args: Readonly<Record<string, string>>): Given | Refusal {
  const mode = args.mode ?? 'aeolian';
  if (!(MODES as readonly string[]).includes(mode)) return { refused: `mode=${mode} is none of ${MODES.join(', ')}` };
  // (a kind by its name or its place among them, as `figure`'s: 0 a, 1 b, 2 build)
  const kind = KINDS[Number(args.kind ?? 0)] ?? args.kind ?? 'a';
  if (!(KINDS as readonly string[]).includes(kind)) return { refused: `kind=${args.kind} is none of ${KINDS.join(', ')}, nor 0 to 2` };
  const read = {
    harmony: unit(args, 'harmony'),
    entropy: unit(args, 'entropy'),
    seed: whole(args, 'seed', 0),
    section: whole(args, 'section', 0),
    avoid: whole(args, 'avoid', -1),
  };
  for (const v of Object.values(read)) if (typeof v === 'string') return { refused: v };
  return { mode: mode as Mode, kind: kind as Kind, ...(read as Record<keyof typeof read, number>) };
}

export const PROGRESSION: PluginFragment = {
  id: 'progression',
  fragment: 'progression',
  fills: { harm: { fuel: FUEL } },
  origin: 0,
  cycle: 0,
  stepSeconds: 0,
  fill(name, _lap, args, fuel = FUEL) {
    if (name !== 'harm') return { refused: `it has no fill ${name}` };
    const g = given(args);
    if ('refused' in g) return g;
    const laid = bars(g, fuel);
    return 'refused' in laid ? laid : progressionBraid(laid).join(' ');
  },
};
