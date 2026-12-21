// The Scale lock (#1246): `snap=` on a mix over a table, what it plays moved onto the table's degrees.
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { codeShifts } from './program';
import { pieceMidi } from './midiexport';
import { readMidi, writeMidi } from './midifile';
import { eventsBetween, plan } from './realize';

/** The notes a text sends, `key@tick`, a stack's keys low to high; or its errors. */
const sent = (text: string, seconds = 4): string[] | string => {
  const r = compileSource(text);
  const said = r.diagnostics.filter((d) => d.severity === 'error');
  if (said.length) return said.map((d) => d.message).join('; ');
  const at = new Map<number, number[]>();
  for (const n of readMidi(writeMidi(pieceMidi(r, codeShifts(r), r.off, 'x', { seconds }).smf)).tracks.flatMap((t) => t.notes)) at.set(n.tick, [...(at.get(n.tick) ?? []), n.key]);
  return [...at].sort((a, b) => a[0] - b[0]).map(([t, ks]) => `${ks.sort((a, b) => a - b).join(',')}@${t}`);
};
/** Notes held, a half note each, through a lock over `key`. */
const locked = (held: string, snap: string | number, key = 'scale(major, C)', out = '[&locked]', inside = '&in * &lead') =>
  `&bar meter("4/4") step=120bpm\n&in step=2n ${held}\n&key ${key}\n&lead loop=C4\n&locked over=&key snap=${snap} [${inside}]\n&keys map=midi ${out}`;
/** The keys a lock plays for each of `notes` (semitones from C4), one at a time. */
const keysOf = (notes: readonly number[], snap: number, key = 'scale(major, C)') =>
  notes.map((n) => {
    const s = sent(locked(`[${n}]`, snap, key), 1);
    return typeof s === 'string' ? s : Number(s[0]!.split('@')[0]);
  });

const NAMES = ['nearest', 'down', 'up', 'off'];
/** A scale's pitch classes, and what each choice makes of a pitch over them, worked out here by distance alone. */
const expected = (pcs: readonly number[], x: number, snap: number): number => {
  const degrees = [-2, -1, 0, 1, 2].flatMap((o) => pcs.map((p) => p + 12 * o));
  const below = Math.max(...degrees.filter((d) => d <= x));
  const above = Math.min(...degrees.filter((d) => d >= x));
  return 60 + [x - below <= above - x ? below : above, below, above, x][snap]!;
};

describe('a scale lock: snap= (#1246)', () => {
  it('moves C# over C major to C (nearest, a tie down), C (down), D (up), or leaves it (off)', () => {
    expect([0, 1, 2, 3].map((n) => keysOf([1], n))).toEqual([[60], [60], [62], [61]]);
  });

  // (every note of two octaves, by every choice, over a key of seven and a key of five, against distance alone)
  it.each([
    ['C major', 'scale(major, C)', [0, 2, 4, 5, 7, 9, 11]],
    ['D minor pentatonic', 'scale(minorpentatonic, D)', [2, 5, 7, 9, 0]],
  ] as const)('over %s, every note of two octaves by each choice', (_name, key, pcs) => {
    const notes = Array.from({ length: 25 }, (_, i) => i - 12);
    for (const snap of [0, 1, 2, 3]) expect(keysOf(notes, snap, key), NAMES[snap]).toEqual(notes.map((x) => expected(pcs, x, snap)));
  });

  it('keeps each note’s start and length, and every note of a chord held', () => {
    const r = (snap: number) => {
      const c = compileSource(locked('[0,1,6] ~ [3]@2', snap));
      const p = plan(c, codeShifts(c), c.off);
      return eventsBetween(p, 0, 4).map((e) => [e.at, e.dur, Math.round(12 * Math.log2(e.freq / 261.6255653))]);
    };
    expect(r(3).map(([at, dur]) => [at, dur])).toEqual(r(0).map(([at, dur]) => [at, dur]));
    expect(r(0).map((x) => x[2])).toEqual([0, 0, 5, 2]);
  });

  it('moves only what is inside it: a pitch added outside the lock is added after it', () => {
    const up = '\n&up hold step=1m 1';
    // (C# up a semitone inside is D, on the scale; C# locked to C, then up a semitone outside, is C#)
    expect(sent(locked('[1]', 0, 'scale(major, C)', '[&locked]', '&in * &up * &lead') + up, 1)).toEqual(['62@0']);
    expect(sent(locked('[1]', 0, 'scale(major, C)', '[&locked * &up]') + up, 1)).toEqual(['61@0']);
    // (a number in a pitch sum inside it is moved with the note: C# + 1 is D, on the scale; C# + 2 is D#, down to D)
    expect(sent(locked('[1]', 1, 'scale(major, C)', '[&locked]', '(&in + 1) * &lead'), 1)).toEqual(['62@0']);
    expect(sent(locked('[1]', 1, 'scale(major, C)', '[&locked]', '(&in + 2) * &lead'), 1)).toEqual(['62@0']);
  });

  it('locks inside locks, the inner one first', () => {
    // (C# down to C over C major, then up onto C minor pentatonic: C stays; F# down to F, then down onto the pentatonic: F)
    const text = (n: number) =>
      `&bar meter("4/4") step=120bpm\n&in step=2n [${n}]\n&major scale(major, C)\n&penta scale(minorpentatonic, C)\n&lead loop=C4\n&inner over=&major snap=1 [&in * &lead]\n&outer over=&penta snap=2 [&inner]\n&keys map=midi [&outer]`;
    expect([1, 6, 4, 11].map((n) => sent(text(n), 1))).toEqual([['60@0'], ['65@0'], ['65@0'], ['72@0']]);
  });

  it('reads the table as it stands: a key that turns moves the lock with it', () => {
    // (the tonic C, then D: F# held stays F# in D major, F in C major, down)
    const text = `&bar meter("4/4") step=120bpm\n&in step=2n [6]\n&tonic step=1m C D\n&key scale(major, &tonic)\n&lead loop=C4\n&locked over=&key snap=1 [&in * &lead]\n&keys map=midi [&locked]`;
    expect(sent(text, 4)).toEqual(['65@0', '65@960', '66@1920', '66@2880']);
  });

  it('plays a score’s notes, each voice moved, through a mix cell the card names', () => {
    const text = `&bar meter("4/4") step=120bpm\n&bass step=1m -11 -6\n&tune step=4n 1 3 6 8\n&bassVoice loop=C4\n&tuneVoice loop=C4\n&inNotes [&bass * &bassVoice, &tune * &tuneVoice]\n&key scale(major, C)\n&locked over=&key snap=2 [&inNotes]\n&keys map=midi &locked`;
    // (up: the bass's C#3 and F#3 to D3 and G3, the tune's C# D# F# G# to D E G A)
    expect(sent(text, 4).slice(0, 5)).toEqual(['50,62@0', '64@480', '67@960', '69@1440', '55,62@1920']);
  });

  it('reads its choice from a stepped cell where each note starts, a rest there switching it off', () => {
    const moving = (mode: string) => locked('[1]', '&mode', 'scale(major, C)') + `\n&mode step=1m ${mode}`;
    // (C# held a half note at a time: nearest, then up; up, then a rest: off)
    expect(sent(moving('0 2'))).toEqual(['60@0', '60@960', '62@1920', '62@2880']);
    expect(sent(moving('2 ~'))).toEqual(['62@0', '62@960', '61@1920', '61@2880']);
    // (a constant cell plays as the literal: L31; a cell that is one number is filled as the piece is built, decision 105)
    expect(sent(moving('1'))).toEqual(sent(locked('[1]', 1)));
    expect(sent(locked('[1]', '&k', 'scale(major, C)') + '\n&k 2')).toEqual(sent(locked('[1]', 2)));
  });

  it('lets a kit’s drums go past, at their own pitches', () => {
    const kit = (out: string) =>
      `&bar meter("4/4") step=120bpm\n&bd s=sine loop=C#2\n&sn s=white loop=F#3\n&kit &bd &sn\n&drums over=&kit step=4n 0 1\n&key scale(major, D)\n&locked over=&key snap=0 [&drums]\n&keys map=midi ${out}`;
    const heard = (out: string) => {
      const c = compileSource(kit(out));
      return eventsBetween(plan(c, codeShifts(c), c.off), 0, 1).map((e) => [e.at, e.voice, +e.freq.toFixed(2)]);
    };
    // (C#2 and F#3 as they are, though a member moved onto D major would be a semitone off)
    expect(heard('[&locked]')).toEqual([
      [0, 'bd', 69.3],
      [0.5, 'sn', 185],
    ]);
    expect(heard('[&locked]')).toEqual(heard('[&drums]'));
    expect(sent(kit('[&locked]'), 1)).toEqual(sent(kit('[&drums]'), 1));
  });

  it('needs over=, a mix, and a choice of the four', () => {
    expect(sent('&in [1]\n&lead loop=C4\n&locked snap=0 [&in * &lead]\n&keys map=midi [&locked]')).toMatch(/it needs over=/);
    expect(sent('&key scale(major, C)\n&locked over=&key snap=0 step=4n 0 1\n&lead loop=C4\n&keys map=midi [&locked * &lead]')).toMatch(/its braid is one mix/);
    expect(sent(locked('[1]', 4))).toMatch(/snap=4: 0 nearest, 1 down, 2 up, 3 off/);
    expect(sent(locked('[1]', '0 snap=1'))).toMatch(/given twice/);
  });
});
