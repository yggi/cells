// Every word on a line may be written word=n (decision 143, point 6; gaps= first, #1222): word=1 is the word, word=0 the
// line without it, and free(…) makes it a performer's choice, read as the piece is built.
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { eventsBetween, plan } from './realize';
import { codeShifts } from './program';
import { controlsOf } from './addresses';
import { WORD_CHOICES } from './parser/cell';

const lines = (...xs: string[]) => xs.join('\n');
const errors = (text: string) =>
  compileSource(text)
    .diagnostics.filter((d) => d.severity === 'error')
    .map((d) => d.message);
const played = (text: string) => {
  const r = compileSource(text);
  expect(errors(text)).toEqual([]);
  // (off is a host's to silence, by what reads through it: the line says it, `off`)
  return [
    `off: ${r.cells.get('t')?.off}`,
    ...eventsBetween(plan(r, codeShifts(r)), 0, 6).map((e) => `${e.at.toFixed(4)}+${e.dur.toFixed(4)}:${Math.round(e.freq)}:${JSON.stringify(e.params ?? {})}`),
  ];
};

/** A piece where each word changes what plays, `W` where the word stands on the line it is on. */
const PIECES: Readonly<Record<keyof typeof WORD_CHOICES, string>> = {
  off: lines('&t W step=4 0 2 4 5', '&u step=2 7 9', '&v s=saw loop=C4', '&out map=sample [&t * &v, &u * &v]'),
  ramp: lines('&cut W step=1 0 1', '&t step=8 0 2 4 5 7 5 4 2', '&v s=saw loop=C4 lpf=200..2000 * &cut', '&out map=sample [&t * &v]'),
  hold: lines('&vib W loop=5 0 .5 0 -.5', '&t step=2 0 4', '&v s=saw loop=C4', '&out map=sample [(&t + &vib) * &v]'),
  mirror: lines('&t W step=8 0 2 4 7', '&v s=saw loop=C4', '&out map=sample [&t * &v]'),
  gaps: lines(
    '&bar meter("4/4") step=100bpm',
    '&key 0 2 4 5 7 9 11',
    '&in over=&key step=2n [0,2,4] ~',
    '&t over=&in W step=16n up(2)',
    '&v s=saw loop=C4',
    '&out map=sample [&t * &v]',
  ),
  edge: lines('&cut ramp W step=1 0 1', '&t step=8 0 2 4 5 7 5 4 2', '&v s=saw loop=C4 lpf=200..2000 * &cut', '&out map=sample [&t * &v]'),
  tie: lines('&t W step=8 0 0 2 2 4 4 2 0', '&v s=saw loop=C4', '&out map=sample [&t * &v]'),
  lead: lines('&t W step=4 0 7 0 7', '&v s=saw loop=C4', '&out map=sample [&t * &v]'),
  each: lines('&key 0 2 4 5 7 9 11', '&in step=2 [0,4] [2,5]', '&t over=&key on=&in W step=&in [0,2,4]', '&v s=saw loop=C4', '&out map=sample [&t * &v]'),
};

describe.each(Object.keys(WORD_CHOICES) as (keyof typeof WORD_CHOICES)[])('%s=n', (word) => {
  const text = PIECES[word];
  it('word=1 plays as the word, word=0 as the line without it, and the two differ', () => {
    const on = played(text.replace('W', word));
    const off = played(text.replace('W ', ''));
    expect(played(text.replace('W', `${word}=1`))).toEqual(on);
    expect(played(text.replace('W', `${word}=0`))).toEqual(off);
    expect(on).not.toEqual(off);
  });
  it('free(…) is a choice between the two, named as WORD_CHOICES names them', () => {
    const [no] = WORD_CHOICES[word];
    const t = text.replace('W', `${word}=free(1, 0..1, "${no} ${word}")`);
    expect(played(t)).toEqual(played(text.replace('W', word)));
    expect(controlsOf(compileSource(t), t).find((c) => c.scale === 'choice')?.choices).toEqual([no, word]);
  });
  it('given twice is an error, either spelling', () => {
    expect(errors(text.replace('W', `${word} ${word}=1`)).join(' ')).toMatch(new RegExp(`${word} is given twice`));
  });
  it('a number other than 0 or 1 is an error', () => {
    expect(errors(text.replace('W', `${word}=2`)).join(' ')).toMatch(new RegExp(`${word}=2`));
  });
});
