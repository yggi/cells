/** free(…): a number left to the performer — a slider, a tempo marking, named choices, a text; and a braid (parsed with the cell, cell.ts). */
import type { FreeSpec } from '../ast';
import type { LineScanner } from './scanner';
import { RATE_UNITS, UNIT } from './units';
import { syntax, type Syntax } from './syntax';

/** Tempo markings for free(…): a range in bpm, centred. */
/** The tempo markings a rate's slider can be written as (`free(andante)`), each its range in bpm; it starts at the middle. */
export const TEMPI: Readonly<Record<string, readonly [number, number]>> = {
  largo: [40, 60],
  larghetto: [60, 66],
  adagio: [66, 76],
  andante: [76, 108],
  moderato: [108, 120],
  allegro: [120, 156],
  vivace: [156, 176],
  presto: [168, 200],
};

/** free(…)'s forms. */
export const FREE_SYNTAX: readonly Syntax[] = [
  syntax(
    'free',
    'free(v, lo..hi)',
    'A number left to the performer: a slider from lo to hi, starting at v. Wherever a number is written (decision 078): an attribute (a rate with its units: free(90bpm, 60..240)), a scan, a gain in a mix, a step, a count, a pick; its range within the place’s.',
    ['&bar meter("4/4") step=free(90bpm, 60..240)', '&lead s=saw loop=C4 lpf=free(1200, 200..5000)', '&key step=cycle(&theme) shift=free(0, 0..11)'],
    'free.md',
  ),
  syntax(
    'free',
    'free(v, lo..hi, unit=bpm)',
    'A rate’s slider in the core’s numbers, a second, its unit an argument: free(2, 1.5..2.5, unit=bpm) is free(120bpm, 90..150), the same slider shown in bpm. The core writes a slider so (decision 069); written after the number, the unit is its sugar.',
    ['&tempo step=free(2, 1.5..2.5, unit=bpm)'],
    'free.md',
  ),
  syntax(
    'free',
    'free(marking)',
    `A rate as a tempo marking, a slider over its range: ${Object.entries(TEMPI)
      .map(([k, [lo, hi]]) => `${k} ${lo}–${hi}`)
      .join(', ')} (bpm).`,
    ['&bar meter("4/4") step=free(andante)'],
    'free.md',
  ),
  syntax(
    'free',
    'free(v, lo..hi, "names")',
    'Named choices: the names spread evenly over the range (one per value, or every 2nd …), shown instead of the numbers.',
    ['&bar meter(free(2, 0..3, "2/4 3/4 4/4 6/8")) step=90bpm'],
    'free.md',
  ),
  syntax(
    'free',
    'free(…, label="name")',
    'The control’s own name, last: what a frontend shows for it in place of what it sets. On a slider, a marking, a note, named choices or a text; a braid left free is its cell’s whole braid, named by the cell’s label=. Its address stays.',
    ['&bar meter("4/4") step=free(andante, label="pace")', '&lead s=saw loop=C4 lpf=free(1200, 200..5000, label="tone")'],
    'free.md',
  ),
  syntax(
    'free',
    'free(0 2 4 ~ …)',
    "A braid left to the performer: it plays as written until a take recorded from the keys (MIDI in, the computer's, the on-screen ones) is held in its place; Keep writes the take. Only as a cell's whole braid; its length in steps is the frame a take fills. Steps are numbers, rests and chords, held (@n) or repeated (!n).",
    ['&riff over=&key step=16n free(0 2 4 ~ 4 2 0 ~)'],
    'free.md',
  ),
  syntax('free', 'free("text")', 'A text left to the performer: a field to type in (for spell(…)).', ['&dial spell(free("867 5309"), &keys, "1 2 3 4 5 6 7 8 9 0")'], 'free.md'),
];

/** Why a braid left free stands only as a cell's whole braid (decision 018). */
export const FREE_BRAID_WHOLE = "free(0 2 4 ~ …), a braid left to the performer, is a cell's whole braid: &riff over=&key free(0 2 4 ~), with nothing else as its braid";

/** A number in free(…): a decimal, or a fraction of whole numbers (`free(2/3, 1/2..3/4)`, a share as swing= writes one: #645). */
const NUMBER = /-?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)(?:\/[1-9][0-9]*)?/y;
const numberOf = (text: string): number => {
  const [n, d] = text.split('/');
  return d === undefined ? parseFloat(n!) : parseFloat(n!) / Number(d);
};

/** A control's own name, the last of a free()'s arguments: `, label="inversion"` (decision 147); null where it has none. */
function readLabel(s: LineScanner): string | null {
  if (s.match(/,\s*label=/y) === null) return null;
  const at = s.i;
  const q = s.match(/"[^"]*"/y);
  const label = q?.slice(1, -1).trim();
  if (!label) s.fail('label= is the control\u2019s name, in quotes: free(0, -3..3, label="inversion")', at, Math.max(1, q?.length ?? 1));
  // (a text's rewrites find a free()'s end by its parenthesis)
  if (/[()]/.test(label!)) s.fail('label= is a name with no parentheses: free(0, -3..3, label="inversion")', at, q!.length);
  s.skipSpace();
  return label!;
}

/**
 * free(default, lo..hi) or free(marking) at the scanner (it's at 'free'):
 * the value, its range, and where it's written. `units`: what the value may
 * carry (a rate: bpm, hz, k).
 */
export function parseFree(s: LineScanner, key: FreeSpec['key'], units: boolean, extra: { param?: string; sets?: string; whole?: true; played?: true } = {}): FreeSpec {
  const start = s.i;
  if (s.match(/free\(/y) === null) s.fail('free(…)');
  s.skipSpace();
  // a text left free: free("867 5309") — a field to type in (for spell(…))
  if (s.peek() === '"') {
    const q = s.match(/"[^"]*"/y)!;
    s.skipSpace();
    const label = readLabel(s);
    s.expect(')', `')' to close free("…")`);
    const spec: FreeSpec = {
      key: 'text',
      ...(extra.sets ? { sets: extra.sets } : {}),
      ...(label === null ? {} : { label }),
      value: 0,
      unit: '',
      lo: 0,
      hi: 0,
      span: s.place(start),
      text: q.slice(1, -1),
    };
    s.frees.push(spec);
    return spec;
  }
  // a braid left free (free(0 2 4 ~)) belongs to a cell's whole braid, not here (a mix, a pick, spell(…), an attribute)
  if (/(?:~|\[|-?[0-9.]+[#b]*(?:[@!*][0-9]+)?\s+[^\s,])/y.test(s.text.slice(s.i)) || /^-?[0-9.]+[#b]*\)/.test(s.text.slice(s.i))) s.fail(FREE_BRAID_WHOLE, start, s.i - start);
  // a key, a tonic, a turn of the 12 by name: free(D) — a pitch class, chosen from the twelve by their names
  const at = s.i;
  const named = key === 'shift' || key === 'tonic' ? s.noteName() : null;
  // (a key is a pitch class: an octave written with it says nothing)
  if (named !== null && /[0-9]/.test(s.text.slice(at, s.i)))
    s.warn(`free(${s.text.slice(at, s.i)}): a key is a pitch class — the octave is left out: free(${s.text.slice(at, s.i).replace(/-?[0-9]+$/, '')})`, at, s.i - at);
  const word = named === null ? s.match(/[a-z]+/y) : null;
  let value: number;
  let unit = '';
  let lo: number;
  let hi: number;
  let names: string[] | undefined;
  if (named !== null) {
    value = ((named % 12) + 12) % 12;
    [lo, hi] = [0, 11];
    names = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  } else if (word !== null) {
    const range = TEMPI[word];
    // (a marking is a rate's: not a turn, a gain, a tonic, nor a count, a whole place's of decision 078)
    if (!range || key === 'shift' || key === 'stride' || key === 'gain' || key === 'tonic' || extra.whole)
      s.fail(`free(${word}): a tempo marking (${Object.keys(TEMPI).join(', ')}) — for a rate`, start, s.i - start);
    [lo, hi] = range;
    value = Math.round((lo + hi) / 2);
    unit = 'bpm';
  } else {
    const n = s.match(NUMBER);
    if (n === null) s.fail('free(default, lo..hi), like free(90bpm, 60..240) or free(.8, 0..1)');
    value = numberOf(n);
    if (units) unit = s.match(UNIT) ?? '';
    s.skipSpace();
    s.expect(',', `',' then the range, like free(${n}${unit}, 60..240)`);
    s.skipSpace();
    const a = s.match(NUMBER);
    if (s.match(/\.\./y) === null) s.fail('a range lo..hi, like 60..240');
    const b = s.match(NUMBER);
    if (a === null || b === null) s.fail('a range lo..hi, like 60..240');
    lo = numberOf(a);
    hi = numberOf(b);
    if (!(lo < hi)) s.fail(`free(…): the range runs low to high (${lo}..${hi})`, start, s.i - start);
    if (value < lo || value > hi) s.fail(`free(…): ${value} is outside ${lo}..${hi}`, start, s.i - start);
  }
  s.skipSpace();
  // a rate's unit as an argument, its numbers in the core's (a second): free(2, 1.5..2.5, unit=bpm) is free(120bpm, 90..150),
  // the slider the same, its unit the performer's (decision 069, sliders: the owner's (a); the unit written inline is sugar)
  const unitArg = () => {
    if (!/,\s*unit=/y.test(s.text.slice(s.i))) return;
    const comma = s.i;
    s.i++;
    s.skipSpace();
    s.match(/unit=/y);
    const u = s.match(/[a-z]+/y) ?? '';
    const known = u ? RATE_UNITS[u] : undefined;
    if (!units || !known) s.fail(units ? `unit=${u}: a rate's unit (${Object.keys(RATE_UNITS).join(', ')})` : `unit=: a unit is for a rate (step=, loop=)`, comma, s.i - comma);
    if (unit) s.fail(`free(…${unit}, …, unit=${u}): the unit is given twice — written after the number, or as unit= with the numbers a second`, comma, s.i - comma);
    const back = (n: number) => +((n * known!.per) / known!.times).toPrecision(12);
    [value, lo, hi] = [back(value), back(lo), back(hi)];
    unit = u;
    s.skipSpace();
  };
  unitArg();
  // named choices: free(5, 0..15, "1 2 3 A …") — the names spread evenly over the range, a keypad
  let labels: string[] | undefined;
  if (s.peek() === ',' && !/^,\s*(?:unit|label)=/.test(s.text.slice(s.i))) {
    s.i++;
    s.skipSpace();
    const q = s.match(/"[^"]*"/y);
    if (q === null) s.fail('names for the choices, in quotes: free(0, 0..3, "a b c d")');
    labels = q!.slice(1, -1).trim().split(/\s+/).filter(Boolean);
    const gap = labels.length > 1 ? (hi - lo) / (labels.length - 1) : 0;
    // a key by name has the twelve pitch names as its choices (names of its own would make a control of too few); other
    // names spread evenly over the range: one per value, or every 2nd (chords of two in a table) …
    if (named !== null) {
      const comma = s.text.lastIndexOf(',', s.i - q!.length);
      s.warn(
        `free(${s.text.slice(at, comma).trim()}, ${q}): a key by name has the twelve pitch names as its choices, so these names are ignored (names of your own go on a range: free(3, 0..11, "…"))`,
        comma,
        s.i - comma,
      );
      labels = undefined;
    } else if (!Number.isInteger(lo) || !Number.isInteger(hi) || labels.length < 2 || !Number.isInteger(gap) || gap < 1)
      s.fail(
        `free(…, "${labels.join(' ')}"): the names spread evenly over ${lo}..${hi} — ${labels.length} names need ${labels.length - 1} equal whole steps (${lo}..${lo + labels.length - 1}, or every 2nd: ${lo}..${lo + 2 * (labels.length - 1)})`,
        start,
        s.i - start,
      );
    s.skipSpace();
  }
  unitArg();
  const label = readLabel(s);
  s.expect(')', `')' to close free(…)`);
  labels ??= names;
  const spec: FreeSpec = {
    key,
    value,
    unit,
    lo,
    hi,
    span: s.place(start),
    ...(extra.param !== undefined ? { param: extra.param } : {}),
    ...(extra.sets !== undefined ? { sets: extra.sets } : {}),
    ...(label === null ? {} : { label }),
    ...(extra.whole ? { whole: true as const } : {}),
    ...(extra.played ? { played: true as const } : {}),
    ...(labels ? { labels } : {}),
    ...(named !== null ? { byName: true as const } : {}),
  };
  s.frees.push(spec);
  return spec;
}
