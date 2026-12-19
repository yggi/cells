/**
 * The colour of a pitch, by the family's `pitch-colour` contract, version 2 (yggi/music-commons
 * `contracts/pitch-colour`): a point in OKLCH whose hue is the pitch class (30 degrees a semitone, C at 0), whose
 * lightness is the octave (0.72 from C4 to B4, 0.075 an octave, within 0.30 and 0.92), and whose chroma is the most vivid
 * sRGB shows there. Lifted from yggi/music-commons tools/vectors.mjs @ 77bb4a6 (`oklchLinear`, `maxChroma`, `oklchHex`,
 * `pitchColourV2Of`).
 */

/** A pitch's colour: OKLCH's lightness (0 to 1), chroma and hue (degrees), and the same as sRGB, `#rrggbb`. */
export interface PitchColour {
  readonly L: number;
  readonly C: number;
  readonly hue: number;
  readonly hex: string;
}

/** The lightness by octave: `at` the fourth octave's, `perOctave` each octave's step, kept within `min` and `max`. */
export const PITCH_LIGHT = { at: 0.72, perOctave: 0.075, min: 0.3, max: 0.92 } as const;

// (OKLab, Björn Ottosson's, 2020: from Lab to LMS and on to linear sRGB)
const LMS_OF_LAB = [
  [1, 0.3963377774, 0.2158037573],
  [1, -0.1055613458, -0.0638541728],
  [1, -0.0894841775, -1.291485548],
] as const;
const RGB_OF_LMS = [
  [4.0767416621, -3.3077115913, 0.2309699292],
  [-1.2684380046, 2.6097574011, -0.3413193965],
  [-0.0041960863, -0.7034186147, 1.707614701],
] as const;
type Three = readonly [number, number, number];
const times = (m: readonly Three[], v: Three): Three => [
  m[0]![0] * v[0] + m[0]![1] * v[1] + m[0]![2] * v[2],
  m[1]![0] * v[0] + m[1]![1] * v[1] + m[1]![2] * v[2],
  m[2]![0] * v[0] + m[2]![1] * v[1] + m[2]![2] * v[2],
];

/** OKLCH to linear sRGB, unclamped. */
function linear(L: number, C: number, hue: number): Three {
  const r = (hue * Math.PI) / 180;
  const [l, m, s] = times(LMS_OF_LAB, [L, C * Math.cos(r), C * Math.sin(r)]);
  return times(RGB_OF_LMS, [l ** 3, m ** 3, s ** 3]);
}

/** The most vivid chroma sRGB shows at lightness `L` and `hue`: every channel in [0, 1], by bisection to 1e-7. */
function maxChroma(L: number, hue: number): number {
  let lo = 0;
  let hi = 0.5;
  while (hi - lo > 1e-7) {
    const mid = (lo + hi) / 2;
    if (linear(L, mid, hue).every((x) => x >= 0 && x <= 1)) lo = mid;
    else hi = mid;
  }
  return lo;
}

const encode = (x: number): string => {
  const c = Math.min(1, Math.max(0, x));
  return Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055))
    .toString(16)
    .padStart(2, '0');
};

/** The lightness of octave `o` (0 from C4 to B4; fractional in the smooth form). */
const lightOf = (o: number): number => Math.min(PITCH_LIGHT.max, Math.max(PITCH_LIGHT.min, PITCH_LIGHT.at + PITCH_LIGHT.perOctave * o));

/**
 * The colour of MIDI note `midi` (C4 = 60; fractional for a pitch between notes). Its octave is `floor(midi / 12) − 5`,
 * a step at every C; `smooth` lets the octave run on with the pitch, `(midi − 60) / 12`, for a continuous axis such as a
 * spectrum's.
 */
export function pitchColour(midi: number, smooth = false): PitchColour {
  const pc = Math.round((((midi % 12) + 12) % 12) * 1000) / 1000;
  const hue = Math.round(30 * pc * 1000) / 1000;
  const L = lightOf(smooth ? (midi - 60) / 12 : Math.floor(midi / 12) - 5);
  const C = maxChroma(L, hue);
  return { L, C, hue, hex: '#' + linear(L, C, hue).map(encode).join('') };
}
