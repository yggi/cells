// Sound tapes rendered (stage R3, #1059): a head reads what was written, its distance behind, at its return's level; the
// loop brings it round a generation darker and quieter; a render in chunks is the render whole, the tapes' speeds moving;
// a resonator a head drives sounds; the live player's swap keeps a tape built alike, and what is on it.
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { codeShifts, type CompileResult } from './program';
import { eventsBetween, plan } from './realize';
import { createRenderer } from './render';
import { createPlayer } from './player';
import { pieceAudio } from './audioexport';
import { tapeSpeeds } from './schedule';
import { EXAMPLES } from './examples';
import { resolveSeed } from '../repository/library';
import { SoundTape, STRIP_REACH, TAPE_REACH } from './tape';
import type { Sound } from './sounds';

const RATE = 48000;
const compiled = (text: string) => {
  const r = compileSource(text, undefined, { resolve: resolveSeed });
  expect(r.ok, r.diagnostics.map((d) => d.message).join('; ')).toBe(true);
  return r;
};
const source = (key: string) => (EXAMPLES as Record<string, { source: string }>)[key]!.source;
const bits = (c: Float32Array) => [...new Uint32Array(c.buffer, c.byteOffset, c.length)].join(',');
const peak = (a: Float32Array, from: number, to: number) => {
  let p = 0;
  for (let i = Math.round(from); i < Math.round(to); i++) p = Math.max(p, Math.abs(a[i]!));
  return p;
};

/** A piece rendered by voice, its notes and its tapes' speeds added first, in chunks of the given sizes (cycling). */
function render(r: CompileResult, seconds: number, sizes: readonly number[] = [seconds * RATE], sounds?: ReadonlyMap<string, Sound>) {
  const rr = createRenderer(r, codeShifts(r), { tracks: 'voices', ...(sounds ? { sounds } : {}) });
  const p = plan(r, codeShifts(r));
  rr.add(eventsBetween(p, 0, seconds, true, { until: seconds }));
  rr.speed(tapeSpeeds(p, 0, seconds));
  const total = Math.round(seconds * RATE);
  const mix = new Float32Array(total);
  const stems = new Map<string, Float32Array>();
  for (let at = 0, i = 0; at < total; i++) {
    const n = Math.min(total - at, sizes[i % sizes.length]!);
    const out = rr.render(n);
    mix.set(out.mix[0], at);
    for (const [name, ch] of out.stems) (stems.get(name) ?? stems.set(name, new Float32Array(total)).get(name)!).set(ch[0], at);
    at += n;
  }
  return { mix, stems, names: rr.stems, diagnostics: rr.diagnostics };
}

/** A sine onto a tape, read back half a second behind; `tape`: the tape's own settings. */
const TAPE = (tape: string, heard = '&dry, ') =>
  `&reel step=60bpm 0\n&v s=sine loop=A3 env=&(map=adsr .01 .1 .8 .2)\n&n step=1 0 ~ ~ ~\n&dry [&n * &v * .3]\n&tape step=&reel write=&dry ${tape}\n&h read=&tape at=.5\n&out map=sample postgain=1 [${heard}&h * .5]`;

describe('sound tapes (stage R3, #1059)', () => {
  it('a head reads what was written, its distance behind, at its return’s level: the voice heard, delayed', () => {
    const { stems, names, diagnostics } = render(compiled(TAPE('length=8 erase=1 tone=3200 drive=0 hiss=0')), 2);
    expect(diagnostics).toEqual([]);
    expect(names).toEqual(['v', 'h']);
    const v = stems.get('v')!;
    const h = stems.get('h')!;
    // (recorded as the mix sounds, its level counted once, back at the head's, .5: both channels as one, a centred voice's)
    let worst = 0;
    let top = 0;
    for (let i = 0; i < RATE; i++) {
      worst = Math.max(worst, Math.abs(h[i + RATE / 2]! - v[i]! * 0.5));
      top = Math.max(top, Math.abs(h[i + RATE / 2]!));
    }
    expect(top).toBeGreaterThan(1e-3);
    expect(worst / top).toBeLessThan(1e-5);
    expect(peak(h, 0, RATE / 2)).toBe(0);
  });

  it('the loop brings it round every length= seconds, each pass what erasing leaves', () => {
    const { stems } = render(compiled(TAPE('length=1 erase=.4 tone=20000 drive=0 hiss=0', '')), 3.6);
    const h = stems.get('h')!;
    // (the note, a second long, under the head from .5 s, then from 1.5 s and 2.5 s, each .6 of the one before: measured
    // past the note's own release, .2 s after its second, so that each pass is the loop's alone)
    const passes = [0.5, 1.5, 2.5].map((t) => peak(h, (t + 0.3) * RATE, (t + 0.45) * RATE));
    expect(passes[1]! / passes[0]!).toBeCloseTo(0.6, 2);
    expect(passes[2]! / passes[1]!).toBeCloseTo(0.6, 2);
  });

  it('its wear darkens each pass: tone= low takes the top off, drive= rounds a loud one off', () => {
    const top = (tone: number) => {
      const { stems } = render(compiled(TAPE(`length=1 erase=0 tone=${tone} drive=0 hiss=0`, '')), 3.6);
      const h = stems.get('h')!;
      return peak(h, 2.55 * RATE, 2.7 * RATE) / peak(h, 0.55 * RATE, 0.7 * RATE);
    };
    expect(top(150)).toBeLessThan(top(20000) / 2);
  });

  it('hiss is on the tape: heard through a head with nothing written', () => {
    const quiet = (hiss: number) =>
      peak(render(compiled(TAPE(`length=2 erase=.3 tone=3000 drive=0 hiss=${hiss}`, '').replace('&n step=1 0 ~ ~ ~', '&n step=1 ~')), 1).stems.get('h')!, 0, RATE);
    expect(quiet(0)).toBe(0);
    expect(quiet(0.01)).toBeGreaterThan(1e-4);
  });

  it('a render in chunks is the render whole, to the bit, the tapes’ speeds moving; the stems sum to the mix', () => {
    for (const key of ['worn', 'soundtape', 'testtones', 'resonanz', 'fiveto12']) {
      const r = compiled(source(key));
      const whole = render(r, 3);
      expect(whole.diagnostics, key).toEqual([]);
      for (const sizes of [[1, 31, 128, 777, 5000], [2048]]) expect(bits(render(r, 3, sizes).mix), `${key} ${sizes}`).toBe(bits(whole.mix));
      const sum = new Float32Array(whole.mix.length);
      for (const s of whole.stems.values()) for (let i = 0; i < sum.length; i++) sum[i]! += s[i]!;
      let worst = 0;
      for (let i = 0; i < sum.length; i++) worst = Math.max(worst, Math.abs(sum[i]! - whole.mix[i]!));
      expect(worst, key).toBeLessThan(1e-6);
    }
  });

  it('the live player plays a tape whose speed moves in chunks as whole', () => {
    const play = (sizes: readonly number[]) => {
      const p = createPlayer({ compile: { resolve: resolveSeed } });
      expect(p.load(source('worn'), 0).ok).toBe(true);
      const out = new Float32Array(3 * RATE);
      for (let at = 0, i = 0; at < out.length; i++) {
        const n = Math.min(out.length - at, sizes[i % sizes.length]!);
        out.set(p.render(n).mix[0], at);
        at += n;
      }
      return out;
    };
    expect(bits(play([1, 31, 128, 777]))).toBe(bits(play([3 * RATE])));
  });

  it('a head drives the resonators its mix excites (resonanz): without excite= they are silent', () => {
    const driven = render(compiled(source('resonanz')), 4);
    expect(peak(driven.stems.get('pipeA')!, 0, 4 * RATE)).toBeGreaterThan(1e-4);
    const still = render(compiled(source('resonanz').replace(' excite=&echo', '')), 4);
    expect(peak(still.stems.get('pipeA')!, 0, 4 * RATE)).toBe(0);
  });

  it('every example renders with no diagnostic', () => {
    for (const key of Object.keys(EXAMPLES)) {
      const r = compiled(source(key));
      expect(pieceAudio(r, codeShifts(r), { seconds: 1, tail: 0 }).diagnostics, key).toEqual([]);
    }
  });

  it("a head's processors are played on what it reads, as a voice's on what it plays (decision 149)", () => {
    const text = TAPE('length=8 erase=1 tone=20000 drive=0 hiss=0');
    const head = render(compiled(text.replace('&h read=&tape at=.5', '&h read=&tape at=.5 lpf=300')), 2);
    expect(head.diagnostics).toEqual([]);
    const mixed = render(compiled(text.replace('&h * .5', '&low * .5').replace('&out', '&low lpf=300 [&h]\n&out')), 2);
    const [a, b, dry] = [head, mixed, render(compiled(text), 2)].map((x) => x.stems.get('h')!) as [Float32Array, Float32Array, Float32Array];
    expect(peak(a, 0, 2 * RATE)).toBeGreaterThan(1e-3);
    expect(a.reduce((w, x, i) => Math.max(w, Math.abs(x - b[i]!)), 0)).toBeLessThan(1e-6);
    expect(a.reduce((w, x, i) => Math.max(w, Math.abs(x - dry[i]!)), 0)).toBeGreaterThan(1e-3);
  });

  it('a tape keeps what its heads can reach, four times its longest distance and a second, 179 s at most', () => {
    expect(TAPE_REACH).toBe(179);
    expect(() => render(compiled(TAPE('length=120')), 0.01)).not.toThrow();
  });

  it("the live player's swap keeps a tape built alike, and what is on it", () => {
    const piece = (other: string) =>
      TAPE('length=2 erase=.3 tone=3000 drive=.3 hiss=0')
        .replace('&out map', `&o s=tri loop=A2\n&m step=4 ${other}\n&out map`)
        .replace('[&dry, &h * .5]', '[&dry, &h * .5, &m * &o * .05]');
    const run = (second: string) => {
      const p = createPlayer({ tracks: 'voices' });
      p.load(piece('0 2'), 0);
      p.render(RATE);
      p.load(second, 1);
      return p.render(2 * RATE).stems.get('h')![0];
    };
    expect(bits(run(piece('0 4')))).toBe(bits(run(piece('0 2'))));
  });
});

/** Seeded noise, `seconds` of it at `rate`: a recording no two frames of which are alike. */
const noiseOf = (seconds: number, seed: number, rate = RATE): Float32Array => {
  let x = seed;
  return Float32Array.from({ length: Math.round(seconds * rate) }, () => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return (x / 2147483648) * 1.6 - 0.8;
  });
};
/** A tape with a strip of `strip` and a head at each of `starts`, its other settings at rest. */
const STRIPPED = (strip: string, starts: readonly string[], tape = 'length=0') =>
  `&reel step=60bpm 0\n&v s=sine loop=A3\n&n step=1 0\n&dry [&n * &v * .3]\n&tape step=&reel write=&dry ${tape} hiss=0 ${strip}\n` +
  starts.map((at, i) => `&h${i} read=&tape at=${at}\n`).join('') +
  `&out map=sample postgain=1 [${starts.map((_, i) => `&h${i}`).join(', ')}]`;

describe('a strip pre-filled with recordings (decision 117)', () => {
  const a = noiseOf(1.5, 1);
  const b = noiseOf(1.25, 2);
  const sounds = new Map<string, Sound>([
    ['a', { rate: RATE, channels: [a] }],
    ['b', { rate: RATE, channels: [b, b.map((x) => -x)] }],
  ]);

  it("a head at a recording's name reads it from its start: each head's first second its recording, bit for bit at speed 1", () => {
    const r = compiled(STRIPPED('sound(a) sound(b)', ['sound(a)', 'sound(b)']));
    expect(r.tapes[0]!.strip).toEqual(['a', 'b']);
    expect(r.tapes[0]!.heads.map((h) => h.start)).toEqual(['a', 'b']);
    const tape = new SoundTape(r.tapes[0]!, RATE, 1, new Float32Array(1), [sounds.get('a'), sounds.get('b')]);
    expect(tape.stripFrames).toBe(a.length + b.length);
    const [ha, hb] = tape.heads;
    for (let f = 0; f < RATE; f++) {
      tape.read(f);
      expect(ha!.out[0], `a at ${f}`).toBe(a[f]);
      expect(ha!.out[1], `a at ${f}`).toBe(a[f]);
      expect(hb!.out[0], `b at ${f}`).toBe(b[f]);
      expect(hb!.out[1], `b at ${f}`).toBe(-b[f]!);
      tape.write(f, 0);
    }
  });

  it('a strip is heard through the render, and in chunks of 1, 31, 128, 777 and 5000 frames is the render whole', () => {
    const r = compiled(STRIPPED('sound(a) sound(b)', ['sound(a)', 'sound(b)', '.3'], 'length=3 erase=.4 tone=2000 drive=.2'));
    const whole = render(r, 1, [RATE], sounds);
    expect(whole.diagnostics).toEqual([]);
    expect(whole.names).toEqual(['h0', 'h1', 'h2']);
    // (the first head heard as its recording, at one gain throughout)
    const h0 = whole.stems.get('h0')!;
    const k = h0[100]! / a[100]!;
    for (let f = 0; f < RATE; f += 97) expect(h0[f]!).toBeCloseTo(a[f]! * k, 6);
    expect(Math.abs(k)).toBeGreaterThan(0.1);
    const chunked = render(r, 1, [1, 31, 128, 777, 5000], sounds);
    expect(bits(chunked.mix)).toBe(bits(whole.mix));
  });

  it("a recording at another rate is laid at the render's, its length kept within a frame", () => {
    const slow = noiseOf(1, 3, 24000);
    const r = compiled(STRIPPED('sound(s) sound(a)', ['sound(a)']));
    const tape = new SoundTape(r.tapes[0]!, RATE, 1, new Float32Array(1), [{ rate: 24000, channels: [slow] }, sounds.get('a')]);
    expect(tape.stripFrames).toBe(RATE + a.length);
    tape.read(0);
    expect(tape.heads[0]!.out[0]).toBe(a[0]);
  });

  it('what the host has not handed in is said and laid blank; a strip past 180 s is said and not laid; one past its loop is said', () => {
    expect(STRIP_REACH).toBe(180);
    const missing = render(compiled(STRIPPED('sound(gone) sound(a)', ['sound(a)'])), 0.1, [RATE / 10], sounds);
    expect(missing.diagnostics.map((d) => `${d.voice} ${d.param}`)).toEqual(['tape strip']);
    expect(missing.diagnostics[0]!.message).toMatch(/sound\(gone\).*hasn't handed in/);
    const long = new Map<string, Sound>([['big', { rate: 8000, channels: [new Float32Array(181 * 8000)] }]]);
    const tooLong = render(compiled(STRIPPED('sound(big)', ['sound(big)'])), 0.01, [RATE / 100], long);
    expect(tooLong.diagnostics[0]!.message).toMatch(/180 s at most, so none of it is laid/);
    const pastLoop = render(compiled(STRIPPED('sound(a)', ['sound(a)'], 'length=1')), 0.01, [RATE / 100], sounds);
    expect(pastLoop.diagnostics[0]!.message).toMatch(/longer than its loop/);
  });

  it("a strip is a sound tape's whole braid, and a head starts only at a recording on its own tape", () => {
    const errors = (text: string) => compileSource(text, undefined, { resolve: resolveSeed }).diagnostics.map((d) => d.message);
    expect(errors(STRIPPED('sound(a) 0', ['.5']))[0]).toMatch(/strip is its whole braid/);
    expect(errors(STRIPPED('sound(a)', ['sound(b)']))).toEqual([expect.stringMatching(/braid has no sound\(b\)/)]);
    expect(errors('&v s=sine loop=A3 sound(a)\n&out map=sample [&v]')).toEqual([expect.stringMatching(/lays a recording on a tape's strip/)]);
    expect(errors(STRIPPED('sound(a)', ['sound(a)']))).toEqual([]);
  });
});
