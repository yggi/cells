// Taps (decision 133, #1157): a period's readings of the mix and of each voice, clocked by frames, so chunks read as
// the whole; levels and a spectrum that agree with a sine's; at most 30 readings a second; and a player rendering voices
// for its taps plays the mix it played alone, to the bit.
import { describe, expect, it } from 'vitest';
import { createPlayer } from './player';
import type { Rendered } from './render';
import { createTaps, MIX, TAP_HZ, voiceTap, type TapFrame } from './taps';

const RATE = 48000;
const PIECE = `&a s=saw loop=A2 lpf=free(800, 200..5000) lpq=4\n&b s=square loop=A3 lpf=1500\n&n step=4 0 3 5 7\n&m step=2 0 4\n&out map=sample postgain=1 [&n * &a, &m * &b * .5]`;

/** The piece rendered for `frames`, in chunks of `size`, each chunk fed to taps opened on the mix and both voices. */
function read(size: number, frames: number): TapFrame[] {
  const player = createPlayer({ sampleRate: RATE, tracks: 'voices' });
  expect(player.load(PIECE).ok).toBe(true);
  const taps = createTaps({ sampleRate: RATE });
  taps.open(MIX, { wave: 1024, spectrum: 2048, smoothing: 0.5 });
  taps.open(voiceTap('a'), { spectrum: 512 });
  taps.open(voiceTap('b'));
  const got: TapFrame[] = [];
  for (let at = 0; at < frames;) {
    const n = Math.min(size, frames - at);
    got.push(...taps.feed(player.render(n), at));
    at += n;
  }
  return got;
}

/** One chunk of stereo frames, the same on both channels. */
const stereo = (frames: Float32Array): Rendered => ({ mix: [frames, frames], stems: new Map() });

describe('taps', () => {
  it('read a render in chunks of any size as the render whole, to the bit', () => {
    const whole = read(2 * RATE, 2 * RATE);
    expect(whole.map((f) => f.frame)).toEqual(Array.from({ length: 60 }, (_, i) => (i + 1) * 1600));
    expect(whole.every((f) => f.readings.map((r) => r.source).join() === 'mix,voice:a,voice:b')).toBe(true);
    // (the voices sound: neither tap reads silence all through)
    for (const i of [1, 2]) expect(whole.some((f) => f.readings[i]!.peak[0] > 0.01)).toBe(true);
    for (const size of [32, 100, 512, 1000, 2048]) expect(read(size, 2 * RATE), String(size)).toEqual(whole);
  });

  it("a sine's levels and spectrum: its RMS and peak to 0.1 dB, its loudest bin the sine's", () => {
    const hz = 1000;
    const taps = createTaps({ sampleRate: RATE, hz: 10 });
    taps.open(MIX, { spectrum: 4096, wave: 64 });
    const frames = Float32Array.from({ length: RATE }, (_, i) => 0.5 * Math.sin((2 * Math.PI * hz * i) / RATE));
    const got = taps.feed(stereo(frames), 0);
    expect(got).toHaveLength(10);
    const last = got.at(-1)!.readings[0]!;
    const db = (x: number) => 20 * Math.log10(x);
    expect(Math.abs(db(last.rms[0]) - db(0.5 / Math.SQRT2))).toBeLessThan(0.1);
    expect(Math.abs(db(last.peak[1]) - db(0.5))).toBeLessThan(0.1);
    const s = last.spectrum!;
    expect(s).toHaveLength(2048);
    const top = s.indexOf(Math.max(...s));
    expect(Math.abs(top - (hz * 4096) / RATE)).toBeLessThanOrEqual(1);
    // (as an AnalyserNode reads it: a Blackman window's gain, 0.42, on half the amplitude)
    expect(Math.abs(s[top]! - db(0.5 * 0.5 * 0.42))).toBeLessThan(1);
    expect([...last.wave!]).toEqual([...frames.subarray(RATE - 64)]);
  });

  it('at most 30 readings a second, and what is asked is checked', () => {
    expect(createTaps({ sampleRate: 44100 }).period).toBe(1470);
    expect(createTaps({ sampleRate: RATE, hz: 7 }).period).toBe(Math.ceil(RATE / 7));
    expect(() => createTaps({ sampleRate: RATE, hz: TAP_HZ + 1 })).toThrow(RangeError);
    expect(() => createTaps({ sampleRate: RATE, hz: 0 })).toThrow(RangeError);
    const taps = createTaps({ sampleRate: RATE });
    expect(() => taps.open('a')).toThrow(/'mix', 'voice:<name>' or 'mix:<name>'/);
    expect(() => taps.open(MIX, { spectrum: 1000 })).toThrow(/power of two/);
    expect(() => taps.open(MIX, { wave: 9000 })).toThrow(/32 to 8192/);
    expect(() => taps.open(MIX, { spectrum: 64, smoothing: 2 })).toThrow(/0 to 1/);
    expect(() => taps.feed(stereo(new Float32Array(10)), 5)).toThrow(/frame 0, not 5/);
  });

  it('a voice the piece does not sound reads as silence; a source closed is read no more', () => {
    const taps = createTaps({ sampleRate: RATE });
    taps.open(voiceTap('ghost'), { wave: 32 });
    taps.open(MIX);
    const [f] = taps.feed(stereo(new Float32Array(1600).fill(0.25)), 0);
    expect(f!.readings[0]).toMatchObject({ source: 'voice:ghost', peak: [0, 0], rms: [0, 0] });
    expect(f!.readings[1]!.rms).toEqual([0.25, 0.25]);
    expect(taps.close(voiceTap('ghost'))).toBe(true);
    expect(taps.close(voiceTap('ghost'))).toBe(false);
    expect(taps.feed(stereo(new Float32Array(1600)), 1600)[0]!.readings.map((r) => r.source)).toEqual([MIX]);
  });

  it('a tape head and a resonator are sources by their names, as a voice is: each reads its own stem (#1059, #494)', () => {
    const piece =
      '&reel step=60bpm 0\n&v s=sine loop=A3\n&n step=1 0 ~ ~ ~\n&dry [&n * &v * .3]\n&tape step=&reel write=&dry length=4 erase=1 hiss=0\n' +
      '&h read=&tape at=.5\n&fork body=fork loop=A4 ring=2 board=none 0\n&out map=sample postgain=1 [&dry, &h * .5, &n * &fork * .3]';
    const player = createPlayer({ sampleRate: RATE, tracks: 'voices' });
    expect(player.load(piece).ok).toBe(true);
    const taps = createTaps({ sampleRate: RATE, hz: 10 });
    taps.open(voiceTap('h'));
    taps.open(voiceTap('fork'));
    const frames = taps.feed(player.render(RATE), 0);
    const level = (k: number, source: string) => frames[k]!.readings.find((r) => r.source === source)!.rms[0];
    // (the head silent for its half second behind the write head, then the note it reads; the fork from its strike)
    expect(level(2, voiceTap('h'))).toBe(0);
    expect(level(7, voiceTap('h'))).toBeGreaterThan(1e-3);
    expect(level(2, voiceTap('fork'))).toBeGreaterThan(1e-3);
  });

  it('a player that renders voices for its taps plays the mix it plays alone, to the bit', () => {
    const play = (tracks: 'mix' | 'voices') => {
      const p = createPlayer({ sampleRate: RATE, tracks });
      p.load(PIECE);
      p.render(RATE / 2);
      p.set(0, 3000, 0.6);
      return p.render(RATE).mix;
    };
    const alone = play('mix');
    const voices = play('voices');
    expect(voices[0]).toEqual(alone[0]);
    expect(voices[1]).toEqual(alone[1]);
  });
});
