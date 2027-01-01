// The processors of `docs/language/processors.md` over the keys (decision 143, #1238): played on the live player over
// the native vectors' timeline, keys struck and let go over 8 s.
import { describe, expect, it } from 'vitest';
import { toCore } from './core';
import { LIBRARY, resolveSeed } from '../repository/library';
import { HELD_TIMELINE, heldOf, processorTexts } from '../../tools/native-vectors';

const O = { resolve: resolveSeed, library: LIBRARY };
type Note = { at: number; end: number | null; voice: string; freq: number; level: number };
const cores = new Map([...processorTexts()].map(([name, text]) => [name, toCore(text, { ...O, interface: 'signature' }).source] as const));
/** The timeline with every key moved by k semitones. */
const moved = (k: number) => HELD_TIMELINE.map((c) => ({ ...c, keys: c.keys.map((n) => n + k) }));
/** The notes moved by k semitones: each frequency times 2^(k/12), rounded as the vectors round. */
const up = (notes: readonly Note[], k: number) => notes.map((n) => ({ ...n, freq: +(n.freq * 2 ** (k / 12)).toPrecision(6) }));
const round = (notes: readonly Note[]) => notes.map((n) => ({ ...n, freq: +n.freq.toPrecision(6) }));
/** A processor that is not equivariant, and why: its key is the text's own, so a key moved by k is another degree. */
const EXCEPTIONS: Readonly<Record<string, string>> = {
  Chords: 'its key is written in the text (`scale(…, free(C))`): a key moved is another degree of it',
  Lanes: 'it stands on no key: its notes are written in the text, pitches from C4, and only the levels of the keys held reach it (#1322)',
  'Scale lock': 'its key is written in the text: a key moved onto it lands on another degree, or on none (#1246)',
};

// law L30
describe('a processor commutes with transposition: the keys moved by k, its notes moved by k (decision 143)', () => {
  it('has the seven processors over the keys', () =>
    expect([...cores.keys()].sort()).toEqual(['Arpeggiator', 'Chords', 'Euclid', 'Lanes', 'Scale lock', 'Sequencer', 'Transpose']));
  it.each([...cores.keys()])('%s', (name) => {
    const core = cores.get(name)!;
    const at = heldOf(core) as Note[];
    expect(at.length).toBeGreaterThan(8);
    for (const k of [5, -7]) {
      const same = JSON.stringify(round(heldOf(core, moved(k)) as Note[])) === JSON.stringify(up(at, k));
      // (an exception stays one: when it starts to commute, it leaves the list)
      expect(same, `${name} by ${k}`).toBe(!EXCEPTIONS[name]);
    }
  });
});
