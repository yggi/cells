/** The values with a syntax of their own: step= and loop= (rates, clocks, chains), map= (kinds, grids, tables). */
import type { MapSpec, RateOp, Ref, StepSpec, Tap } from '../ast';
import type { LineScanner } from './scanner';
import { NUMBER_PLACES } from './numbers';
import { syntax, type Syntax } from './syntax';
import { perSecond, RATE_UNITS, UNIT } from './units';
import { MAX_EVENTS } from '../program';

/** step= and loop=: what moves a cell — the forms besides the units. */
export const STEP_SYNTAX: readonly Syntax[] = [
  syntax(
    'rate',
    'step=r · loop=r',
    "step= moves a cell a step at a time, r steps a second, each step a note; loop= turns its whole braid r times a second (the rate of step=r·k for k steps) and reads it as a signal, each value held, no note started each step: a bend, a waveform, a voice's frequency (a voice alone sounds as one held note, &a loop=A4) (decision 068: dilate, then a held ramp). One of the two.",
    ['&tune step=2 0 2 4', '&lead loop=261.63 0 1'],
    'time.md',
  ),
  syntax(
    'rate',
    'loop=NAME',
    'A value from the environment: SAMPLE_RATE, A4, or a note name (C4, F#3, Bb2) as its frequency.',
    ['&lead s=saw loop=C4', '&out loop=SAMPLE_RATE map=sample &mix'],
    'time.md',
  ),
  syntax('rate', 'step=&x · loop=&x', 'Driven by another cell: a step (or a whole turn) per step of &x.', ['&tune step=&bar 0 2 4'], 'time.md'),
  syntax('rate', 'step=cycle(&x)', 'A step per cycle of &x (each time its braid comes round).', ['&key step=cycle(&theme) stride=7'], 'time.md'),
  syntax(
    'rate',
    'step=x%n',
    "Where a clock comes round (decision 113): after n of its own steps, step=cycle(&theme)%12; on a tap after n bars, step=16n%2m (the bar's own steps are bars: step=1m%4). Its steps begin again there, and a turning table's turns with them, climbing until then. n may be a cell: one number is its count, a stepped line where it comes round (decision 121): step=16n%&chords begins the braid again at each strike of &chords, cut at the next, on one clock or two taps of one meter.",
    [
      '&key step=cycle(&theme)%12 stride=2',
      '&harm over=&key step=1m%4 [0,2,4] [3,5,7] [4,6,8] [0,2,4]',
      '&clave step=16n%2m 0 ~!5 0',
      '&arp over=&chords step=16n%&chords 0 2 1 2',
    ],
    'time.md',
  ),
  syntax(
    'rate',
    'step=&x*n · step=&x/n · step=&x*n/d',
    "A chain read left to right, as Strudel's fast and slow: *n n steps per step of &x, /n one per n steps; *3/2 is three per two (triplets).",
    ['&fast step=&clock*2 0 1', '&trip step=&clock*3/2 0 2 4'],
    'time.md',
  ),
  syntax(
    'rate',
    'step=pulse · step=beat · step=pulse*k · step=beat*k',
    "A tap of the piece's main meter (decision 040): each pulse (the numerator: 7/8 has seven), each beat (what is counted: 6/8 has two, 7/8 three unequal), or each in k equal steps; it comes round at the bar.",
    ['&tune step=pulse 0 2 4', '&hats step=pulse*2 0!8', '&chords step=beat [0,2,4]'],
    'time.md',
  ),
  syntax(
    'rate',
    'step=16n · step=8t · step=4n. · step=1m',
    'A tap by note value: 1n 2n 4n 8n 16n 32n, triplets (4t 8t 16t), dotted (2n. 4n. 8n.), the bar (1m); one longer than what is left of the bar is cut at the bar line. %nm runs it n bars before it comes round (step=1m%n: the bar’s steps are bars).',
    ['&drums step=16n 0 ~ 1 ~', '&tresillo step=4n. 0 0 0', '&roots step=1n%4m 0 5 7'],
    'time.md',
  ),
  syntax(
    'rate',
    'step=lo..hi * &x',
    "A meter's rate moved by cells (decision 130): the range in a rate's unit, read at each 64n of the bar and held to the next; a note's end at the tempo where it starts.",
    ['&bar meter("4/4") step=60..180bpm * &take'],
    'time.md',
  ),
  syntax('rate', 'step=&m:16n', 'A tap of another meter than the main one: step=&m:pulse, &m:beat*3, &m:8n.', ['&comp step=&bar2:8n 0 2'], 'time.md'),
  syntax(
    'rate',
    'step=free(r, lo..hi) · step=free(marking)',
    'A rate left free: a slider, with units (free(90bpm, 60..240)), or a tempo marking (free(adagio)).',
    ['&bar meter("4/4") step=free(90bpm, 60..240)', '&bar meter("4/4") step=free(adagio)'],
    'free.md',
  ),
];

/** Whether a tap's word starts here (a time parameter reads one as a length: delaytime=8n). */
export const atTap = (s: LineScanner): boolean => /^(?:pulse|beat|1m|(?:1|2|4|8|16|32|64)(?:n\.?|t))(?![A-Za-z0-9_.])/.test(s.text.slice(s.i));

/** A tap's word (decision 040): pulse, beat, a note value (16n, 8t, 4n.) or the bar (1m); null if there is none here. */
function tapWord(s: LineScanner): Tap | null {
  const w = s.match(/(?:pulse|beat|1m|(?:1|2|4|8|16|32|64)(?:n\.?|t))(?![A-Za-z0-9_.])/y);
  if (w === null) return null;
  if (w === 'pulse' || w === 'beat') return { written: w, kind: w };
  if (w === '1m') return { written: w, kind: 'bar' };
  const n = parseInt(w, 10);
  const whole = w.endsWith('.') ? 3 / (2 * n) : w.endsWith('t') ? 2 / (3 * n) : 1 / n;
  return { written: w, kind: 'note', whole };
}

/** A chain of *n and /n, read left to right: *2 twice per step, /2 once per two steps, *3/2 three per two. */
function rateChain(s: LineScanner): { ratio: number; chain: RateOp[] } {
  let ratio = 1;
  const chain: RateOp[] = [];
  while (s.peek() === '*' || s.peek() === '/') {
    const op = s.text[s.i++];
    const at = s.i;
    const f = s.freeNumber(NUMBER_PLACES.by);
    const n = f === null ? s.match(/[0-9]+(?:\.[0-9]+)?|\.[0-9]+/y) : String(f);
    if (n === null || !(parseFloat(n) > 0)) s.fail(`a positive number after ${op}`, at);
    ratio = op === '*' ? ratio * parseFloat(n) : ratio / parseFloat(n);
    chain.push({ op: op === '*' ? '×' : '÷', n: parseFloat(n!) });
  }
  return { ratio, chain };
}

const MOVED_RATE = /(-?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+))\.\.(-?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+))([A-Za-z]*)(?=\s*\*\s*&)/y;

/**
 * A meter's rate moved by cells (#1102): `step=60..140bpm * &take`, a range in a rate's units scaled by cells, read at
 * each 64n of the meter (`clocking.ts`); a line's own, read at each of its steps, and a body's tuning, `loop=434..446hz *
 * &take` (#1145). The rate held, where there is no time, is the range's first end. Null where no range scaled by a cell
 * starts here.
 */
function movedRate(s: LineScanner, start: number, whole = false): StepSpec | null {
  MOVED_RATE.lastIndex = s.i;
  const m = MOVED_RATE.exec(s.text);
  if (!m) return null;
  const unit = m[3]!;
  const what = whole ? 'loop' : 'step';
  if (unit && !(unit in RATE_UNITS)) s.fail(`${what}=${m[0]}: ${unit} is no rate's unit (${Object.keys(RATE_UNITS).join(', ')})`, start, m[0].length);
  const lo = parseFloat(m[1]!);
  const hi = parseFloat(m[2]!);
  if (!(lo > 0 && hi > 0)) s.fail(`${what}=${m[0]}: a rate moved by cells is positive at both ends — ${what}=${whole ? '434..446hz' : '60..140bpm'} * &take`, start, m[0].length);
  s.i += m[0].length;
  const factors: Ref[] = [];
  for (;;) {
    const save = s.i;
    s.skipSpace();
    if (s.peek() !== '*') {
      s.i = save;
      break;
    }
    s.i++;
    s.skipSpace();
    factors.push(s.cellRef(`a cell after *, like ${what}=${whole ? '434..446hz' : '60..140bpm'} * &take`, `in ${what}=`));
  }
  const span = s.span(start);
  return { whole, kind: 'rate', perSecond: perSecond(lo, unit), span, moves: { range: [lo, hi], unit, factors, span } };
}

export function parseStep(s: LineScanner, whole: boolean): StepSpec {
  const start = s.i;
  const what = whole ? 'loop' : 'step';
  const tap = tapWord(s);
  if (tap) return { whole, kind: 'tap', meter: null, tap, ...rateChain(s), span: s.span(start) };
  // (and a body's tuning, `loop=434..446hz * &k`, #1145: the compiler says where else a lap's rate can't move)
  const moved = movedRate(s, start, whole);
  if (moved) return moved;
  const f = s.free(whole ? { ...NUMBER_PLACES.rate, key: 'loop' } : NUMBER_PLACES.rate);
  if (f !== null) {
    const rate = perSecond(f.value, f.unit);
    if (!(rate > 0)) s.fail('A rate must be positive', start, s.i - start);
    return { whole, kind: 'rate', perSecond: rate, span: s.span(start), free: f };
  }
  const rate = s.match(/[0-9]+(?:\.[0-9]+)?|\.[0-9]+/y);
  if (rate !== null) {
    const r = perSecond(parseFloat(rate), s.match(UNIT));
    if (!(r > 0)) s.fail('A rate must be positive', start, s.i - start);
    // (a number run into letters that are no unit, 3n, 16x, 4n..: it was meant as a tap, and none reads that)
    if (/[A-Za-z.]/.test(s.peek())) {
      const token = /^[^\s,\])]+/.exec(s.text.slice(start))![0];
      s.fail(
        /^[0-9.]+m?s$/.test(token)
          ? `${what}=${token} is a length, and ${what}= is how often: ${what}=${+(1 / (parseFloat(token) / (token.endsWith('ms') ? 1000 : 1))).toFixed(6)}, times a second`
          : `${what}=${token} is no rate or tap: a tap reads a note value (1n 2n 4n 8n 16n 32n), a triplet (4t 8t 16t), a dotted one (2n. 4n. 8n.), 1m, pulse, beat, or another meter's (&bar2:16n)`,
        start,
        token.length,
      );
    }
    return { whole, kind: 'rate', perSecond: r, span: s.span(start) };
  }
  const env = s.match(/[A-Z](?:[#b]?-?[0-9]+|[A-Z0-9_]*)(?![A-Za-z0-9_#])/y);
  if (env !== null) return { whole, kind: 'env', name: env, span: s.span(start) };
  if (s.peek() === '{') s.fail('{&x} is now written cycle(&x)');
  const cycle = s.match(/cycle\(/y) !== null;
  const driver = s.cellRef(cycle ? 'a cell inside cycle( ), like cycle(&theme)' : `a cell or a rate after ${what}=, like ${what}=&meter`, `in ${what}=`, true);
  if (driver.pick || driver.shift) s.fail(`${what}= takes a whole cell`, driver.span.col - 1, driver.span.len);
  if (cycle) s.expect(')', `')' to close cycle(&${driver.name})`);
  // a tap of a named meter: step=&bar2:16n
  if (!cycle && s.peek() === ':') {
    s.i++;
    const named = tapWord(s);
    if (!named) s.fail(`&${driver.name}: taps a meter by pulse, beat or a note value (&${driver.name}:pulse, &${driver.name}:beat, &${driver.name}:16n, &${driver.name}:1m)`);
    return { whole, kind: 'tap', meter: driver, tap: named!, ...rateChain(s), span: s.span(start) };
  }
  return { whole, kind: 'driven', driver, cycle, ...rateChain(s), span: s.span(start) };
}

type MapWord = Exclude<MapSpec['kind'], 'table' | 'edo' | 'midi'> | 'edo' | 'midi';
/** map=: how a cell's values sound (or what kind of cell it is). The parser reads the words from this table. */
export const MAP_KINDS: Readonly<Record<MapWord, Syntax>> = {
  amp: syntax(
    'map',
    'map=amp',
    'A volume: its values multiply the level (on a voice, the braid as a waveform, its range onto −1…1; the default).',
    ['&accent map=amp step=16n 1 .4 .8 .4'],
    'sound.md',
  ),
  lin: syntax('map', 'map=lin', 'The old spelling of ramp (#782): it reads for a release, with a warning, and Migrate rewrites it.', [], 'sound.md'),
  db: syntax('map', 'map=db', 'A volume in decibels (0 as it is, −6 about half).', ['&fade map=db step=&bar 0 -6 -12'], 'sound.md'),
  adsr: syntax('map', 'map=adsr a d s r', 'An envelope: attack, decay, release in seconds, sustain a level; one per note.', ['&pluck map=adsr .01 .3 .5 .4'], 'sound.md'),
  sample: syntax('map', 'map=sample', 'The sound card: its entries are channels, one (mono) or two (left, right).', ['&out loop=SAMPLE_RATE map=sample &left &right'], 'mix.md'),
  midi: syntax(
    'map',
    'map=midi',
    "A MIDI card: its entries are MIDI channels, in order (~ skips one); a voice only here is sent and heard, at its entry's gain.",
    ['&synth map=midi [&theme * &reed] [&bass * &sub] ~!7 &groove'],
    'midi.md',
  ),
  edo: syntax('map', 'map=edo', 'A grid: n equal steps to the octave, written map=edo(n).', ['&edo19 map=edo(19)'], 'tuning.md'),
  ratios: syntax('map', 'map=ratios', "A grid of ratios: one period's tones, then the period (the last).", ['&just map=ratios 1 9/8 5/4 4/3 3/2 5/3 15/8 2'], 'tuning.md'),
  style: syntax(
    'map',
    'map=style',
    "A style: a point in style space, one value an axis in the table's order (sync harm bite mood, each 0 to 1), or each by its name (sync=.3); it doesn't sound. A pick reads an axis by name: &funk[bite].",
    ['&funk map=style .3 .45 .55 .5', '&funk map=style sync=.3 harm=.45 bite=.55 mood=.5'],
    'style.md',
  ),
  role: syntax(
    'map',
    'map=role',
    'A role: its name is the role, its entries the gates that play it (two entries, two players); a gate no role names plays as written.',
    ['&comp map=role &violin2 &viola'],
    'mix.md',
  ),
};
/** The forms of map= besides the words. */
export const MAP_SYNTAX: readonly Syntax[] = [
  syntax(
    'map',
    'map=ed(r)',
    'A grid: n equal steps to the ratio r (a number or a fraction), written map=ed(n, r): ed(12, 2) the octave, ed(7, 3/2) the fifth.',
    ['&bp map=ed(13, 3)', '&fifths map=ed(7, 3/2)'],
    'tuning.md',
  ),
  syntax(
    'map',
    'map=midi(c) · map=midi(c, p)',
    'A MIDI card on one channel c (1–16), and on output slot p (1–16; the nth output of the MIDI page, 1 the first).',
    ['&drums map=midi(10) &groove', '&keys map=midi(1, 2) [&theme * &reed]'],
    'midi.md',
  ),
  syntax(
    'map',
    'map=style [&x + &(map=style …)] ± r',
    'A style as another plus an offset, a sub-genre of its genre: each axis the sum of the terms that name it, held to the axis; ± r its area on every axis, none a point (decision 146). It is its numbers written out, and follows the style it names.',
    ['&synthPop map=style [&(map=style sync=.3 harm=.4 bite=.5 mood=.7) + &(map=style harm=.05 bite=.05 mood=-.2)] ± .1'],
    'style.md',
  ),
  syntax('map', 'map=&table', 'Each value looked up in a table cell first, then sounded as amp.', ['&shaped loop=220 map=&curve 0 1 2 3'], 'sound.md'),
];
const MAP_WORD = new RegExp(
  Object.keys(MAP_KINDS)
    .sort((a, b) => b.length - a.length)
    .join('|'),
  'y',
);

/** A grid's size, at most MAX_EVENTS (a grid is built step by step: past the cap it would run out of memory first). */
function gridSize(s: LineScanner, n: number, at: number): number {
  if (n > MAX_EVENTS) s.fail(`${n} steps: at most ${MAX_EVENTS.toLocaleString('en')}, the most a grid can hold to its period`, at, String(n).length);
  return n;
}

export function parseMap(s: LineScanner): MapSpec {
  const start = s.i;
  if (s.peek() === '&') {
    const table = s.cellRef('a table cell, like map=&curve', 'after map=');
    if (table.pick || table.shift) s.fail('map= takes a whole table', table.span.col - 1, table.span.len);
    return { kind: 'table', table, span: s.span(start) };
  }
  if (s.match(/sin\b/y)) s.fail('map=sin is gone: write the sine as the braid, sin(12) — or map=&table', start, 3);
  // ed(r): equal divisions of a ratio — a number or a fraction, ed(5), ed(3/2); ed(n, r): n of them, ed(7, 3/2) (#75)
  if (s.match(/ed\(/y)) {
    const ratio = () => {
      const at = s.i;
      const f = s.freeNumber(NUMBER_PLACES.ratio);
      const r = f === null ? s.match(/[0-9]+(?:\.[0-9]+)?(?:\/[0-9]+(?:\.[0-9]+)?)?/y) : String(f);
      const [a, b = '1'] = (r ?? '').split('/');
      const period = parseFloat(a) / parseFloat(b);
      if (r === null || !(period > 1)) s.fail('ed(r) divides a ratio above 1: ed(2) is the octave, ed(3/2) the fifth, ed(7, 3/2) seven steps to it', at);
      return period;
    };
    const at = s.i;
    // (n, then the ratio: n written, or left free, ed(free(7, 5..12), 3/2))
    const sized = /^(?:[0-9]+|free\([^()]*\))\s*,/.test(s.text.slice(s.i)) ? s.int('the steps, ed(n, r)', NUMBER_PLACES.grid, 'steps') : null;
    if (sized !== null) s.match(/\s*,\s*/y);
    const steps = sized === null ? null : gridSize(s, sized, at);
    if (steps !== null && steps < 1) s.fail('ed(n, r): n steps to the ratio, at least 1', at);
    const period = ratio();
    s.expect(')', `')' to close ed(…)`);
    return { kind: 'edo', period, steps, span: s.span(start) };
  }
  const w = s.match(MAP_WORD);
  if (w === null) s.fail(`map= takes ${Object.keys(MAP_KINDS).join(', ')}, ed(r), midi(c, p) or a table cell (&curve)`);
  if (w === 'edo') {
    // edo(n): n equal steps to the octave (#75: the grid's size)
    let steps: number | null = null;
    if (s.peek() === '(') {
      s.i++;
      const at = s.i;
      const f = s.freeNumber(NUMBER_PLACES.grid, 'steps');
      const n = f === null ? s.match(/[0-9]+/y) : String(f);
      if (n === null || parseInt(n, 10) < 1) s.fail('edo(n): n equal steps to the octave, edo(19)', at);
      steps = gridSize(s, parseInt(n!, 10), at);
      s.expect(')', `')' to close edo(…)`);
    }
    return { kind: 'edo', period: 2, steps, span: s.span(start) };
  }
  if (w === 'midi') return parseMidi(s, start);
  return { kind: w as 'amp' | 'lin' | 'sample' | 'adsr' | 'ratios' | 'db' | 'role' | 'style', span: s.span(start) };
}

/** midi, midi(c) or midi(c, p): a MIDI card, its channel (1–16) when all its entries share one, its output slot (1–16, 1 by default). */
function parseMidi(s: LineScanner, start: number): MapSpec {
  if (s.peek() !== '(') return { kind: 'midi', channel: null, port: 1, span: s.span(start) };
  s.i++;
  const whole = (what: string, example: string) => {
    const at = s.i;
    const f = s.freeNumber({ ...NUMBER_PLACES.grid, max: 16 }, what === 'A MIDI channel' ? 'channel' : 'port');
    const n = f === null ? s.match(/[0-9]+(?:\.[0-9]+)?/y) : String(f);
    const v = n === null ? NaN : parseFloat(n);
    if (!(Number.isInteger(v) && v >= 1 && v <= 16)) s.fail(`${what} is a whole number from 1 to 16: ${example}`, at, Math.max(1, n?.length ?? 1));
    return v;
  };
  const channel = whole('A MIDI channel', 'map=midi(10)');
  let port = 1;
  if (s.match(/\s*,\s*/y) !== null) port = whole('A MIDI output slot', 'map=midi(10, 2)');
  s.expect(')', `')' to close midi(…)`);
  return { kind: 'midi', channel, port, span: s.span(start) };
}
