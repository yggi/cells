// The import's harmony (decision 119, #1066): every note sounding, a stack at each change, in the order struck.
import { describe, expect, it } from 'vitest';
import { cellsFromMidi } from './midiimport';
import type { Smf } from './midifile';
import { pieceMidi } from './midiexport';
import { readMidi, writeMidi } from './midifile';
import { compileSource } from './compile';
import { codeShifts } from './program';

const file = (notes: { key: number; tick: number; end: number; velocity?: number; channel?: number }[]): Smf => ({
  format: 1,
  ppq: 96,
  tracks: [{ name: 'Keys', notes: notes.map((n) => ({ channel: 1, velocity: 100, ...n })), bends: [], programs: [] }],
  tempos: [{ tick: 0, micros: 500_000 }],
  meters: [{ tick: 0, num: 4, den: 4 }],
});
const line = (source: string, name: string) => source.split('\n').find((l) => l.startsWith(`&${name} `));

/** The keys a line over the harmony plays, as MIDI out sends them, from the first. */
function over(source: string, reader: string, count: number): number[] {
  const text = source.replace(/^&out .*$/m, `${reader}\n&arpV s=saw loop=C4\n&out map=sample [&arp * &arpV]`);
  const r = compileSource(text);
  const errors = r.diagnostics.filter((d) => d.severity === 'error');
  if (errors.length) throw new Error(errors.map((d) => d.message).join('; '));
  const back = readMidi(writeMidi(pieceMidi(r, codeShifts(r), r.off, 'x', { seconds: 4 }).smf));
  return back.tracks
    .flatMap((t) => t.notes)
    .sort((a, b) => a.tick - b.tick)
    .slice(0, count)
    .map((n) => n.key);
}

describe('the import’s harmony (decision 119)', () => {
  it('is not written unless asked: the import is as it was', () => {
    const smf = file([{ key: 60, tick: 0, end: 384 }]);
    expect(cellsFromMidi(smf, 'X').source).not.toMatch(/&held/);
  });

  it('a held bass is in every stack over it, a stack at each change', () => {
    const smf = file([
      { key: 48, tick: 0, end: 768 },
      ...[0, 4, 7].map((k) => ({ key: 60 + k, tick: 0, end: 192 })),
      ...[0, 4, 7].map((k) => ({ key: 65 + k, tick: 384, end: 576 })),
    ]);
    const { source } = cellsFromMidi(smf, 'X', { harmony: true });
    expect(line(source, 'held')).toBe('&held step=4n [-12,0,4,7]@2 [-12]@2 [-12,5,9,12]@2 [-12]@2');
    expect(line(source, 'keys2')).toBe('&keys2 step=4n [0,4,7]@2 ~@2 [5,9,12]@2 ~@2'); // the lines it wrote before, as they were
    expect(compileSource(source).diagnostics.filter((d) => d.severity !== 'info')).toEqual([]);
  });

  it('a strummed chord: what is sounding as each note is struck, then the chord, in the order struck', () => {
    const smf = file([67, 60, 64].map((key, i) => ({ key, tick: i * 8, end: 384 })));
    const held = line(cellsFromMidi(smf, 'X', { harmony: true }).source, 'held')!;
    expect(held).toMatch(/^&held step=\S+ \[7\] \[7,0\] \[7,0,4\]@\d+/);
  });

  it('read in force: an arpeggio over a bass and chords, and the order struck as written', () => {
    const smf = file([{ key: 48, tick: 0, end: 384 }, ...[0, 4, 7].map((k) => ({ key: 60 + k, tick: 0, end: 384 }))]);
    const { source } = cellsFromMidi(smf, 'X', { harmony: true });
    expect(over(source, '&arp over=&held step=16n 0 1 2 3 4', 5)).toEqual([48, 60, 64, 67, 60]);
  });

  it('its levels, the loudest velocity of a stack on the square law, beside it', () => {
    const smf = file([
      { key: 60, tick: 0, end: 96, velocity: 127 },
      { key: 64, tick: 0, end: 96, velocity: 40 },
      { key: 62, tick: 96, end: 192, velocity: 64 },
    ]);
    const { source } = cellsFromMidi(smf, 'X', { harmony: true, levels: true });
    expect(line(source, 'heldLevel')).toMatch(/^&heldLevel map=amp step=\S+ 1 0.25$/);
  });

  it('cuts a stack past 16 notes to its lowest, and says so', () => {
    const smf = file(Array.from({ length: 18 }, (_, i) => ({ key: 40 + i, tick: 0, end: 96 })));
    const { source } = cellsFromMidi(smf, 'X', { harmony: true });
    expect(source).toMatch(/1 stack cut to the lowest 16/);
    expect(line(source, 'held')!.split(' ')[2]!.split(',')).toHaveLength(16);
  });
});
