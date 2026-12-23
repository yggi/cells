// Resonators rendered (stage R3, #494): a body struck rings at its pitch for as long as `ring=` says; a body coupled to it, never
// struck, sings; a mix's sound drives one (excite=); a render in chunks is the render whole and the stems sum to the mix;
// the live player's swap keeps one that rings, built alike, and lets one go that changed; one retuned rings on, in place.
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { codeShifts, type CompileResult } from './program';
import { eventsBetween, plan } from './realize';
import { createRenderer } from './render';
import { createPlayer } from './player';
import { EXAMPLES } from './examples';
import { resolveSeed } from '../repository/library';
import { Delay, loopDelay } from './resonator';
import { motionsOf } from './schedule';

const RATE = 48000;
const compiled = (text: string) => {
  const r = compileSource(text, undefined, { resolve: resolveSeed });
  expect(r.ok, r.diagnostics.map((d) => d.message).join('; ')).toBe(true);
  return r;
};
const example = (key: string) => compiled((EXAMPLES as Record<string, { source: string }>)[key]!.source);
const bits = (c: Float32Array) => [...new Uint32Array(c.buffer, c.byteOffset, c.length)].join(',');
const rms = (a: Float32Array, from: number, to: number) => {
  let s = 0;
  for (let i = Math.round(from); i < Math.round(to); i++) s += a[i]! * a[i]!;
  return Math.sqrt(s / Math.max(1, Math.round(to) - Math.round(from)));
};
/** A stretch's power at `f` Hz (a Goertzel). */
const power = (a: Float32Array, from: number, to: number, f: number) => {
  const w = (2 * Math.PI * f) / RATE;
  let s1 = 0;
  let s2 = 0;
  for (let i = Math.round(from); i < Math.round(to); i++) {
    const s = a[i]! + 2 * Math.cos(w) * s1 - s2;
    s2 = s1;
    s1 = s;
  }
  return s1 * s1 + s2 * s2 - 2 * Math.cos(w) * s1 * s2;
};
const dB = (x: number) => 20 * Math.log10(x);

/** A piece rendered by voice, in chunks of the given sizes (cycling), all its events added first. */
function render(r: CompileResult, seconds: number, sizes: readonly number[] = [seconds * RATE]) {
  const rr = createRenderer(r, codeShifts(r), { tracks: 'voices' });
  const p = plan(r, codeShifts(r));
  rr.add(eventsBetween(p, 0, seconds, true, { until: seconds }));
  rr.move(motionsOf(p, 0, seconds));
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
  return { mix, stems, diagnostics: rr.diagnostics, names: rr.stems };
}

/** The frequency where a stretch of sound is loudest, within `lo`..`hi` Hz, to 1 Hz. */
function loudestAt(a: Float32Array, from: number, to: number, lo: number, hi: number) {
  let best = lo;
  let top = -1;
  for (let f = lo; f <= hi; f++) {
    const p = power(a, from, to, f);
    if (p > top) ((top = p), (best = f));
  }
  return best;
}

const FORK = (rest: string) => `&hit step=1 0 ~ ~ ~ ~ ~ ~ ~ ~ ~\n&fork body=fork loop=A4 ring=4 hard=.35 board=none ${rest} 0\n&out map=sample postgain=1 [&hit * &fork * .5]`;

describe('resonators (stage R3, #494)', () => {
  it('a fork struck rings at its pitch, and loses 60 dB over its ring= seconds', () => {
    const { mix, diagnostics } = render(compiled(FORK('')), 5);
    expect(diagnostics).toEqual([]);
    expect(loudestAt(mix, RATE / 2, RATE, 400, 480)).toBe(440);
    // (its tone's mode rings for ring × 1 s: 60 dB down 4 s later, measured between 0.5 s and 4.5 s)
    const fall = dB(rms(mix, 4.4 * RATE, 4.6 * RATE)) - dB(rms(mix, 0.4 * RATE, 0.6 * RATE));
    expect(fall).toBeGreaterThan(-63);
    expect(fall).toBeLessThan(-57);
  });

  it('a harder mallet rings its upper mode louder, against its tone', () => {
    const upper = (hard: number) => {
      const { mix } = render(compiled(FORK('').replace('hard=.35', `hard=${hard}`)), 0.1);
      return power(mix, 0, 0.05 * RATE, 440 * 6.27) / power(mix, 0, 0.05 * RATE, 440);
    };
    expect(upper(0.9)).toBeGreaterThan(10 * upper(0.1));
  });

  it('a render in chunks is the render whole, to the bit, and the stems sum to the mix: struck, coupled, driven, on a board', () => {
    for (const key of ['forks', 'kalimba', 'sympathy', 'harmonograph']) {
      const r = example(key);
      const whole = render(r, 3);
      expect(whole.diagnostics, key).toEqual([]);
      for (const sizes of [[1, 31, 128, 777, 5000], [32], [2048]]) expect(bits(render(r, 3, sizes).mix), `${key} ${sizes}`).toBe(bits(whole.mix));
      const sum = new Float32Array(whole.mix.length);
      for (const s of whole.stems.values()) for (let i = 0; i < sum.length; i++) sum[i]! += s[i]!;
      let worst = 0;
      for (let i = 0; i < sum.length; i++) worst = Math.max(worst, Math.abs(sum[i]! - whole.mix[i]!));
      expect(worst, key).toBeLessThan(1e-6);
    }
  });

  it('a fork coupled to the one struck sings, never struck; uncoupled it is silent (forks)', () => {
    const coupled = render(example('forks'), 3);
    expect(coupled.names).toEqual(['forkA', 'forkB']);
    const b = coupled.stems.get('forkB')!;
    expect(dB(rms(b, 1 * RATE, 3 * RATE)) - dB(rms(coupled.stems.get('forkA')!, 1 * RATE, 3 * RATE))).toBeGreaterThan(-40);
    const source = (EXAMPLES as Record<string, { source: string }>)['forks']!.source.replace(' couple=&forkB', '');
    const alone = render(compiled(source), 3);
    expect(rms(alone.stems.get('forkB')!, 0, 3 * RATE)).toBe(0);
  });

  it('a mix drives the strings it excites; without excite= they are silent (sympathy)', () => {
    const driven = render(example('sympathy'), 6);
    expect(rms(driven.stems.get('strings')!, 0, 6 * RATE)).toBeGreaterThan(1e-4);
    const source = (EXAMPLES as Record<string, { source: string }>)['sympathy']!.source.replace(' excite=&send', '');
    expect(rms(render(compiled(source), 6).stems.get('strings')!, 0, 6 * RATE)).toBe(0);
  });

  it('a resonator only a mix drives moves its filter too, with no note to carry it (as a struck one’s notes do)', () => {
    const driven = (k: string) =>
      render(compiled(`&n step=1 0\n&v s=saw loop=C4\n&mix [&n * &v]\n&k map=amp step=2 ${k}\n&bar body=bar loop=C4 excite=&mix lpf=200..3000 * &k\n&out map=sample [&bar]`), 2)
        .mix;
    const [moved, low] = [driven('0 1'), driven('0')];
    expect(rms(low, 0.1 * RATE, 0.4 * RATE)).toBeGreaterThan(0);
    expect(rms(moved, 0.1 * RATE, 0.4 * RATE)).toBeCloseTo(rms(low, 0.1 * RATE, 0.4 * RATE), 6);
    expect(dB(rms(moved, 0.6 * RATE, 0.9 * RATE) / rms(low, 0.6 * RATE, 0.9 * RATE))).toBeGreaterThan(2);
  });

  it('a note strikes the exciter nearest its pitch (kalimba): its first note sounds at its tine', () => {
    const { mix } = render(example('kalimba'), 0.6);
    // (the tune's first note is the first tine, C4)
    expect(loudestAt(mix, 0.05 * RATE, 0.3 * RATE, 240, 280)).toBe(262);
  });

  it('a voice that only drives a resonator plays into it and is heard nowhere', () => {
    const text = `&tick step=4 0\n&v s=saw loop=A2\n&drive [&tick * &v]\n&wire body=wire loop=A2 ring=2 board=none excite=&drive 0\n&out map=sample postgain=1 [&wire * .5]`;
    const { names, stems } = render(compiled(text), 2);
    expect(names).toEqual(['wire']);
    expect(rms(stems.get('wire')!, 0, 2 * RATE)).toBeGreaterThan(1e-4);
  });

  it("the live player's swap keeps a resonator built alike ringing, to the bit, and lets one that changed ring out", () => {
    const piece = (hard: string, other: string) =>
      `&hit step=1 0 ~ ~ ~ ~ ~ ~ ~ ~ ~\n&fork body=fork loop=A4 ring=4 hard=${hard} board=none 0\n&v s=sine loop=A3\n&n step=4 ${other}\n&out map=sample postgain=1 [&hit * &fork * .5, &n * &v * .1]`;
    const play = (second: string) => {
      const p = createPlayer({ tracks: 'voices' });
      p.load(piece('.35', '0 2'), 0);
      const first = p.render(RATE);
      const at = p.load(second, 1).at!;
      const rest = p.render(RATE);
      expect(p.stats().builtWhilePlaying).toBe(0);
      return { first, rest, from: Math.round((at - 1) * RATE) };
    };
    const still = createPlayer({ tracks: 'voices' });
    still.load(piece('.35', '0 2'), 0);
    still.render(RATE);
    const through = still.render(RATE).stems.get('fork')![0];
    // (another voice changed: the fork rings on as it was)
    expect(bits(play(piece('.35', '0 4')).rest.stems.get('fork')![0])).toBe(bits(through));
    // (the fork changed: the new one waits for its strike, and the old one rings out into the mix)
    const { rest: changed, from } = play(piece('.9', '0 2'));
    expect(rms(changed.stems.get('fork')![0], from, RATE)).toBe(0);
    const voice = changed.stems.get('v')![0];
    const rest = changed.mix[0].map((x, i) => x - voice[i]!);
    expect(rms(rest, from, from + RATE / 4)).toBeGreaterThan(1e-3);
  });

  it('a fork tuned by cells is retuned in place as it rings: no new strike, its pitch moved, chunks the render whole', () => {
    // (struck once, at 434 Hz; its tuning moved to 446 Hz a second on)
    const r = compiled(FORK('').replace('loop=A4', 'loop=434..446hz * &k').replace('&out', '&k hold step=1 0 1 1 1\n&out'));
    expect(r.cells.get('fork')!.tuneMoves).toBeDefined();
    const { stems, diagnostics } = render(r, 2);
    expect(diagnostics).toEqual([]);
    const fork = stems.get('fork')!;
    expect(loudestAt(fork, 0.2 * RATE, 0.9 * RATE, 425, 455)).toBe(434);
    expect(loudestAt(fork, 1.1 * RATE, 1.9 * RATE, 425, 455)).toBe(446);
    // (ringing on through the retune: a second after its strike, as loud as a fork left alone)
    const alone = render(compiled(FORK('').replace('loop=A4', 'loop=434hz')), 2).stems.get('fork')!;
    expect(dB(rms(fork, 1.1 * RATE, 1.3 * RATE) / rms(alone, 1.1 * RATE, 1.3 * RATE))).toBeCloseTo(0, 0);
    expect(bits(render(r, 2, [1, 31, 128, 777, 5000]).mix)).toBe(bits(render(r, 2).mix));
  });

  it("a set on a fork's tuning retunes it in place where a tempo set would wait: it rings on at the new pitch", () => {
    const p = createPlayer({ tracks: 'voices' });
    p.load(FORK('').replace('loop=A4', 'loop=free(440hz, 434..446)'), 0);
    p.render(RATE);
    expect(p.set(0, 446, 1)).toBe(true);
    // (the beat clock is &hit's line, a step a second: the set waits for its next step, at 2 s, as a tempo set waits)
    const fork = p.render(2 * RATE).stems.get('fork')![0];
    expect(p.stats().builtWhilePlaying).toBe(0);
    expect(loudestAt(fork, 0.2 * RATE, 0.9 * RATE, 425, 455)).toBe(440);
    expect(loudestAt(fork, 1.1 * RATE, 1.9 * RATE, 425, 455)).toBe(446);
    expect(rms(fork, 1.1 * RATE, 1.3 * RATE)).toBeGreaterThan(1e-3);
  });

  it('a delay in a loop is a render quantum at least, as Web Audio’s', () => {
    expect(loopDelay(0.002, 48000).frames).toBe(128);
    expect(loopDelay(0.003, 48000).frames).toBe(144);
    const d = new Delay(3);
    const out = [1, 2, 3, 4, 5].map((x) => {
      const y = d.read();
      d.write(x);
      return y;
    });
    expect(out).toEqual([0, 0, 0, 1, 2]);
  });
});
