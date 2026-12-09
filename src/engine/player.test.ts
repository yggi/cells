// The live player (#1079): one piece laid a window at a time is the piece rendered whole; a scripted performance
// (loads, swaps, sets) in chunks of any size is the performance whole; a swap keeps what sounds the same as it was, to
// the bit, and a rename cuts nothing (L1); what a swap leaves rings out; nothing is built while playing.
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { codeShifts } from './program';
import { eventsBetween, plan } from './realize';
import { createRenderer } from './render';
import { createPlayer, type Player } from './player';
import { EXAMPLES } from './examples';
import { resolveSeed } from '../repository/library';
import { freeList, withHeld } from './held';

const RATE = 48000;
const bits = (c: Float32Array) => [...new Uint32Array(c.buffer, c.byteOffset, c.length)].join(',');
/** How far apart two renders are, in dB below the louder one's peak (−Infinity: the same). */
const apart = (a: Float32Array, b: Float32Array) => {
  let worst = 0;
  let peak = 0;
  for (let i = 0; i < a.length; i++) {
    worst = Math.max(worst, Math.abs(a[i]! - b[i]!));
    peak = Math.max(peak, Math.abs(a[i]!), Math.abs(b[i]!));
  }
  return worst === 0 ? -Infinity : 20 * Math.log10(worst / peak);
};

/** A step of a scripted performance: a load or a set, at a second. */
type Step =
  | { readonly at: number; readonly load: string }
  | { readonly at: number; readonly set: readonly [number, number] }
  | { readonly at: number; readonly knob: readonly [string, number] };

/** A scripted performance played for `seconds`, in chunks of the sizes given (cycling), each step made just before the chunk it falls in. */
function perform(steps: readonly Step[], seconds: number, sizes: readonly number[], player: Player = createPlayer({ compile: { resolve: resolveSeed } })) {
  const total = Math.round(seconds * RATE);
  const out = new Float32Array(total);
  const stems = new Map<string, Float32Array>();
  const due = [...steps].sort((a, b) => a.at - b.at);
  let next = 0;
  for (let at = 0, i = 0; at < total; i++) {
    const n = Math.min(total - at, sizes[i % sizes.length]!);
    while (next < due.length && due[next]!.at * RATE < at + n) {
      const s = due[next++]!;
      if ('load' in s) expect(player.load(s.load, s.at).ok).toBe(true);
      else if ('knob' in s) expect(player.knob(s.knob[0], s.knob[1], s.at)).toBe(true);
      else expect(player.set(s.set[0], s.set[1], s.at)).toBe(true);
    }
    const got = player.render(n);
    out.set(got.mix[0], at);
    for (const [name, ch] of got.stems) {
      if (!stems.has(name)) stems.set(name, new Float32Array(total));
      stems.get(name)!.set(ch[0], at);
    }
    at += n;
  }
  return { mix: out, stems, player };
}

const TWO = (b: string) =>
  `&a s=saw loop=A2 lpf=free(800, 200..5000) lpq=4\n&b s=square loop=A3 ${b}\n&n step=4 0 3 5 7\n&m step=2 0 4\n&out map=sample postgain=1 [&n * &a, &m * &b * .5]`;

describe('the live player (#1079)', () => {
  it('a piece laid a window at a time is the piece rendered whole, to the bit', () => {
    for (const key of ['electroswing', 'acid', 'musicbox']) {
      const source = (EXAMPLES as Record<string, { source: string }>)[key]!.source;
      const r = compileSource(source, undefined, { resolve: resolveSeed });
      const rr = createRenderer(r, codeShifts(r));
      rr.add(eventsBetween(plan(r, codeShifts(r), r.off), 0, 3, true, {}));
      const whole = rr.render(3 * RATE).mix[0];
      const played = perform([{ at: 0, load: source }], 3, [777]).mix;
      expect(bits(played), key).toBe(bits(whole));
    }
  });

  it('a scripted performance in chunks of any size is the performance whole, to the bit: loads, swaps and sets', () => {
    const steps: Step[] = [
      { at: 0, load: TWO('lpf=1500') },
      { at: 0.3, set: [0, 2400] },
      { at: 1.02, load: TWO('lpf=600 lpq=8') },
      { at: 1.4, set: [0, 300] },
      { at: 2.2, load: TWO('lpf=600 lpq=8').replace('&m step=2 0 4', '&m step=4 0 4 7 4') },
    ];
    const whole = perform(steps, 3, [3 * RATE]).mix;
    for (const sizes of [[32], [128], [1, 31, 128, 777, 5000], [2048]]) expect(bits(perform(steps, 3, sizes).mix), String(sizes)).toBe(bits(whole));
  });

  it('a swap that changes one voice leaves every other voice’s stem as it was, to the bit', () => {
    const voices = () => createPlayer({ tracks: 'voices' });
    const still = perform([{ at: 0, load: TWO('lpf=1500') }], 2, [512], voices());
    const swapped = perform(
      [
        { at: 0, load: TWO('lpf=1500') },
        { at: 1, load: TWO('lpf=400 lpq=10') },
      ],
      2,
      [512],
      voices(),
    );
    expect(bits(swapped.stems.get('a')!)).toBe(bits(still.stems.get('a')!));
    // (and the one changed did change, from the swap on)
    expect(bits(swapped.stems.get('b')!.subarray(0, RATE))).toBe(bits(still.stems.get('b')!.subarray(0, RATE)));
    expect(bits(swapped.stems.get('b')!)).not.toBe(bits(still.stems.get('b')!));
  });

  it('a renamed piece swapped in cuts nothing: it plays on to the bit (L1)', () => {
    const renamed = TWO('lpf=1500').replace(/&a\b/g, '&lead').replace(/&b\b/g, '&pad').replace(/&n\b/g, '&tune').replace(/&m\b/g, '&chords');
    const still = perform([{ at: 0, load: TWO('lpf=1500') }], 2, [512]).mix;
    const swapped = perform(
      [
        { at: 0, load: TWO('lpf=1500') },
        { at: 0.9, load: renamed },
      ],
      2,
      [512],
    ).mix;
    expect(bits(swapped)).toBe(bits(still));
  });

  it('a voice a swap leaves out rings out its note, and goes', () => {
    const long = '&a s=saw loop=A2 lpf=900\n&b s=sine loop=A4\n&n step=.5 0\n&m step=4 0 2\n&out map=sample postgain=1 [&n * &a, &m * &b * .3]';
    const without = '&b s=sine loop=A4\n&m step=4 0 2\n&out map=sample postgain=1 [&m * &b * .3]';
    const still = perform([{ at: 0, load: long }], 1.5, [512]).mix;
    const cut = perform(
      [
        { at: 0, load: long },
        { at: 0.5, load: without },
      ],
      1.5,
      [512],
    ).mix;
    const at = Math.round(0.512 * RATE);
    // (the long note goes on past the swap as it was: only the order of the sum differs)
    expect(apart(cut.subarray(at, at + 4800), still.subarray(at, at + 4800))).toBeLessThan(-100);
  });

  it('a load waits for the next window, or for the bar line where a swing moves', () => {
    const p = createPlayer();
    const bar = (share: string) => `&bar meter("4/4") step=120bpm swing=8n:${share}\n&v s=saw loop=A2\n&n step=8n 0 3 5 7\n&out map=sample [&n * &v]`;
    expect(p.load(bar('.5'), 0).at).toBe(0);
    p.render(RATE / 4);
    const window = p.load(bar('.5').replace('loop=A2', 'loop=A3')).at!;
    expect((window * RATE) % 2048).toBe(0);
    expect(window).toBeGreaterThanOrEqual(0.25);
    // (a bar of 4/4 at 120 bpm is 2 s: a swing moved waits for its line)
    expect(p.load(bar('.67')).at).toBeCloseTo(2, 6);
  });

  it('nothing is built while it plays, and a set compiles nothing: one compile a load', () => {
    const steps: Step[] = [
      { at: 0, load: TWO('lpf=1500') },
      { at: 0.5, load: TWO('lpf=400 room=.3 delay=.2') },
      ...Array.from({ length: 1000 }, (_, i): Step => ({ at: 0.6 + i * 0.001, set: [0, 200 + i * 4] })),
      { at: 1.7, load: TWO('lpf=400 room=.3 delay=.2').replace('s=saw', 's=tri') },
    ];
    const { player } = perform(steps, 2, [256]);
    expect(player.stats()).toEqual({ compiles: 3, builtWhilePlaying: 0 });
    // (the knob held through each load where its free() is written as it was, the voice under it built anew or not)
    expect(player.held()).toEqual(new Map([[0, 4196]]));
  });

  it('a held knob goes on through a load, until its free() is written anew', () => {
    const p = createPlayer();
    p.load(TWO('lpf=1500'), 0);
    p.render(RATE / 2);
    expect(p.set(0, 3000)).toBe(true);
    p.load(TWO('lpf=1500').replace('s=saw', 's=tri'));
    p.render(RATE / 2);
    expect(p.held()).toEqual(new Map([[0, 3000]]));
    p.load(TWO('lpf=1500').replace('free(800,', 'free(900,'));
    p.render(RATE / 2);
    expect(p.held()).toEqual(new Map());
  });

  it('a piece that doesn’t compile changes nothing', () => {
    const p = createPlayer();
    p.load(TWO('lpf=1500'));
    p.render(1000);
    const before = p.result;
    expect(p.load('&x step=4 0 [').ok).toBe(false);
    p.render(RATE);
    expect(p.result).toBe(before);
  });

  describe('a knob through a load (#1088)', () => {
    const SYNTH = '&synth from (&cutoff, &res)\n&synth s=saw loop=C3 lpf=70..4800 * &cutoff lpq=1..12 * &res env=&(map=adsr .005 .15 .5 .05)\n&cutoff .5\n&res .3';
    const resolve = (id: string) => (id === 'synth' ? SYNTH : resolveSeed(id));
    const PIECE = (args: string, other: string) =>
      `&bass loop=C2 from synth${args}\n&pad s=sine loop=A3 ${other}\n&n step=8 0 3 5 7\n&m step=1 0\n&out map=sample postgain=1 [&n * &bass, &m * &pad * .2]`;
    const player = () => createPlayer({ compile: { resolve } });
    const steps = (second: string): Step[] => [
      { at: 0, load: PIECE('(cutoff=.42)', 'lpf=900') },
      { at: 0.4, knob: ['bass_cutoff', 0.05] },
      { at: 1, load: second },
    ];
    const swapped = PIECE('(cutoff=.42)', 'lpf=500');

    it('holds a knob turned before a load from the swap on, in chunks of any size as whole, building nothing', () => {
      const whole = perform(steps(swapped), 2, [2 * RATE], player());
      for (const sizes of [[32], [128], [1, 31, 128, 777, 5000], [2048]]) {
        const p = perform(steps(swapped), 2, sizes, player());
        expect(bits(p.mix), String(sizes)).toBe(bits(whole.mix));
        expect(p.player.stats().builtWhilePlaying).toBe(0);
      }
      expect(whole.player.turned()).toEqual(new Map([['bass_cutoff', 0.05]]));
      // (after the swap the bass is the turned knob's, far from the written number's)
      const unturned = perform([steps(swapped)[0]!, steps(swapped)[2]!], 2, [2 * RATE], player());
      const at = Math.round(1.1 * RATE);
      expect(apart(whole.mix.subarray(at, at + 9600), unturned.mix.subarray(at, at + 9600))).toBeGreaterThan(-40);
    });

    it('lets the text decide once its argument is written anew', () => {
      const rewritten = PIECE('(cutoff=.3)', 'lpf=500');
      const p = perform(steps(rewritten), 2, [512], player());
      expect(p.player.turned()).toEqual(new Map());
      const fresh = perform(
        [
          { at: 0, load: PIECE('(cutoff=.42)', 'lpf=900') },
          { at: 1, load: rewritten },
        ],
        2,
        [512],
        player(),
      );
      // (once what rang through the swap has gone, the piece plays as if no knob had been turned: to the bit)
      const at = Math.round(1.2 * RATE);
      expect(bits(p.mix.subarray(at))).toBe(bits(fresh.mix.subarray(at)));
    });

    // (the copy renamed: &bass → &low, its knob's cell bass_cutoff → low_cutoff; the voice goes on, L1)
    const renamed = (args: string) => PIECE(args, 'lpf=500').replaceAll('&bass', '&low');

    it('carries a knob of a copy renamed by the voice it moves, to the bit the knob kept by name (#1092)', () => {
      const p = perform(steps(renamed('(cutoff=.42)')), 2, [512], player());
      expect(p.player.turned()).toEqual(new Map([['low_cutoff', 0.05]]));
      const kept = perform(steps(swapped), 2, [512], player());
      expect(bits(p.mix)).toBe(bits(kept.mix));
    });

    it('drops it where the copy renamed is written anew (#1092)', () => {
      const p = perform(steps(renamed('(cutoff=.3)')), 2, [512], player());
      expect(p.player.turned()).toEqual(new Map());
    });
  });

  // law L27
  describe('a set read as notes start (#1081, decision 127)', () => {
    const BAR = `&bar meter("4/4") step=free(120bpm, 60..180) swing=8n:free(.55, 1/2..2/3)\n&v s=saw loop=A2 lpf=free(800, 200..5000)\n&n step=8n 0 3 5 7 [5 3] 0\n&out map=sample [&n * &v]`;
    /** The text with values written, as Keep writes them. */
    const written = (values: [number, number][]) => withHeld(BAR, compileSource(BAR), new Map(values));

    it('a tempo, a swing’s share: no compile, and the voices go on', () => {
      const steps: Step[] = [{ at: 0, load: BAR }, ...Array.from({ length: 1000 }, (_, i): Step => ({ at: 0.3 + i * 0.002, set: [0, 60 + (i % 121)] }))];
      const { player } = perform(steps, 2.5, [512]);
      expect(player.starts).toEqual([0, 1]);
      expect(player.live).toEqual([2]);
      // (the load's compile, and two or three for each note-start free()'s moves: the swing's first value, as its slider
      // writes it, is the one written; the sets none)
      expect(player.stats()).toEqual({ compiles: 6, builtWhilePlaying: 0 });
      expect(player.held()).toEqual(new Map([[0, 60 + (999 % 121)]]));
    });

    it('is heard where a load of the text with the value written is: a tempo at the first window from its second, its beat kept; a swing at the bar line', () => {
      const plain = perform([{ at: 0, load: BAR }], 5, [333]).mix;
      for (const [at, free, value, wait] of [
        [0.7, 0, 150, 2048 / RATE],
        [1.234, 0, 61, 2048 / RATE],
        [0.3, 1, 0.66, 2],
        // (straight: the text written so has no swing, the piece set so a swing of 1/2)
        [0.3, 1, 0.5, 2],
      ] as const) {
        const set = perform(
          [
            { at: 0, load: BAR },
            { at, set: [free, value] },
          ],
          5,
          [333],
        ).mix;
        const p = createPlayer();
        expect(p.load(BAR, 0).ok).toBe(true);
        p.render(Math.round(at * RATE) - 1);
        const t = p.load(written([[free, value]]), at).at!;
        expect(t - at).toBeLessThanOrEqual(wait);
        const loaded = perform(
          [
            { at: 0, load: BAR },
            { at, load: written([[free, value]]) },
          ],
          5,
          [333],
        ).mix;
        expect(apart(set, loaded), `${free} ${value} at ${at}`).toBeLessThan(-100);
        // (and it moved something)
        expect(apart(set, plain)).toBeGreaterThan(-20);
      }
    });

    it('a performance of sets and loads in chunks of any size is the performance whole, to the bit', () => {
      const steps: Step[] = [
        { at: 0, load: BAR },
        { at: 0.4, set: [0, 90] },
        { at: 0.41, set: [2, 3000] },
        { at: 1.1, load: BAR.replace('loop=A2', 'loop=A3') },
        // (a set before a load waiting: the load is placed again after it, and takes the value)
        { at: 1.0, set: [0, 140] },
        { at: 1.9, set: [0, 75] },
        // (a swing waits for its bar line, past the sets of tempo that come after it)
        { at: 0.2, set: [1, 0.62] },
      ];
      const whole = perform(steps, 3, [3 * RATE]);
      expect(whole.player.held()).toEqual(
        new Map([
          [0, 75],
          [1, 0.62],
          [2, 3000],
        ]),
      );
      for (const sizes of [[32], [128], [1, 31, 128, 777, 5000], [2048]]) expect(bits(perform(steps, 3, sizes).mix), String(sizes)).toBe(bits(whole.mix));
    });

    it('the later of two sets holds, though the first still waits for its bar line', () => {
      const p = createPlayer();
      p.load(BAR, 0);
      p.render(RATE / 4);
      expect(p.set(1, 0.62)).toBe(true);
      p.render(RATE / 4);
      expect(p.set(1, 0.58)).toBe(true);
      expect(p.set(0, 100)).toBe(true);
      p.render(3 * RATE);
      expect(p.held()).toEqual(
        new Map([
          [0, 100],
          [1, 0.58],
        ]),
      );
    });

    it('a value held goes on through a load while its free() is written as it was, as Keep writes it', () => {
      const p = createPlayer();
      p.load(BAR, 0);
      p.render(RATE / 2);
      expect(p.set(0, 100)).toBe(true);
      p.render(RATE / 2);
      p.load(BAR.replace('loop=A2', 'loop=A3'));
      p.render(RATE / 2);
      expect(p.held()).toEqual(new Map([[0, 100]]));
      expect(freeList(p.result!)[0]!.value).toBe(120);
      p.load(BAR.replace('free(120bpm', 'free(110bpm'));
      p.render(RATE / 2);
      expect(p.held()).toEqual(new Map());
    });
  });
});
