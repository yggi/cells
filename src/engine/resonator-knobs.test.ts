// A resonator's knobs (#1185): its ring and its mallet move (ring=1..6 * &k, hard=0..1 * &k), and its sound goes out
// through its filters and sends, and its instruments', as a voice's notes do; so an instrument of resonators has a panel
// (decision 123), each knob live, heard at its two ends, turned as it rings, in chunks as whole.
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { codeShifts } from './program';
import { eventsBetween, plan } from './realize';
import { createRenderer } from './render';
import { instrumentOf } from './instrument';
import { resolveSeed } from '../repository/library';

const RATE = 48000;
/** cell-universe's kalimba (#1185), with its ring and mallet on the panel too. */
const KALIMBA = [
  '&kalimba from (&tone, &room, &ring, &hard)',
  '&kalimba body=tine loop=C4 ring=1..6 * &ring hard=0..1 * &hard board=box coupling=.06 lpf=600..12000 * &tone room=0..0.8 * &room 0 2 4 7 9 12',
  '&tone .5',
  '&room .3',
  '&ring .5',
  '&hard .3',
].join('\n');
const resolve = (id: string) => (id === 'kalimba' ? KALIMBA : resolveSeed(id));
const PIECE = (args = '') => `&bar from bar &tempo\n&tempo step=120bpm\n&k loop=C4 from kalimba${args}\n&n step=4n 0 4 ~ ~ 7 ~ ~ ~\n&out map=sample postgain=1 [&n * &k * .5]`;

const render = (text: string, seconds: number, turns: [string, number, number][] = [], sizes: number[] = [seconds * RATE]) => {
  const r = compileSource(text, undefined, { resolve });
  expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  const rr = createRenderer(r, codeShifts(r), { tracks: 'voices' });
  rr.add(eventsBetween(plan(r, codeShifts(r), r.off), 0, seconds, true, {}));
  for (const [cell, value, at] of turns) expect(rr.knob(cell, value, at), cell).toBe(true);
  const out = new Float32Array(seconds * RATE);
  const reverb = new Float32Array(seconds * RATE);
  for (let at = 0, i = 0; at < out.length; i++) {
    const n = Math.min(out.length - at, sizes[i % sizes.length]!);
    const got = rr.render(n);
    out.set(got.mix[0], at);
    const wet = got.stems.get('reverb');
    if (wet) reverb.set(wet[0], at);
    at += n;
  }
  return { out, reverb };
};
const rms = (a: Float32Array, from = 0, to = a.length) => {
  let s = 0;
  for (let i = from; i < to; i++) s += a[i]! * a[i]!;
  return Math.sqrt(s / Math.max(1, to - from));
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
/** How bright: a C4 tine's first overtone (5.93×) over its tone, as power. */
const C4 = 261.63;
const bright = (a: Float32Array, from: number, to: number) => power(a, from, to, C4 * 5.93) / power(a, from, to, C4);
const dB = (x: number) => 20 * Math.log10(x);
const bits = (c: Float32Array) => [...new Uint32Array(c.buffer, c.byteOffset, c.length)].join(',');

describe('a resonator’s knobs (#1185)', () => {
  it('has a panel of four live knobs: its tone and room, its ring and mallet', () => {
    const i = instrumentOf(KALIMBA, { resolve });
    expect(i.panel.map((k) => [k.name, k.live])).toEqual([
      ['tone', true],
      ['room', true],
      ['ring', true],
      ['hard', true],
    ]);
  });

  it('hears each knob at its two ends (.05 and 1): at least 2 dB apart on what it moves', () => {
    const at = (knob: string, v: number) => render(PIECE(`(${knob}=${v})`), 3);
    // (the strikes fall at 0, .5 and 2 s; the tail is what rings after the last one's first half second)
    const tail = [2.5 * RATE, 3 * RATE] as const;
    // (the tone, and the mallet: the first strike's first 30 ms, where a tine's overtones still ring)
    const attack = [0, 0.03 * RATE] as const;
    const [toneLo, toneHi] = [at('tone', 0.05), at('tone', 1)];
    expect(10 * Math.log10(bright(toneHi.out, ...attack) / bright(toneLo.out, ...attack))).toBeGreaterThan(2);
    const [roomLo, roomHi] = [at('room', 0.05), at('room', 1)];
    expect(dB(rms(roomHi.reverb) / rms(roomLo.reverb))).toBeGreaterThan(2);
    const [ringLo, ringHi] = [at('ring', 0.05), at('ring', 1)];
    expect(dB(rms(ringHi.out, ...tail) / rms(ringLo.out, ...tail))).toBeGreaterThan(2);
    const [hardLo, hardHi] = [at('hard', 0.05), at('hard', 1)];
    expect(10 * Math.log10(bright(hardHi.out, ...attack) / bright(hardLo.out, ...attack))).toBeGreaterThan(2);
  });

  it('turns each knob live: turned at 0, the render is the one with it written so', () => {
    for (const [knob, v] of [
      ['tone', 0.9],
      ['room', 0.8],
      ['ring', 0.1],
      ['hard', 1],
    ] as const) {
      const written = render(PIECE(`(${knob}=${v})`), 1.5).out;
      const turned = render(PIECE(), 1.5, [[`k_${knob}`, v, 0]]).out;
      expect(bits(turned), knob).toBe(bits(written));
    }
  });

  it('turns a knob as it rings: from the next block on, the same in chunks as whole', () => {
    const turns: [string, number, number][] = [
      ['k_ring', 0.05, 0.7],
      ['k_tone', 0.1, 1.1],
    ];
    const whole = render(PIECE(), 2.5, turns).out;
    const chunks = render(PIECE(), 2.5, turns, [517, 128, 4096, 33]).out;
    expect(bits(chunks)).toBe(bits(whole));
    // (the ring cut at .7 s: what rings after it dies faster than untouched)
    const still = render(PIECE(), 2.5).out;
    expect(dB(rms(whole, 0.9 * RATE, 0.99 * RATE) / rms(still, 0.9 * RATE, 0.99 * RATE))).toBeLessThan(-2);
  });
});
