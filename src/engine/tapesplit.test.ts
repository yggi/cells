// A tape in three parts (decision 116, #1058): transport, a medium with its wear, heads that take a voice's processors.
import { describe, expect, it } from 'vitest';
import { pieceAudio } from './audioexport';
import { compileSource } from './compile';
import { codeShifts } from './program';

const sound = (head: string) =>
  `&tune step=8 0 4 7 ~\n&v s=saw loop=C4\n&mix [&tune * &v]\n&tape write=&mix length=2 erase=.4 tone=3000\n&near read=&tape at=.375 ${head}\n&out map=sample [&mix, &near * .5]`;
const notes = (tape: string, head: string) =>
  `&tune step=8 0 4 7 ~\n&v s=saw loop=C4\n&tape write=&tune length=2 ${tape}\n&near read=&tape at=.375 ${head}\n&out map=sample [&tune * &v, &near * &v]`;
const said = (text: string) => compileSource(text).diagnostics.map((d) => `${d.severity}: ${d.message}`);
const played = (text: string) => {
  const r = compileSource(text);
  expect(r.ok, r.diagnostics.map((d) => d.message).join('; ')).toBe(true);
  return pieceAudio(r, codeShifts(r), { seconds: 2, tail: 0 });
};
/** How far two renders are apart, at most. */
const far = (a: readonly Float32Array[], b: readonly Float32Array[]) => Math.max(...a.map((c, i) => c.reduce((m, x, j) => Math.max(m, Math.abs(x - b[i]![j]!)), 0)));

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

  it('a head’s processors move as a mix’s do: the head filtered is a mix of the head alone, filtered', () => {
    const text = (head: string, wet: string, line = '') =>
      `&tune step=8 0 4 7 ~\n&v s=saw loop=C4\n&mix [&tune * &v]\n&tape write=&mix length=2 erase=.4\n&near read=&tape at=.375 ${head}\n${line}&half ramp .4\n&k map=amp step=8 .1 .9 .4 .2\n&out map=sample [&mix, ${wet} * .5]`;
    for (const moved of ['lpf=200..3000 * &k', 'hpf=200..3000 * &k', 'room=0...5 * &k', 'delay=0...5 * &k']) {
      const own = played(text(moved, '&near'));
      expect(own.diagnostics, moved).toEqual([]);
      expect(far(own.mix, played(text('', '&wet', `&wet ${moved} [&near]\n`)).mix), moved).toBeLessThan(1e-5);
      // (it moves: not one value of it held)
      expect(far(own.mix, played(text(moved.replace('&k', '&half'), '&near')).mix), moved).toBeGreaterThan(1e-3);
    }
  });

  it('a head’s compressor listens to another mix: an echo ducked by what it echoes', () => {
    const text = (key: string) => sound(`compressor=-50 compressorRatio=10${key}`);
    expect(said(text(' compressorkey=&mix'))).toEqual([]);
    expect(far(played(text(' compressorkey=&mix')).mix, played(text('')).mix)).toBeGreaterThan(1e-3);
    expect(said(text(' compressorkey=&v')).join()).toMatch(/a compressor listens to a mix/);
  });

  it('what a note sets at its start, no head has: an envelope and a moving pan= say so', () => {
    expect(said(sound('lpf=200..3000 * &k\n&k map=adsr attack=.01 decay=.1 sustain=.5 release=.1')).join()).toMatch(/lpf=.*set at a note's start.*not by an envelope/);
    expect(said(sound('pan=0..1 * &k\n&k ramp .5')).join()).toMatch(/pan=.*set at a note's start.*write a number/);
  });

  it('a tape of notes says what it ignores: a sound tape’s wear, and a sound head’s wander and processors', () => {
    const all = said(notes('tone=1500 drive=.4 hiss=.1 print=.03 printgap=.5 dropout=.2', 'wander=.05 lpf=900'));
    for (const k of ['tone', 'drive', 'hiss', 'print', 'printgap', 'dropout']) expect(all.join('\n')).toContain(`warning: ${k}= does nothing on &tape: it records notes`);
    for (const k of ['wander', 'lpf']) expect(all.join('\n')).toContain(`warning: ${k}= does nothing on &near: it reads a tape of notes`);
    expect(said(notes('erase=.5', ''))).toEqual([]);
  });
});
