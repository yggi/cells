// The onset probe (#1161): the live player says each note it lays, at the frame its sound starts on in its own render;
// a render in chunks gives the onsets of the render whole; a probe changes no sample; a dense part loses none.
import { describe, expect, it } from 'vitest';
import { createPlayer, type Player } from './player';
import type { NoteOnset } from './render';
import { EXAMPLES } from './examples';
import { resolveSeed } from '../repository/library';

const RATE = 48000;
const bits = (c: Float32Array) => [...new Uint32Array(c.buffer, c.byteOffset, c.length)].join(',');

/** A piece played for `seconds` in chunks of the sizes given (cycling): its mix, its stems, and every onset laid. */
function probe(code: string, seconds: number, sizes: readonly number[], player: Player = createPlayer({ tracks: 'voices', probe: true, compile: { resolve: resolveSeed } })) {
  expect(player.load(code, 0).ok).toBe(true);
  const total = Math.round(seconds * RATE);
  const mix = new Float32Array(total);
  const stems = new Map<string, Float32Array>();
  const onsets: NoteOnset[] = [];
  for (let at = 0, i = 0; at < total; i++) {
    const n = Math.min(total - at, sizes[i % sizes.length]!);
    const got = player.render(n);
    mix.set(got.mix[0], at);
    for (const [name, ch] of got.stems) {
      if (!stems.has(name)) stems.set(name, new Float32Array(total));
      stems.get(name)!.set(ch[0], at);
    }
    onsets.push(...player.onsets());
    at += n;
  }
  return { mix, stems, onsets };
}

/** Notes apart, each ringing out before the next: a voice of no attack delay. */
const APART = `&tempo step=free(120bpm, 60..200)\n&a s=square loop=A3\n&b s=saw loop=A2\n&n step=2 0 ~ 7 ~\n&m step=1 ~ 5\n&out map=sample [&n * &a, &m * &b * .5]`;

describe('the onset probe (#1161)', () => {
  it('each onset is the frame its voice’s stem starts to sound: silent before it, sounding within a frame of it', () => {
    const { stems, onsets } = probe(APART, 4, [512]);
    expect(onsets.length).toBeGreaterThan(4);
    for (const o of onsets) {
      const stem = stems.get(o.voice)!;
      if (o.frame >= stem.length) continue;
      for (let f = Math.max(0, o.frame - 64); f < o.frame; f++) expect(stem[f], `${o.voice} at ${o.frame}: sounds ${o.frame - f} frames early`).toBe(0);
      expect(stem[o.frame] !== 0 || stem[o.frame + 1] !== 0, `${o.voice} at ${o.frame}`).toBe(true);
      expect(o.end).toBeGreaterThan(o.frame);
    }
  });

  it('says the voice, the frequency and the level each note is laid with', () => {
    const { onsets } = probe(APART, 2, [2048]);
    const a = onsets.filter((o) => o.voice === 'a');
    expect(a.map((o) => Math.round(o.freq * 100) / 100).slice(0, 2)).toEqual([220, 329.63]);
    expect(a[0]!.level).toBeCloseTo(1, 6);
    expect(onsets.find((o) => o.voice === 'b')!.level).toBeCloseTo(0.5, 6);
  });

  // Three pieces rendered five times each: about 7 s on four cores and 12 s on CI, 21 s on a loaded runner (#1202), so 60 s.
  it('a render in chunks of 32 to 2048 frames gives the onsets of the render whole', { timeout: 60_000 }, () => {
    for (const key of ['electroswing', 'acid', 'musicbox']) {
      const source = (EXAMPLES as Record<string, { source: string }>)[key]!.source;
      const whole = probe(source, 3, [3 * RATE]).onsets;
      expect(whole.length, key).toBeGreaterThan(0);
      for (const sizes of [[32], [128], [1, 31, 128, 777, 2048], [2048]]) expect(probe(source, 3, sizes).onsets, `${key} ${sizes}`).toEqual(whole);
    }
  });

  it('a probe changes no sample, and a player not probed keeps nothing', () => {
    const source = (EXAMPLES as Record<string, { source: string }>)['acid']!.source;
    const on = probe(source, 2, [512]);
    const quiet = createPlayer({ tracks: 'voices', compile: { resolve: resolveSeed } });
    const off = probe(source, 2, [512], quiet);
    expect(bits(off.mix)).toBe(bits(on.mix));
    expect(off.onsets).toEqual([]);
    quiet.probe(true);
    quiet.render(RATE);
    expect(quiet.onsets().length).toBeGreaterThan(0);
    quiet.probe(false);
    quiet.render(RATE);
    expect(quiet.onsets()).toEqual([]);
  });

  it('carries every onset of a part of 256 notes a second, in the order laid', () => {
    const dense = `&tempo step=free(60bpm, 30..200)\n&k s=white\n&n step=256 0!16\n&out map=sample [&n * &k * .5]`;
    // (laid a window ahead: those past the frames rendered are the next window's)
    const onsets = probe(dense, 2, [128]).onsets.filter((o) => o.frame < 2 * RATE);
    expect(onsets.length).toBe(2 * 256);
    for (let i = 1; i < onsets.length; i++) expect(onsets[i]!.frame).toBeGreaterThan(onsets[i - 1]!.frame);
    // (each a 256th of a second apart, to the frame)
    for (const [i, o] of onsets.entries()) expect(Math.abs(o.frame - (i * RATE) / 256)).toBeLessThanOrEqual(1);
  });

  it('a key pressed is an onset where it sounds, its end its release', () => {
    const player = createPlayer({ probe: true, compile: { resolve: resolveSeed } });
    expect(player.load(APART, 0).ok).toBe(true);
    player.render(1024);
    player.onsets();
    expect(player.press('a', 7, 0.5, 0.1).ok).toBe(true);
    player.render(RATE / 2);
    const pressed = player.onsets().filter((o) => o.pressed);
    expect(pressed).toEqual([{ frame: 0.1 * RATE, end: null, voice: 'a', freq: expect.closeTo(392, 1), level: 0.25, pressed: true }]);
  });
});
