// Hands on a resonator on the live player (decision 138, #1168): a strike, a damping hand and a bow each fall on their
// frame, so a scripted run renders the same in chunks of any size as whole; each sounds as Cell studio's does; a name
// that isn't a resonator of the piece, or an exciter it hasn't, is refused with why.
import { describe, expect, it } from 'vitest';
import { createPlayer, type Player } from './player';

const RATE = 48000;
const peakDb = (a: Float32Array, from: number, to: number) => {
  let p = 0;
  for (let i = from; i < to; i++) p = Math.max(p, Math.abs(a[i]!));
  return 20 * Math.log10(p || 1e-30);
};

type Hand =
  | { readonly at: number; readonly strike: readonly [string, number?, number?] }
  | { readonly at: number; readonly damp: readonly [string, boolean] }
  | { readonly at: number; readonly bow: readonly [string, number | null] }
  | { readonly at: number; readonly scrub: readonly [string, number | null] }
  | { readonly at: number; readonly grab: readonly [string, number | null] }
  | { readonly at: number; readonly pause: boolean }
  | { readonly at: number; readonly load: string };

/** A piece loaded at 0, then a scripted run of hands, each made just before the chunk it falls in. */
function play(code: string, hands: readonly Hand[], seconds: number, sizes: readonly number[], player: Player = createPlayer({ sampleRate: RATE })) {
  expect(player.load(code, 0).ok).toBe(true);
  const total = Math.round(seconds * RATE);
  const out = new Float32Array(total);
  const due = [...hands].sort((a, b) => a.at - b.at);
  let next = 0;
  for (let at = 0, i = 0; at < total; i++) {
    const n = Math.min(total - at, sizes[i % sizes.length]!);
    while (next < due.length && due[next]!.at * RATE < at + n) {
      const h = due[next++]!;
      if ('strike' in h) expect(player.strike(h.strike[0], h.strike[1], h.strike[2], h.at).ok).toBe(true);
      else if ('damp' in h) expect(player.damp(h.damp[0], h.damp[1], h.at).ok).toBe(true);
      else if ('bow' in h) expect(player.bow(h.bow[0], h.bow[1], h.at).ok).toBe(true);
      else if ('scrub' in h) expect(player.scrub(h.scrub[0], h.scrub[1], h.at).ok).toBe(true);
      else if ('grab' in h) expect(player.grab(h.grab[0], h.grab[1], h.at).ok).toBe(true);
      else if ('pause' in h) expect(h.pause ? player.pause(h.at) : player.play(h.at)).toBe(true);
      else expect(player.load(h.load, h.at).ok).toBe(true);
    }
    out.set(player.render(n).mix[0], at);
    at += n;
  }
  return out;
}

const PLATE = '&pl body=plate loop=D3 0 7 12\n&out loop=SAMPLE_RATE map=sample [&pl * .5]';
const RUN: Hand[] = [
  { at: 0.1, strike: ['pl', 0.2, 1] },
  { at: 0.6, damp: ['pl', true] },
  { at: 1.1, damp: ['pl', false] },
  { at: 1.2, strike: ['pl'] },
  { at: 1.5, bow: ['pl', 0.3] },
  { at: 2.0, bow: ['pl', 0.5] },
  { at: 2.5, bow: ['pl', null] },
  { at: 2.7, damp: ['pl', true] },
];

describe('hands on a resonator (decision 138)', () => {
  it('a scripted run of a strike, a damp and a bow renders the same at blocks of 32 to 2048 frames as whole', () => {
    const whole = play(PLATE, RUN, 3, [3 * RATE]);
    expect(peakDb(whole, 0.1 * RATE, 0.6 * RATE)).toBeGreaterThan(-40);
    for (const sizes of [[32], [2048], [100, 517, 2048, 33]]) expect(play(PLATE, RUN, 3, sizes)).toEqual(whole);
  });

  it('nothing moves without hands: a piece no hand touches plays as before', () => {
    const none = play(PLATE, [], 1, [512]);
    expect(peakDb(none, 0, none.length)).toBe(20 * Math.log10(1e-30));
  });

  it('a damping hand chokes a struck fork: 60 dB down within the time Q = 2 gives (6.908·Q/(πf)), ±10 %, once the hand is down', () => {
    const FORK = '&f body=fork loop=A4 0\n&out loop=SAMPLE_RATE map=sample [&f * .5]';
    const out = play(
      FORK,
      [
        { at: 0, damp: ['f', true] },
        { at: 0.5, strike: ['f'] },
      ],
      1,
      [1024],
    );
    const from = Math.round(0.5 * RATE);
    const top = peakDb(out, from, from + Math.round(0.005 * RATE));
    // (the first frame past the strike's peak after which nothing comes within 60 dB of it)
    let last = from;
    for (let i = from; i < out.length; i++) if (20 * Math.log10(Math.abs(out[i]!) || 1e-30) > top - 60) last = i;
    const t60 = (last - from) / RATE;
    const want = (6.908 * 2) / (Math.PI * 440);
    expect(t60).toBeGreaterThan(want * 0.9);
    expect(t60).toBeLessThan(want * 1.1);
  });

  it('a bow at .3 reaches its steady sound within 150 ms on a short body, and dies away once lifted', () => {
    // (the noise is read at the frame, so a bow begun at 0 is the steady sound the one begun at .5 must meet)
    const BAR = '&b body=bar loop=A3 ring=.1 0\n&out loop=SAMPLE_RATE map=sample [&b * .5]';
    const late = play(
      BAR,
      [
        { at: 0.5, bow: ['b', 0.3] },
        { at: 2, bow: ['b', null] },
      ],
      3,
      [512],
    );
    const early = play(BAR, [{ at: 0, bow: ['b', 0.3] }], 2, [512]);
    const rms = (a: Float32Array, from: number, to: number) => {
      let s = 0;
      for (let i = Math.round(from * RATE); i < Math.round(to * RATE); i++) s += a[i]! ** 2;
      return 10 * Math.log10(s / ((to - from) * RATE));
    };
    const gap = late.slice(0.65 * RATE, 2 * RATE).map((x, i) => x - early[0.65 * RATE + i]!);
    expect(rms(gap, 0, 1.35)).toBeLessThan(rms(early, 0.65, 2) - 40);
    expect(rms(late, 2.8, 3)).toBeLessThan(rms(early, 1, 2) - 60);
  });

  it('refuses a name that is no resonator, an exciter it has not, and nothing loaded, with why', () => {
    const player = createPlayer({ sampleRate: RATE });
    expect(player.strike('pl').why).toBe('nothing is loaded');
    expect(player.load(`${PLATE}\n&v s=sine\n&n step=1 0\n&x [&n * &v]`, 0).ok).toBe(true);
    expect(player.strike('v')).toEqual({ ok: false, why: 'v is no resonator the piece playing sounds', at: null });
    expect(player.bow('nope', 0.2).ok).toBe(false);
    expect(player.strike('pl', 0.5, 3).why).toBe('pl has 3 exciters: no exciter 3');
    expect(player.damp('pl', true)).toEqual({ ok: true, at: 0 });
  });

  it('a bow goes on through a load that keeps the resonator, and is let go where the resonator changed', () => {
    const kept = `${PLATE}\n&v s=sine\n&n step=1 0\n&x [&n * &v * .01]`;
    const changed = PLATE.replace('loop=D3 0 7 12', 'loop=D3 0 5');
    const bowed = (next: string) =>
      play(
        PLATE,
        [
          { at: 0.2, bow: ['pl', 0.4] },
          { at: 1, load: next },
        ],
        4,
        [1024],
      );
    const on = bowed(kept);
    const off = bowed(changed);
    const late = (a: Float32Array) => peakDb(a, Math.round(3.5 * RATE), a.length);
    expect(late(on)).toBeGreaterThan(late(off) + 40);
  });
});

// (a tape with no clock of its own: its tape-seconds are the piece's, so a hand at u holds what was written at u − at)
const TAPE = '&tune step=8 0 4 7 ~\n&v s=saw loop=C4\n&mix [&tune * &v]\n&tape write=&mix length=2\n&near read=&tape at=.375\n&out map=sample [&near * .5]';

describe('a hand on a sound tape’s reel (decision 138)', () => {
  const RUN: Hand[] = [
    { at: 1, scrub: ['tape', 0.5] },
    { at: 1.6, scrub: ['tape', 0.2] },
    { at: 2.2, scrub: ['tape', null] },
  ];

  it('a scripted run of scrubs renders the same at blocks of 32 to 2048 frames as whole', () => {
    const whole = play(TAPE, RUN, 3.5, [3.5 * RATE]);
    for (const sizes of [[32], [2048], [100, 517, 2048, 33]]) expect(play(TAPE, RUN, 3.5, sizes)).toEqual(whole);
  });

  it('a hand held still for 0.5 s moves nothing under the head: no sound but what stands still, below −60 dB', () => {
    const free = play(TAPE, [], 2, [1024]);
    const held = play(TAPE, [{ at: 1, scrub: ['tape', 0.8] }], 2, [1024]);
    // (the head reads one moment of tape over and over: what changes from frame to frame is what is heard)
    const moves = (a: Float32Array, from: number, to: number) => {
      let p = 0;
      for (let i = Math.round(from * RATE) + 1; i < Math.round(to * RATE); i++) p = Math.max(p, Math.abs(a[i]! - a[i - 1]!));
      return 20 * Math.log10(p || 1e-30);
    };
    expect(moves(held, 1.1, 1.6)).toBeLessThan(moves(free, 1.1, 1.6) - 60);
  });

  it('let go, the head plays on until fresh tape reaches it, then splices back: from there it plays as no hand had touched it', () => {
    const free = play(TAPE, [], 3, [1024]);
    const touched = play(TAPE, RUN.slice(0, 1).concat({ at: 1.5, scrub: ['tape', null] }), 3, [1024]);
    // (left 0.5 s behind, at .375 + .5: it plays on its .375 s, then 20 ms of splice)
    const back = Math.round((1.5 + 0.375 + 0.02) * RATE) + 1;
    expect(touched.slice(back)).toEqual(free.slice(back));
    expect(touched.slice(Math.round(1.1 * RATE), Math.round(1.5 * RATE))).not.toEqual(free.slice(Math.round(1.1 * RATE), Math.round(1.5 * RATE)));
  });

  it('refuses a name that is no sound tape of the piece, with why', () => {
    const player = createPlayer({ sampleRate: RATE });
    expect(player.load(TAPE, 0).ok).toBe(true);
    expect(player.scrub('near', 1)).toEqual({ ok: false, why: 'near is no sound tape the piece playing sounds', at: null });
    expect(player.scrub('tape', Number.NaN).ok).toBe(false);
    expect(player.scrub('tape', 0.1).ok).toBe(true);
  });
});

// (a disc with a motor, its notes on it: a hand braking it holds them back)
const DISC = '&disc step=240bpm motor=4 mass=1 friction=.2 0\n&n step=&disc 0 4 7 12\n&v s=saw loop=C4 env=&(map=adsr .002 .05 0 .02)\n&out map=sample [&n * &v * .3]';
/** A hand braking the disc to a stop from `from` for `seconds`, renewed every 30 ms as Cell studio sends it, then let go. */
const brake = (from: number, seconds: number): Hand[] => [
  ...Array.from({ length: Math.round(seconds / 0.03) }, (_, i) => ({ at: from + i * 0.03, grab: ['disc', 0] as const })),
  { at: from + seconds, grab: ['disc', null] },
];

describe('a hand on a physical clock (decision 138)', () => {
  it('a disc braked for 2 s by a hand renewed every 30 ms renders the same at blocks of 32 to 2048 frames as whole', () => {
    const whole = play(DISC, brake(1, 2), 4, [4 * RATE]);
    for (const sizes of [[32], [2048], [100, 517, 2048, 33]]) expect(play(DISC, brake(1, 2), 4, sizes)).toEqual(whole);
  });

  it('held still, the disc lays no notes; let go, it plays on', () => {
    const player = createPlayer({ sampleRate: RATE, probe: true });
    play(DISC, brake(1, 2), 5, [512], player);
    const onsets = player.onsets().map((o) => o.frame / RATE);
    const within = (a: number, b: number) => onsets.filter((t) => t >= a && t < b).length;
    // (alone, from rest, it lays 0, .47, .75, 1.02, 1.29 …; braked at 1, the step due at 1.02 comes as it slows, at 1.22)
    expect(within(0, 1)).toBe(3);
    expect(within(1.3, 3)).toBe(0);
    expect(within(3, 5)).toBeGreaterThan(4);
  });

  it('a player owns its physics: a hand on one moves nothing another plays from the same text', () => {
    const alone = play(DISC, [], 3, [1024]);
    const a = createPlayer({ sampleRate: RATE });
    const b = createPlayer({ sampleRate: RATE });
    a.load(DISC, 0);
    b.load(DISC, 0);
    a.grab('disc', 0, 0.5);
    a.render(RATE);
    const got = new Float32Array(3 * RATE);
    for (let at = 0; at < got.length; at += 1024) got.set(b.render(Math.min(1024, got.length - at)).mix[0], at);
    expect(got).toEqual(alone);
  });

  it('refuses a cell that is no physical clock, with why', () => {
    const player = createPlayer({ sampleRate: RATE });
    expect(player.load(DISC, 0).ok).toBe(true);
    expect(player.grab('n', 0).why).toBe('n is no physical clock of the piece playing (a meter with a motor, a belted cell)');
    expect(player.grab('disc', Number.NaN).ok).toBe(false);
    expect(player.grab('disc', 0.5).ok).toBe(true);
  });
});

// (a tune, a plate it doesn't play, and a long note that is still sounding where it pauses)
const SONG =
  '&pl body=plate loop=D3 0 7 12\n&tune step=8 0 4 7 ~ 0 4 7 12\n&v s=tri loop=C4 env=&(map=adsr .005 .05 .6 .1)\n&out loop=SAMPLE_RATE map=sample [&pl * .5, &tune * &v * .3]';

describe('paused: the root clock held still while the player renders on (decision 138)', () => {
  const RUN: Hand[] = [
    { at: 1, pause: true },
    { at: 1.3, strike: ['pl', 0.3] },
    { at: 1.5, bow: ['pl', 0.2] },
    { at: 1.8, bow: ['pl', null] },
    { at: 2, pause: false },
  ];

  it('a run that pauses for 1 s, is struck and bowed, and plays again renders the same at blocks of 32 to 2048 frames as whole', () => {
    const whole = play(SONG, RUN, 3.5, [3.5 * RATE]);
    for (const sizes of [[32], [2048], [100, 517, 2048, 33]]) expect(play(SONG, RUN, 3.5, sizes)).toEqual(whole);
  });

  it('paused, no note is laid; played again, it goes on from where it stood, every note as late as it stood still', () => {
    const notes = (hands: Hand[]) => {
      const player = createPlayer({ sampleRate: RATE, probe: true });
      play(SONG, hands, 4, [512], player);
      return player
        .onsets()
        .filter((o) => !o.pressed)
        .map((o) => o.frame);
    };
    const alone = notes([]);
    const paused = notes(RUN);
    expect(alone.length).toBeGreaterThan(20);
    expect(paused.filter((f) => f >= RATE && f < 2 * RATE)).toEqual([]);
    expect(paused.filter((f) => f < RATE)).toEqual(alone.filter((f) => f < RATE));
    expect(paused.filter((f) => f >= 2 * RATE)).toEqual(alone.filter((f) => f >= RATE && f < 3 * RATE).map((f) => f + RATE));
  });

  it('the notes sounding where it pauses are let go and ring out; a resonator struck while paused rings', () => {
    const out = play(SONG, RUN.slice(0, 2), 2, [512]);
    // (a note's release of .1 s rings out within .5 s: then silence, until the strike)
    expect(peakDb(out, 1.12 * RATE, 1.3 * RATE)).toBeLessThan(-80);
    expect(peakDb(out, 1.3 * RATE, 1.5 * RATE)).toBeGreaterThan(-40);
  });

  it('paused, a tape stands where its clock stopped it: nothing moves under its heads; played again, they play on', () => {
    const free = play(TAPE, [], 3, [1024]);
    const out = play(
      TAPE,
      [
        { at: 1, pause: true },
        { at: 2, pause: false },
      ],
      3,
      [1024],
    );
    const moves = (a: Float32Array, from: number, to: number) => {
      let p = 0;
      for (let i = Math.round(from * RATE) + 1; i < Math.round(to * RATE); i++) p = Math.max(p, Math.abs(a[i]! - a[i - 1]!));
      return 20 * Math.log10(p || 1e-30);
    };
    expect(moves(out, 1.05, 2)).toBeLessThan(moves(free, 1.05, 2) - 60);
    expect(moves(out, 2.05, 3)).toBeGreaterThan(moves(free, 1.05, 2) - 20);
  });

  it('says whether it is paused; a pause while paused, or a play while playing, changes nothing', () => {
    const player = createPlayer({ sampleRate: RATE });
    player.load(SONG, 0);
    expect(player.paused).toBe(false);
    expect(player.play()).toBe(false);
    expect(player.pause()).toBe(true);
    expect(player.pause()).toBe(false);
    expect(player.paused).toBe(true);
    expect(player.play(0.5)).toBe(true);
    expect(player.paused).toBe(false);
  });

  it('a piece loaded paused stands at its start until played', () => {
    const player = createPlayer({ sampleRate: RATE, probe: true });
    expect(player.load(SONG, 0, { paused: true }).ok).toBe(true);
    expect(peakDb(player.render(RATE).mix[0], 0, RATE)).toBe(20 * Math.log10(1e-30));
    expect(player.onsets()).toEqual([]);
    player.play();
    player.render(RATE);
    expect(player.onsets()[0]!.frame).toBe(RATE);
  });
});
