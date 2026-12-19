// A recording as a voice's source (decision 115, #1054): how it is named, read, kept inline, and played.
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { codeShifts, type CompileResult } from './program';
import { eventsBetween, plan } from './realize';
import { createRenderer } from './render';
import { pieceAudio } from './audioexport';
import { resolveSeed } from '../repository/library';
import { writeWav } from './wavfile';
import { fromBase64, INLINE_LIMIT, inlineSoundFence, inlineSounds, readSoundRef, readWav, toBase64, type Sound } from './sounds';

const HASH = `sha256:${'ab12'.repeat(16)}`;
const compiled = (text: string) => compileSource(text, undefined, { resolve: resolveSeed });
const ok = (text: string) => {
  const r = compiled(text);
  expect(r.ok, r.diagnostics.map((d) => d.message).join('; ')).toBe(true);
  return r;
};
/** A recording of `frames` frames of a known noise (deterministic), mono or stereo, at `rate`. */
function recording(frames: number, rate = 48000, channels = 1): Sound {
  let x = 12345;
  const next = () => ((x = (x * 1103515245 + 12345) >>> 0) / 2 ** 32) * 1.6 - 0.8;
  return { rate, channels: Array.from({ length: channels }, () => Float32Array.from({ length: frames }, next)) };
}
const once = (voice: string, step = '.5', braid = '0') => `&in ${voice}\n&n step=${step} ${braid}\n&out map=sample postgain=.4 [&n * &in]`;
const play = (text: string, sound: Sound, options: { seconds?: number; sampleRate?: number } = {}) =>
  pieceAudio(ok(text), codeShifts(ok(text)), { seconds: options.seconds ?? 1, tail: 0, sampleRate: options.sampleRate, sounds: new Map([[HASH, sound]]) });

describe('a recording, named (decision 115)', () => {
  it('by its hash, a name or a URI', () => {
    expect(readSoundRef(HASH)).toEqual({ kind: 'hash', ref: HASH });
    expect(readSoundRef('breakbeat')).toEqual({ kind: 'name', ref: 'breakbeat' });
    expect(readSoundRef('https://example.org/a.wav')?.kind).toBe('uri');
    for (const bad of ['sha256:abc', '', 'a b', '9lives']) expect(readSoundRef(bad), bad).toBeNull();
  });

  it('s=sound(…) is a voice’s source; a malformed one is an error that says the forms', () => {
    const r = ok(once(`s=sound(${HASH})`));
    expect(r.cells.get('in')!.params.s).toBe(`sound(${HASH})`);
    ok(once('s=sound(breakbeat) begin=.25 end=.5 root=C3'));
    const bad = compiled(once('s=sound(sha256:abc)'));
    expect(bad.ok).toBe(false);
    expect(bad.diagnostics.map((d) => d.message).join()).toMatch(/by its hash/);
  });
});

describe('a WAV file, read', () => {
  it('reads what writeWav writes: 16- and 24-bit PCM and 32-bit float, mono and stereo', () => {
    const s = recording(1000, 44100, 2);
    const f = readWav(writeWav(s.channels, 44100, 'float32'));
    expect(f.rate).toBe(44100);
    expect([...f.channels[1]!]).toEqual([...s.channels[1]!]);
    for (const [format, tol] of [
      ['pcm16', 1 / 16000],
      ['pcm24', 1 / 4000000],
    ] as const) {
      const p = readWav(writeWav(s.channels.slice(0, 1), 22050, format));
      expect(p.channels.length).toBe(1);
      for (let i = 0; i < 1000; i++) expect(Math.abs(p.channels[0]![i]! - s.channels[0]![i]!)).toBeLessThan(tol);
    }
    expect(() => readWav(new Uint8Array([1, 2, 3]))).toThrow(/not a WAV/);
  });
});

describe('a recording inline, a fence in the piece file', () => {
  it('base64 both ways', () => {
    for (const n of [0, 1, 2, 3, 4, 5, 100]) {
      const b = Uint8Array.from({ length: n }, (_, i) => (i * 37) & 255);
      expect([...fromBase64(toBase64(b))!]).toEqual([...b]);
    }
    expect(toBase64(new TextEncoder().encode('Man'))).toBe('TWFu');
    expect(fromBase64('**')).toBeNull();
  });

  it('a fence gives its bytes back, by its hash; one not named by a hash, or over the bound, is said', () => {
    const wav = writeWav(recording(100).channels, 48000, 'pcm16');
    const text = `---\ntitle: x\n---\n\n\`\`\`cells\n&in s=sound(${HASH})\n\`\`\`\n\n${inlineSoundFence(HASH, wav, 'kick.wav')}\n`;
    const { sounds, problems } = inlineSounds(text);
    expect(problems).toEqual([]);
    expect(sounds.map((s) => [s.ref, s.name])).toEqual([[HASH, 'kick.wav']]);
    expect([...sounds[0]!.bytes]).toEqual([...wav]);
    expect(inlineSounds('```sound breakbeat\nAAAA\n```').problems[0]!.message).toMatch(/by its hash/);
    const big = new Uint8Array(INLINE_LIMIT + 1);
    expect(inlineSounds(inlineSoundFence(HASH, big)).problems[0]!.message).toMatch(/more than 1000000 bytes/);
  });
});

describe('a recording played', () => {
  it('as it was recorded: a stereo recording at level 1 is itself in the mix, a mono one at the centre −3 dB a side', () => {
    const st = recording(4800, 48000, 2);
    const a = play(once(`s=sound(${HASH})`), st, { seconds: 0.2 });
    for (const c of [0, 1]) for (let i = 0; i < 4800; i += 97) expect(a.mix[c]![i]).toBeCloseTo(st.channels[c]![i]!, 6);
    expect(a.mix[0]![4800 + 10]).toBe(0);
    const mono = recording(4800);
    const m = play(once(`s=sound(${HASH})`), mono, { seconds: 0.2 });
    for (let i = 0; i < 4800; i += 97) expect(m.mix[1]![i]).toBeCloseTo(mono.channels[0]![i]! * Math.SQRT1_2, 6);
  });

  it('as long as its step, or under oneshot=1 to its end; begin= and end= a part of it', () => {
    const rec = recording(24000);
    const sounding = (c: Float32Array) => c.reduce((n, v) => n + (v !== 0 ? 1 : 0), 0);
    const hit = play(once(`s=sound(${HASH}) oneshot=1`, '8', '0 ~!15'), rec);
    expect(sounding(hit.mix[0])).toBe(24000);
    // (its step an eighth of a second, then its release: a fall to nothing, sounding on a little)
    const stepped = play(once(`s=sound(${HASH})`, '8', '0 ~!15'), rec);
    const quiet = stepped.mix[0].subarray(9000).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    expect(quiet).toBeLessThan(0.01);
    const part = play(once(`s=sound(${HASH}) begin=.5 end=.75`), rec);
    expect(sounding(part.mix[0])).toBe(6000);
    expect(part.mix[0]![0]).toBeCloseTo(rec.channels[0]![12000]! * Math.SQRT1_2, 6);
  });

  it('at its note’s pitch over its root: an octave up is twice as fast; root= names what it was made at', () => {
    const rec = recording(24000);
    const sounding = (c: Float32Array) => c.reduce((n, v) => n + (v !== 0 ? 1 : 0), 0);
    const up = play(`&in s=sound(${HASH}) loop=C4\n&n step=.5 12\n&out map=sample postgain=.4 [&n * &in]`, rec);
    expect(sounding(up.mix[0])).toBe(12000);
    const rooted = play(`&in s=sound(${HASH}) loop=C4 root=C3\n&n step=.5 0\n&out map=sample postgain=.4 [&n * &in]`, rec);
    expect(sounding(rooted.mix[0])).toBe(12000);
  });

  it('a recording at 48 kHz in a 44.1 kHz render keeps its length within one sample', () => {
    const rec = recording(48000);
    const a = play(once(`s=sound(${HASH})`), rec, { seconds: 1.2, sampleRate: 44100 });
    const n = a.mix[0].reduce((k, v) => k + (v !== 0 ? 1 : 0), 0);
    expect(Math.abs(n - 44100)).toBeLessThanOrEqual(1);
  });

  it('through a module: white noise through lowpass at its lowest cutoff loses at least 24 dB above 2 kHz', () => {
    const rec = recording(48000);
    const energyAbove = (x: Float32Array, hz: number) => {
      // (a DFT of 2048 frames from the middle, its bins above hz summed)
      const N = 2048;
      const from = 20000;
      let e = 0;
      for (let k = Math.ceil((hz * N) / 48000); k < N / 2; k++) {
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
    const dry = play(once(`s=sound(${HASH})`), rec);
    const wet = play(`&in s=sound(${HASH})\n&f from lowpass(cutoff=0) [&in]\n&n step=.5 0\n&out map=sample postgain=.4 [&n * &f]`, rec);
    expect(10 * Math.log10(energyAbove(wet.mix[0], 2000) / energyAbove(dry.mix[0], 2000))).toBeLessThan(-24);
  });

  it('in chunks of any size as whole, and its stem is the mix', () => {
    const rec = recording(30000, 44100, 2);
    const r: CompileResult = ok(`&in s=sound(${HASH}) lpf=3000\n&n step=8 0 7 12 ~\n&out map=sample [&n * &in]`);
    const render = (sizes: readonly number[]) => {
      const rr = createRenderer(r, codeShifts(r), { tracks: 'voices', sounds: new Map([[HASH, rec]]) });
      rr.add(eventsBetween(plan(r, codeShifts(r)), 0, 1, true, { until: 1 }));
      const out = [new Float32Array(48000), new Float32Array(48000)];
      for (let at = 0, i = 0; at < 48000; i++) {
        const n = Math.min(48000 - at, sizes[i % sizes.length]!);
        const o = rr.render(n);
        out[0]!.set(o.mix[0], at);
        out[1]!.set(o.mix[1], at);
        at += n;
      }
      return out.map((c) => Buffer.from(c.buffer).toString('base64'));
    };
    expect(render([1, 31, 128, 777, 5000])).toEqual(render([48000]));
    const a = pieceAudio(r, codeShifts(r), { seconds: 1, tracks: 'voices', sounds: new Map([[HASH, rec]]) });
    const diff = a.mix[0].reduce((m, v, i) => Math.max(m, Math.abs(v - a.stems[0]!.channels[0][i]!)), 0);
    expect(diff).toBe(0);
  });

  it('one the host hasn’t handed in is silent, and said', () => {
    const r = ok(once(`s=sound(${HASH})`));
    const a = pieceAudio(r, codeShifts(r), { seconds: 0.5, tail: 0 });
    expect(a.mix[0].every((v) => v === 0)).toBe(true);
    expect(a.diagnostics.map((d) => d.message).join()).toMatch(/hasn't handed in/);
  });
});
