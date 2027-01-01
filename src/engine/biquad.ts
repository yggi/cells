/**
 * A biquad filter as Web Audio's `BiquadFilterNode` computes it: the coefficients of the Audio EQ Cookbook as the Web
 * Audio spec writes them, a low- or a high-pass reading its Q in dB, a band-pass, an all-pass and a peak reading it linearly;
 * a shelf takes its gain alone (its slope 1).
 * Two channels of state, run a sample at a time (transposed direct form II). The renderer's filters and a resonator's
 * modes, its spring's chirp and its mallet are each one.
 */
export type BiquadType = 'lowpass' | 'highpass' | 'bandpass' | 'allpass' | 'lowshelf' | 'peaking' | 'highshelf';

export class Biquad {
  private b0 = 1;
  private b1 = 0;
  private b2 = 0;
  private a1 = 0;
  private a2 = 0;
  private readonly z1 = [0, 0];
  private readonly z2 = [0, 0];
  constructor(private readonly type: BiquadType) {}
  /** `gain`: a shelf's or a peak's, dB; not set (NaN) or 0, the sound goes through. */
  set(freq: number, q: number, rate: number, gain = 0): void {
    // (a cutoff not set, NaN, decision 143, #1252: the filter lets the sound through, as if the voice had none)
    if (Number.isNaN(freq) || Number.isNaN(gain)) {
      [this.b0, this.b1, this.b2, this.a1, this.a2] = [1, 0, 0, 0, 0];
      return;
    }
    const f = Math.min(Math.max(freq, 1), rate / 2 - 1);
    const w0 = (2 * Math.PI * f) / rate;
    const cos = Math.cos(w0);
    if (this.type === 'peaking' || this.type === 'lowshelf' || this.type === 'highshelf') {
      const A = Math.pow(10, gain / 40);
      if (this.type === 'peaking') {
        const alpha = Math.sin(w0) / (2 * Math.max(q, 1e-4));
        const a0 = 1 + alpha / A;
        [this.b0, this.b1, this.b2] = [(1 + alpha * A) / a0, (-2 * cos) / a0, (1 - alpha * A) / a0];
        [this.a1, this.a2] = [(-2 * cos) / a0, (1 - alpha / A) / a0];
        return;
      }
      // (the two shelves are one turned over: its cosine's sign)
      const c = this.type === 'lowshelf' ? cos : -cos;
      const turn = this.type === 'lowshelf' ? 1 : -1;
      const k = Math.SQRT2 * Math.sin(w0) * Math.sqrt(A);
      const a0 = A + 1 + (A - 1) * c + k;
      this.b0 = (A * (A + 1 - (A - 1) * c + k)) / a0;
      this.b1 = (turn * 2 * A * (A - 1 - (A + 1) * c)) / a0;
      this.b2 = (A * (A + 1 - (A - 1) * c - k)) / a0;
      this.a1 = (turn * -2 * (A - 1 + (A + 1) * c)) / a0;
      this.a2 = (A + 1 + (A - 1) * c - k) / a0;
      return;
    }
    // (a low- or a high-pass reads its Q in dB, a band-pass and an all-pass linearly: the spec's formulas)
    const linear = this.type === 'bandpass' || this.type === 'allpass';
    const alpha = linear ? Math.sin(w0) / (2 * Math.max(q, 1e-4)) : Math.sin(w0) / (2 * Math.pow(10, q / 20));
    const a0 = 1 + alpha;
    this.a1 = (-2 * cos) / a0;
    this.a2 = (1 - alpha) / a0;
    if (this.type === 'allpass') {
      this.b0 = (1 - alpha) / a0;
      this.b1 = (-2 * cos) / a0;
      this.b2 = (1 + alpha) / a0;
      return;
    }
    const band = this.type === 'bandpass';
    const low = this.type === 'lowpass';
    this.b0 = (band ? alpha : low ? (1 - cos) / 2 : (1 + cos) / 2) / a0;
    this.b1 = (band ? 0 : low ? 1 - cos : -(1 + cos)) / a0;
    this.b2 = band ? -this.b0 : this.b0;
  }
  /** One sample of channel `ch`. */
  run(x: number, ch: 0 | 1): number {
    const y = this.b0 * x + this.z1[ch]!;
    this.z1[ch] = this.b1 * x - this.a1 * y + this.z2[ch]!;
    this.z2[ch] = this.b2 * x - this.a2 * y;
    return y;
  }
}
