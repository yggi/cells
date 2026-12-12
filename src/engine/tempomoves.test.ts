import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { codeShifts } from './program';
import { eventsBetween, plan } from './realize';

// A meter's rate moved by cells (decision 130, #1102): `step=60..120bpm * &take` read at each 64n of the bar as it plays,
// held to the next; a note's end at the tempo in force where it starts.

const VOICE = '\n&v s=sine loop=C4\n&out map=sample [&x * &v]';
const compiled = (src: string) => {
  const r = compileSource(src);
  if (!r.ok) throw new Error(r.diagnostics.map((d) => d.message).join('; '));
  return r;
};
const errors = (src: string) =>
  compileSource(src)
    .diagnostics.filter((d) => d.severity === 'error')
    .map((d) => d.message);
/** Each note's start and length, to 1e-9 s, over `seconds`. */
const notes = (src: string, seconds: number) => {
  const r = compiled(src);
  return eventsBetween(plan(r, codeShifts(r)), 0, seconds).map((e) => [+e.at.toFixed(9), +e.dur.toFixed(9)]);
};

describe('a meter’s rate moved by cells (decision 130)', () => {
  it('reads the rate at each 64n and holds it to the next: a bar at 60 bpm, one at 120, one at 90', () => {
    const at = notes(`&bar meter("4/4") step=60..120bpm * &t\n&t hold step=64n 0@64 1@64 .5@64\n&x step=4n 0${VOICE}`, 8.5);
    expect(at).toEqual(
      [
        [0, 1],
        [1, 1],
        [2, 1],
        [3, 1],
        [4, 0.5],
        [4.5, 0.5],
        [5, 0.5],
        [5.5, 0.5],
        [6, 2 / 3],
        [6 + 2 / 3, 2 / 3],
        [6 + 4 / 3, 2 / 3],
        [8, 2 / 3],
      ].map(([a, d]) => [+a!.toFixed(9), +d!.toFixed(9)]),
    );
  });

  it('through a tempo cell a meter reads (`step=&tempo`, #290): as if written on the meter, its chain a ratio', () => {
    const line = '&t hold step=64n 0@64 1@64 .5@64';
    const direct = notes(`&bar meter("4/4") step=60..120bpm * &t\n${line}\n&x step=4n 0${VOICE}`, 8.5);
    expect(notes(`&tempo step=60..120bpm * &t\n&bar meter("4/4") step=&tempo\n${line}\n&x step=4n 0${VOICE}`, 8.5)).toEqual(direct);
    expect(notes(`&tempo step=30..60bpm * &t\n&bar meter("4/4") step=&tempo*2\n${line}\n&x step=4n 0${VOICE}`, 8.5)).toEqual(direct);
  });

  it('a 64n in a beat: the rate moves within it, each sixteenth of a beat at its own', () => {
    // (the first beat's 64ths at 60 bpm, the rest of the bar at 120: a quarter of 1/16 s and 15 of 1/32 s)
    const at = notes(`&bar meter("4/4") step=60..120bpm * &t\n&t hold step=64n 0 1@63\n&x step=4n 0${VOICE}`, 1.5);
    expect(at.map(([a]) => a)).toEqual([0, 1 / 16 + 15 / 32, 1 / 16 + 31 / 32].map((x) => +x.toFixed(9)));
  });

  it("a note's end is at the tempo where it starts: a whole note at 60 bpm lasts 4 s, though its bar went on at 120", () => {
    // (its bar a beat at 60 and three at 120: 2.5 s, the next whole note starting there at 120)
    const at = notes(`&bar meter("4/4") step=60..120bpm * &t\n&t hold step=64n 0@16 1@112\n&x step=1n 0${VOICE}`, 3);
    expect(at).toEqual([
      [0, 4],
      [2.5, 2],
    ]);
  });

  it('through a swing: each 64n where the swing places it, the tempo read there', () => {
    const straight = notes(`&bar meter("4/4") step=60..120bpm * &t\n&t hold step=64n 0@64 1@64\n&x step=8n 0${VOICE}`, 6);
    const swung = notes(`&bar meter("4/4") step=60..120bpm * &t swing=8n:.67\n&t hold step=64n 0@64 1@64\n&x step=8n 0${VOICE}`, 6);
    // (the bar lines where they were; the second bar's offbeats .67 of its beats, at 120)
    expect(swung.map(([a]) => a).filter((a) => Number.isInteger(a))).toEqual(straight.map(([a]) => a).filter((a) => Number.isInteger(a)));
    expect(swung[9]![0]).toBeCloseTo(4.335, 9);
  });

  it('a reader with no time holds the rate its cells give at the start: a delay written as an eighth', () => {
    const delay = (line: string) =>
      compiled(`&bar meter("4/4") step=60..120bpm * &t\n${line}\n&x step=4n 0\n&v s=sine loop=C4 delay=.3 delaytime=8n\n&out map=sample [&x * &v]`).cells.get('v')!.params
        .delaytime;
    expect(delay('&t hold step=64n 1 0')).toBe(0.25);
    expect(delay('&t hold step=64n .5')).toBe(+(1 / 3).toFixed(6));
    expect(delay('&t hold step=64n 0 1')).toBe(0.5);
  });

  it('is a meter’s or a line’s own (#1145), not a lap’s, not under a motor; its unit a rate’s, its cells known', () => {
    expect(errors(`&t 0 1\n&x step=60..120 * &t 0${VOICE}`)).toEqual([]);
    expect(errors(`&t 0 1\n&x loop=1..4 * &t 0${VOICE}`)).toEqual([
      "loop=1..4 * &…: a lap's rate isn't moved by cells yet; a line's steps are (step=4..30 * &k, read at each of its steps), and a meter's (step=60..140bpm * &k, at each 64n of its bar)",
    ]);
    expect(errors(`&bar meter("4/4") step=60..120bpm * &t motor=1\n&t 0 1\n&x step=4n 0${VOICE}`)).toEqual([
      'step= moved by cells and motor= on &bar: a motor places the meter’s time itself — one or the other'.replace(/’/g, "'"),
    ]);
    expect(errors(`&bar meter("4/4") step=60..120bpx * &t\n&t 0 1\n&x step=4n 0${VOICE}`)[0]).toContain('bpx is no rate’s unit'.replace('rate’s', "rate's"));
    expect(errors(`&bar meter("4/4") step=60..120bpm * &nope\n&x step=4n 0${VOICE}`).join()).toContain('nope');
    expect(errors(`&bar meter("4/4") step=0..120bpm * &t\n&t 0 1\n&x step=4n 0${VOICE}`)[0]).toContain('positive at both ends');
  });
});
