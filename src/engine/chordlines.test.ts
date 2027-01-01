// How a line goes from one step's notes to the next's (#1243, #1244, #1245): tie, a tone two steps share held on; lead,
// each tone at the octave nearest the chord before's; each, a chord on every note held. Measured against the issues' bounds.
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { codeShifts } from './program';
import { eventsBetween, plan, type Played } from './realize';
import { createPlayer, DEFAULT_WINDOW } from './player';
import { withHeldNotes } from './heldnotes';
import { assign, leadTones } from './lead';
import { pieceTime } from './duration';

const RATE = 48000;
const key = (freq: number) => Math.round(69 + 12 * Math.log2(freq / 440));

/** A chord line over C major on the score's `&in`, a stack a bar, as Chords reads the keys. */
const over = (chords: string, words: string, shape = '[0,2,4]') =>
  `&bar meter("4/4") step=120bpm\n&in step=1m ${chords}\n&key scale(major, C)\n&chord over=&key on=&in step=&in ${words} ${shape}\n&lead loop=C4\n&keys map=midi [&chord * &lead]`;

const played = (text: string, from = 0, to = 8): Played[] => {
  const r = compileSource(text);
  expect(r.diagnostics.filter((d) => d.severity === 'error').map((d) => d.message)).toEqual([]);
  return eventsBetween(plan(r, codeShifts(r), r.off), from, to);
};
/** Each note as `at:key:dur`. */
const notes = (es: readonly Played[]) => es.map((e) => `${+e.at.toFixed(3)}:${key(e.freq)}:${+e.dur.toFixed(3)}`);
/** The chords a line plays, each its keys low to high, by onset (a tied tone counted in each chord it sounds through). */
const chords = (es: readonly Played[], bar = 2, bars = 4) =>
  Array.from({ length: bars }, (_, i) =>
    es
      .filter((e) => e.at < (i + 1) * bar - 1e-9 && e.at + e.dur > i * bar + 1e-9)
      .map((e) => key(e.freq))
      .sort((a, b) => a - b),
  );
/** How far a chord's voices move to the next's, matched low to high (the least total movement of two chords of one size). */
const movement = (a: readonly number[], b: readonly number[]) => a.reduce((sum, x, i) => sum + Math.abs(x - b[i]!), 0);
/** The same notes laid window by window, as a live player lays them. */
const windowed = (text: string, to: number, w: number) => {
  const r = compileSource(text);
  const p = plan(r, codeShifts(r), r.off);
  const out: Played[] = [];
  for (let a = 0; a < to; a += w) out.push(...eventsBetween(p, a, Math.min(to, a + w)));
  return out.sort((x, y) => x.at - y.at || x.freq - y.freq);
};

describe('tie (#1244): a tone two steps share held on, not struck again', () => {
  it('over C then Am, strikes 1 note at the change, not 3', () => {
    const tied = played(over('[0,4,7] [-3,0,4]', 'tie'), 0, 4);
    expect(tied.filter((e) => Math.abs(e.at - 2) < 1e-9).map((e) => key(e.freq))).toEqual([57]);
    // (C and E, in both, sound on through every change, until a tie starts again after 256 steps)
    expect(notes(tied.filter((e) => e.at < 1e-9))).toEqual(['0:60:512', '0:64:512', '0:67:2']);
    const struck = played(over('[0,4,7] [-3,0,4]', ''), 0, 4);
    expect(struck.filter((e) => Math.abs(e.at - 2) < 1e-9)).toHaveLength(3);
  });

  it("ties a melody's repeated note, and only where it sounds up to the next", () => {
    const line = (words: string) => notes(played(`&bar meter("4/4") step=120bpm\n&v s=tri loop=C4\n&m step=8n ${words} 0 0 2 ~ 2 2@2 0\n&out map=sample [&m * &v]`, 0, 2));
    expect(line('tie')).toEqual(['0:60:0.5', '0.5:62:0.25', '1:62:0.75', '1.75:60:0.75']);
    expect(line('tie legato=.5').length).toBe(line('').length);
  });

  it('is laid the same window by window as whole', () => {
    const text = over('[0,4,7] [-3,0,4] [-7,-3,0] [-5,-1,2]', 'tie', '[0,2,4,6]');
    const whole = played(text, 0, 16).sort((x, y) => x.at - y.at || x.freq - y.freq);
    for (const w of [0.37, 1, 2.5]) expect(notes(windowed(text, 16, w))).toEqual(notes(whole));
  });

  it('is the default on a line stepped by the keys held: a key added that keeps the chord strikes nothing', () => {
    const text = `&bar meter("4/4") step=120bpm\n&key scale(major, C)\n&chord over=&key on=&in step=&in [0,2,4]\n&lead loop=C4\n&keys map=midi [&chord * &inLevel * &lead]`;
    const live = (words = '') => {
      const t = text.replace('step=&in', `step=&in ${words}`);
      const player = createPlayer({ probe: true });
      player.load(withHeldNotes(t, [60], [100], { into: 'in' }), 0);
      let loaded = 0;
      for (let at = 0; at < RATE; at += DEFAULT_WINDOW) {
        if (!loaded && at + DEFAULT_WINDOW > 0.5 * RATE) loaded = player.load(withHeldNotes(t, [60, 64], [100, 100], { into: 'in' }), 0.5).at!;
        player.render(DEFAULT_WINDOW);
      }
      return player.onsets().filter((o) => o.frame / RATE >= loaded - 1e-9).length;
    };
    expect(live()).toBe(0);
    expect(live('tie=0')).toBe(3);
  });
});

describe('lead (#1243): each tone of a new chord at the octave nearest the chord before', () => {
  const amFCG = '[-3,0,4] [-7,-3,0] [0,4,7] [-5,-1,2]';
  it('moves at most 6 semitones a change over Am F C G, 4 tones each, where the chords as written move 20 or more', () => {
    const moves = (words: string) => {
      const cs = chords(played(over(amFCG, words, '[0,2,4,6]'), 0, 10), 2, 5);
      return cs.slice(1).map((c, i) => movement(cs[i]!, c));
    };
    expect(Math.max(...moves('lead'))).toBeLessThanOrEqual(6);
    expect(Math.max(...moves(''))).toBeGreaterThanOrEqual(20);
  });

  it('plays the first chord as written, and keeps to its range', () => {
    const cs = chords(played(over(amFCG, 'lead', '[0,2,4,6]'), 0, 8));
    expect(cs[0]).toEqual([57, 60, 64, 67]);
    const ranged = chords(played(over(amFCG, 'lead=E4..E5', '[0,2,4,6]'), 0, 16), 2, 8);
    for (const c of ranged.slice(1)) for (const k of c) expect(k >= 64 && k <= 76, `${c}`).toBe(true);
  });

  it('is laid the same window by window as whole, and with tie holds what it leads to', () => {
    const text = over(amFCG, 'lead tie', '[0,2,4,6]');
    const whole = played(text, 0, 24).sort((x, y) => x.at - y.at || x.freq - y.freq);
    for (const w of [0.4, 3]) expect(notes(windowed(text, 24, w))).toEqual(notes(whole));
    expect(whole.filter((e) => Math.abs(e.at - 2) < 1e-9).length).toBeLessThan(4);
  });

  it('leads a load of the keys held from the chord the piece before sounds', () => {
    const text = `&bar meter("4/4") step=120bpm\n&key scale(major, C)\n&chord over=&key on=&in step=&in lead [0,2,4,6]\n&lead loop=C4\n&keys map=midi [&chord * &inLevel * &lead]`;
    const player = createPlayer({ probe: true });
    player.load(withHeldNotes(text, [69], [100], { into: 'in' }), 0);
    let loaded = 0;
    for (let at = 0; at < RATE; at += DEFAULT_WINDOW) {
      if (!loaded && at + DEFAULT_WINDOW > 0.5 * RATE) loaded = player.load(withHeldNotes(text, [53], [100], { into: 'in' }), 0.5).at!;
      player.render(DEFAULT_WINDOW);
    }
    const os = player.onsets();
    // (Am7 on A4, then Fmaj7 led from it within an octave of F3 as written: the G down to F, A C E tied)
    expect(os.filter((o) => o.frame / RATE < loaded - 1e-9).map((o) => key(o.freq))).toEqual([69, 72, 76, 79]);
    expect(os.filter((o) => o.frame / RATE >= loaded - 1e-9).map((o) => key(o.freq))).toEqual([65]);
  });
});

describe('leadTones: the voicing that moves least', () => {
  it('matches voices one for one, the least total movement', () => {
    // (Fmaj7 to Cmaj7: A up to B, F up to G, C and E stay; nearest each alone would put G and B both below)
    expect(leadTones([60, 64, 67, 71], [57, 60, 64, 65], [40, 80]).sort((a, b) => a - b)).toEqual([59, 60, 64, 67]);
    expect(leadTones([60, 64, 67], [], [40, 80])).toEqual([60, 64, 67]);
    // (more tones than voices: the extra goes nearest any; fewer: a voice ends)
    expect(leadTones([60, 64, 67, 70], [64], [40, 80])).toHaveLength(4);
    expect(leadTones([67], [60, 64, 72], [40, 80])).toEqual([67]);
    // (within the range, a tie to the lower octave)
    expect(leadTones([66], [72], [60, 72])).toEqual([66]);
    expect(leadTones([60], [66], [40, 80])).toEqual([60]);
  });
  it('assigns least cost', () => {
    const c = [
      [4, 1, 3],
      [2, 0, 5],
      [3, 2, 2],
    ];
    expect(assign(3, (i, j) => c[i]![j]!)).toEqual([1, 0, 2]);
  });
});

describe('each (#1245): a chord on every note held', () => {
  it('builds C E G and E G B on C4 and E4 held, each tone once', () => {
    const at0 = (words: string) => played(over('[0,4]', words), 0, 1).map((e) => key(e.freq));
    expect(at0('each')).toEqual([60, 64, 67, 71]);
    expect(at0('')).toEqual([60, 64, 67]);
    expect(at0('each=0')).toEqual([60, 64, 67]);
  });

  it("with tie, holds a tone both steps' chords sound", () => {
    const es = played(over('[0,4] [4,7]', 'each tie'), 0, 4);
    // (C E G B, then E G B D: only D struck at the change)
    expect(es.filter((e) => Math.abs(e.at - 2) < 1e-9).map((e) => key(e.freq))).toEqual([74]);
  });
});

describe('spelled', () => {
  const errors = (words: string) =>
    compileSource(over('[0,4,7]', words))
      .diagnostics.filter((d) => d.severity === 'error')
      .map((d) => d.message);
  it('takes each word once, as =n too, and each only with on=', () => {
    for (const w of ['tie', 'tie=1', 'tie=0', 'lead', 'lead=1', 'lead=0', 'lead=C3..C5', 'each', 'each=1', 'each=0', 'tie=free(1, 0..1, "strike tie")'])
      expect(errors(w), w).toEqual([]);
    expect(errors('tie tie=0')).toEqual(['tie is given twice']);
    expect(errors('tie=2')[0]).toMatch(/tie=2: 1 holds/);
    expect(errors('lead=C4..E4')[0]).toMatch(/at least an octave/);
    expect(compileSource('&m each step=8n 0 2').diagnostics.map((d) => d.message)[0]).toMatch(/each builds a chord on every note .* it needs on=/);
  });
});

describe(`a table written with hold is read as without it (#1334)`, () => {
  const piece = (word: string, table: string, reader = '0 1 2 1', more = '') =>
    `&bar meter("4/4") step=120bpm\n&key scale(major, C)\n${more}&h ${word}${table}\n&g over=&h step=8n ${reader}\n&v loop=C4\n&out map=sample [&g * &v]`;
  const named = '&one over=&key [0,2,4]\n&four over=&key [3,5,7]\n';
  const sections = '&parts step=4n &on &off\n&song over=&parts step=1m [0] [1] [0] [0]\n&other over=&key step=&off 7\n';
  const cases: [string, string, string?, string?][] = [
    ['stacks', 'over=&key step=1m [0,2,4] [3,5,7] [4,6,8]'],
    ['stacks, a lap at a time', 'over=&key loop=1m/3 [0,2,4] [3,5,7] [4,6,8]'],
    ['stacks with a rest between', 'over=&key step=2n [0,2,4] ~ [3,5,7] ~'],
    ['stacks, two at a stride', 'over=&key stride=2 step=1m [0,2,4] [3,5,7] [4,6,8]'],
    ['stacks led', 'over=&key lead step=1m [0,2,4] [3,5,7]'],
    ['chords by name', 'step=1m &one &four', undefined, named],
    ['under a figure', 'over=&key step=1m [0,2,4] [3,5,7]', 'up(2)'],
    ['stepped by a section', 'over=&key step=&on/2 [0,2,4] [3,5,7] [4,6,8]', undefined, sections],
    ['single notes, turning', 'step=1m 0 2 4 5 7 9 11'],
  ];
  it.each(cases)('%s', (_, table, reader, more) => {
    const [bare, held] = ['', 'hold '].map((word) => piece(word, table, reader, more));
    const want = notes(played(bare!, 0, 16));
    expect(notes(played(held!, 0, 16))).toEqual(want);
    // (the reader alone repeats its bar: the table moves it)
    expect(chords(played(held!, 0, 16))[1]).not.toEqual(chords(played(held!, 0, 16))[0]);
    const [a, b] = [bare!, held!].map((text) => pieceTime(compileSource(text)).cycle);
    expect(b).toEqual(a);
  });
});
