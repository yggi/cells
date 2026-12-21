// Reading a harmony (decision 120, #1066): figures over the chord in force, counted from where it was struck, and gaps.
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { pieceMidi } from './midiexport';
import { readMidi, writeMidi } from './midifile';
import { codeShifts } from './program';
import { controlsOf } from './addresses';
import { eventsBetween, plan, struckAnew } from './realize';

/** A text's first notes as MIDI out sends them: [key, tick] at 480 a quarter; its diagnostics where it has any. */
function notes(text: string, count: number): number[][] | string {
  const r = compileSource(text);
  const said = r.diagnostics.filter((d) => d.severity !== 'info');
  if (said.length) return said.map((d) => d.message).join('; ');
  const f = readMidi(writeMidi(pieceMidi(r, codeShifts(r), r.off, 'x', { seconds: 4 }).smf));
  return f.tracks
    .flatMap((t) => t.notes)
    .sort((a, b) => a.tick - b.tick)
    .slice(0, count)
    .map((n) => [n.key, n.tick]);
}
const keys = (x: number[][] | string) => (typeof x === 'string' ? x : x.map((n) => n[0]));
const line = (harmony: string, reader: string, laps = 2) =>
  `&bar meter("4/4") step=120bpm laps=${laps}\n&in step=4n ${harmony}\n&v s=saw loop=C4\n&arp over=&in ${reader}\n&out map=sample [&arp * &v]`;
// a triad for two beats, then a four-note chord: a figure starts again on the new chord, mid-bar
const TWO = '[0,4,7]@2 [5,9,12,16]@6';

describe('figures over the chord in force (decision 120)', () => {
  it('up(2): two laps of however many tones, starting again on a new chord', () => {
    expect(notes(line(TWO, 'step=16n up(2)'), 14)).toEqual([
      [60, 0],
      [64, 120],
      [67, 240],
      [72, 360],
      [76, 480],
      [79, 600],
      [60, 720],
      [64, 840],
      [65, 960],
      [69, 1080],
      [72, 1200],
      [76, 1320],
      [77, 1440],
      [81, 1560],
    ]);
  });

  it('low to high whatever the written order; played(n) as written', () => {
    const one = (reader: string) =>
      keys(notes(`&bar meter("4/4") step=120bpm laps=1\n&in step=1m [7,0,4]\n&v s=saw loop=C4\n&arp over=&in ${reader}\n&out map=sample [&arp * &v]`, 4));
    expect(one('step=16n up(1)')).toEqual([60, 64, 67, 60]);
    expect(one('step=16n played(1)')).toEqual([67, 60, 64, 67]);
  });

  it('down(n), and updown(n) without repeating its ends', () => {
    expect(keys(notes(line(TWO, 'step=16n down(1)'), 4))).toEqual([67, 64, 60, 67]);
    expect(keys(notes(line(TWO, 'step=16n updown(1)'), 6))).toEqual([60, 64, 67, 64, 60, 64]);
  });

  it('pick(n): drawn from the seed, the same every time, within its laps', () => {
    const a = keys(notes(line(TWO, 'step=16n seed=7 pick(2)'), 8));
    expect(a).toEqual(keys(notes(line(TWO, 'step=16n seed=7 pick(2)'), 8)));
    expect(a).not.toEqual(keys(notes(line(TWO, 'step=16n seed=8 pick(2)'), 8)));
    expect(Array.isArray(a) && a.every((k) => [60, 64, 67, 72, 76, 79].includes(k))).toBe(true);
  });

  it('over the seed’s progression, as an arpeggiator up two octaves in sixteenths plays it: each chord from its root', () => {
    const text = line('[-3,0,4]@4 [-7,-3,0]@4 [-5,0,4]@4 [-5,-1,2]@4', 'step=16n up(2)', 4);
    const r = notes(text, 64);
    expect(Array.isArray(r) && r.filter((n) => n[1]! % 1920 === 0).map((n) => n[0])).toEqual([57, 53]); // (4 s: two bars, Am then F)
    expect(keys(notes(text, 6))).toEqual([57, 60, 64, 69, 72, 76]);
  });

  it('needs over=, and n from 1 to 8', () => {
    expect(notes('&v s=saw loop=C4\n&arp step=16n up(2)\n&out map=sample [&arp * &v]', 1)).toMatch(/up\(2\) plays over the chord in force: it needs over=/);
    expect(notes(line(TWO, 'step=16n up(9)'), 1)).toMatch(/1 to 8/);
  });
});

describe('gaps (decision 120)', () => {
  const REST = '[0,4,7]@2 ~@2';
  it('rests where the harmony rests; without it the chord before stays in force (#1052)', () => {
    expect(notes(line(REST, 'gaps step=4n up(1)', 1), 8)).toEqual([
      [60, 0],
      [64, 480],
    ]);
    expect(keys(notes(line(REST, 'step=4n up(1)', 1), 8))).toEqual([60, 64, 67, 60]);
  });

  it('on any reader, a written one too', () => {
    expect(keys(notes(line(REST, 'gaps step=4n 0 1 2 0', 1), 8))).toEqual([60, 64]);
  });

  it('needs over=', () => {
    expect(notes('&v s=saw loop=C4\n&arp gaps step=4n 0\n&out map=sample [&arp * &v]', 1)).toMatch(/gaps rests where the harmony it reads rests/);
  });
});

describe('a chord held for hours (#1071)', () => {
  // (one stack, struck once and never again: a drone, an arpeggio over it, 1,024 bars of sixteenths and more)
  const DRONE = '&bar meter("4/4") step=120bpm\n&in [0,4,7]\n&v s=saw loop=C4\n&arp over=&in step=16n up(1)\n&out map=sample [&arp * &v]';
  const keysAt = (bar: number, count: number) => {
    const r = compileSource(DRONE);
    // (a bar is 2 s at 120 a minute; a sixteenth an eighth of a second)
    return eventsBetween(plan(r, codeShifts(r), r.off), bar * 2, bar * 2 + count / 8)
      .map((e) => Math.round(69 + 12 * Math.log2(e.freq / 440)))
      .slice(0, count);
  };

  it('keeps its order past 4,096 steps: at bar 1,024, its 16,384th step, it reads the tone 16,384 mod 3 steps up', () => {
    expect(keysAt(0, 6)).toEqual([60, 64, 67, 60, 64, 67]);
    // (16,384 mod 3 is 1: the third, then round; the old walk stopped at 4,096 and gave one tone at every step)
    expect(keysAt(1024, 6)).toEqual([64, 67, 60, 64, 67, 60]);
    // (and at bar 4,096, two hours and more in: 65,536 mod 3 is 1 again)
    expect(keysAt(4096, 6)).toEqual([64, 67, 60, 64, 67, 60]);
  });
});

describe('a figure chosen by a control (#1219)', () => {
  const FIGURES = ['up', 'down', 'updown', 'played', 'pick'] as const;

  it('figure(kind, n) plays as the figure written by its name, chosen by its word or its number', () => {
    for (const [i, kind] of FIGURES.entries()) {
      const written = notes(line(TWO, `step=16n seed=7 ${kind}(2)`), 14);
      expect(notes(line(TWO, `step=16n seed=7 figure(${kind}, 2)`), 14), kind).toEqual(written);
      expect(notes(line(TWO, `step=16n seed=7 figure(${i}, 2)`), 14), kind).toEqual(written);
      expect(notes(line(TWO, `step=16n seed=7 figure(free(${i}, 0..4, "up down updown played pick"), free(2, 1..4))`), 14), kind).toEqual(written);
    }
    // (laps left out: one)
    expect(notes(line(TWO, 'step=16n figure(down)'), 6)).toEqual(notes(line(TWO, 'step=16n down(1)'), 6));
  });

  it('its choice is a control by the figures’ names, its laps another', () => {
    const text = line(TWO, 'step=16n figure(free(2, 0..4, "up down updown played pick"), free(2, 1..4))');
    const controls = controlsOf(compileSource(text), text);
    expect(controls.map((c) => [c.address, c.scale, c.choices ?? null])).toEqual([
      ['arp/choice', 'choice', ['up', 'down', 'updown', 'played', 'pick']],
      ['arp/param:laps', 'linear', null],
    ]);
  });

  it('refuses a kind it doesn’t know, a number past the figures, names out of their order, and laps past 8', () => {
    expect(notes(line(TWO, 'step=16n figure(sideways, 2)'), 1)).toMatch(/a figure is up, down, updown, played, pick/);
    expect(notes(line(TWO, 'step=16n figure(5, 2)'), 1)).toMatch(/a figure's number is 0 to 4/);
    expect(notes(line(TWO, 'step=16n figure(free(0, 0..1, "down up"), 2)'), 1)).toMatch(/in order — "up down"/);
    // (a run of them is fine)
    expect(notes(line(TWO, 'step=16n figure(free(1, 1..2, "down updown"), 2)'), 1)).toEqual([[79, 0]]);
    expect(notes(line(TWO, 'step=16n figure(up, 9)'), 1)).toMatch(/1 to 8/);
    expect(notes('&bar meter("4/4") step=120bpm\n&v s=saw loop=C4\n&arp step=16n figure(up, 2)\n&out map=sample [&arp * &v]', 1)).toMatch(/needs over=/);
  });
});

describe('latch as a control, and a harmony struck anew (#1222)', () => {
  const REST = '[0,4,7]@2 ~@2';
  it('gaps=1 is gaps, gaps=0 latched, and a choice between them is a control', () => {
    expect(notes(line(REST, 'gaps=1 step=4n up(1)', 1), 8)).toEqual(notes(line(REST, 'gaps step=4n up(1)', 1), 8));
    expect(notes(line(REST, 'gaps=0 step=4n up(1)', 1), 8)).toEqual(notes(line(REST, 'step=4n up(1)', 1), 8));
    expect(notes(line(REST, 'gaps=free(0, 0..1, "latch gaps") step=4n up(1)', 1), 8)).toEqual(notes(line(REST, 'step=4n up(1)', 1), 8));
    const text = line(REST, 'gaps=free(1, 0..1, "latch gaps") step=4n up(1)', 1);
    expect(controlsOf(compileSource(text), text).map((c) => [c.address, c.scale, c.choices])).toEqual([['arp/choice', 'choice', ['latch', 'gaps']]]);
    expect(notes(line(REST, 'gaps=2 step=4n up(1)', 1), 1)).toMatch(/1 rests where the harmony rests, 0 latch/);
    expect(notes(line(REST, 'gaps gaps=1 step=4n up(1)', 1), 1)).toMatch(/gaps is given twice/);
  });

  it('a plan with a harmony struck anew counts a figure from there: a host that plans its windows itself', () => {
    // (a stack in force since the start, as the keys held are written: struck anew at 0.6 s, the figure starts on the next sixteenth)
    const r = compileSource('&bar meter("4/4") step=120bpm\n&in [0,4,7]\n&v s=saw loop=C4\n&arp over=&in step=16n up(1)\n&out map=sample [&arp * &v]');
    const at = (p: ReturnType<typeof plan>) => eventsBetween(p, 0.6, 1, true).map((e) => `${+e.at.toFixed(3)}:${Math.round(69 + 12 * Math.log2(e.freq / 440))}`);
    const p = plan(r, codeShifts(r), r.off);
    expect(at(p)).toEqual(['0.625:67', '0.75:60', '0.875:64']);
    expect(at(struckAnew(p, ['in'], 0.6))).toEqual(['0.625:60', '0.75:64', '0.875:67']);
  });
});

describe('a chord on the key held: on= (#1221)', () => {
  /** The stacks a text sends, each `keys@tick`, the keys low to high. */
  const stacks = (text: string): string[] | string => {
    const r = compileSource(text);
    const said = r.diagnostics.filter((d) => d.severity === 'error');
    if (said.length) return said.map((d) => d.message).join('; ');
    const at = new Map<number, number[]>();
    for (const n of readMidi(writeMidi(pieceMidi(r, codeShifts(r), r.off, 'x', { seconds: 4 }).smf)).tracks.flatMap((t) => t.notes))
      at.set(n.tick, [...(at.get(n.tick) ?? []), n.key]);
    return [...at].sort((a, b) => a[0] - b[0]).map(([t, ks]) => `${ks.sort((a, b) => a - b).join(',')}@${t}`);
  };
  const chords = (held: string, key = 'scale(major, C)', shape = '[0,2,4,6]') =>
    `&bar meter("4/4") step=120bpm\n&in step=2n ${held}\n&key ${key}\n&chord over=&key on=&in step=&in ${shape}\n&lead loop=C4\n&keys map=midi [&chord * &lead]`;

  it('builds the chord of the key on each note held: a seventh on D is D minor, on F F major, on G3 the dominant below', () => {
    expect(stacks(chords('[2] [5] [-5] [11]'))).toEqual(['62,65,69,72@0', '65,69,72,76@960', '55,59,62,65@1920', '71,74,77,81@2880']);
  });

  it('counts from the lowest note held, the nearer degree below on a tie, and rests where none is held', () => {
    // (a stack's lowest note; C# between C and D: C)
    expect(stacks(chords('[7,2] [1] ~ [0]', 'scale(major, C)', '[0,2,4]'))).toEqual(['62,65,69@0', '60,64,67@960', '60,64,67@2880']);
  });

  it('in another key and mode, by a control', () => {
    // (A minor, aeolian on A: on D its iv, on A4 its i)
    expect(stacks(chords('[2] [9]', 'scale(even(7, 12, free(2, 0..6)), free(A))', '[0,2,4]'))).toEqual(['62,65,69@0', '69,72,76@960', '62,65,69@1920', '69,72,76@2880']);
  });

  it('needs over=, and a whole line', () => {
    expect(stacks('&in [0]\n&chord on=&in [0,2,4]\n&lead loop=C4\n&keys map=midi [&chord * &lead]')).toMatch(/it needs over=/);
    expect(stacks(chords('[2]').replace('on=&in', 'on=&in[0]'))).toMatch(/on= reads a whole line/);
    expect(stacks(chords('[2]').replace('on=&in', 'on=&nothing'))).toMatch(/nothing/);
  });
  // (#1272: the shape read by reference, or a voicing of one, counts from the note held as the shape written there does)
  const amFCG = '[-3,0,4] [-7,-3,0] [-5,0,4] [-5,-1,2]';
  const byReference = (braid: string, words = '') => chords(amFCG, 'scale(ionian, C)', `${words} ${braid}`).replace('&chord ', '&shape free([0,2,4,6])\n&chord ');

  it('counts from the note held through a reference to the shape, or a voicing of one (#1272)', () => {
    const written = stacks(chords(amFCG, 'scale(ionian, C)'));
    expect(written).toEqual(['57,60,64,67@0', '53,57,60,64@960', '55,59,62,65@1920', '55,59,62,65@2880']);
    expect(stacks(byReference('&shape'))).toEqual(written);
    expect(stacks(byReference('invert(&shape, 0)'))).toEqual(written);
    // (turned once: A minor's first inversion, C E G A, as processors.md's voicing block plays it over the A held)
    expect(stacks(byReference('invert(&shape, 1)'))[0]).toBe('60,64,67,69@0');
  });

  it('builds each chord and leads them through a reference as written on the line (#1272)', () => {
    expect(stacks(byReference('&shape', 'each lead'))).toEqual(stacks(chords(amFCG, 'scale(ionian, C)', 'each lead [0,2,4,6]')));
    expect(stacks(byReference('&shape', 'each'))).not.toEqual(stacks(byReference('&shape')));
  });

  it('keeps the on= of a cell it reads that writes its own (#1272)', () => {
    const own = byReference('&shape').replace('&shape free([0,2,4,6])', '&low step=2n [0]\n&shape over=&key on=&low free([0,2,4,6])');
    expect(stacks(own)[0]).toBe('60,64,67,71@0');
  });
});
