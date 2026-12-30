// A line is its notes (decision 152, #1308): every way a harmony is written × everything that reads one. Each plays as the
// same chords written out in one line do, or is an error that says what to write: none is silently other notes. Finite, so
// all of them. The last block is what a line's words (`lead`, `each`, `tie`) and its turn do away from the line (#1298, #1301).
import { describe, expect, it } from 'vitest';
import { resolveSeed } from '../repository/library';
import { compileSource } from './compile';
import { codeShifts } from './program';
import { eventsBetween, plan } from './realize';

const SECONDS = 8; // (four bars at 120)
const HEAD = '&bar meter("4/4") step=120bpm\n&key scale(ionian)\n&v s=saw loop=C4\n';
const CHORDS = [
  [0, 4, 7],
  [5, 9, 12],
  [7, 11, 14],
  [0, 4, 7],
];
const stacks = (chords: readonly (readonly number[])[]) => chords.map((c) => `[${c.join(',')}]`).join(' ');
const PLAIN = `&c step=1m ${stacks(CHORDS)}`;

type Heard = { readonly notes: readonly { readonly at: number; readonly pitch: number; readonly end: number }[] } | { readonly error: string };
const cache = new Map<string, Heard>();
const play = (text: string): Heard => {
  const known = cache.get(text);
  if (known) return known;
  const r = compileSource(HEAD + text, undefined, { resolve: resolveSeed });
  const bad = r.diagnostics.find((d) => d.severity === 'error');
  const heard: Heard = bad
    ? { error: bad.message }
    : {
        notes: eventsBetween(plan(r, codeShifts(r), new Set()), 0, SECONDS - 0.001, true)
          .map((e) => ({ at: +e.at.toFixed(3), pitch: +(12 * Math.log2(e.freq / 261.6256)).toFixed(1) + 0, end: +(e.at + e.dur).toFixed(2) }))
          .sort((a, b) => a.at - b.at || a.pitch - b.pitch || a.end - b.end),
      };
  cache.set(text, heard);
  return heard;
};
const notes = (text: string) => {
  const h = play(text);
  if ('error' in h) throw new Error(h.error);
  return h.notes;
};
const heardOf = (line: string, c = '&c') => notes(`${line}\n&out map=sample [${c} * &v]`);
/** What a line plays, written out as stacks a bar each, a chord's notes in the order its line writes them (its first is `0`). */
const writtenOut = (line: string) => {
  const r = compileSource(`${HEAD}${line}\n&out map=sample [&c * &v]`, undefined, { resolve: resolveSeed });
  const heard = eventsBetween(plan(r, codeShifts(r), new Set()), 0, SECONDS - 0.001, true).map((e) => ({ at: e.at, pitch: Math.round(12 * Math.log2(e.freq / 261.6256)) }));
  return `&c step=1m ${stacks(CHORDS.map((_, bar) => heard.filter((n) => Math.round(n.at / 2) === bar).map((n) => n.pitch)))}`;
};

const READERS: Record<string, (c: string) => string> = {
  played: (c) => `&out map=sample [${c} * &v]`,
  'in a sum': (c) => `&out map=sample [(${c} + 12) * &v]`,
  'under a finer line': (c) => `&strike step=4n 0 0 12 0\n&out map=sample [(${c} + &strike) * &v]`,
  'times a finer level': (c) => `&lev map=amp step=4n 1 .5 .7 .5\n&out map=sample [${c} * &lev * &v]`,
  over: (c) => `&l over=${c} step=4n 0 1 2 3\n&out map=sample [&l * &v]`,
  'a figure': (c) => `&l over=${c} step=4n up(1)\n&out map=sample [&l * &v]`,
  step: (c) => `&l step=${c} 0 1 2 3\n&out map=sample [&l * &v]`,
  on: (c) => `&l over=&key on=${c} step=4n 0 2 4 2\n&out map=sample [&l * &v]`,
  invert: (c) => `&l step=1m invert(${c}, 1)\n&out map=sample [&l * &v]`,
  chord_root: (c) => `&l from chord_root ${c}\n&out map=sample [&l * &v]`,
  arpeggiator: (c) => `&l from arpeggiator ${c}\n&out map=sample [&l * &v]`,
  voicing: (c) => `&l from voicing ${c}\n&out map=sample [&l * &v]`,
  voice_leading: (c) => `&l from voice_leading ${c}\n&out map=sample [&l * &v]`,
  'a gate': (c) => `&g play=${c} &v\n&out map=sample [&g]`,
  spliced: (c) => `&l step=1m ${c}\n&out map=sample [&l * &v]`,
};

/** A harmony of names spliced, and the same as plain stacks: read alike whatever else the reader does with it. */
const NAMED = '&I [0,4,7]\n&IV [5,9,12]\n&c step=1m &I ~ &IV &I';
const STACKED = '&c step=1m [0,4,7] ~ [5,9,12] [0,4,7]';
const READS: Record<string, string> = {
  'an accidental': 'over=&c step=4n 0 1# 2b 0',
  'below the first tone': 'over=&c step=4n -1 -2 -3 -4',
  'past the last': 'over=&c step=4n 2 3 5 7',
  'a lookup held to one lap': 'over=&c%1 step=4n 0 3 4 6',
  'the next chord': 'over=&c[>>1] step=4n 0 1 2 3',
  'the chord before': 'over=&c[<<1] step=4n 0 1 2 3',
  'resting where it rests': 'over=&c gaps step=4n 0 1 2 0',
  'up(2)': 'over=&c step=8n up(2)',
  'down(1)': 'over=&c step=8n down(1)',
  'updown(2)': 'over=&c step=8n updown(2)',
  'played(1)': 'over=&c step=8n played(1)',
  'a figure that rests': 'over=&c gaps step=8n updown(2)',
  'a chord on every note held': 'over=&key on=&c each step=1m [0,2]',
  'a chord of the chord': 'over=&c step=2n [0,1,2] [1,2,3]',
};

const LEAD = '&c over=&key lead step=1m [0,2,4] [3,5,7] [4,6,8] [0,2,4]';
const VOICE_LEADING = `&b ${PLAIN.slice(3)}\n&c from voice_leading &b`;
/** Each way: its text, how it is named where that isn't `&c`, and the same chords written out (else `PLAIN`). */
const WAYS: Record<string, { readonly text: string; readonly named?: string; readonly as?: () => string }> = {
  'degrees over a key': { text: '&c over=&key step=1m [0,2,4] [3,5,7] [4,6,8] [0,2,4]' },
  'names spliced': { text: '&I [0,4,7]\n&IV [5,9,12]\n&Vv [7,11,14]\n&c step=1m &I &IV &Vv &I' },
  turned: { text: '&c step=1m [0,4,7] [0,4,7] [5,9,12] [7,11,14]', named: '&c[>>1]', as: () => '&c step=1m [0,4,7] [5,9,12] [7,11,14] [12,16,19]' },
  'a sum with a number': { text: `&b step=1m ${stacks(CHORDS.map((c) => c.map((x) => x - 12)))}\n&c [&b + 12]` },
  'a shape and its roots': { text: '&shape [0,4,7]\n&r step=1m 0 5 7 0\n&c [&shape + &r]' },
  'from harmonizer': { text: '&r step=1m 0 5 7 0\n&c from harmonizer &r' },
  'from voicing(turn=0)': { text: `&b ${PLAIN.slice(3)}\n&c from voicing(turn=0) &b` },
  inverted: { text: `&b ${PLAIN.slice(3)}\n&c step=1m invert(&b, 1)`, as: () => `&c step=1m ${stacks(CHORDS.map(([a, b, c]) => [b!, c!, a! + 12]))}` },
  led: { text: LEAD, as: () => writtenOut(LEAD) },
  'from voice_leading': { text: VOICE_LEADING, as: () => writtenOut(VOICE_LEADING) },
};

/** What is an error, and what it says. */
const ERRORS: readonly { readonly way: string; readonly reader?: string; readonly says: RegExp }[] = [
  { way: 'turned', reader: 'step', says: /takes a whole cell/ },
  { way: 'turned', reader: 'on', says: /turn it on a line of its own/ },
];

// law L34
describe('a line is its notes (#1308)', () => {
  for (const [way, w] of Object.entries(WAYS))
    describe(way, () => {
      it.each(Object.keys(READERS))('%s', (reader) => {
        const heard = play(`${w.text}\n${READERS[reader]!(w.named ?? '&c')}`);
        const error = ERRORS.find((e) => e.way === way && (!e.reader || e.reader === reader));
        if (error) return expect('error' in heard ? heard.error : 'no error').toMatch(error.says);
        const want = play(`${w.as ? w.as() : PLAIN}\n${READERS[reader]!('&c')}`);
        if ('error' in want) throw new Error(want.error);
        // (the chords by hand sound in each reader, so an empty answer is no pass)
        expect(want.notes.length).toBeGreaterThan(3);
        expect(heard).toEqual(want);
      });
    });
});

describe('a harmony of names spliced is read as its stacks', () => {
  it.each(Object.keys(READS))('%s', (what) => {
    const line = `&l ${READS[what]}`;
    const want = heardOf(`${STACKED}\n${line}`, '&l');
    expect(want.length).toBeGreaterThan(3);
    expect(heardOf(`${NAMED}\n${line}`, '&l')).toEqual(want);
  });
});

it('a named number past 2 in a product is a gain, and says how to transpose (#1301)', () => {
  const says = (k: string) => compileSource(`${HEAD}&line step=4n 0 2 4\n&k ${k}\n&out map=sample [&line * &k * &v]`).diagnostics.map((d) => d.message);
  expect(says('5')).toEqual([expect.stringMatching(/&k is the number 5: .* not a pitch .*\(&line \+ &k\)/)]);
  expect(says('-12')).toHaveLength(1);
  for (const level of ['.5', '1', '2']) expect(says(level)).toEqual([]);
});

describe("a line's words and its turn go with it", () => {
  it('a chord led holds its voicing while a finer line strikes it (#1298)', () => {
    const led = heardOf(LEAD);
    const struck = notes(`${LEAD}\n&strike step=4n 0 0 0 0\n&out map=sample [(&c + &strike) * &v]`);
    const at = (t: number) => led.filter((n) => n.at <= t && t < n.end).map((n) => n.pitch);
    for (let beat = 0; beat < 16; beat++) expect(struck.filter((n) => n.at === beat / 2).map((n) => n.pitch)).toEqual(at(beat / 2));
  });
  it('a chord led holds its voicing under a finer level', () => {
    const led = heardOf(LEAD);
    const struck = notes(`${LEAD}\n&lev map=amp step=4n 1 .5 .7 .5\n&out map=sample [&c * &lev * &v]`);
    for (const n of led) expect(struck.some((s) => s.at === n.at && s.pitch === n.pitch)).toBe(true);
  });
  it('a chord on each note held, struck by a finer line, is on each note', () => {
    const each = '&r step=1m [0,7] [5,12]\n&c over=&key on=&r each step=1m [0,4]';
    const once = heardOf(each);
    const struck = notes(`${each}\n&strike step=2n 0 0\n&out map=sample [(&c + &strike) * &v]`);
    expect(new Set(struck.filter((n) => n.at === 0).map((n) => n.pitch))).toEqual(new Set(once.filter((n) => n.at === 0).map((n) => n.pitch)));
  });
  it('a line spliced keeps its lead and its ties', () => {
    const tied = '&c tie step=1m [0,4,7] [0,5,9]';
    expect(heardOf(`${tied}\n&l step=1m &c`, '&l')).toEqual(heardOf(tied));
    expect(heardOf(`${LEAD}\n&l step=1m &c`, '&l')).toEqual(heardOf(LEAD));
  });
  it.each(['harmonizer', 'voice_leading', 'voicing'])('from %s then arpeggiator is through both (#1301)', (first) => {
    const source = first === 'harmonizer' ? '&r step=1m 0 5 7 0' : `&r step=1m ${stacks(CHORDS)}`;
    const from = notes(`${source}\n&c from ${first} &r\n&a from arpeggiator &c\n&out map=sample [&a * &v]`);
    expect(from.length).toBeGreaterThan(8);
    expect(from).toEqual(notes(`${source}\n&w s=saw loop=C4 through ${first} through arpeggiator\n&out map=sample [&r * &w]`));
  });
});

describe('a named sum of notes is a line (decision 153)', () => {
  const LINES = `&h step=1m [0,4,7] ~ [5,9,12] [7,11,14]
&m over=&key step=4n 0 ~ 4 7
&d over=&key step=2n 0 2 4 5
&s [0,4,7]
&led over=&key lead step=1m [0,2,4] [3,5,7]
&vib loop=5 0 .3
&n 5`;
  const says = (text: string) => compileSource(`${HEAD}${LINES}\n${text}`).diagnostics.map((d) => d.message);
  const SUMS = [
    '&h + &m',
    '&m + &h',
    '&h + 12',
    '&s + &d',
    '&s + &led',
    '&led + 12',
    '&led + &m',
    '&d - 12',
    '&d - &s',
    '&d + &vib',
    '&d + &n',
    '&h[>>1] + &m',
    '&m + &h + &d + 1',
  ];
  it.each(SUMS)('%s plays as in its parentheses, and says nothing', (sum) => {
    const named = `&c [${sum}]\n&out map=sample [&c * &v]`;
    expect(says(named)).toEqual([]);
    const want = notes(`${LINES}\n&out map=sample [(${sum}) * &v]`);
    expect(want.length).toBeGreaterThan(3);
    expect(notes(`${LINES}\n${named}`)).toEqual(want);
  });
  it.each(SUMS.filter((s) => !s.includes('vib')))('%s spliced in a line is the same notes', (sum) => {
    // (what is spliced is the line it is, not its parentheses)
    const pitches = (text: string) => notes(text).map((n) => [n.at, n.pitch]);
    expect(pitches(`${LINES}\n&c [${sum}]\n&l step=${/&m/.test(sum) ? '4n' : /&d/.test(sum) ? '2n' : '1m'} &c\n&out map=sample [&l * &v]`)).toEqual(
      pitches(`${LINES}\n&out map=sample [(${sum}) * &v]`),
    );
  });
  it('the finest line starts the notes, whichever is written first', () => {
    for (const sum of ['&h + &m', '&m + &h'])
      expect(new Set(notes(`${LINES}\n&c [${sum}]\n&g play=&c &v\n&out map=sample [&g]`).map((n) => n.at % 2))).toEqual(new Set([0, 1, 1.5]));
  });
  it('turned, it starts from the next step of that line', () => {
    const at0 = (c: string) =>
      notes(`${LINES}\n&c [&s + &d]\n&out map=sample [${c} * &v]`)
        .filter((n) => n.at < 1)
        .map((n) => n.pitch);
    expect(at0('&c')).toEqual([0, 4, 7]);
    expect(at0('&c[>>1]')).toEqual([4, 8, 11]);
  });
  it('a sum of a sum is one', () => {
    const line = '&l over=&c step=2n 0 1 2 3';
    expect(heardOf(`${LINES}\n&b [&s + &d]\n&c [&b + 12]\n${line}`, '&l')).toEqual(heardOf(`${LINES}\n&c [&s + &d + 12]\n${line}`, '&l'));
  });
  it('a sum of values stays a value, and one with a sound or a level in it an error, as it was', () => {
    expect(says('&a step=1 0 1\n&c [&a + .5]\n&w s=saw loop=C4 lpf=100..900 * &c\n&out map=sample [&d * &w]')).toEqual([]);
    expect(says('&c [&v + &d]\n&out map=sample [&c]').join()).toMatch(/can't be added to a sound/);
    expect(says('&lev map=amp step=4n 1 .5\n&c [&s + &lev]\n&out map=sample [&c * &v]').join()).toMatch(/&lev is a volume/);
  });
  it('two lines at one rate, a pick, and a sum of itself are errors that say what to do', () => {
    expect(says('&d2 over=&key step=2n 0 1\n&c [&d + &d2]\n&out map=sample [&d * &v]').join()).toMatch(/&c adds &d2? and &d2?, .* make one coarser/);
    expect(says('&c [&s + &d]\n&out map=sample [&c[0] * &v]').join()).toMatch(/sum of notes, .* pick from a line it adds/);
    expect(says('&c [&c + &d]\n&out map=sample [&c * &v]').length).toBeGreaterThan(0);
  });
  it.each(['invert(&c, 1)', 'invert(&c, -1)', 'drop(&c, 2)', 'spread(&c, 1)'])('%s voices the chord it makes', (voicing) => {
    const line = `&l step=1m ${voicing}`;
    expect(heardOf(`&s [0,4,7]\n&r step=1m 0 5 7 0\n&c [&s + &r]\n${line}`, '&l')).toEqual(heardOf(`${PLAIN}\n${line}`, '&l'));
  });
});
