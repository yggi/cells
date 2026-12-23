// A sound card is an output (decision 149, #1284): several `map=sample` cells, each rendered apart on one clock, with its own
// master, echoes and reverb; they sum to the mix, live as offline, and a crossover written as a piece sums to what went in.
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { pieceAudio } from './audioexport';
import { createPlayer } from './player';
import { codeShifts } from './program';

/** A Butterworth filter's Q as `lpq=` takes it, in dB. */
const BUTTERWORTH = 20 * Math.log10(Math.SQRT1_2);
type Sound = readonly [Float32Array, Float32Array];
const TUNE = `&bar meter("4/4") step=120bpm
&tune step=8n 0 4 7 ~
&beat step=4n 0
&lead s=saw loop=C4 env=&(map=adsr .005 .1 .5 .1)
&kick s=sine loop=A1 env=&(map=adsr .001 .1 0 .1)
&hat s=white hpf=7000 env=&(map=adsr 0 .03 0 0)`;
/** Two cards: a voice on both, a mix with grit on both, sends on each, masters that differ. */
const TWO = `${TUNE}
&wet room=.4 delay=.3 [&tune * &lead * .4]
&drums distort=.5 [&beat * &kick, &beat * &hat * .2]
&stage postgain=.8 map=sample [&wet, &drums * .5]
&booth postgain=.3 map=sample [&drums * .7, &tune * &lead * .2]`;
const compiled = (text: string) => {
  const r = compileSource(text);
  expect(
    r.diagnostics.map((d) => d.message),
    text,
  ).toEqual([]);
  return r;
};
const audio = (text: string, options: Parameters<typeof pieceAudio>[2] = {}) => {
  const r = compiled(text);
  return pieceAudio(r, codeShifts(r), { seconds: 1.5, tail: 0, ...options });
};
const farthest = (x: Sound, y: Sound) => Math.max(...[0, 1].map((c) => x[c]!.reduce((far, v, i) => Math.max(far, Math.abs(v - y[c]![i]!)), 0)));
const peak = (x: Sound) => Math.max(...x.map((c) => c.reduce((m, v) => Math.max(m, Math.abs(v)), 0)));

describe('several sound cards (decision 149)', () => {
  it('each is what the piece with that card alone plays, by its name; and they sum to the mix', () => {
    const { mix, cards } = audio(TWO, { cards: true });
    expect(cards!.map((c) => c.name)).toEqual(['stage', 'booth']);
    for (const { name, channels } of cards!) {
      const alone = audio(
        TWO.split('\n')
          .filter((l) => !l.includes('map=sample') || l.startsWith(`&${name} `))
          .filter((l) => name === 'stage' || !l.startsWith('&wet'))
          .join('\n'),
      );
      expect(peak(channels)).toBeGreaterThan(0.01);
      expect(farthest(channels, alone.mix), name).toBeLessThan(1e-6);
    }
    const sum = [0, 1].map((c) => cards![0]!.channels[c]!.map((v, i) => v + cards![1]!.channels[c]![i]!)) as unknown as Sound;
    expect(farthest(sum, mix)).toBeLessThan(1e-6);
  });

  it('asked for or not, the mix is the same; by voice too, whose stems still sum to it', () => {
    const [plain, apart, voices] = [audio(TWO), audio(TWO, { cards: true }), audio(TWO, { cards: true, tracks: 'voices' })];
    expect(farthest(plain.mix, apart.mix)).toBe(0);
    const sum = [0, 1].map((c) => plain.mix[c]!.map((_, i) => voices.stems.reduce((s, x) => s + x.channels[c]![i]!, 0))) as unknown as Sound;
    expect(farthest(sum, plain.mix)).toBeLessThan(1e-6);
    expect(() => audio(TWO, { cards: true, tracks: 'entries' })).toThrow(/entries/);
  });

  it('one card is the mix, and what rings (a head, a resonator) goes to its own', () => {
    const one = audio(`${TUNE}\n&out map=sample [&tune * &lead * .4]`, { cards: true });
    expect(farthest(one.cards![0]!.channels, one.mix)).toBe(0);
    const rings = audio(
      `${TUNE}\n&dry [&tune * &lead * .4]\n&t write=&dry length=.7 erase=.7 hiss=0\n&h read=&t at=.2\n&p body=plate loop=C3 excite=&dry\n&a map=sample [&dry]\n&b map=sample [&h]\n&c map=sample [&p]`,
      { cards: true, tracks: 'voices' },
    );
    const stem = (n: string) => rings.stems.find((s) => s.name === n)!.channels;
    for (const [i, voice] of ['lead', 'h', 'p'].entries()) expect(farthest(rings.cards![i]!.channels, stem(voice)), voice).toBeLessThan(1e-6);
  });

  it('live, in chunks, as offline; a piece with fewer cards leaves the others silent', () => {
    const player = createPlayer({ cards: 3 });
    expect(player.load(TWO).cards).toEqual(['stage', 'booth']);
    const got = Array.from({ length: 3 }, (): Sound => [new Float32Array(48000), new Float32Array(48000)]);
    for (let at = 0, i = 0; at < 48000; i++) {
      const n = Math.min(48000 - at, [512, 31, 777][i % 3]!);
      for (const [k, card] of player.render(n).cards!.entries()) for (const c of [0, 1] as const) got[k]![c].set(card[c], at);
      at += n;
    }
    const offline = audio(TWO, { cards: true, seconds: 1 }).cards!;
    for (const k of [0, 1]) expect(farthest(got[k]!, offline[k]!.channels)).toBeLessThan(1e-6);
    expect(peak(got[2]!)).toBe(0);
  });

  it('eight bands of a live input, each its own card, are eight outputs on one clock', () => {
    const bands = Array.from({ length: 8 }, (_, i) => `&band${i} bpf=${100 * 2 ** i} bpq=1.4 [&in]\n&out${i} map=sample postgain=.4 [&band${i}]`).join('\n');
    const player = createPlayer({ cards: 8 });
    expect(player.load(`&in s=input(mic)\n${bands}`).ok).toBe(true);
    const click = new Float32Array(9600);
    click[4800] = 1;
    player.input('mic', 0, [click, click]);
    const { cards, mix } = player.render(9600);
    for (const card of cards!) {
      expect(card[0].findIndex((v) => Math.abs(v) > 1e-9)).toBe(4800);
      expect(peak(card)).toBeGreaterThan(1e-3);
    }
    expect(farthest([0, 1].map((c) => mix[c]!.map((_, i) => cards!.reduce((s, x) => s + x[c]![i]!, 0))) as unknown as Sound, mix)).toBeLessThan(1e-6);
  });

  // (#1284's bar: fourth-order Linkwitz-Riley, each a Butterworth twice, the lowest band put in phase by the upper crossover's two halves summed)
  it('a crossover of three bands written as a piece sums back to its input, within 0.001 dB from 30 Hz to 18 kHz', () => {
    const at = (hz: number, x: string) => `${x}pf=${hz} ${x}pq=BUTTERWORTH ftype=24db`;
    const text = `&in s=input(mic)
&below ${at(300, 'l')} [&in]
&above ${at(300, 'h')} [&in]
&under ${at(3000, 'l')} [&below]
&over_ ${at(3000, 'h')} [&below]
&mid ${at(3000, 'l')} [&above]
&high ${at(3000, 'h')} [&above]
&lows map=sample postgain=.4 [&under, &over_]
&mids map=sample postgain=.4 [&mid]
&highs map=sample postgain=.4 [&high]`.replaceAll('BUTTERWORTH', String(BUTTERWORTH));
    const player = createPlayer({ cards: 3 });
    expect(player.load(text).diagnostics).toEqual([]);
    const click = new Float32Array(24000);
    click[0] = 1;
    player.input('mic', 0, [click, click]);
    const { cards } = player.render(24000);
    const level = (f: number, xs: readonly Sound[]) => {
      let [re, im] = [0, 0];
      for (let i = 0; i < click.length; i++) {
        const v = xs.reduce((s, x) => s + x[0][i]!, 0);
        re += v * Math.cos((2 * Math.PI * f * i) / 48000);
        im += v * Math.sin((2 * Math.PI * f * i) / 48000);
      }
      return 10 * Math.log10(re * re + im * im);
    };
    for (const f of [30, 100, 300, 700, 1500, 3000, 8000, 18000]) expect(Math.abs(level(f, cards!)), `${f} Hz`).toBeLessThan(0.001);
    // (and each is a band: 24 dB an octave past its edge)
    expect(level(1200, [cards![0]!])).toBeLessThan(-40);
    expect(level(750, [cards![2]!])).toBeLessThan(-40);
  });
});
