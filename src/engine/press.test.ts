// Keys pressed into an instrument on the live player (decision 129, #1104): a key held then let go plays as the note of
// that length written in a score; a run of presses in chunks of any size is the run whole; 16 keys a voice, the oldest
// let go for a 17th; a knob turned moves every key held; a key goes on through a load where its voice does.
import { describe, expect, it } from 'vitest';
import { createPlayer, KEYS, type Player } from './player';
import { resolveSeed } from '../repository/library';

const RATE = 48000;
const apart = (a: Float32Array, b: Float32Array) => {
  let worst = 0;
  let peak = 0;
  for (let i = 0; i < a.length; i++) {
    worst = Math.max(worst, Math.abs(a[i]! - b[i]!));
    peak = Math.max(peak, Math.abs(a[i]!), Math.abs(b[i]!));
  }
  return worst === 0 ? -Infinity : 20 * Math.log10(worst / peak);
};
const rms = (a: Float32Array, from = 0, to = a.length) => {
  let s = 0;
  for (let i = from; i < to; i++) s += a[i]! * a[i]!;
  return Math.sqrt(s / Math.max(1, to - from));
};

type Hand =
  | { readonly at: number; readonly press: readonly [string, number | undefined, number?] }
  | { readonly at: number; readonly release: readonly [string, number | undefined] }
  | { readonly at: number; readonly knob: readonly [string, number] }
  | { readonly at: number; readonly load: string };

/** A piece loaded at 0, then a scripted run of hands, each made just before the chunk it falls in. */
function play(code: string, hands: readonly Hand[], seconds: number, sizes: readonly number[], player: Player = createPlayer({ compile: { resolve: resolveSeed } })) {
  expect(player.load(code, 0).ok).toBe(true);
  const total = Math.round(seconds * RATE);
  const out = new Float32Array(total);
  const due = [...hands].sort((a, b) => a.at - b.at);
  let next = 0;
  for (let at = 0, i = 0; at < total; i++) {
    const n = Math.min(total - at, sizes[i % sizes.length]!);
    while (next < due.length && due[next]!.at * RATE < at + n) {
      const h = due[next++]!;
      if ('press' in h) expect(player.press(h.press[0], h.press[1], h.press[2] ?? 1, h.at).ok).toBe(true);
      else if ('release' in h) expect(player.release(h.release[0], h.release[1], h.at)).toBe(true);
      else if ('knob' in h) expect(player.knob(h.knob[0], h.knob[1], h.at)).toBe(true);
      else expect(player.load(h.load, h.at).ok).toBe(true);
    }
    out.set(player.render(n).mix[0], at);
    at += n;
  }
  return { mix: out, player };
}

// (a voice at C4 whose filter and level move by envelopes, so a key let go releases both where the score's note does)
const VOICE = '&v s=saw loop=C4 lpf=300..3000 * &(map=adsr .01 .2 .5 .3) lpq=3 env=&(map=adsr .01 .1 .7 .2)';
const piece = (line: string) => `${VOICE}\n&n step=1 ${line}\n&out map=sample postgain=1 [&n * &v * .5]`;

describe('a key pressed into an instrument (decision 129)', () => {
  it('a triad pressed at a step and let go plays as the score that writes it, within −100 dB', () => {
    const score = play(piece('~ [0,4,7] ~ ~'), [], 3, [2048]).mix;
    // (the score's note sounds 0.9 of its step: the keys are let go there)
    const keys = [0, 4, 7];
    const hands: Hand[] = [...keys.map((k) => ({ at: 1, press: ['v', k] as const })), ...keys.map((k) => ({ at: 1.9, release: ['v', k] as const }))];
    const pressed = play(piece('~ ~ ~ ~'), hands, 3, [2048]).mix;
    expect(rms(score)).toBeGreaterThan(0.01);
    expect(apart(score, pressed)).toBeLessThan(-100);
  });

  it('and so where the envelope is a term of a sum (decision 151), what else moves in it left where it stood', () => {
    const sum = (line: string) => piece(line).replace('lpf=300..3000 * &(map=adsr .01 .2 .5 .3)', 'lpf=&bright') + '\n&fenv map=adsr .01 .2 .5 .3\n&bright [&fenv * 2700 + 300]';
    const hands: Hand[] = [
      { at: 1, press: ['v', 4] },
      { at: 1.9, release: ['v', 4] },
    ];
    const pressed = play(sum('~ ~ ~ ~'), hands, 3, [2048]).mix;
    expect(apart(play(sum('~ 4 ~ ~'), [], 3, [2048]).mix, pressed)).toBeLessThan(-100);
    expect(apart(play(piece('~ 4 ~ ~'), [], 3, [2048]).mix, pressed)).toBeLessThan(-60);
  });

  it('a run of presses in chunks of any size is the run whole, to the bit', () => {
    const hands: Hand[] = [
      { at: 0.1, press: ['v', -12, 0.8] },
      { at: 0.35, press: ['v', 3, 0.5] },
      { at: 0.6, release: ['v', -12] },
      { at: 0.61, press: ['v', 7] },
      { at: 1.2, release: ['v', 3] },
      { at: 1.25, release: ['v', 7] },
    ];
    const whole = play(piece('0 ~ 5 ~'), hands, 2, [2 * RATE]).mix;
    for (const sizes of [[32], [128], [1, 31, 128, 777, 5000], [2048]]) expect(apart(whole, play(piece('0 ~ 5 ~'), hands, 2, sizes).mix)).toBe(-Infinity);
  });

  it('a key sounds at its velocity squared, and in concert pitch whatever the voice’s register', () => {
    const at = (v: number) => play(piece('~'), [{ at: 0, press: ['v', 0, v] }], 0.5, [2048]).mix;
    expect(rms(at(0.5)) / rms(at(1))).toBeCloseTo(0.25, 3);
    // (a voice two octaves down, its key 0 still C4: the same sound)
    const low = play(piece('~').replace('loop=C4', 'loop=C2'), [{ at: 0, press: ['v', 0] }], 0.5, [2048]).mix;
    expect(apart(low, at(1))).toBe(-Infinity);
    // (no key: the voice's own 0, as written: C2 there)
    const own = play(piece('~').replace('loop=C4', 'loop=C2'), [{ at: 0, press: ['v', undefined] }], 0.5, [2048]).mix;
    const c2 = play(piece('~'), [{ at: 0, press: ['v', -24] }], 0.5, [2048]).mix;
    expect(apart(own, c2)).toBe(-Infinity);
  });

  it(`holds ${KEYS} keys a voice; a ${KEYS + 1}th lets the oldest go`, () => {
    const p = createPlayer();
    p.load(piece('~'), 0);
    for (let k = 0; k < KEYS; k++) expect(p.press('v', k, 0.5).ok).toBe(true);
    expect(p.pressed().get('v')).toHaveLength(KEYS);
    const r = p.press('v', 20, 0.5);
    expect(r).toMatchObject({ ok: true, stole: 0 });
    expect(p.pressed().get('v')).toEqual([...Array.from({ length: KEYS - 1 }, (_, k) => k + 1), 20]);
    // (the same key pressed again is struck again, not held twice)
    p.press('v', 20, 0.5);
    expect(p.pressed().get('v')).toHaveLength(KEYS);
    expect(p.release('v', 0)).toBe(false);
    expect(p.release('v', 20)).toBe(true);
  });

  it('a release sent ahead is taken back by an earlier one: no sound from the key after the earlier (#1190)', () => {
    // (press at 0.05 s, let go at 10 s, then at 0.5 s: as the key let go at 0.5 s alone, to the bit)
    const twice = createPlayer();
    twice.load(piece('~'), 0);
    expect(twice.press('v', 0, 1, 0.05).ok).toBe(true);
    expect(twice.release('v', 0, 10)).toBe(true);
    // (held until its release's frame)
    expect(twice.pressed().get('v')).toEqual([0]);
    expect(twice.release('v', 0, 0.5)).toBe(true);
    // (one at or after the release waiting lets go of nothing more)
    expect(twice.release('v', 0, 0.7)).toBe(false);
    const once = createPlayer();
    once.load(piece('~'), 0);
    once.press('v', 0, 1, 0.05);
    once.release('v', 0, 0.5);
    const a = twice.render(RATE * 2).mix[0];
    const b = once.render(RATE * 2).mix[0];
    expect(apart(a, b)).toBe(-Infinity);
    // (and silent from its release on: rung out within a second)
    expect(rms(a, RATE * 1.5)).toBe(0);
    expect(rms(a, 0, RATE / 2)).toBeGreaterThan(0.01);
    expect(twice.pressed().get('v')).toBeUndefined();
    expect(twice.release('v', 0)).toBe(false);
  });

  it('a key pressed again before its release sent ahead is held to its own release, not let go by the first (#1190)', () => {
    const p = createPlayer();
    p.load(piece('~'), 0);
    p.press('v', 0, 1, 0);
    p.release('v', 0, 0.5);
    p.press('v', 0, 1, 0.25);
    p.render(RATE);
    // (the second press holds past the first's release)
    expect(p.pressed().get('v')).toEqual([0]);
    const again = createPlayer();
    again.load(piece('~'), 0);
    again.press('v', 0, 1, 0);
    again.press('v', 0, 1, 0.25);
    expect(apart(p.render(RATE).mix[0], (again.render(RATE), again.render(RATE)).mix[0])).toBe(-Infinity);
  });

  it('says why where it can’t press', () => {
    const p = createPlayer();
    expect(p.press('v', 0).why).toMatch(/nothing is loaded/);
    p.load(piece('~'), 0);
    expect(p.press('n', 0).why).toMatch(/no voice/);
    expect(p.press('v', 0, 2).why).toMatch(/velocity/);
  });

  it('a kit’s member is pressed by name, its own note as written, one no line plays included', () => {
    const kit = '&bd, &sd, &hh from gm_kit\n&d step=4 0 ~ 1 ~\n&k map=sample postgain=1 [&d * &bd, &d * &sd]';
    const quiet = play(kit, [], 0.5, [2048]).mix;
    const hat = play(
      kit,
      [
        { at: 0.3, press: ['hh', undefined] },
        { at: 0.4, release: ['hh', undefined] },
      ],
      0.5,
      [2048],
    ).mix;
    expect(apart(quiet.subarray(0, Math.round(0.3 * RATE)), hat.subarray(0, Math.round(0.3 * RATE)))).toBe(-Infinity);
    expect(apart(quiet, hat)).toBeGreaterThan(-20);
  });

  describe('with a knob (decision 123)', () => {
    const SYNTH = '&synth from (&cutoff)\n&synth s=saw loop=C3 lpf=70..4800 * &cutoff lpq=4 env=&(map=adsr .005 .15 .5 .05)\n&cutoff .5';
    const resolve = (id: string) => (id === 'synth' ? SYNTH : resolveSeed(id));
    const PIECE = (args: string) => `&bass from synth${args}\n&n step=1 ~\n&out map=sample postgain=1 [&n * &bass * .1]`;
    const keys: Hand[] = Array.from({ length: KEYS }, (_, k) => ({ at: 0.05, press: ['bass', k, 0.7] as const }));

    it(`moves every one of ${KEYS} keys held, as the knob written does once its filters settle`, () => {
      const turned = play(PIECE('(cutoff=.5)'), [...keys, { at: 0.5, knob: ['bass_cutoff', 0.05] }], 1, [512], createPlayer({ compile: { resolve } })).mix;
      const untouched = play(PIECE('(cutoff=.5)'), keys, 1, [512], createPlayer({ compile: { resolve } })).mix;
      const written = play(PIECE('(cutoff=.05)'), keys, 1, [512], createPlayer({ compile: { resolve } })).mix;
      const tail = (a: Float32Array) => a.subarray(Math.round(0.8 * RATE));
      // (before the turn: as written at .5; after it, far from that, and as the knob written .05)
      expect(apart(turned.subarray(0, Math.round(0.5 * RATE)), untouched.subarray(0, Math.round(0.5 * RATE)))).toBe(-Infinity);
      expect(apart(tail(turned), tail(untouched))).toBeGreaterThan(-20);
      expect(apart(tail(turned), tail(written))).toBeLessThan(-60);
    });
  });

  it('a key goes on through a load where its voice sounds as it did, and is let go where it doesn’t', () => {
    const p = createPlayer();
    p.load(piece('~'), 0);
    p.press('v', 0);
    p.render(4096);
    // (the line changed, the voice not: held)
    p.load(piece('~ ~'), 0);
    p.render(4096);
    expect(p.pressed().get('v')).toEqual([0]);
    // (the voice changed: let go at the swap)
    p.load(piece('~ ~').replace('lpq=3', 'lpq=5'));
    p.render(4096);
    expect(p.pressed().get('v')).toBeUndefined();
  });
});
