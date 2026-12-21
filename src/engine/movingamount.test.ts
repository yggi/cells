// A moving amount read at the step (decision 143, point 3; #26's "Operators" line): a ratchet's count (`x*&r`), a step's
// chance (`x?&p`) and a line's (`chance=&p`) read from a stepped cell where the step begins. Law A1: an amount plays as
// the literal it reads there, so a line of amounts plays as the line with each step's number written in. A rest in the
// cell sets nothing there: the step plays as if the amount weren't written.
// law L31
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { eventsBetween, plan } from './realize';
import { codeShifts } from './program';

const lines = (...xs: string[]) => xs.join('\n');
const piece = (...defs: string[]) => lines('&bar meter("4/4") step=100bpm', '&v s=saw loop=C4', ...defs, '&out map=sample [&t * &v]');
const errors = (text: string) =>
  compileSource(text)
    .diagnostics.filter((d) => d.severity === 'error')
    .map((d) => d.message);
/** What a text plays over `seconds`, each note's start, length and pitch. */
const notes = (text: string, seconds = 8) => {
  const r = compileSource(text);
  expect(r.diagnostics.filter((d) => d.severity === 'error').map((d) => d.message)).toEqual([]);
  return eventsBetween(plan(r, codeShifts(r)), 0, seconds).map((e) => `${e.at.toFixed(4)}+${e.dur.toFixed(4)}:${Math.round(e.freq)}`);
};

describe('x*&r reads the ratchet’s count at the step (A1: as the literal it reads)', () => {
  it('a count per step plays as each step’s count written', () => {
    expect(notes(piece('&r step=4 2 1 3 1', '&t step=4 0*&r 1*&r 2*&r 3*&r'))).toEqual(notes(piece('&t step=4 0*2 1 2*3 3')));
  });
  it('every count from 1 to 8, on a lane of its own clock', () => {
    for (let n = 1; n <= 8; n++) expect(notes(piece(`&r step=4 ${n} 1`, '&t step=4 0*&r 2'), 4)).toEqual(notes(piece(`&t step=4 0*${n} 2`), 4));
  });
  it('a cell on another clock is read where the step begins, a lap of its own apart', () => {
    // (&r steps half as fast: 3 under the first two steps of &t, 2 under the next two)
    expect(notes(piece('&r step=2 3 2', '&t step=4 0*&r 1*&r 2*&r 3*&r'))).toEqual(notes(piece('&t step=4 0*3 1*3 2*2 3*2')));
  });
  it('a subsequence ratchets whole, its steps in each copy', () => {
    expect(notes(piece('&r step=1 2 3', '&t step=2 [0 4]*&r 7'))).toEqual(notes(piece('&t step=2 <[0 4]*2 [0 4]*3> 7')));
  });
  it('a rest sets nothing there: the step as written, once', () => {
    expect(notes(piece('&r step=4 2 ~ 3 ~', '&t step=4 0*&r 1*&r 2*&r 3*&r'))).toEqual(notes(piece('&t step=4 0*2 1 2*3 3')));
  });
  it('a count is whole and at least 1, as x*n takes: 2.4 reads 2, 0 reads 1', () => {
    expect(notes(piece('&r step=4 2.4 0 5.6 1', '&t step=4 0*&r 1*&r 2*&r 3*&r'))).toEqual(notes(piece('&t step=4 0*2 1 2*6 3')));
  });
  it('a ratchet’s copies are thrown as the literal’s are, each at its own step', () => {
    expect(notes(piece('&r step=4 3 1 4 2', '&t seed=4 step=4 0*&r?.5 1*&r?.5 2*&r?.5 3*&r?.5'), 16)).toEqual(notes(piece('&t seed=4 step=4 0*3?.5 1?.5 2*4?.5 3*2?.5'), 16));
  });
  it('a constant cell is the literal, filled as the piece is built (decision 105)', () => {
    expect(notes(piece('&r 3', '&t step=4 0*&r 2'))).toEqual(notes(piece('&t step=4 0*3 2')));
  });
});

describe('x?&p and chance=&p read the chance at the step (A1)', () => {
  it('x?&p plays as each step’s chance written, over sixteen laps', () => {
    expect(notes(piece('&p step=4 .3 .9 0 1', '&t seed=7 step=4 0?&p 1?&p 2?&p 3?&p'), 40)).toEqual(notes(piece('&t seed=7 step=4 0?.3 1?.9 2?0 3?1'), 40));
  });
  it('chance=&p gives a bare x? its chance at each step', () => {
    expect(notes(piece('&p step=4 .3 .9 0 1', '&t seed=7 chance=&p step=4 0? 1? 2? 3?'), 40)).toEqual(notes(piece('&t seed=7 step=4 0?.3 1?.9 2?0 3?1'), 40));
  });
  it('a rest sets nothing there: x?&p is x?, chance=&p is no chance= (½)', () => {
    expect(notes(piece('&p step=4 .3 ~ 0 ~', '&t seed=7 chance=.8 step=4 0?&p 1?&p 2?&p 3?&p'), 40)).toEqual(notes(piece('&t seed=7 chance=.8 step=4 0?.3 1? 2?0 3?'), 40));
    expect(notes(piece('&p step=4 .3 ~ 0 ~', '&t seed=7 chance=&p step=4 0? 1? 2? 3?'), 40)).toEqual(notes(piece('&t seed=7 step=4 0?.3 1?.5 2?0 3?.5'), 40));
  });
  it('a chance is from 0 to 1: past either end, the end', () => {
    expect(notes(piece('&p step=2 -1 3', '&t seed=7 step=2 0?&p 1?&p'), 20)).toEqual(notes(piece('&t seed=7 step=2 0?0 1?1'), 20));
  });
  it('a chance drawn without a seed is reproducible, keyed on what the cells play (#481)', () => {
    const a = notes(piece('&p step=4 .5 .5 .5 .5', '&t step=4 0?&p 1?&p 2?&p 3?&p'), 40);
    expect(a.length).toBeGreaterThan(0);
    expect(notes(piece('&p step=4 .5 .5 .5 .5', '&t step=4 0?&p 1?&p 2?&p 3?&p'), 40)).toEqual(a);
  });
});

describe('what stays read as the piece is built', () => {
  it('x!&r, x@&r and x/&r shape the braid: a stepped cell there is still an error', () => {
    for (const op of ['!', '@', '/']) expect(errors(piece('&r step=4 2 1', `&t step=4 0${op}&r 2`)).join(' ')).toMatch(/stepped one is not yet a form/);
  });
  it('a ratchet over steps that alternate or choose is not yet a form: their laps would be the copies’', () => {
    expect(errors(piece('&r step=2 2 3', '&t step=2 <0 4>*&r 7')).join(' ')).toMatch(/moving ratchet/);
    expect(errors(piece('&r step=2 2 3', '&t step=2 [0 2|4]*&r 7')).join(' ')).toMatch(/moving ratchet/);
  });
});

describe('the core keeps a moving amount (decision 069)', () => {
  it('a piece of lanes reading a ratchet and a chance cores to a text that sounds the same', async () => {
    const { toCore } = await import('./core');
    const { soundsIdentical } = await import('./sameness');
    const { LIBRARY, resolveSeed } = await import('../repository/library');
    const O = { resolve: resolveSeed, library: LIBRARY };
    const text = piece('&r step=8 1 1 2 1 3 1 2 4', '&p step=8 0 .5 .2 0 .8 0 .4 1', '&t step=8 chance=&p 0*&r? 2*&r? 4*&r? 7*&r? 0? [2 4]*&r? 7? 9*&r?');
    const core = toCore(text, O).source;
    expect(errors(core)).toEqual([]);
    expect(soundsIdentical(text, core, 8, O)).toBe(true);
  });
});
