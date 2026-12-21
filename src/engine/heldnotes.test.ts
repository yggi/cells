// Live held notes into a piece (decision 128, #1053): the keys held now written as `&held`, decision 119's line, and an
// arpeggiator over it that starts with the hands and stops with them, read off the text and heard through the player.
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { codeShifts } from './program';
import { eventsBetween, plan } from './realize';
import { createPlayer, DEFAULT_WINDOW } from './player';
import { HELD_STEP } from './compiler/clocks';
import { heldLevelLine, heldLine, MAX_HELD, withHeldNotes } from './heldnotes';
import { withGuides } from '../repository/guides';
import { resolveSeed } from '../repository/library';

const RATE = 48000;
const key = (freq: number) => Math.round(69 + 12 * Math.log2(freq / 440));
const SCORE = '&bar meter("4/4") step=120bpm\n&key scale(major, C)\n&a s=saw loop=A2\n&out map=sample [&a]';
const ARP = [{ name: 'arp', id: 'held_arp', over: 'held' }] as const;

/** The arpeggiator's notes of a text, `at:key`, from `from` to `to` seconds. */
const arp = (text: string, from: number, to: number) => {
  const r = compileSource(text, undefined, { resolve: resolveSeed });
  expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  return eventsBetween(plan(r, codeShifts(r), r.off), from, to, true)
    .filter((e) => e.midi?.some((m) => m.card === 'arp'))
    .map((e) => `${+e.at.toFixed(3)}:${key(e.freq)}`);
};

describe('the keys held now as a line (decision 128)', () => {
  it('writes the keys in the order struck, as semitones from C4, or a rest for none', () => {
    expect(heldLine([67, 60, 64])).toBe('&held [7,0,4]');
    expect(heldLine([48])).toBe('&held [-12]');
    expect(heldLine([])).toBe('&held ~');
    // (a key struck again while held counts where it was first struck)
    expect(heldLine([60, 64, 60])).toBe('&held [0,4]');
    // (past 16, the lowest, in the order struck, as the import's)
    const many = Array.from({ length: 20 }, (_, i) => 100 - i);
    expect(heldLine(many)).toBe(`&held [${many.slice(4).map((k) => k - 60)}]`);
    expect(heldLine(many).split(',')).toHaveLength(MAX_HELD);
    expect(() => heldLine([128])).toThrow(/0 to 127/);
    expect(() => heldLine([60.5])).toThrow(/whole number/);
  });

  it('replaces the line the text writes, an imported one too, or adds it at the end; every other line is as it was', () => {
    expect(withHeldNotes(SCORE, [60])).toBe(`${SCORE}\n&held [0]`);
    expect(withHeldNotes(`${SCORE}\n`, [60])).toBe(`${SCORE}\n&held [0]`);
    const imported = `&held step=4n [-12,0,4,7]@2 [-12]@2\n${SCORE}`;
    expect(withHeldNotes(imported, [])).toBe(`&held ~\n${SCORE}`);
    expect(withHeldNotes(withHeldNotes(SCORE, [60, 64]), [62])).toBe(`${SCORE}\n&held [2]`);
    // (a line of another name that starts the same is not it)
    expect(withHeldNotes('&heldLevel map=amp 1', [60])).toBe('&heldLevel map=amp 1\n&held [0]');
  });
});

describe('the level the keys were struck at (decision 128, #1066 item 3 live)', () => {
  it('writes the loudest velocity squared, as the import writes &heldLevel, beside &held', () => {
    expect(heldLevelLine([40, 100, 70])).toBe('&heldLevel map=amp 0.62');
    expect(heldLevelLine([])).toBe('&heldLevel map=amp 0');
    expect(() => heldLevelLine([200])).toThrow(/velocity/);
    expect(withHeldNotes('&v s=saw', [60, 64], [100, 50])).toBe('&v s=saw\n&held [0,4]\n&heldLevel map=amp 0.62');
    expect(withHeldNotes('&held [0]\n&heldLevel map=amp 1', [], [])).toBe('&held ~\n&heldLevel map=amp 0');
    expect(() => withHeldNotes('', [60], [])).toThrow(/a velocity for each key/);
  });

  it('a line over the keys held, times their level, plays at it', () => {
    const code = (v: number) =>
      withHeldNotes('&bar meter("4/4") step=120bpm\n&v s=saw loop=C4\n&a over=&held step=16n up(1)\n&out map=sample [&a * &heldLevel * &v]', [60, 64, 67], [v, v, v]);
    const level = (v: number) => {
      const r = compileSource(code(v), undefined, { resolve: resolveSeed });
      expect(r.ok).toBe(true);
      return eventsBetween(plan(r, codeShifts(r)), 0, 0.5)[0]!.levels[0]!.level;
    };
    expect(level(127) / level(64)).toBeCloseTo(1 / 0.25, 1);
  });
});

describe('an arpeggiator over the keys held (held_arp, #1053)', () => {
  it('plays the held keys up, low to high whatever the order struck, a sixteenth each, on the guide’s card at the keys held', () => {
    const text = withGuides(withHeldNotes(SCORE, [64, 60, 67]), ARP);
    expect(arp(text, 0, 1)).toEqual(['0:60', '0.125:64', '0.25:67', '0.375:60', '0.5:64', '0.625:67', '0.75:60', '0.875:64']);
    // (none held: nothing)
    expect(arp(withGuides(withHeldNotes(SCORE, []), ARP), 0, 2)).toEqual([]);
  });

  it('a C triad held one bar, then let go: sixteen sixteenths, then silence', () => {
    // (the text a host writes for a hold of one bar: the stack, then a rest)
    const text = withGuides(withHeldNotes(SCORE, [60, 64, 67]).replace('&held [0,4,7]', '&held step=1m [0,4,7] ~'), ARP);
    const notes = arp(text, 0, 4);
    expect(notes).toHaveLength(16);
    expect(notes.map((n) => +n.split(':')[0]!)).toEqual(Array.from({ length: 16 }, (_, i) => i / 8));
    expect(notes.map((n) => +n.split(':')[1]!)).toEqual(Array.from({ length: 16 }, (_, i) => [60, 64, 67][i % 3]));
  });

  /** A C triad held from 0 through the player, let go by a load at `release` seconds: the mix's peak between two seconds. */
  const performed = (release: number) => {
    // (a voice the arpeggiator sounds, so the player renders it; a guide's own card is MIDI alone)
    const score = '&bar meter("4/4") step=120bpm\n&arp over=&held gaps step=16n up(1)\n&v s=sine loop=C4\n&out map=sample postgain=1 [&arp * &(map=adsr .005 .05 0 .01) * &v]';
    const player = createPlayer({ compile: { resolve: resolveSeed } });
    expect(player.load(withHeldNotes(score, [60, 64, 67]), 0).ok).toBe(true);
    const out = new Float32Array(3 * RATE);
    let released = false;
    for (let at = 0; at < out.length; at += DEFAULT_WINDOW) {
      if (!released && at + DEFAULT_WINDOW > release * RATE) {
        expect(player.load(withHeldNotes(score, []), release).ok).toBe(true);
        released = true;
      }
      out.set(player.render(Math.min(DEFAULT_WINDOW, out.length - at)).mix[0], at);
    }
    return (from: number, to: number) => out.subarray(Math.round(from * RATE), Math.round(to * RATE)).reduce((m, x) => Math.max(m, Math.abs(x)), 0);
  };

  it('through the player: the hold loaded, the release loaded a window before the bar line, sounds one bar and stops', () => {
    // (a load lands at the first window at or after it: let go a window before the bar line, at 2 s, the bar is all; past
    // the last note’s release, below −120 dB)
    const peak = performed(2 - DEFAULT_WINDOW / RATE);
    for (let i = 0; i < 16; i++) expect(peak(i / 8, i / 8 + 0.06), `sixteenth ${i}`).toBeGreaterThan(0.01);
    expect(peak(2.05, 3)).toBeLessThan(1e-6);
    // (let go on the bar line itself, the window it lands in starts just after it: the next sixteenth has started, and sounds)
    const late = performed(2);
    expect(late(2, 2.06)).toBeGreaterThan(0.01);
    expect(late(2.2, 3)).toBeLessThan(1e-6);
  });
});

describe('the keys held into a named input (#1219)', () => {
  const PROCESSOR = '&bar meter("4/4") step=120bpm\n&arp over=&in gaps step=16n up(1)\n&lead loop=C4\n&keys map=midi [&arp * &inLevel * &lead]';

  it('writes &in and &inLevel where asked, the line a processor reads a score’s harmony by, and nothing under &held', () => {
    expect(heldLine([67, 60], 'in')).toBe('&in [7,0]');
    expect(heldLevelLine([100], 'in')).toBe('&inLevel map=amp 0.62');
    expect(withHeldNotes('&v s=saw', [60, 64], [100, 50], { into: 'in' })).toBe('&v s=saw\n&in [0,4]\n&inLevel map=amp 0.62');
    // (a score's harmony written under that name is replaced, and &held is left as it was)
    expect(withHeldNotes('&in step=1m [0,4,7] [5,9,12]\n&held [0]', [62], undefined, { into: 'in' })).toBe('&in [2]\n&held [0]');
    // (a line of another name that starts the same is not it)
    expect(withHeldNotes('&input s=input(in)', [60], undefined, { into: 'in' })).toBe('&input s=input(in)\n&in [0]');
    expect(withHeldNotes('&v s=saw', [60])).toBe('&v s=saw\n&held [0]');
    expect(() => withHeldNotes('', [60], undefined, { into: '&in' })).toThrow(/by its name/);
  });

  it('a processor over &in plays the keys held out on its MIDI card, as it plays a score’s harmony', () => {
    const r = compileSource(withHeldNotes(PROCESSOR, [64, 60, 67], [100, 100, 100], { into: 'in' }));
    expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const sent = eventsBetween(plan(r, codeShifts(r), r.off), 0, 0.5, true).map((e) => `${+e.at.toFixed(3)}:${key(e.freq)}:${e.midi?.map((m) => `${m.card}/${m.channel}`)}`);
    expect(sent).toEqual(['0:60:keys/1', '0.125:64:keys/1', '0.25:67:keys/1', '0.375:60:keys/1']);
  });

  it('live, through the player: a key struck anywhere in a step starts the figure again at most one step late, on the MIDI card’s voice', () => {
    // (a sixteenth at 120 bpm is 0.125 s, longer than a window, 2048 frames at 48 kHz: 43 ms)
    const step = 0.125;
    for (const struck of [0.5, 0.52, 0.56, 0.6, 0.62, 0.624]) {
      const player = createPlayer({ probe: true });
      expect(player.load(withHeldNotes(PROCESSOR, [60], [100], { into: 'in' }), 0).ok).toBe(true);
      let loaded = false;
      for (let at = 0; at < 1.5 * RATE; at += DEFAULT_WINDOW) {
        if (!loaded && at + DEFAULT_WINDOW > struck * RATE) {
          expect(player.load(withHeldNotes(PROCESSOR, [60, 55], [100, 100], { into: 'in' }), struck).ok).toBe(true);
          loaded = true;
        }
        player.render(DEFAULT_WINDOW);
      }
      // (the figure starts again from its first note, the key below, on the first step after the stack is loaded: the
      // first after the key, or the one after it, #1222)
      const next = Math.ceil(struck / step - 1e-9);
      const heard = player.onsets().filter((o) => o.frame / RATE >= next * step - 1e-6);
      expect(heard.every((o) => o.voice === 'lead')).toBe(true);
      const first = heard.find((o) => key(o.freq) === 55)!;
      const at = first.frame / RATE;
      expect(Math.abs(at / step - Math.round(at / step)), `struck at ${struck}`).toBeLessThan(1e-3);
      expect(at - next * step, `struck at ${struck}`).toBeLessThanOrEqual(step + 1e-6);
      // (then up from there: 55, 60, 55 …)
      const from = heard.indexOf(first);
      expect(
        heard.slice(from, from + 4).map((o) => key(o.freq)),
        `struck at ${struck}`,
      ).toEqual([55, 60, 55, 60]);
    }
  });
});

describe('a line stepped by the keys held (#1234)', () => {
  const CHORDS = '&bar meter("4/4") step=120bpm\n&key scale(major, C)\n&chord over=&key on=&in step=&in [0,2,4]\n&lead loop=C4\n&keys [&chord * &inLevel * &lead]';
  const TRANSPOSE = '&bar meter("4/4") step=120bpm\n&shift step=&in 2\n&lead loop=C4\n&keys map=midi [(&in + &shift) * &inLevel * &lead]';
  const notes = (text: string) => {
    const r = compileSource(text);
    expect(r.diagnostics).toEqual([]);
    return eventsBetween(plan(r, codeShifts(r), r.off), 0, 2, true).map((e) => `${+e.at.toFixed(3)}:${key(e.freq)}:${e.lasting ? 'lasting' : ''}`);
  };

  it('is one step that lasts: Chords on the key held, Transpose of the keys, each struck once, lasting', () => {
    // (a D held over C major: D minor)
    expect(notes(withHeldNotes(CHORDS, [62], [100], { into: 'in' }))).toEqual(['0:62:lasting', '0:65:lasting', '0:69:lasting']);
    expect(notes(withHeldNotes(TRANSPOSE, [60, 64], [100, 100], { into: 'in' }))).toEqual(['0:62:lasting', '0:66:lasting']);
  });

  it('lays a lasting note one HELD_STEP long, struck again where the next step begins (#1274)', () => {
    const text = withHeldNotes(CHORDS.replace('[0,2,4]', 'lead [0,2,4,6]'), [57], [100], { into: 'in' });
    const r = compileSource(text);
    const p = plan(r, codeShifts(r), r.off);
    const laid = (from: number, to: number) => eventsBetween(p, from, to, true).map((e) => `${+e.at.toFixed(3)}:${key(e.freq)}:${e.dur}:${e.ties ? 'ties' : ''}`);
    // (A minor seventh on the A held, each tone as long as one step of the keys held, then struck again where the next begins)
    expect(laid(0, 0.001)).toEqual(['0:57:600:ties', '0:60:600:ties', '0:64:600:ties', '0:67:600:ties']);
    expect(laid(HELD_STEP - 0.001, HELD_STEP + 0.001).map((n) => n.split(':')[0])).toEqual(Array(4).fill(`${HELD_STEP}`));
  });

  /** Dm held, then F from 0.6 s, on the live player: its onsets, `at:key`, the mix, and where F took over. */
  const dThenF = (text: string) => {
    const player = createPlayer({ probe: true });
    expect(player.load(withHeldNotes(text, [62], [100], { into: 'in' }), 0).ok).toBe(true);
    const out = new Float32Array(1.5 * RATE);
    let loaded = 0;
    for (let at = 0; at < out.length; at += DEFAULT_WINDOW) {
      if (!loaded && at + DEFAULT_WINDOW > 0.6 * RATE) loaded = player.load(withHeldNotes(text, [65], [100], { into: 'in' }), 0.6).at!;
      out.set(player.render(Math.min(DEFAULT_WINDOW, out.length - at)).mix[0], at);
    }
    return { onsets: player.onsets().map((o) => `${+(o.frame / RATE).toFixed(3)}:${key(o.freq)}`), out, loaded };
  };

  it('tie=0, live: a key loaded strikes its whole chord where the piece takes over, the chord before let go (#1234)', () => {
    const { onsets, loaded } = dThenF(CHORDS.replace('step=&in', 'step=&in tie=0'));
    expect(onsets).toEqual(['0:62', '0:65', '0:69', `${+loaded.toFixed(3)}:65`, `${+loaded.toFixed(3)}:69`, `${+loaded.toFixed(3)}:72`]);
  });

  it('live, through the player: a key loaded strikes the tones its chord adds where the piece takes over, ties those it shares, and lets the rest go (#1244)', () => {
    const { onsets, out, loaded } = dThenF(CHORDS);
    // (F major's C struck where the load takes over, a window after it is asked for at most; its F and A, Dm's, held on)
    expect(loaded).toBeGreaterThanOrEqual(0.6);
    expect(loaded).toBeLessThan(0.6 + DEFAULT_WINDOW / RATE + 1e-9);
    expect(onsets).toEqual(['0:62', '0:65', '0:69', `${+loaded.toFixed(3)}:72`]);
    const energy = (f: number, from: number, to: number) => {
      let [re, im] = [0, 0];
      for (let i = Math.round(from * RATE); i < Math.round(to * RATE); i++)
        [re, im] = [re + out[i]! * Math.cos((2 * Math.PI * f * i) / RATE), im + out[i]! * Math.sin((2 * Math.PI * f * i) / RATE)];
      return Math.hypot(re, im) / ((to - from) * RATE);
    };
    const D4 = 293.66;
    const C5 = 523.25;
    // (the D sounds before the load and not after, past its release; the C of F major only after)
    expect(energy(D4, 0.2, 0.5)).toBeGreaterThan(0.01);
    expect(energy(D4, 1, 1.4)).toBeLessThan(energy(D4, 0.2, 0.5) / 20);
    expect(energy(C5, 0.2, 0.5)).toBeLessThan(0.001);
    expect(energy(C5, 1, 1.4)).toBeGreaterThan(0.01);
  });
});
