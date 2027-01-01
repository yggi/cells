/**
 * A biquad filter as Web Audio's `BiquadFilterNode` computes it: the coefficients of the Audio EQ Cookbook as the Web
 * Audio spec writes them, a low- or a high-pass reading its Q in dB, a band-pass, an all-pass and a peak reading it linearly;
 * a shelf takes its gain alone (its slope 1).
 * Two channels of state, run a sample at a time (transposed direct form II). The renderer's filters and a resonator's
 * modes, its spring's chirp and its mallet are each one.
 */
export type BiquadType = 'lowpass' | 'highpass' | 'bandpass' | 'allpass' | 'lowshelf' | 'peaking' | 'highshelf';
export declare class Biquad {
    private readonly type;
    private b0;
    private b1;
    private b2;
    private a1;
    private a2;
    private readonly z1;
    private readonly z2;
    constructor(type: BiquadType);
    /** `gain`: a shelf's or a peak's, dB; not set (NaN) or 0, the sound goes through. */
    set(freq: number, q: number, rate: number, gain?: number): void;
    /** One sample of channel `ch`. */
    run(x: number, ch: 0 | 1): number;
}
