// A step is a step (#1329, decision 155): whatever a step can hold as written notes, a cell can hold by name, and it plays
// the same wherever a step may stand: alone, in a bracket, a stack, a choice, an alternation, repeated, slowed, dropped by
// chance, ratcheted by a cell.
// law L36
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { eventsBetween, plan } from './realize';
import { codeShifts } from './program';
import { toCore } from './core';
import { normalise } from './normalise';
import { soundsIdentical } from './sameness';

const errors = (text: string) =>
  compileSource(text)
    .diagnostics.filter((d) => d.severity === 'error')
    .map((d) => d.message);
/** What a text plays over four bars, each note's start, end and pitch, or what it says is wrong. */
const notes = (text: string): readonly string[] => {
  const r = compileSource(text);
  const wrong = r.diagnostics.filter((d) => d.severity === 'error').map((d) => d.message);
  if (wrong.length) return wrong;
  return eventsBetween(plan(r, codeShifts(r)), 0, 7.999)
    .map((e) => `${e.at.toFixed(4)}-${(e.at + e.dur).toFixed(4)}:${e.freq.toFixed(1)}`)
    .sort();
};
const HEAD = ['&bar meter("4/4") step=120bpm', '&key scale(ionian)', '&v s=saw loop=C4', '&bd s=saw loop=C2', '&sd s=saw loop=D3', '&hh s=saw loop=E5'].join('\n');
const line = (...xs: string[]) => [HEAD, ...xs, '&out map=sample [&l * &v]'].join('\n');
const groove = (...xs: string[]) => [HEAD, ...xs, '&out map=sample [&l]'].join('\n');

/** What a step holds: its lines, the step, and its notes written out, as one step and (a line's) as its own steps. */
type Held = readonly [lines: string, step: string, written: string, own?: string];
const PITCHED: Readonly<Record<string, Held>> = {
  'a number': ['', '4', '4'],
  'a note by name': ['', 'E', '4'],
  'a chord': ['', '[0,4]', '[0,4]'],
  'a subsequence': ['', '[0 4]', '[0 4]'],
  'an alternation': ['', '<4 4>', '4'],
  'a cell of one note': ['&m 4', '&m', '4'],
  'a cell of a chord': ['&m [0,4]', '&m', '[0,4]'],
  'a line': ['&m 0 4', '&m', '[0 4]', '0 4'],
  'a line moved': ['&m -7 -3', '&m^$7', '[0 4]', '0 4'],
  'a line picked': ['&m 0 4', '&m[1]', '4'],
  'a line over a key': ['&m over=&key 0 2', '&m', '[0 4]', '0 4'],
  'a line mirrored': ['&m 0 -4', 'inverse(&m)', '[0 4]', '0 4'],
};
// (voices on C2, D3 and E5 play what -24, -10 and 16 play on C4)
const VOICED: Readonly<Record<string, Held>> = {
  'a voice': ['', '&bd', '-24'],
  'a hit': ['', '&bd:0:1', '-24'],
  'voices at once': ['', '[&bd,&hh]', '[-24,16]'],
  'voices in turn': ['', '[&bd &hh]', '[-24 16]'],
  'a pattern': ['&m &bd &hh', '&m', '[-24 16]', '-24 16'],
  'a pattern picked': ['&m &hh &bd', '&m[1]', '-24'],
};
const rests = (own: string) => own.replace(/\[.*\]|\S+/g, '~');
/** Where a step stands beside another, `y`: written, and (where the notes written out say it otherwise) as its own steps `o`. */
const PLACES: Readonly<Record<string, readonly [(x: string, y: string) => string, ((x: string, y: string, o: string) => string)?]>> = {
  x: [(x, y) => `${x} ${y}`, (_, y, o) => `${o} ${y}`],
  '[x]': [(x, y) => `[${x}] ${y}`],
  'y [x]': [(x, y) => `${y} [${x}]`],
  '[x y]': [(x, y) => `[${x} ${y}] ${y}`],
  '[y [x]]': [(x, y) => `[${y} [${x}]] ${y}`],
  '[x,y]': [(x, y) => `[${x},${y}] ${y}`],
  '[y [x,y]]': [(x, y) => `[${y} [${x},${y}]]`],
  '[x|x]': [(x, y) => `[${x}|${x}] ${y}`],
  '[x y|x y]': [(x, y) => `[${x} ${y}|${x} ${y}] ${y}`],
  '<x y>': [(x, y) => `<${x} ${y}> ${y}`],
  '<y [x]>': [(x, y) => `<${y} [${x}]>`],
  '[x]!2': [(x, y) => `[${x}]!2 ${y}`],
  '[x]*2': [(x, y) => `[${x}]*2 ${y}`],
  '[x]/2': [(x, y) => `[${x}]/2 ${y}`],
  'x!2': [(x, y) => `${x}!2 ${y}`, (_, y, o) => `${o} ${o} ${y}`],
  'x?0': [(x, y) => `${x}?0 ${y}`, (_, y, o) => `${o} ${y}`],
  'x?1': [(x, y) => `${x}?1 ${y}`, (_, y, o) => `${rests(o)} ${y}`],
  'x?&p': [(x, y) => `${x}?&p ${y}`, (_, y, o) => `${rests(o)} ${y}`],
  '[x y]?1': [(x, y) => `[${x} ${y}]?1 ${y}`, (_, y) => `~ ${y}`],
  '<x y>*&r': [(x, y) => `<${x} ${y}>*&r ${y}`, (x, y) => `<${x} ${y}>*2 ${y}`],
};

describe('a step plays as its notes written out, wherever it stands (L36)', () => {
  const check = (held: Readonly<Record<string, Held>>, y: string, writtenY: string, text: (...xs: string[]) => string) => {
    const wrong: string[] = [];
    for (const [what, [lines, step, written, own]] of Object.entries(held))
      for (const [where, [put, out]] of Object.entries(PLACES)) {
        const got = notes(text('&r step=1m 2', '&p step=1m 1', lines, `&l step=4n ${put(step, y)}`));
        const want = notes(line(`&l step=4n ${(out ?? put)(written, writtenY, own ?? written)}`));
        expect(want.length).toBeGreaterThan(1);
        if (got.join() !== want.join()) wrong.push(`${what} in ${where}: ${got.slice(0, 3).join(' ')}`);
      }
    expect(wrong).toEqual([]);
  };
  it('pitches: 12 things a step holds in 20 places', () => check(PITCHED, '9', '9', line));
  it('voices: 6 things a step holds in 20 places', () => check(VOICED, '&sd', '-10', groove));
});

describe('a cell’s chance (L36)', () => {
  const same = (a: string, b: string) => expect(notes(line(...a.split('\n')))).toEqual(notes(line(...b.split('\n'))));
  it('is thrown as its notes’ would be, with a seed and without', () => {
    for (const seed of ['', 'seed=5 ']) same(`&a 0 4\n&b 7\n&l step=8n ${seed}&a? &b?.3`, `&l step=8n ${seed}0? 4? 7?.3`);
  });
  it('a bare ? is the line’s chance=, a number or a cell', () => {
    same('&a 0 4\n&l step=8n seed=5 chance=.8 &a? 7', '&l step=8n seed=5 0?.8 4?.8 7');
    same('&p step=1m .2 .8\n&a 0 4\n&l step=8n seed=5 chance=&p &a? 7', '&p step=1m .2 .8\n&l step=8n seed=5 0?&p 4?&p 7');
  });
  it('a note with a chance of its own sounds if neither drops it', () => same('&a 0?.5 4\n&l step=8n seed=5 &a?.5', '&l step=8n seed=5 0?.75 4?.5'));
});

describe('a bracket of names', () => {
  const plays = (a: string, b: string) => expect(notes(line('&a 0 4', '&b 7', ...a.split('\n')))).toEqual(notes(line(...b.split('\n'))));
  it('takes what any step takes: a ratchet, a repeat, a chance, a number or a rest beside it', () => {
    plays('&l step=4n [&a*2] 9', '&l step=4n [0 4 0 4] 9');
    plays('&l step=4n 9 [7 [&a*2]]', '&l step=4n 9 [7 [0 4 0 4]]');
    plays('&l step=4n [&a!2] 9', '&l step=4n [0 4 0 4] 9');
    plays('&l step=4n [&a?1,&b] 9', '&l step=4n 7 9');
    plays('&l step=4n [7,&a] 9', '&l step=4n [7,0 4] 9');
    plays('&l step=4n [&a,~] 9', '&l step=4n [0 4] 9');
  });
  it('is steps alone on a line too, where none of its names sounds: a phrase to splice', () => {
    plays('&x [&a,&b]\n&l step=4n &x 9', '&l step=4n [0 4,7] 9');
    plays('&x [&a|&a]\n&l step=4n &x 9', '&l step=4n [0 4] 9');
    plays('&l step=4n [&a,&b]', '&l step=4n [0 4,7]');
  });
  it('stays a mix where its names sound, and a value times a number alone on its line', () => {
    expect(notes([HEAD, '&a step=4n 0 4', '&lead [&a * &v]', '&both [&lead, &bd]', '&out map=sample &both'].join('\n')).length).toBeGreaterThan(8);
    const level = (x: string) => notes([HEAD, '&e map=amp step=4n .5 .25', `&g ${x}`, '&out map=sample [&(step=4n 0) * &g * &v]'].join('\n'));
    expect(level('[&e*2]')).toEqual(level('[&e * 2]'));
  });
  it('a mix among steps is an error at any depth, never silence', () => {
    for (const x of ['[&a * &v] 9', '[&m] 9', '9 [7 [&m]]', '<9 [&m]>'])
      expect(errors(line('&a 0 4', '&m [&a * &v]', `&l step=4n ${x}`)).join(' '), x).toMatch(/A mix is one chord of sounds/);
    for (const x of ['[7 [&a * &v]] 9', '[7 [&a + 2]] 9']) expect(errors(line('&a 0 4', `&l step=4n ${x}`)).join(' '), x).toMatch(/Unexpected/);
  });
});

describe('a moving ratchet over steps that alternate or choose (L31)', () => {
  const same = (a: string, b: string) => expect(notes(line(...a.split('\n')))).toEqual(notes(line(...b.split('\n'))));
  it('goes through as many of their laps as it counts, as x*n does', () => {
    same('&r step=1m 1 2 3\n&l step=1m <0 4 7>*&r', '&l step=1m 0 [7 0] [0 4 7] 0');
    same('&r step=1m 1 2 3\n&a <0 4 7>*&r\n&l step=1m &a', '&l step=1m 0 [7 0] [0 4 7] 0');
  });
  it('a count that stays is the count written, through whatever holds it', () => {
    for (let n = 1; n <= 4; n++)
      for (const x of ['<0 4 7 9>*N', '[0 2|4 5]*N', '[0 2|4 5]/2*N', '[<0 4 7 9>*N 5]*2', '[<0 4 7 9>*N 5]/2', '<<0 4 7 9>*N 5>', '[<0 4 7 9>*N]*N'])
        same(`&r step=2n ${n}\n&l step=2n seed=3 ${x.replaceAll('N', '&r')} 11`, `&l step=2n seed=3 ${x.replaceAll('N', String(n))} 11`);
  });
  it('dropped by chance, each copy as the written one', () => same('&r step=2n 3\n&l step=2n seed=3 <0 4>*&r? 11', '&l step=2n seed=3 <0 4>*3? 11'));
  it('read as a held value, a ratcheted step holds one of its laps, as it did', () => {
    const swell = (x: string) => notes([HEAD, '&r step=1m 1', `&g ${x}`, '&out map=sample [&(step=4n 0) * &g * &v]'].join('\n'));
    expect(swell('map=amp step=1m <.5 1>*&r')).toEqual(swell('map=amp step=1m <.5 1>'));
  });
});

describe('the core and Normalise keep what these forms play (S1)', () => {
  const LINES = '&a 0 4\n&b 7 5 2\n&p1 &bd &sd\n&r step=1m 1 2 3\n&p step=1m .2 .9';
  const pitched = ['[&a] 9', '[&a,&b] 9', '[&a|&b] 9', '9 [7 [&a]]', '&a?&p &b?.3', '<0 4 7>*&r 9', '[0 2|4]*&r 9', '[&a*2] 9', '[&a,&b]'];
  const voiced = ['[&p1,&bd] &sd', '[&bd|&sd] &bd', '&p1?.4 &bd', '[&bd*2] &sd'];
  it.each([...pitched.map((x) => [x, line] as const), ...voiced.map((x) => [x, groove] as const)])('%s', (x, of) => {
    const text = of(LINES, `&l seed=3 step=4n ${x}`);
    expect(errors(text)).toEqual([]);
    expect(soundsIdentical(text, toCore(text).source)).toBe(true);
    expect(soundsIdentical(text, normalise(text).source)).toBe(true);
  });
});
