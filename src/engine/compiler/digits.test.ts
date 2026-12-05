// A digit by name (decision 111, #51): `&bar.beat`, the beat of the bar, 0 on the downbeat.
import { describe, expect, it } from 'vitest';
import { compileSource } from '../compile';
import { codeShifts } from '../program';
import { eventsBetween, plan } from '../realize';
import { valuesAt } from '../values';
import { digitCell } from './digits';

const at = (src: string, times: number[], digit = digitCell('bar', 'beat')) => {
  const r = compileSource(src);
  expect(r.diagnostics.filter((d) => d.severity === 'error').map((d) => d.message)).toEqual([]);
  const sh = codeShifts(r);
  return times.map((t) => valuesAt(r, sh, digit, t)[0]);
};
// (a beat at 60 bpm in quarters is a second; the counting cell is read in the middle of each beat)
const piece = (sig: string, read = '&bar.beat') => `&bar meter("${sig}") step=60bpm\n&tune over=scale(major) step=4n 0\n&lead s=saw loop=C4\n&mix [(&tune + ${read}) * &lead]`;

describe('&bar.beat', () => {
  it('counts the beats of 4/4 from 0, and comes round with the bar', () => {
    expect(at(piece('4/4'), [0.5, 1.5, 2.5, 3.5, 4.5, 5.5])).toEqual([0, 1, 2, 3, 0, 1]);
  });
  it('counts the beats of an uneven meter, each as long as it is: 7/8 as 3+2+2', () => {
    // (60 bpm counts the mean beat: a bar of 3 s, its beats 9/7, 6/7 and 6/7 s)
    expect(at(piece('7/8'), [0.1, 1.2, 1.4, 2.1, 2.2, 2.9, 3.1, 4.2])).toEqual([0, 0, 1, 1, 2, 2, 0, 0]);
  });
  it('plays: the tune moved up a semitone a beat, and starts no notes of its own', () => {
    const r = compileSource(piece('4/4'));
    expect(r.diagnostics).toEqual([]);
    const ev = eventsBetween(plan(r, codeShifts(r), r.off), 0, 8, true) as { at: number; freq: number }[];
    const semis = ev.map((e) => Math.round(12 * Math.log2(e.freq / 261.63)) + 0);
    expect(ev.map((e) => e.at)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(semis).toEqual([0, 1, 2, 3, 0, 1, 2, 3]);
  });
  it('is one cell however many places read it', () => {
    const src = piece('4/4') + '\n&bass over=scale(major) step=2n 0\n&low s=sine loop=C2\n&mix2 [(&bass + &bar.beat) * &low]';
    const r = compileSource(src);
    expect(r.diagnostics).toEqual([]);
    expect([...r.cells.keys()].filter((name) => name === digitCell('bar', 'beat'))).toHaveLength(1);
  });
});

describe('&bar.pulse', () => {
  it("counts the pulses of each beat, the next digit down: 6/8's 0 1 2 0 1 2", () => {
    // (60 bpm counts dotted quarters: a pulse is a third of a second)
    expect(at(piece('6/8', '&bar.pulse'), [0.1, 0.4, 0.8, 1.1, 1.4, 1.8, 2.1], digitCell('bar', 'pulse'))).toEqual([0, 1, 2, 0, 1, 2, 0]);
  });
  it('in 7/8 as 3+2+2, 0 1 2 0 1 0 1; in 4/4, where a beat is a pulse, always 0', () => {
    const seventh = 3 / 7;
    expect(
      at(
        piece('7/8', '&bar.pulse'),
        Array.from({ length: 8 }, (_, i) => (i + 0.5) * seventh),
        digitCell('bar', 'pulse'),
      ),
    ).toEqual([0, 1, 2, 0, 1, 0, 1, 0]);
    expect(at(piece('4/4', '&bar.pulse'), [0.5, 1.5, 2.5, 3.5], digitCell('bar', 'pulse'))).toEqual([0, 0, 0, 0]);
  });
});

describe('&line.step', () => {
  it("numbers a line's entries on its clock, each as long as it is: a subsequence one entry, a repeat n", () => {
    const src = piece('4/4', '&m.step') + '\n&m step=4n 0 [2 3] 4!2 5@2';
    expect(at(src, [0.5, 1.25, 1.75, 2.5, 3.5, 4.5, 5.5, 6.5], digitCell('m', 'step'))).toEqual([0, 1, 1, 2, 3, 4, 4, 0]);
  });
  it('on a cell with no clock, or no list of steps, says so', () => {
    const messages = (src: string) => compileSource(src).diagnostics.map((d) => d.message);
    expect(messages(piece('4/4', '&t.step') + '\n&t 0 1 2')).toContainEqual(expect.stringMatching(/&t has no clock/));
  });
});

describe('&bar.bar and &line.lap: the digits that grow (decision 113)', () => {
  // (a held cell on a helix of 1: what it is read as is heard, so the tests listen; a bar of 4/4 at 60 bpm is 4 s)
  const heard = (src: string, until: number) => {
    const r = compileSource(src);
    expect(r.diagnostics.filter((d) => d.severity === 'error').map((d) => d.message)).toEqual([]);
    return (eventsBetween(plan(r, codeShifts(r), r.off), 0, until, true) as { freq: number }[]).map((e) => Math.round(12 * Math.log2(e.freq / 261.63)) + 0);
  };
  it('&bar.bar counts the bars from 0, and never comes round', () => {
    expect(heard(piece('4/4', '&bar.bar').replace('step=4n 0', 'step=1m 0'), 20 - 1e-6)).toEqual([0, 1, 2, 3, 4]);
  });
  it("&line.lap counts the times a line comes round, on the line's own clock", () => {
    const src = piece('4/4', '&m.lap').replace('step=4n 0', 'step=2n 0') + '\n&m step=4n 0 1 2';
    // (&m comes round every three beats: the halves at 0, 2, 4, 6, 8 s read laps 0, 0, 1, 2, 2)
    expect(heard(src, 10 - 1e-6)).toEqual([0, 0, 1, 2, 2]);
  });
  it('on a cell that is no meter, or has no clock, says so', () => {
    const messages = (src: string) => compileSource(src).diagnostics.map((d) => d.message);
    expect(messages(piece('4/4', '&t.bar') + '\n&t step=4n 0')).toContainEqual(expect.stringMatching(/\.bar is a meter's digit, and &t is no meter/));
    expect(messages(piece('4/4', '&t.lap') + '\n&t 0 1 2')).toContainEqual(expect.stringMatching(/&t has no clock/));
  });
});

describe('a digit that cannot be read', () => {
  const messages = (src: string) => compileSource(src).diagnostics.map((d) => d.message);
  it('on a cell that is no meter says so', () => {
    expect(messages('&bar step=1\n&tune step=&bar 0\n&lead s=saw loop=C4\n&mix [(&tune + &bar.beat) * &lead]')).toContainEqual(expect.stringMatching(/&bar is no meter/));
  });
  it('by a name that is no digit yet says what there is', () => {
    expect(messages(piece('4/4', '&bar.bogus'))).toContainEqual(expect.stringMatching(/no digit is called bogus; so far a meter has \.bar, \.beat and \.pulse/));
  });
  it('as a line head is an error: a line names a cell', () => {
    expect(messages('&bar.beat step=1 0')).toContainEqual(expect.stringMatching(/is a digit of &bar, read where it is used/));
  });
});
