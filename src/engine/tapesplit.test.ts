// A tape in three parts (decision 116, #1058): transport, a medium with its wear, heads that take a voice's processors.
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';

const sound = (head: string) =>
  `&tune step=8 0 4 7 ~\n&v s=saw loop=C4\n&mix [&tune * &v]\n&tape write=&mix length=2 erase=.4 tone=3000\n&near read=&tape at=.375 ${head}\n&out map=sample [&mix, &near * .5]`;
const notes = (tape: string, head: string) =>
  `&tune step=8 0 4 7 ~\n&v s=saw loop=C4\n&tape write=&tune length=2 ${tape}\n&near read=&tape at=.375 ${head}\n&out map=sample [&tune * &v, &near * &v]`;
const said = (text: string) => compileSource(text).diagnostics.map((d) => `${d.severity}: ${d.message}`);

describe('a tape in three parts (decision 116)', () => {
  it('a sound head takes a voice’s processors, on its line as a voice’s, and stays a head', () => {
    const r = compileSource(sound('lpf=900 lpq=2 distort=.3 compressor=-20:4 room=.2'));
    expect(r.ok).toBe(true);
    expect(r.cells.get('near')!.voice).toBe(false);
    expect(r.cells.get('near')!.params).toMatchObject({ lpf: 900, lpq: 2, distort: 0.3, compressor: -20, compressorRatio: 4, room: 0.2 });
    expect(said(sound('lpf=900'))).toEqual([]);
    // (the wear stays the medium's: on the tape, not the head)
    expect(r.tapes[0]!.tone).toBe(3000);
  });

  it('without processors, as before: no processors, nothing said', () => {
    const r = compileSource(sound(''));
    expect(Object.keys(r.cells.get('near')!.params)).toEqual(['play', 'at']);
    expect(said(sound(''))).toEqual([]);
  });

  it('a head’s processor moved by cells is an error, for now', () => {
    expect(said(sound('lpf=200..3000 * &k\n&k ramp .5')).join()).toMatch(/a number for now/);
  });

  it('a tape of notes says what it ignores: a sound tape’s wear, and a sound head’s wander and processors', () => {
    const all = said(notes('tone=1500 drive=.4 hiss=.1 print=.03 printgap=.5 dropout=.2', 'wander=.05 lpf=900'));
    for (const k of ['tone', 'drive', 'hiss', 'print', 'printgap', 'dropout']) expect(all.join('\n')).toContain(`warning: ${k}= does nothing on &tape: it records notes`);
    for (const k of ['wander', 'lpf']) expect(all.join('\n')).toContain(`warning: ${k}= does nothing on &near: it reads a tape of notes`);
    expect(said(notes('erase=.5', ''))).toEqual([]);
  });
});
