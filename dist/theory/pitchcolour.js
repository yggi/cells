export const PITCH_LIGHT = { at: 0.72, perOctave: 0.075, min: 0.3, max: 0.92 };
const LMS_OF_LAB = [
    [1, 0.3963377774, 0.2158037573],
    [1, -0.1055613458, -0.0638541728],
    [1, -0.0894841775, -1.291485548],
];
const RGB_OF_LMS = [
    [4.0767416621, -3.3077115913, 0.2309699292],
    [-1.2684380046, 2.6097574011, -0.3413193965],
    [-0.0041960863, -0.7034186147, 1.707614701],
];
const times = (m, v) => [
    m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
    m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
    m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2],
];
function linear(L, C, hue) {
    const r = (hue * Math.PI) / 180;
    const [l, m, s] = times(LMS_OF_LAB, [L, C * Math.cos(r), C * Math.sin(r)]);
    return times(RGB_OF_LMS, [l ** 3, m ** 3, s ** 3]);
}
function maxChroma(L, hue) {
    let lo = 0;
    let hi = 0.5;
    while (hi - lo > 1e-7) {
        const mid = (lo + hi) / 2;
        if (linear(L, mid, hue).every((x) => x >= 0 && x <= 1))
            lo = mid;
        else
            hi = mid;
    }
    return lo;
}
const encode = (x) => {
    const c = Math.min(1, Math.max(0, x));
    return Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055))
        .toString(16)
        .padStart(2, '0');
};
const lightOf = (o) => Math.min(PITCH_LIGHT.max, Math.max(PITCH_LIGHT.min, PITCH_LIGHT.at + PITCH_LIGHT.perOctave * o));
export function pitchColour(midi, smooth = false) {
    const pc = Math.round((((midi % 12) + 12) % 12) * 1000) / 1000;
    const hue = Math.round(30 * pc * 1000) / 1000;
    const L = lightOf(smooth ? (midi - 60) / 12 : Math.floor(midi / 12) - 5);
    const C = maxChroma(L, hue);
    return { L, C, hue, hex: '#' + linear(L, C, hue).map(encode).join('') };
}
