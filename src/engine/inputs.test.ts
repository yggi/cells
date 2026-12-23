// A live input as a voice's source (decision 118, #1060): named, written, read late, kept as a take, and played: alone,
// through a module, onto a tape, in chunks as whole.
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { codeShifts } from './program';
import { pieceAudio } from './audioexport';
import { createPlayer } from './player';
import { resolveSeed } from '../repository/library';
import { inputOf, type Sound } from './sounds';
import { Inputs, LiveInput, withInputKept } from './inputs';

const RATE = 48000;
const HASH = `sha256:${'cd34'.repeat(16)}`;
const compiled = (text: string) => compileSource(text, undefined, { resolve: resolveSeed });

/** `frames` frames of a known noise (deterministic), each channel its own. */
function noise(frames: number, channels = 2, seed = 12345): Float32Array[] {
  let x = seed;
  const next = () => ((x = (x * 1103515245 + 12345) >>> 0) / 2 ** 32) * 1.6 - 0.8;
  return Array.from({ length: channels }, () => Float32Array.from({ length: frames }, next));
}

/** A player of `text` with `input` written into `mic` from frame `at`, rendered `frames` frames in blocks of `sizes`. */
function played(text: string, input: Float32Array[], frames: number, sizes: readonly number[] = [512], at = 0, sounds?: ReadonlyMap<string, Sound>) {
  const p = createPlayer({ sampleRate: RATE, compile: { resolve: resolveSeed }, ...(sounds ? { sounds } : {}) });
  const l = p.load(text);
  expect(l.ok, l.diagnostics.map((d) => d.message).join('; ')).toBe(true);
  p.input('mic', at, input);
  const out = [new Float32Array(frames), new Float32Array(frames)] as const;
  for (let pos = 0, i = 0; pos < frames; i++) {
    const n = Math.min(frames - pos, sizes[i % sizes.length]!);
    const got = p.render(n);
    out[0].set(got.mix[0], pos);
    out[1].set(got.mix[1], pos);
    pos += n;
  }
  return { player: p, out };
}

const ALONE = '&ep s=input(mic)\n&out map=sample postgain=.4 [&ep]';

describe('a live input, named (decision 118)', () => {
  it('s=input(name) is a voice’s source; a malformed name is an error that says the form', () => {
    expect(inputOf('input(EP-133)')).toBe('EP-133');
    for (const bad of ['input()', 'input(9x)', 'sound(EP-133)', 'input(a b)', 3]) expect(inputOf(bad), String(bad)).toBeNull();
    const r = compiled('&ep s=input(EP-133)');
    expect(r.ok, r.diagnostics.map((d) => d.message).join()).toBe(true);
    expect(r.cells.get('ep')!.params.s).toBe('input(EP-133)');
    expect(r.cells.get('ep')!.voice).toBe(true);
    const bad = compiled('&ep s=input(9lives)');
    expect(bad.ok).toBe(false);
    expect(bad.diagnostics.map((d) => d.message).join()).toMatch(/s=input\(EP-133\)/);
  });

  it('offline it is silent, and said: a render hears no input', () => {
    const r = compiled(ALONE);
    const a = pieceAudio(r, codeShifts(r), { seconds: 0.5, tail: 0 });
    expect(a.mix[0].every((v) => v === 0)).toBe(true);
    expect(a.diagnostics.map((d) => d.message).join()).toMatch(/input\(mic\), a live input, which a render offline doesn't hear/);
  });
});

describe('an input’s frames (LiveInput)', () => {
  it('reads what was written, at its frames; before it began is silence, not late', () => {
    const x = new LiveInput(RATE, 1);
    const [a] = noise(1000, 1);
    x.write(500, [a!]);
    expect(x.read(499, 0)).toBe(0);
    expect(x.read(500, 0)).toBe(a![0]);
    expect(x.read(1499, 1)).toBe(a![999]);
    expect(x.late).toBe(0);
    expect(x.span).toEqual({ from: 500, to: 1500 });
  });

  it('a frame read before it is written is silence, counted once however many read it', () => {
    const x = new LiveInput(RATE, 1);
    x.write(0, [new Float32Array(10).fill(0.5)]);
    for (const _ of [1, 2]) for (let f = 10; f < 20; f++) expect(x.read(f, 0)).toBe(0);
    expect(x.late).toBe(10);
  });

  it('a gap between two writes is silence, counted; an overlap keeps what was written first', () => {
    const x = new LiveInput(RATE, 1);
    x.write(0, [new Float32Array(10).fill(0.5)]);
    x.write(15, [new Float32Array(10).fill(0.25)]);
    expect(x.lost).toBe(5);
    expect(x.read(12, 0)).toBe(0);
    x.write(20, [new Float32Array(10).fill(1)]);
    expect([x.read(22, 0), x.read(27, 0)]).toEqual([0.25, 1]);
  });

  it('a take is the frames as written, bit for bit, at most its reach back', () => {
    const x = new LiveInput(RATE, 1);
    const ch = noise(RATE * 2, 2);
    for (let at = 0; at < RATE * 2; at += 512)
      x.write(
        at + 100,
        ch.map((c) => c.subarray(at, at + 512)),
      );
    const t = x.take(RATE + 100, 2 * RATE + 100);
    expect(t.rate).toBe(RATE);
    expect(Buffer.from(t.channels[1]!.buffer).equals(Buffer.from(ch[1]!.slice(RATE).buffer))).toBe(true);
    expect(() => x.take(0, 10)).toThrow(/keeps 1 s/);
    // (past the last written: silence)
    expect([...x.take(2 * RATE + 99, 2 * RATE + 102).channels[0]!].slice(1)).toEqual([0, 0]);
  });

  it('is two channels: one written is both sides, and a source that turns stereo keeps its right side from there (#1285)', () => {
    const x = new LiveInput(RATE, 1);
    const [l, r] = noise(10) as [Float32Array, Float32Array];
    x.write(0, [new Float32Array(5).fill(0.5)]);
    x.write(5, [l, r]);
    x.write(15, [new Float32Array(5).fill(0.25)]);
    expect([x.read(4, 0), x.read(4, 1), x.read(7, 0), x.read(7, 1), x.read(16, 0), x.read(16, 1)]).toEqual([0.5, 0.5, l[2], r[2], 0.25, 0.25]);
    expect(x.take(0, 20).channels.map((c) => c[7])).toEqual([l[2], r[2]]);
  });

  it('inputs by name, each made at its first write', () => {
    const xs = new Inputs(RATE);
    xs.write('a', 0, [new Float32Array(4)]);
    expect(xs.names()).toEqual(['a']);
    expect(xs.get('b')).toBeUndefined();
  });
});

describe('a live input, played', () => {
  it('a voice alone plays it as it came, at its level: a stereo input through at the card’s gain', () => {
    const input = noise(RATE / 2);
    const { out } = played(ALONE, input, RATE / 2);
    for (const ch of [0, 1] as const) for (let f = 100; f < RATE / 2; f += 997) expect(out[ch][f]).toBeCloseTo(input[ch]![f]!, 6);
  });

  it('a mono input as it came too, on both sides: the same text plays at one level however its source starts (#1285)', () => {
    const mono = noise(RATE / 2, 1);
    const { out } = played(ALONE, mono, RATE / 2);
    const both = played(ALONE, [mono[0]!, mono[0]!], RATE / 2).out;
    for (const ch of [0, 1] as const) {
      expect(Buffer.from(out[ch].buffer).equals(Buffer.from(both[ch].buffer))).toBe(true);
      for (let f = 100; f < RATE / 2; f += 997) expect(out[ch][f]).toBeCloseTo(mono[0]![f]!, 6);
    }
  });

  it('in chunks of any size as whole', () => {
    const text = '&ep s=input(mic) lpf=2000\n&m [&ep]\n&t write=&m length=1\n&h read=&t at=.1\n&out map=sample postgain=.4 [&ep * .5, &h * .5]';
    const input = noise(RATE);
    const whole = played(text, input, RATE, [RATE]).out;
    const chunked = played(text, input, RATE, [32, 128, 777, 2048]).out;
    for (const ch of [0, 1] as const) expect(Buffer.from(chunked[ch].buffer).equals(Buffer.from(whole[ch].buffer))).toBe(true);
  });

  it('a frame rendered before it is written is silence, counted (stats().inputLate)', () => {
    const { player, out } = played(ALONE, noise(1024), 2048);
    expect(out[0].subarray(1024).every((v) => v === 0)).toBe(true);
    expect(player.stats().inputLate).toBe(1024);
  });

  it('onto a tape through a mix: a head reads it at= behind', () => {
    const text = '&ep s=input(mic)\n&m [&ep]\n&t write=&m length=0\n&h read=&t at=.25\n&out map=sample postgain=.4 [&h]';
    const input = noise(RATE / 4);
    const { out } = played(text, input, RATE);
    const energy = (a: number, b: number) => out[0].subarray(a, b).reduce((e, v) => e + v * v, 0);
    expect(energy(0, RATE / 4 - 10)).toBe(0);
    expect(energy(RATE / 4 + 10, RATE / 2 - 10)).toBeGreaterThan(100);
    expect(energy(RATE / 2 + 100, RATE)).toBe(0);
  });

  it('through a module: white noise through lowpass at its lowest cutoff loses at least 24 dB above 2 kHz', () => {
    const input = noise(RATE, 1);
    const dry = played(ALONE, input, RATE).out[0];
    const wet = played('&ep s=input(mic)\n&f from lowpass(cutoff=0) [&ep]\n&out map=sample postgain=.4 [&f]', input, RATE).out[0];
    const energyAbove = (x: Float32Array, hz: number) => {
      // (a DFT of 2048 frames from the middle, its bins above hz summed)
      const N = 2048;
      const from = 20000;
      let e = 0;
      for (let k = Math.ceil((hz * N) / RATE); k < N / 2; k += 4) {
        let re = 0;
        let im = 0;
        for (let i = 0; i < N; i++) {
          const w = (2 * Math.PI * k * i) / N;
          re += x[from + i]! * Math.cos(w);
          im -= x[from + i]! * Math.sin(w);
        }
        e += re * re + im * im;
      }
      return e;
    };
    expect(10 * Math.log10(energyAbove(wet, 2000) / energyAbove(dry, 2000))).toBeLessThan(-24);
  });
});

describe('a take kept (decision 118)', () => {
  it('writes the take’s reference in place of the input, and nothing else', () => {
    const text = '&ep s=input(EP-133) lpf=900 # s=input(EP-133) in a comment stays\n&other s=input(EP-1330)\n&out map=sample [&ep, &other]';
    expect(withInputKept(text, 'EP-133', HASH)).toBe(`&ep s=sound(${HASH}) lpf=900 # s=input(EP-133) in a comment stays\n&other s=input(EP-1330)\n&out map=sample [&ep, &other]`);
    expect(() => withInputKept(text, 'EP-133', 'sha256:abc')).toThrow(/kept as a recording/);
  });

  it.each([2, 1])('a performance is its take written (L27): the kept text plays what the input played, to the bit (%i channels)', (channels) => {
    const text = '&ep s=input(mic) lpf=3000\n&m [&ep]\n&t write=&m length=.5\n&h read=&t at=.2\n&out map=sample postgain=.4 [&ep * .6, &h * .4]';
    const input = noise(RATE, channels);
    const live = played(text, input, RATE);
    const take = live.player.take('mic', 0, 1);
    expect(take.channels[0]!.length).toBe(RATE);
    const kept = withInputKept(text, 'mic', HASH);
    const again = played(kept, [], RATE, [512], 0, new Map([[HASH, take]])).out;
    for (const ch of [0, 1] as const) expect(Buffer.from(again[ch].buffer).equals(Buffer.from(live.out[ch].buffer))).toBe(true);
  });
});
