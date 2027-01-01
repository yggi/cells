// Every number of a line moves (decision 156, #1316, #1332, #1315, #1330, #1335): what shapes a braid (a count, a length, a
// turn, a generator's argument) moves at the line's lap, a line leans its own pairs, a chord takes a level a note, a
// ratchet counted by a cell opens wherever a line is read, a sum of numbers biases a lane's chances.
// law L37
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { pieceTime } from './duration';
import { codeShifts } from './program';
import { eventsBetween, plan } from './realize';
import { resolveSeed } from '../repository/library';

const HEAD = ['&bar meter("4/4") step=120bpm', '&v s=saw loop=C4'];
const piece = (...defs: string[]) => [...HEAD, ...defs, '&out map=sample [&l * &v]'].join('\n');
const compile = (text: string) => {
  const r = compileSource(text, undefined, { resolve: resolveSeed });
  expect(
    r.diagnostics.filter((d) => d.severity === 'error').map((d) => d.message),
    text,
  ).toEqual([]);
  return r;
};
const errors = (text: string) =>
  compileSource(text, undefined, { resolve: resolveSeed })
    .diagnostics.filter((d) => d.severity === 'error')
    .map((d) => d.message)
    .join(' ');
const events = (text: string, from: number, to: number) => {
  const r = compile(text);
  return eventsBetween(plan(r, codeShifts(r)), from, to - 1e-6);
};
/** What a text plays from `from` to `to` seconds: each note's start (from `from`), pitch and level. */
const notes = (text: string, from: number, to: number) =>
  events(text, from, to)
    .map((e) => `${(e.at - from).toFixed(4)}+${e.dur.toFixed(4)}:${Math.round(12 * Math.log2(e.freq / 261.6256))}@${(e.levels ?? []).reduce((a, l) => a * l.level, 1).toFixed(3)}`)
    .sort();
// (an eighth at 120 bpm)
const STEP = 0.25;
/** Each lap of `moving` is what `still(values)` plays alone, the laps `lengths` steps long, one after the other. */
const laps = (moving: string, still: readonly (readonly [text: string, length: number])[], rounds = 2) => {
  let at = 0;
  for (let i = 0; i < still.length * rounds; i++) {
    const [text, length] = still[i % still.length]!;
    expect(notes(moving, at, at + length * STEP), `lap ${i} of\n${moving}`).toEqual(notes(text, 0, length * STEP));
    at += length * STEP;
  }
};
const at = (name: string, ...values: number[]) => `&${name} step=cycle(&l) ${values.join(' ')}`;

describe('a number that shapes a line moves at its lap: each lap plays as the line with the lap’s number written in (L37)', () => {
  const FORMS: Readonly<Record<string, readonly [(n: string) => string, (n: number) => number]>> = {
    'euclid’s steps': [(n) => `euclid(3, ${n})`, (n) => n],
    'a step’s euclid, hits': [(n) => `0(${n},8)@8`, () => 8],
    'a step’s euclid, hits and steps': [(n) => `0(${n},${n})@${n}`, (n) => n],
    'a repeat': [(n) => `0!${n} 7`, (n) => n + 1],
    'a length': [(n) => `0@${n} 7`, (n) => n + 1],
    'a ratchet': [(n) => `0*${n} 7`, () => 2],
    'a division': [(n) => `0 7/${n} 3`, () => 3],
  };
  it.each(Object.entries(FORMS).filter(([k]) => k !== 'a division'))('%s', (_, [form, length]) => {
    for (const [a, b] of [
      [3, 5],
      [4, 1],
      [2, 7],
    ] as const)
      laps(
        piece(at('n', a, b), `&l step=8n ${form('&n')}`),
        [a, b].map((n) => [piece(`&l step=8n ${form(String(n))}`), length(n)] as const),
      );
  });
  it('a turn, the front of the line to its back; and the two slices that say it for any line', () => {
    const braid = '0 2 4 5 7';
    const turned = (r: number) => [...braid.split(' ').slice(r), ...braid.split(' ').slice(0, r)].join(' ');
    const still = [0, 1, 3].map((r) => [piece(`&l step=8n ${turned(r)}`), 5] as const);
    laps(piece(`&x ${braid}`, at('r', 0, 1, 3), '&l step=8n &x[&r:] &x[:&r]'), still);
  });
  it('a sum of numbers and cells stepped at the lap, held to what the place takes', () => {
    laps(
      piece(at('w', -1, 0, 2), '&n [5 + &w]', '&l step=8n euclid(2, &n)'),
      [4, 5, 7].map((n) => [piece(`&l step=8n euclid(2, ${n})`), n] as const),
    );
    // (a sum below one step is one step)
    laps(
      piece(at('w', -9, 0), '&n [5 + &w]', '&l step=8n euclid(1, &n)'),
      [1, 5].map((n) => [piece(`&l step=8n euclid(1, ${n})`), n] as const),
    );
  });
  it('a walk of no depth leaves the line as it is written', () => {
    const still = piece('&l step=8n euclid(5, 16)');
    const walked = piece('&drift 0', '&w step=cycle(&l) seed=3 brown(16, .3, -1..1)', '&n [16 + &w * &drift]', '&l step=8n euclid(5, &n)');
    expect(notes(walked, 0, 16)).toEqual(notes(still, 0, 16));
  });
  it('more hits than steps strike every step, as a walk past the length does', () => {
    expect(notes(piece('&l step=8n euclid(9, 8)'), 0, 4)).toEqual(notes(piece('&l step=8n euclid(8, 8)'), 0, 4));
    expect(notes(piece('&l step=8n 0(9,8)@8'), 0, 4)).toEqual(notes(piece('&l step=8n 0(8,8)@8'), 0, 4));
  });
  it('a number that moves anywhere else than at the lap says where it does', () => {
    expect(errors(piece('&n step=4n 3 5', '&l step=8n euclid(3, &n)'))).toMatch(/moves .* at the line's lap/);
  });
  it('the Euclid recipe’s drift: lengths differ from lap to lap and stay within it', () => {
    const t = piece('&w step=cycle(&l) seed=2 brown(16, .3, -1..1)', '&n [16 + &w * 4]', '&l step=16n euclid(1, &n)');
    const starts = events(t, 0, 40).map((e) => e.at);
    const lengths = starts.slice(1).map((s, i) => Math.round((s - starts[i]!) / 0.125));
    expect(new Set(lengths).size).toBeGreaterThan(2);
    expect(lengths.every((n) => n >= 12 && n <= 20)).toBe(true);
  });
});

describe('a line’s own swing leans the pairs of its own steps (#1332)', () => {
  const starts = (text: string, to = 2) => events(text, 0, to).map((e) => +e.at.toFixed(4));
  it('on eighths an eighth is late, on sixteenths a sixteenth, by the share of the pair', () => {
    expect(starts(piece('&l step=8n swing=.6 0 1 2 3'), 1)).toEqual([0, 0.3, 0.5, 0.8]);
    expect(starts(piece('&l step=16n swing=.7 0 1 2 3'), 0.5)).toEqual([0, 0.175, 0.25, 0.425]);
  });
  it('a clock that swings swings what it steps, two of them each their own; at .5 they are straight', () => {
    const two = (a: number, b: number) =>
      [...HEAD, `&c1 step=8n swing=${a} 0`, `&c2 step=16n swing=${b} 0`, '&l step=&c1 0 1', '&m step=&c2 12 13', '&out map=sample [&l * &v, &m * &v]'].join('\n');
    const of = (text: string, above: boolean) =>
      events(text, 0, 0.5)
        .filter((e) => e.freq > 400 === above)
        .map((e) => +e.at.toFixed(4));
    expect(of(two(0.6, 0.75), false)).toEqual([0, 0.3]);
    expect(of(two(0.6, 0.75), true)).toEqual([0, 0.1875, 0.25, 0.4375]);
    const straight = two(0.5, 0.5);
    expect(notes(straight, 0, 4)).toEqual(notes(straight.replaceAll(' swing=0.5', ''), 0, 4));
  });
  it('replaces the meter’s swing on that line, and leaves the meter’s on the others', () => {
    const t = ['&bar meter("4/4") step=120bpm swing=8n:.66', '&v s=saw loop=C4', '&l step=8n swing=.55 0 1', '&m step=8n 12 13', '&out map=sample [&l * &v, &m * &v]'].join('\n');
    expect(
      events(t, 0, 0.5)
        .map((e) => +e.at.toFixed(3))
        .sort(),
    ).toEqual([0, 0, 0.275, 0.33]);
  });
});

describe('a chord’s levels, one for each of its notes (#1332)', () => {
  const t = (levels: string, chord = '[0,4,7]') => [...HEAD, `&l step=4n ${chord} 2`, `&a map=amp step=4n ${levels} 1`, '&out map=sample [&l * &a * &v]'].join('\n');
  const levels = (text: string) => notes(text, 0, 0.5).map((n) => n.split(':')[1]);
  it('each note its own, in the order written', () => {
    expect(levels(t('[1,.5,.25]')).sort()).toEqual(['0@1.000', '4@0.500', '7@0.250'].sort());
    expect(levels(t('[1,.5,.25]', '[7,0,4]')).sort()).toEqual(['7@1.000', '0@0.500', '4@0.250'].sort());
  });
  it('the last is every note’s past it', () => {
    expect(levels(t('[1,.5]')).sort()).toEqual(['0@1.000', '4@0.500', '7@0.500'].sort());
  });
  it('one level is every note’s', () => {
    expect(levels(t('.5')).sort()).toEqual(['0@0.500', '4@0.500', '7@0.500'].sort());
  });
});

describe('a choice in a braid left free (#1332)', () => {
  it('free([0|4|7] ~) plays as it does written out', () => {
    const t = (braid: string) => piece(`&l step=8n ${braid}`);
    expect(notes(t('free([0|4|7] ~ [0|12] 2)'), 0, 16)).toEqual(notes(t('[0|4|7] ~ [0|12] 2'), 0, 16));
    expect(new Set(events(t('free([0|4|7])'), 0, 8).map((e) => Math.round(e.freq))).size).toBe(3);
  });
});

describe('a ratchet a cell counts opens wherever its line is read (#1330)', () => {
  it('in a line of levels: [1 .5]*&r is [1 .5]*3 at 3', () => {
    const t = (r: string, ...defs: string[]) => [...HEAD, ...defs, '&l step=16n 0!16', `&a map=amp step=4n [1 .5]*${r} 1`, '&out map=sample [&l * &a * &v]'].join('\n');
    for (const n of [1, 2, 3, 4]) expect(notes(t('&r', `&r ${n}`), 0, 4)).toEqual(notes(t(String(n)), 0, 4));
    expect(notes(t('&r', '&r 1'), 0, 4)).not.toEqual(notes(t('&r', '&r 2'), 0, 4));
  });
  it('stepped: each beat its own count', () => {
    const t = (a: string, ...defs: string[]) => [...HEAD, ...defs, '&l step=16n 0!16', `&a map=amp step=4n ${a}`, '&out map=sample [&l * &a * &v]'].join('\n');
    expect(notes(t('[1 .5]*&r', '&r step=4n 1 2'), 0, 4)).toEqual(notes(t('[1 .5] [1 .5]*2'), 0, 4));
  });
});

describe('a step’s count and its chance are read from a cell in a bracket as well, and however the line is spaced (#1344, #1345)', () => {
  const R = '&r step=1m 2 3';
  const written = (form: (n: number) => string) => {
    for (const [i, n] of [2, 3, 2].entries())
      expect(notes(piece(`&l step=4n ${form(0)}`.replace(/@R/g, '&r'), R), 2 * i, 2 * i + 2)).toEqual(notes(piece(`&l step=4n ${form(0)}`.replace(/@R/g, String(n))), 0, 2));
  };
  it.each(['7*@R 5', '[[7*@R] 5]', '<7*@R 5>', '<7*@R 5 >', '<2 0*@R>', '<2 0*@R >', '<2 <3 0*@R>>'])('%s: the count written in', (line) => {
    // (an alternation is two or four laps of a beat, so a bar holds whole turns)
    written(() => line);
  });
  it('a choice of one plays the count its option has', () => {
    const own = (n: number) => notes(piece(`&l step=4n [7*${n}|4]`), 0, 2).length;
    const moving = notes(piece('&l step=4n [7*&r|4]', '&r 3'), 0, 2);
    expect(moving).toEqual(notes(piece('&l step=4n [7*3|4]'), 0, 2));
    expect(own(3)).toBeGreaterThan(4);
  });
  it.each(['*', '/', '!', '@', '?'])('%s before > reads as before a space', (op) => {
    for (const k of op === '?' ? ['.5'] : ['2', '3', '2 3'])
      expect(notes(piece(`&l step=8n <2 0${op}&k>`, `&k ${k.includes(' ') ? 'step=cycle(&l) ' : ''}${k}`), 0, 8)).toEqual(
        notes(piece(`&l step=8n <2 0${op}&k >`, `&k ${k.includes(' ') ? 'step=cycle(&l) ' : ''}${k}`), 0, 8),
      );
  });
  it('a whole line in brackets with a product is a value, and says it starts no notes', () => {
    for (const line of ['[7*&r]', '[&r + 2]']) {
      const said = compileSource(piece(`&l step=4n ${line}`, '&r 2')).diagnostics.map((d) => d.message);
      expect(said.join(' '), line).toContain('&l starts no notes on &v');
    }
    expect(errors(piece('&l step=4n [7*&r] 5', '&r 2'))).toContain('stands alone, 7*&r');
  });
  it('a count at a half is the same on every lap (#1348)', () => {
    // (ramps under a line that reads each step of theirs at k places, half way between them among those)
    let pairs = 0;
    for (const step of [0.7, 1, 1.1, 1.3, 1.7])
      for (const [braid, n] of [
        ['1 2', 2],
        ['1 2 4', 3],
        ['2 3 1', 3],
      ] as const)
        for (const k of [2, 6]) {
          pairs++;
          const own = step * k;
          const starts = events(['&v s=saw loop=C4', `&r ramp step=${step} ${braid}`, `&l step=${Number(own.toFixed(6))} 0*&r`, '&out map=sample [&l * &v]'].join('\n'), 0, 40).map(
            (e) => e.at,
          );
          const all = Array.from({ length: Math.floor(40 * own) - 1 }, (_, i) => starts.filter((t) => t * own > i - 1e-6 && t * own < i + 1 - 1e-6).length);
          expect(Math.max(...all)).toBeGreaterThan(1);
          all.forEach((c, i) => expect(c, `${braid} at ${step} under ${own}, step ${i}`).toBe(all[i % (n * k)]));
        }
    expect(pairs).toBe(30);
  });
});

describe('a line of chords whose ratchet a cell counts, read by another line (#1341)', () => {
  // (the count moves each bar: two chords, each struck once or twice)
  const CH = (n: string) => `&ch step=2n [[0,4,7] [5,9,12]]*${n}`;
  it.each([
    ['over=', (n: string) => [CH(n), '&l over=&ch step=8n 0 1 2 1']],
    ['over= with gaps', (n: string) => [`&ch step=2n [[0,4,7] ~ [5,9,12]]*${n}`, '&l over=&ch gaps step=16n 0 1 2 1']],
    ['on=', (n: string) => ['&key major', CH(n), '&l over=&key on=&ch step=8n [0,2,4]']],
    ['a pitch sum', (n: string) => [`${CH(n)} hold`, '&l step=8n 0 12']],
  ] as const)('%s: each bar as the count written in', (name, form) => {
    const text = (n: string, ...more: string[]) => {
      const t = piece(...form(n), ...more);
      return name === 'a pitch sum' ? t.replace('[&l * &v]', '[(&l + &ch) * &v]') : t;
    };
    const moving = text('&q', '&q step=1m 1 2 3 1');
    for (const [bar, n] of [1, 2, 3, 1, 1, 2].entries()) expect(notes(moving, 2 * bar, 2 * bar + 2), `bar ${bar}`).toEqual(notes(text(String(n)), 0, 2));
  });
});

describe('a ramp through an alternation (#1347)', () => {
  it.each([
    ['<.4 .1 .2>', [0.4, 0.1, 0.2]],
    ['<.4 .1>', [0.4, 0.1]],
    ['<.4 .1 .2> .3', [0.4, 0.3, 0.1, 0.3, 0.2, 0.3]],
    ['<.4 .1> <.2 .3 .5>', [0.4, 0.2, 0.1, 0.3, 0.4, 0.5, 0.1, 0.2, 0.4, 0.3, 0.1, 0.5]],
    ['<.4 [.1 .2]>', [0.4, 0.1]],
  ])('%s passes through the value of each step on each lap', (braid, each) => {
    const text = `&v s=saw loop=C4\n&q ramp map=amp step=1 ${braid}\n&l step=1 0\n&out map=sample [&l * &v * &q]`;
    const played = events(text, 0, 3 * each.length);
    expect(played).toHaveLength(3 * each.length);
    played.forEach((e, i) => {
      expect(e.levels[0]!.level, `second ${i}`).toBeCloseTo(each[i % each.length]!, 9);
      // (and it ends the second where the next begins)
      expect(e.levels.at(-1)!.level, `second ${i}, its end`).toBeCloseTo(each[(i + 1) % each.length]!, 5);
    });
  });
});

describe('a part of a piece and what is held across its steps', () => {
  const HEADS = '&v s=saw loop=C4\n&parts step=1 &ver &cho';
  it('a level stepped by a section that starts again starts again under a held note (#1346)', () => {
    const text = `${HEADS}\n&plan over=&parts restart=restart step=1 0 1\n&q map=amp step=&cho*4 .1 .2 .3 .4 .5 .6 .7\n&l step=.5 0\n&out map=sample [&l * &v * &q]`;
    const held = events(text, 0, 4);
    expect(held).toHaveLength(2);
    held.forEach((e, k) => {
      const at = (t: number) => e.levels.filter((l) => l.at <= e.at + t + 1e-6).at(-1)!.level;
      expect([1.1, 1.3, 1.6, 1.8].map(at), `note ${k}`).toEqual([0.1, 0.2, 0.3, 0.4]);
    });
  });
  it.each([
    ['resume', '1 1 1 1 0', 2],
    ['free', '1 1 1 1 0', 2],
    ['restart', '1 1 1 1 0', 1],
    ['resume', '1', 2],
    ['free', '1', 2],
  ])('restart=%s, plan %s: its first note is %s s long however far is asked for (#1349)', (word, plans, long) => {
    const text = `${HEADS}\n&plan over=&parts restart=${word} step=1 ${plans}\n&l step=&cho*.5 0\n&out map=sample [&l * &v]`;
    for (const to of [0.5, 0.9, 1.1, 3, 12]) expect(events(text, 0, to)[0]!.dur, `to ${to}`).toBeCloseTo(long, 9);
    const whole = notes(text, 0, 12);
    expect([...Array(24).keys()].flatMap((i) => events(text, i / 2, i / 2 + 0.5 + 1e-6).map((e) => `${e.at.toFixed(4)}+${e.dur.toFixed(4)}`)).sort()).toEqual(
      whole.map((n) => n.split(':')[0]).sort(),
    );
  });
});

describe('a piece’s length counts a line of chords read over (#1335)', () => {
  it('two bars of changes under a line of one are two bars', () => {
    const t = [...HEAD, '&changes step=1m [0,4,7] [5,9,12]', '&l step=4n over=&changes 0 1 2 1', '&out map=sample [&l * &v]'].join('\n');
    expect(pieceTime(compile(t)).cycle).toBeCloseTo(4, 6);
  });
});

describe('a lane’s bias, over every step’s chance at once (#1315)', () => {
  const lane = (bias: string, chance: string) =>
    [
      '&bar meter("4/4") step=120bpm',
      '&tick step=16n 0',
      '&v s=saw loop=C4',
      `&t from lane(clock=&tick, voice=&v${bias}, notes=free([0*&t_ratchet?]!16), chance=free(${chance}))`,
      '&out map=sample [&t]',
    ].join('\n');
  const played = (bias: string, chance = '.5!16') => events(lane(bias, chance), 0, 32).length;
  it('at 0 the lane as written; above it busier, below it sparser; at the ends every step and none', () => {
    expect(notes(lane(', bias=0', '.2 .8 .5 .5'), 0, 16)).toEqual(notes(lane('', '.2 .8 .5 .5'), 0, 16));
    const at = [-0.5, -0.25, 0, 0.25, 0.5].map((b) => played(`, bias=${b}`));
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(new Set(at).size).toBe(5);
    expect([at[0], at[4]]).toEqual([0, 256]);
  });
  it('what plays at a bias plays at every busier one: the draws are the lane’s', () => {
    const sets = [-0.3, 0, 0.3].map((b) => new Set(notes(lane(`, bias=${b}`, '.5!16'), 0, 16).map((n) => n.split('+')[0])));
    for (const s of sets[0]!) expect(sets[1]!.has(s)).toBe(true);
    for (const s of sets[1]!) expect(sets[2]!.has(s)).toBe(true);
  });
});
