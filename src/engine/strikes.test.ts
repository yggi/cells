// A line that comes round where another strikes (decision 121, #1068): `%&c`, a stepped cell where `%n` writes a count.
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { pieceMidi } from './midiexport';
import { readMidi, writeMidi } from './midifile';
import { codeShifts } from './program';

/** A text's notes as MIDI out sends them: [key, tick] at 480 a quarter; its errors where it has any. */
function notes(text: string, count: number): number[][] | string {
  const r = compileSource(text);
  const said = r.diagnostics.filter((d) => d.severity === 'error');
  if (said.length) return said.map((d) => d.message).join('; ');
  const f = readMidi(writeMidi(pieceMidi(r, codeShifts(r), r.off, 'x', { seconds: 4 }).smf));
  return f.tracks
    .flatMap((t) => t.notes)
    .sort((a, b) => a.tick - b.tick || a.key - b.key)
    .slice(0, count)
    .map((n) => [n.key, n.tick]);
}
const col = (x: number[][] | string, i: number) => (typeof x === 'string' ? x : x.map((n) => n[i]));
const errors = (text: string) =>
  compileSource(text)
    .diagnostics.filter((d) => d.severity === 'error')
    .map((d) => d.message)
    .join('; ');
const piece = (harmony: string, reader: string) => `&bar meter("4/4") step=120bpm laps=2\n&in ${harmony}\n&v s=saw loop=C4\n&arp over=&in ${reader}\n&out map=sample [&arp * &v]`;

describe('%&c: a line comes round where another strikes (decision 121)', () => {
  it('a written order starts again on each new chord, whatever it was doing', () => {
    // a triad for three eighths, then a seventh for five: 0 1 2 3 is cut after six sixteenths, where the seventh is struck
    const got = notes(piece('step=8n [0,4,7]@3 [5,9,12,16]@5', 'step=16n%&in 0 1 2 3'), 16);
    expect(got).toEqual([
      [60, 0],
      [64, 120],
      [67, 240],
      [72, 360],
      [60, 480],
      [64, 600],
      // (the seventh, struck at the fourth eighth: the order from its top)
      [65, 720],
      [69, 840],
      [72, 960],
      [76, 1080],
      [65, 1200],
      [69, 1320],
      [72, 1440],
      [76, 1560],
      [65, 1680],
      [69, 1800],
    ]);
  });

  it('without it, the order runs on across the new chord', () => {
    const got = notes(piece('step=8n [0,4,7]@3 [5,9,12,16]@5', 'step=16n 0 1 2 3'), 8);
    expect(col(got, 0)).toEqual([60, 64, 67, 72, 60, 64, 72, 76]);
  });

  it('a rest strikes nothing: the line goes on over it', () => {
    const got = notes(piece('step=4n [0,4,7] ~ [5,9,12]@2', 'step=8n%&in 0 1 2'), 8);
    expect(col(got, 0)).toEqual([60, 64, 67, 60, 65, 69, 72, 65]);
  });

  it('a strike that is not on the bar line: the lap starts there, what comes before it the last chord’s', () => {
    const got = notes(piece('step=4n ~ [0,4,7]@3', 'step=8n%&in 0 1 2'), 8);
    expect(col(got, 1)).toEqual([0, 240, 480, 720, 960, 1200, 1440, 1680]);
    // (the bar's first beat rests: the last strike's order goes on there, round the lap's end)
    expect(col(got, 0)).toEqual([60, 64, 60, 64, 67, 60, 64, 67]);
  });

  it('a one-number cell is still its count: %&k is %2m', () => {
    expect(errors('&bar meter("4/4") step=120bpm\n&k 2\n&a step=16n%&k 0 1 2')).toMatch(/a tap comes round on a bar line/);
  });

  it('says what it can’t do', () => {
    expect(errors('&bar meter("4/4") step=120bpm\n&a step=16n%&a 0 1 2')).toMatch(/comes round on another's/);
    expect(errors('&bar meter("4/4") step=120bpm\n&c step=2n 0 3\n&a step=16n%&cm 0 1 2')).toMatch(/Unknown cell &cm/);
    expect(errors('&bar meter("4/4") step=120bpm\n&c step=2n 0 3\n&a loop=1%&c 0 1 2')).toMatch(/loop= comes round by itself/);
    expect(errors('&bar meter("4/4") step=120bpm\n&c step=2n 0 3\n&a over=&key%&c step=16n 0\n&key 0 2 4')).toMatch(/a table read through comes round after laps/);
    expect(errors('&bar meter("4/4") step=120bpm\n&tri meter("3/4") step=90bpm\n&c step=&tri:4n 0 3\n&a step=16n%&c 0 1 2')).toMatch(/keep different times/);
  });
});
