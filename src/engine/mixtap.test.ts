// A mix cell's tap (#1165): what goes through a mix cell, its stem `mix:<name>` once tapped. Its sum is each sound it plays
// at its level there: the voices in it (and in the mixes in it), a read head, a resonator, through the instruments in it.
// Chunked as whole; on through a takeover; the mix the same, to the bit, tapped or not.
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { createPlayer } from './player';
import { createTaps, mixTap } from './taps';

const RATE = 48000;
/** Two voices into a bus, one through a mix inside it, another voice beside it on the card. */
const PIECE =
  '&a s=saw loop=A2 lpf=900\n&b s=sine loop=A3\n&c s=square loop=E3 pan=.2\n&n step=4 0 3 5 7\n&m step=2 0 4\n' +
  '&inner [&n * &a * .5]\n&bus [&inner * .8, &m * &b * .4]\n&out map=sample postgain=1 [&bus * .5, &n * &c * .1]';

/** A text played, its mix cells `taps` tapped from the start, in chunks of `size` frames: the mix and the stems. */
function play(text: string, taps: readonly string[], frames: number, size = frames) {
  const p = createPlayer({ sampleRate: RATE, tracks: 'voices' });
  expect(p.load(text, 0).ok).toBe(true);
  p.tapMixes(taps);
  const mix = [new Float32Array(frames), new Float32Array(frames)];
  const stems = new Map<string, Float32Array[]>();
  for (let at = 0; at < frames;) {
    const n = Math.min(size, frames - at);
    const out = p.render(n);
    mix[0]!.set(out.mix[0], at);
    mix[1]!.set(out.mix[1], at);
    for (const [k, ch] of out.stems) {
      const s = stems.get(k) ?? stems.set(k, [new Float32Array(frames), new Float32Array(frames)]).get(k)!;
      s[0]!.set(ch[0], at);
      s[1]!.set(ch[1], at);
    }
    at += n;
  }
  return { mix, stems };
}
const worst = (a: Float32Array, b: Float32Array) => a.reduce((w, x, i) => Math.max(w, Math.abs(x - b[i]!)), 0);
const top = (a: Float32Array) => a.reduce((w, x) => Math.max(w, Math.abs(x)), 0);

describe("a mix cell's tap (#1165)", () => {
  it('each sound it plays at its level there: a voice in it alone, scaled, is the tap', () => {
    // (&bus with &b muted out of it is &inner * .8: &a at .5 · .8 = .4 into the bus, against its .2 on the card)
    const alone = PIECE.replace('&m * &b * .4', '&m * &b * 0');
    const { stems } = play(alone, ['bus', 'inner'], RATE);
    const a = stems.get('a')!;
    const bus = stems.get('mix:bus')!;
    const inner = stems.get('mix:inner')!;
    expect(top(bus[0]!)).toBeGreaterThan(1e-3);
    // (the voice's stem is it at the card, .5 · .8 · .5 = .2; in the bus .4, in the inner mix .5)
    expect(
      worst(
        bus[0]!,
        a[0]!.map((x) => x * 2),
      ),
    ).toBeLessThan(1e-6 * top(bus[0]!));
    expect(
      worst(
        inner[0]!,
        a[0]!.map((x) => x * 2.5),
      ),
    ).toBeLessThan(1e-6 * top(inner[0]!));
    // (a voice beside it on the card isn't in it)
    expect(stems.get('mix:bus')![1]!.every((x, i) => Math.abs(x - bus[1]![i]!) === 0)).toBe(true);
  });

  it('the mix is the same, to the bit, tapped or not; and a render in chunks is the render whole', () => {
    const tapped = play(PIECE, ['bus'], RATE);
    expect(play(PIECE, [], RATE).mix).toEqual(tapped.mix);
    const chunked = play(PIECE, ['bus'], RATE, 777);
    expect(worst(chunked.stems.get('mix:bus')![0]!, tapped.stems.get('mix:bus')![0]!)).toBeLessThan(1e-5 * top(tapped.stems.get('mix:bus')![0]!));
  });

  it('a read head and a resonator in it are in its sum, at their level there', () => {
    const text =
      '&reel step=60bpm 0\n&v s=sine loop=A3\n&n step=1 0 ~ ~ ~\n&dry [&n * &v * .3]\n&tape step=&reel write=&dry length=4 erase=1 hiss=0\n' +
      '&h read=&tape at=.5\n&fork body=fork loop=A4 ring=2 board=none 0\n&wet [&h * .5, &n * &fork * .3]\n&out map=sample postgain=1 [&dry, &wet * .5]';
    const { stems } = play(text, ['wet'], RATE);
    const wet = stems.get('mix:wet')![0]!;
    const sum = stems.get('h')![0]!.map((x, i) => (x + stems.get('fork')![0]![i]!) * 2);
    expect(top(wet)).toBeGreaterThan(1e-3);
    expect(worst(wet, sum)).toBeLessThan(1e-5 * top(wet));
  });

  it('goes on through a takeover where the mix cell is built alike', () => {
    const p = createPlayer({ sampleRate: RATE, tracks: 'voices' });
    p.load(PIECE, 0);
    p.tapMixes(['bus']);
    p.render(RATE);
    p.load(PIECE.replace('&n * &c * .1', '&n * &c * .2'), 1);
    const after = p.render(RATE).stems.get('mix:bus')![0];
    const still = createPlayer({ sampleRate: RATE, tracks: 'voices' });
    still.load(PIECE, 0);
    still.tapMixes(['bus']);
    still.render(RATE);
    expect(worst(after, still.render(RATE).stems.get('mix:bus')![0])).toBe(0);
  });

  it('read by a tap: the taps read the stem the player renders for it', () => {
    const p = createPlayer({ sampleRate: RATE, tracks: 'voices' });
    p.load(PIECE, 0);
    p.tapMixes(['bus', 'nothing']);
    const taps = createTaps({ sampleRate: RATE, hz: 10 });
    taps.open(mixTap('bus'));
    const frames = taps.feed(p.render(RATE), 0);
    expect(frames.at(-1)!.readings[0]!.rms[0]).toBeGreaterThan(1e-3);
    expect(compileSource(PIECE).outputs.find((o) => o.voice === 'a')!.mixes).toEqual([
      { mix: 'inner', gains: [0.5, 0.5] },
      { mix: 'bus', gains: [0.4, 0.4] },
    ]);
  });
});
