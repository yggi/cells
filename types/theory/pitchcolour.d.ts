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
export declare const PITCH_LIGHT: {
    readonly at: 0.72;
    readonly perOctave: 0.075;
    readonly min: 0.3;
    readonly max: 0.92;
};
/**
 * The colour of MIDI note `midi` (C4 = 60; fractional for a pitch between notes). Its octave is `floor(midi / 12) − 5`,
 * a step at every C; `smooth` lets the octave run on with the pitch, `(midi − 60) / 12`, for a continuous axis such as a
 * spectrum's.
 */
export declare function pitchColour(midi: number, smooth?: boolean): PitchColour;
