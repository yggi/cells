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

describe('the import’s notes as one mix (#1220)', () => {
  // (a bass held a bar under four melody notes, and a kick and a snare on channel 10)
  const smf: Smf = {
    ...file([{ key: 48, tick: 0, end: 384 }, ...[0, 1, 2, 3].map((i) => ({ key: [64, 65, 67, 69][i]!, tick: i * 96, end: i * 96 + 96 }))]),
  };
  const drums: Smf = {
    ...smf,
    tracks: [
      ...smf.tracks,
      { name: 'Drums', notes: [0, 1, 2, 3].map((i) => ({ channel: 10, key: i % 2 ? 38 : 36, velocity: 100, tick: i * 96, end: i * 96 + 48 })), bends: [], programs: [] },
    ],
  };
  /** What a text sends as MIDI, `key@tick/channel`, in order. */
  const sent = (text: string) => {
    const r = compileSource(text);
    expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    return readMidi(writeMidi(pieceMidi(r, codeShifts(r), r.off, 'x', { seconds: 2 }).smf))
      .tracks.flatMap((t) => t.notes)
      .sort((a, b) => a.tick - b.tick || a.key - b.key)
      .map((n) => `${n.key}@${n.tick}/${n.channel}`);
  };

  it('is not written unless asked, and sounds as the import did: the card plays it beside the drums', () => {
    expect(cellsFromMidi(drums, 'X', { harmony: true }).source).not.toMatch(/&heldNotes/);
    const { source } = cellsFromMidi(drums, 'X', { harmony: true, notes: true });
    expect(line(source, 'heldNotes')).toMatch(/^&heldNotes \[&keys\d* \* &keys\d*Voice \* \.25(, &keys\d* \* &keys\d*Voice \* \.25)*\]$/);
    expect(line(source, 'out')).toMatch(/^&out map=sample \[&heldNotes, &\w+ \* \.4\]$/);
    expect(sent(source)).toEqual(sent(cellsFromMidi(drums, 'X', { harmony: true }).source));
    // (written without the harmony too)
    expect(line(cellsFromMidi(smf, 'X', { notes: true }).source, 'heldNotes')).toBeDefined();
  });

  it('a transposition of it moves every note with its own start and length, the bass struck once, and leaves the drums', () => {
    const { source } = cellsFromMidi(drums, 'X', { harmony: true, notes: true });
    const drumsEntry = /^&out map=sample \[&heldNotes, (.*)\]$/m.exec(source)![1]!;
    const moved = source.replace(/^&out .*$/m, `&t hold step=1m 7\n&sent map=midi [&heldNotes * &t] ~!8 [${drumsEntry}]`);
    const out = sent(moved);
    // (the bass, 48, struck once and held, moved to 55; the melody moved a fifth; the drums on their notes, on channel 10)
    expect(out.filter((n) => n.startsWith('55@'))).toEqual(['55@0/1']);
    expect(out.filter((n) => n.endsWith('/1')).map((n) => +n.split('@')[0]!)).toEqual([55, 71, 72, 74, 76]);
    expect(out.filter((n) => n.endsWith('/10'))).toEqual(['36@0/10', '38@480/10', '36@960/10', '38@1440/10']);
  });
});
