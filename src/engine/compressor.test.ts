// A compressor on a voice (#1055): its static curve, what it takes from a loud voice and leaves of a quiet one, a render
// in chunks the render whole, the stems still summing to the mix, and where it may be written.
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { codeShifts, type CompileResult } from './program';
import { eventsBetween, plan } from './realize';
import { CARD_SCALE, COMPRESSOR_DEFAULTS, Compressor, createRenderer } from './render';
import { pieceAudio } from './audioexport';
import { resolveSeed } from '../repository/library';

const compiled = (text: string) => compileSource(text, undefined, { resolve: resolveSeed });
const audio = (text: string, options: Parameters<typeof pieceAudio>[2]) => {
  const r = compiled(text);
  expect(r.ok, r.diagnostics.map((d) => d.message).join('; ')).toBe(true);
  return pieceAudio(r, codeShifts(r), options);
};
const bits = (channels: readonly Float32Array[]) => channels.map((c) => [...new Uint32Array(c.buffer, c.byteOffset, c.length)].join(','));
const peak = (c: Float32Array, from = 0) => c.subarray(from).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const db = (x: number) => 20 * Math.log10(x);

/** A saw held a second, its compressor's settings written after `s=saw`. */
const held = (settings: string) => `&v s=saw loop=A3 ${settings}\n&n step=1 0\n&out map=sample postgain=.4 [&n * &v]`;

function inChunks(r: CompileResult, seconds: number, sizes: readonly number[]) {
  const rr = createRenderer(r, codeShifts(r), { tracks: 'voices' });
  rr.add(eventsBetween(plan(r, codeShifts(r)), 0, seconds, true, { until: seconds }));
  const total = Math.round(seconds * rr.sampleRate);
  const mix = [new Float32Array(total), new Float32Array(total)];
  for (let at = 0, i = 0; at < total; i++) {
    const n = Math.min(total - at, sizes[i % sizes.length]!);
    const out = rr.render(n);
    mix[0]!.set(out.mix[0], at);
    mix[1]!.set(out.mix[1], at);
    at += n;
  }
  return mix;
}

describe('a compressor (#1055)', () => {
  it('its curve: nothing below the knee, the ratio above it, continuous through the knee', () => {
    const c = new Compressor({ threshold: -24, ...COMPRESSOR_DEFAULTS, ratio: 4, knee: 6 }, 48000);
    expect(c.curve(-40)).toBe(0);
    // (a hard knee, exactly at its threshold: no cut, and no 0 / 0)
    expect(new Compressor({ ...COMPRESSOR_DEFAULTS, threshold: -24, knee: 0 }, 48000).curve(-24)).toBe(0);
    expect(c.curve(-12)).toBeCloseTo(-24 + 12 / 4 - -12, 9); // 12 dB over, 3 let through: 9 dB taken
    for (const edge of [-27, -21]) expect(c.curve(edge - 1e-9)).toBeCloseTo(c.curve(edge + 1e-9), 6);
  });

  it('takes a loud voice down by its ratio, once its attack has passed', () => {
    const dry = audio(held(''), { seconds: 1, tail: 0 });
    const wet = audio(held('compressor=-40 compressorRatio=4 compressorKnee=0 compressorAttack=.001 compressorRelease=.1'), { seconds: 1, tail: 0 });
    // its level into the mix (postgain=.4) is the mix's; past the attack, its excess over -40 dB is a quarter, then the
    // make-up gain: full scale's 40 dB over cut to 10, 30 dB taken, .6 of it given back
    const want = -40 + (db(peak(dry.mix[0], 24000)) + 40) / 4 + 0.6 * 30;
    expect(db(peak(wet.mix[0], 24000))).toBeCloseTo(want, 0);
  });

  it('gives back Web Audio’s make-up gain, (1 / the curve at full scale)^0.6, and none where full scale is under the knee', () => {
    const at = (threshold: number, ratio: number, knee: number) => new Compressor({ ...COMPRESSOR_DEFAULTS, threshold, ratio, knee }, 48000).makeup;
    expect(at(-40, 4, 0)).toBeCloseTo(0.6 * 30, 9);
    expect(at(-24, 12, 30)).toBeCloseTo(-0.6 * new Compressor({ ...COMPRESSOR_DEFAULTS, threshold: -24 }, 48000).curve(0), 9);
    expect(at(-24, 12, 30)).toBeGreaterThan(0);
    expect(at(0, 4, 0)).toBe(0);
    // a quiet voice, under the threshold, comes up by the make-up gain alone
    const dry = audio(held('gain=.05'), { seconds: 1, tail: 0 });
    const wet = audio(held('gain=.05 compressor=-6 compressorRatio=4 compressorKnee=0'), { seconds: 1, tail: 0 });
    expect(db(peak(wet.mix[0], 24000)) - db(peak(dry.mix[0], 24000))).toBeCloseTo(0.6 * (6 - 6 / 4), 1);
  });

  it('leaves a voice below its threshold, with full scale under it too, as it was, sample for sample', () => {
    const dry = audio(held(''), { seconds: 1, tail: 0 });
    const wet = audio(held('compressor=0 compressorKnee=0'), { seconds: 1, tail: 0 });
    expect(bits(wet.mix)).toEqual(bits(dry.mix));
  });

  it('a render in chunks of any size is the render whole, and the stems sum to the mix', () => {
    const text = `&bar meter("4/4") step=120bpm\n&k step=8n 0 ~ 0 0 ~ 0 ~ 0\n&v s=saw loop=A2 compressor=-30 compressorRatio=6\n&p s=tri loop=E4\n&t step=4n 0 4 7 4\n&out map=sample [&k * &v, &t * &p]`;
    const r = compiled(text);
    expect(r.ok).toBe(true);
    const whole = inChunks(r, 2, [2 * 48000]);
    expect(bits(inChunks(r, 2, [1, 31, 128, 777, 5000]))).toEqual(bits(whole));
    const a = pieceAudio(r, codeShifts(r), { seconds: 2, tracks: 'voices' });
    for (const ch of [0, 1] as const) {
      const sum = new Float32Array(a.mix[ch].length);
      for (const s of a.stems) for (let i = 0; i < sum.length; i++) sum[i]! += s.channels[ch][i]!;
      expect([...sum]).toEqual([...a.mix[ch]]);
    }
  });

  it('on a mix is on its sum: one gain, moved by all that plays into it (decision 149)', () => {
    const pair = (on: string, each: string) =>
      audio(`&n step=1 0\n&lo s=saw loop=A2${each}\n&hi s=tri loop=E4${each}\n&bus${on} [&lo, &hi * .1]\n&out map=sample [&n * &bus]`, { seconds: 1, tail: 0, tracks: 'voices' });
    const c = ' compressor=-30 compressorRatio=8';
    const [dry, sum, each] = [pair('', ''), pair(c, ''), pair('', c)];
    expect(sum.diagnostics).toEqual([]);
    expect(sum.stems.filter((s) => peak(s.channels[0], 0) > 0).map((s) => s.name)).toEqual(['bus']);
    // (the gain its one compressor takes of the sum, a frame at a time, as `Compressor` alone gives it)
    const k = new Compressor({ ...COMPRESSOR_DEFAULTS, threshold: -30, ratio: 8 }, 48000);
    let far = 0;
    for (let i = 0; i < 48000; i++) {
      const x = [dry.mix[0][i]!, dry.mix[1][i]!];
      const g = k.next(Math.max(Math.abs(x[0]!), Math.abs(x[1]!)) / CARD_SCALE);
      far = Math.max(far, Math.abs(sum.mix[0][i]! - x[0]! * g));
    }
    expect(far).toBeLessThan(1e-5);
    expect(Math.abs(db(peak(sum.mix[0], 24000)) - db(peak(each.mix[0], 24000)))).toBeGreaterThan(0.5);
  });

  it('is keyed by another mix: compressorkey= (decision 149)', () => {
    const text = (key: string) =>
      `&k step=1 0 ~\n&n step=1 0\n&kick s=sine loop=A1\n&pad s=saw loop=A3\n&drums [&k * &kick]\n&bed compressor=-40 compressorRatio=10${key} [&n * &pad * .2]\n&out map=sample [&bed]`;
    const keyed = audio(text(' compressorkey=&drums'), { seconds: 2, tail: 0 });
    const own = audio(text(''), { seconds: 2, tail: 0 });
    expect(keyed.diagnostics).toEqual([]);
    // (the kick is in no mix heard: what it does to the bed is all there is of it; it rests in every other second)
    const rests = (x: { mix: readonly Float32Array[] }) => db(peak(x.mix[0]!, 72000)) - db(peak(x.mix[0]!.subarray(0, 48000), 24000));
    expect(rests(keyed)).toBeGreaterThan(6);
    expect(Math.abs(rests(own))).toBeLessThan(1);
  });
  it('takes Strudel’s one value, threshold:ratio:knee:attack:release, the rest at their defaults where left off', () => {
    const spelled = audio(held('compressor=-40 compressorRatio=4 compressorKnee=0 compressorAttack=.001 compressorRelease=.1'), { seconds: 1, tail: 0 });
    expect(bits(audio(held('compressor=-40:4:0:.001:.1'), { seconds: 1, tail: 0 }).mix)).toEqual(bits(spelled.mix));
    const short = audio(held('compressor=-40 compressorRatio=4'), { seconds: 1, tail: 0 });
    expect(bits(audio(held('compressor=-40:4'), { seconds: 1, tail: 0 }).mix)).toEqual(bits(short.mix));
  });

  it('a setting given both ways, or a sixth value, is an error that says so', () => {
    for (const [settings, says] of [
      ['compressor=-40:4 compressorRatio=8', /compressorRatio= is given twice/],
      ['compressorKnee=6 compressor=-40:4:10', /compressorKnee= is given twice/],
      ['compressor=-40:4:0:.001:.1:2', /five values at most/],
    ] as const) {
      const r = compiled(held(settings));
      expect(r.ok, settings).toBe(false);
      expect(r.diagnostics.map((d) => d.message).join('; ')).toMatch(says);
    }
  });
});
