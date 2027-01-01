// What fits the workbench by lines, a collection's (decision 047, points 2 and 3; `fitsAs`): the union of lines, a line given twice kept once and a colliding
// private name renamed; the fit over every (rhythm, meter) pair of the library; two drum bars on one workbench, each
// playing E31's hits as alone; and what it costs.
import { wordOf } from '../engine/renamed';
import { describe, expect, it, vi } from 'vitest';
import e31 from '../../fixtures/jambot-e31.json';
import { compileSource } from '../engine/compile';
import { bodyOf, signatureOf } from '../engine/use';
import { readFrom } from '../engine/parser/use';
import { setTiming } from '../engine/edit';
import { planOf } from '../engine/host';
import { channelTable, midiNote, router, routesOf } from '../engine/midi';
import { windowAt } from '../engine/schedule';
import { cachedCompile, collides, fitsAs, unionOf as unionWithoutJudging, useOn } from './fit';
import { createRepository } from './fragments';
import { headsOf } from './audition';
import { drumCard } from './benches';
import { LIBRARY, resolveSeed } from './library';
import { expand } from '../engine/use';
import { BOSSA_NOVA, FUNK } from './styles';
import { STYLE_FRAGMENTS } from './styles';
import { seedFragments } from './seed';
import { answered } from './answered';

// (the compile counted, for what it costs: the real one, called through)

const METER_FRAGMENTS = seedFragments('meters');
const RHYTHM_FRAGMENTS = seedFragments('rhythms');
const INSTRUMENT_FRAGMENTS = seedFragments('instruments');
const EXPRESSION_FRAGMENTS = seedFragments('expression');
const MODE_FRAGMENTS = seedFragments('modes');
const MELODIC_FRAGMENTS = seedFragments('melodic');
// (the layers of a drum track a form places by the bar, #718 and #720: the fills and the counts)
const LAYER_FRAGMENTS = [...seedFragments('fills'), ...seedFragments('counts')];
const BAND_FRAGMENTS = seedFragments('bands');
const MODULE_FRAGMENTS = seedFragments('modules');
const SONG_FRAGMENTS = seedFragments('songs');
vi.mock('../engine/compile', async (original) => {
  const actual = await original<typeof import('../engine/compile')>();
  return { ...actual, compileSource: vi.fn(actual.compileSource) };
});

/** A collection's text onto a workbench by its lines (`fitsAs`, read as the fragment `x`), and its union. */
const fitOf = (fragment: string, workbench: string) => fitsAs('x', workbench, { resolve: (id) => (id === 'x' ? fragment : resolveSeed(id)) });
const unionOf = (fragment: string, workbench: string) => fitOf(fragment, workbench).union!;

/** A fragment's lines, its signature and its own `from` lines aside: a groove read as a collection's lines (#637). */
const linesAlone = (text: string) =>
  answered(text)
    .split('\n')
    .filter((l) => readFrom(l.trim()) === undefined)
    .join('\n');
/** A meter's lines, as a host puts them on a workbench by hand: its signature aside (decision 065). */
const meterText = (id: string) => bodyOf(METER_FRAGMENTS.find((f) => f.id === id || f.id === wordOf(id))!.text);
const rhythm = (id: string) => RHYTHM_FRAGMENTS.find((f) => f.id === id)!.text;
/** The host's workbench: a meter at a tempo, as a host sets one (`setTiming`), then the fragments already on it. */
/** 13 of the General MIDI kit's lines, taken by name as the drummer takes them: the voices the rhythms leave as holes (#244). */
const KIT = expand('&bd, &rim, &sd, &cp, &lt, &hh, &ph, &mt, &oh, &ht, &cr, &rd, &claves from gm_kit', resolveSeed).trim();
const bench = (meter: string, bpm = 120, ...fragments: string[]) => [setTiming(meterText(meter), 'bar', 'step', `${bpm}bpm`), ...fragments].join('\n');

describe('the union of lines', () => {
  it('keeps a line given twice word for word once, whatever its spacing or comment', () => {
    const u = unionOf('&hh   s=white // the hat\n&x step=16n &hh!16', '&hh s=white\n&bar meter("4/4") step=90bpm');
    expect(u.shared).toEqual(['&hh']);
    expect(u.renamed).toEqual(new Map());
    expect(u.text).toBe('&hh s=white\n&bar meter("4/4") step=90bpm\n&x step=16n &hh!16');
  });

  it('renames a private name both define by different lines, and every use of it in the fragment', () => {
    const u = unionOf('&kick step=16n &bd!4\n&drums map=midi(10) [&kick]\n&bd s=white', '&kick step=16n &bd ~!15\n&drums map=midi(10) [&kick]\n&bd s=white');
    expect(u.renamed).toEqual(
      new Map([
        ['&kick', '&kick2'],
        ['&drums', '&drums2'],
      ]),
    );
    expect(u.shared).toEqual(['&bd']);
    expect(u.text.split('\n').slice(3)).toEqual(['&kick2 step=16n &bd!4', '&drums2 map=midi(10) [&kick2]']);
  });

  it('a rename can make a shared line differ: it is renamed in turn', () => {
    // (`&drums` is word for word the workbench's until `&kick` is renamed in it)
    const u = unionOf('&kick step=16n &bd!4\n&drums map=midi(10) [&kick]', '&kick step=16n &bd ~!15\n&drums map=midi(10) [&kick]');
    expect([...u.renamed.keys()]).toEqual(['&kick', '&drums']);
    expect(u.shared).toEqual([]);
  });

  it('a new name is the first &name<n>, n from 2, that neither text names', () => {
    const u = unionOf('&kick step=16n &bd!4 // not &kick3', '&kick step=16n &bd!2\n&kick2 step=16n &bd!8\n&x [&kick4]');
    expect(u.renamed).toEqual(new Map([['&kick', '&kick3']]));
  });

  it('renames a name the fragment defines differently whatever it is, &bar too: no name is the workbench’s by convention (decision 075)', () => {
    for (const [fragment, workbench, name] of [
      ['&bar meter("3/4")', '&bar meter("4/4") step=90bpm', '&bar'],
      ['&key scale(minor, A)', '&key scale(major, C)', '&key'],
      ['&harm step=1m 0 3', '&harm step=1m 0 4', '&harm'],
    ] as const)
      expect(unionOf(fragment, workbench).renamed).toEqual(new Map([[name, `${name}2`]]));
  });

  it('an empty workbench is the fragment’s lines', () => {
    expect(unionOf('&a loop=A4\n\n// a note\n&b loop=A3', '').text).toBe('&a loop=A4\n&b loop=A3');
  });
});

describe('the fit', () => {
  const four = bench('bar');

  it('a fragment that uses a name the workbench doesn’t define doesn’t fit, nor one that reads a key it hasn’t', () => {
    const line = '&line step=8n 0 2 4 7 over=&harm\n&out [&line * &lead]\n&lead s=saw loop=C3';
    expect(fitOf(line, four).missing).toEqual(['&harm']);
    expect(fitOf(line, `${four}\n&harm step=1m scale(major, C)`).fits).toBe(true);
    const keyed = '&line step=8n 0 2 4 7 over=&key\n&out [&line * &lead]\n&lead s=saw loop=C3';
    expect(fitOf(keyed, four).missing).toEqual(['&key']);
    expect(fitOf(keyed, `${four}\n&key scale(major, C)`).fits).toBe(true);
  });

  it('a fragment that taps the main meter doesn’t fit a workbench with none', () => {
    const f = fitOf(rhythm('funk_drums'), '');
    expect(f.fits).toBe(false);
    expect(f.unmet.length).toBeGreaterThan(0);
  });

  it('a fragment whose union says something the workbench alone doesn’t, doesn’t fit; what the workbench says alone doesn’t count', () => {
    const f = fitOf('&x step=16n 0!16 swing=8n:2/3\n&v s=sine\n&o [&x * &v]', four);
    expect(f.fits).toBe(false);
    expect(f.diagnostics!.map((d) => d.message)).toEqual([
      'swing=8n:0.6666666666666666 leans levels of a meter, and &x is not one: write swing=.6666666666666666 (pairs of its steps)',
    ]);
    // (the workbench alone: "Nothing plays yet"; the union of a sounding fragment no longer says it)
    expect(compileSource(four).diagnostics).toHaveLength(1);
    expect(fitOf('&x step=16n 0!16\n&v s=sine\n&o [&x * &v]', four).fits).toBe(true);
    const warned = `${four}\n&tick step=&bar 0`;
    expect(compileSource(warned).diagnostics.some((d) => d.severity === 'warning')).toBe(true);
    expect(fitOf('&x step=16n 0!16\n&v s=sine\n&o [&x * &v]', warned).fits).toBe(true);
  });

  it('a waltz’s line of six eighths fits 3/4, 6/8 and 12/8, not 4/4; five quarters over two bars fit 5/4 and 10/8', () => {
    const fits = (text: string) => METER_FRAGMENTS.filter((m) => fitOf(text, bench(m.id)).fits).map((m) => m.id);
    expect(fits('&x step=8n 0!6\n&v s=sine\n&o [&x * &v]')).toEqual(['bar(meter="3/4")', 'bar(meter="6/8")', 'bar(meter="12/8")']);
    expect(fits('&x step=4n%2m 0!5\n&v s=sine\n&o [&x * &v]')).toEqual(['odd_meter', 'odd_meter(meter="10/8")']);
  });
});

// Every (rhythm, meter) pair of the library, the fit as a literal: every drum bar and every clave fits each 4/4, straight,
// swung, leaning and alla breve, and nothing else; no drum bar or two-bar clave fits 7/8, 5/4 or 12/8, the one-bar clave
// 4/4 only. The Spooky beat (#349) cycles on a beat or spans the bar, so it fits every meter but 7/8, whose bar is no
// whole number of quarters. No meter of the library has a bar of 32 sixteenths, so "a multiple of 16" is "16" here.
const FOUR_FOURS = ['bar', 'swing_meter', 'lofi_meter', 'funk_meter', 'bar(meter="4/4 in 2")'];
const FITS: Record<string, readonly string[]> = {
  synth_pop_drums: FOUR_FOURS,
  techno_drums: FOUR_FOURS,
  deep_house_drums: FOUR_FOURS,
  ambient_drums: FOUR_FOURS,
  lo_fi_hip_hop_drums: FOUR_FOURS,
  funk_drums: FOUR_FOURS,
  bossa_nova_drums: FOUR_FOURS,
  swing_jazz_drums: FOUR_FOURS,
  son_clave_3_2: FOUR_FOURS,
  son_clave_2_3: FOUR_FOURS,
  rumba_clave_3_2: FOUR_FOURS,
  bossa_nova_clave: FOUR_FOURS,
  bossa_nova_clave_one_bar: FOUR_FOURS,
  cinquillo: FOUR_FOURS,
  electro_swing_drums: FOUR_FOURS,
  spooky_drums: [
    'bar',
    'swing_meter',
    'lofi_meter',
    'funk_meter',
    'bar(meter="4/4 in 2")',
    'bar(meter="2/4")',
    'bar(meter="3/4")',
    'bar(meter="6/8")',
    'bar(meter="12/8")',
    'odd_meter',
    'odd_meter(meter="10/8")',
  ],
  ghost_drums: [
    'bar',
    'swing_meter',
    'lofi_meter',
    'funk_meter',
    'bar(meter="4/4 in 2")',
    'bar(meter="2/4")',
    'bar(meter="3/4")',
    'bar(meter="6/8")',
    'bar(meter="12/8")',
    'odd_meter',
    'odd_meter(meter="7/8")',
    'odd_meter(meter="10/8")',
  ],
  // (its lines lap a half note and a beat, so it fits every meter of the library's)
  kinderlied_drums: METER_FRAGMENTS.map((m) => m.id),
  // (#572: their lines lap a beat, a half note or an eighth, so, as the Kinderlied beat, they fit every meter)
  acid_drums: METER_FRAGMENTS.map((m) => m.id),
  happy_hardcore_drums: METER_FRAGMENTS.map((m) => m.id),
  elektro_drums: METER_FRAGMENTS.map((m) => m.id),
  industrial_drums: FOUR_FOURS,
  ride_shuffle: FOUR_FOURS,
  // (#542: the shanty's beat and the quiet pulse lap the half note, the beat and the eighth, so they fit every meter)
  shanty_drums: METER_FRAGMENTS.map((m) => m.id),
  chip_drums: FOUR_FOURS,
  quiet_pulse: METER_FRAGMENTS.map((m) => m.id),
  // (#542's second four: the salsa's clave laps two bars and the trip-hop beat one bar of sixteenths, so they fit the 4/4s;
  // the waltz's lines lap three beats, so it fits 3/4, 6/8 and 12/8, and no 4/4; the march's lap the half note)
  salsa_drums: FOUR_FOURS,
  waltz_drums: ['bar(meter="3/4")', 'bar(meter="6/8")', 'bar(meter="12/8")'],
  march_drums: [...FOUR_FOURS, 'bar(meter="2/4")', 'bar(meter="12/8")'],
  trip_hop_drums: FOUR_FOURS,
  // (#646: the aksak's lines lap three beats and an eighth, so it fits the meters of three beats; the 12/8's lap four
  // beats and three eighths, so it fits 12/8 alone: in 6/8 its four beats are two bars)
  aksak_drums: ['bar(meter="3/4")', 'odd_meter(meter="7/8")'],
  twelve_eight_drums: ['bar(meter="12/8")'],
  // (#799: the breathing pulse's lines lap a bar of sixteenths, as the trip-hop beat's, so it fits the 4/4s)
  breathing_drums: FOUR_FOURS,
};

describe('every rhythm against every meter of the library', () => {
  it('the table covers every rhythm, and its meters are the library’s', () => {
    expect(Object.keys(FITS)).toEqual(RHYTHM_FRAGMENTS.map((f) => f.id));
    for (const meters of Object.values(FITS)) for (const id of meters) expect(METER_FRAGMENTS.map((m) => m.id)).toContain(id);
  });

  it.each(RHYTHM_FRAGMENTS.flatMap((r) => METER_FRAGMENTS.map((m) => [r.id, m.id, FITS[r.id]!.includes(m.id)] as const)))('%s under %s: fits %s', (r, m, fits) => {
    const f = fitOf(rhythm(r), bench(m));
    expect(f.fits).toBe(fits);
    // (what fails is the clock alone: no name missing, none defined twice)
    expect(f.missing).toEqual([]);
    expect(f.unmet.length > 0).toBe(!fits);
  });

  it('a two-bar clave compiles under 7/8, and doesn’t fit it: 28 sixteenths in its two bars, 32 in its braid', () => {
    const clave = rhythm('son_clave_3_2');
    // (its `&claves` is a hole the General MIDI kit fills: #244)
    expect(compileSource(bench('odd_meter(meter="7/8")', 90, linesAlone(clave), KIT)).diagnostics).toEqual([]);
    const f = fitOf(clave, bench('odd_meter(meter="7/8")', 90));
    expect(f.fits).toBe(false);
    expect(f.unmet).toEqual([{ cell: '&clave', meter: null, tap: '16n', bars: 2, steps: 32, rate: 1, bar: 16 }]);
  });
});

/** One drum hit as MIDI out sends it: its note, its step and length in sixteenths of the bar, its velocity. */
interface Hit {
  note: number;
  step: number;
  length: number;
  velocity: number;
}

/** What a text sends on channel 10 in its first bar of sixteenths at a tempo, as E31's `cellsDrums` reads it, and what its compiler said. */
function played(text: string, bpm: number): { hits: Hit[]; diagnostics: string[] } {
  const plan = planOf(text);
  const sixteenth = 60 / bpm / 4;
  const route = router(plan.result, channelTable(plan.result));
  const hits = windowAt(plan, 0, 16 * sixteenth - 1e-9).events.flatMap((e) =>
    routesOf(route(e)).flatMap((r) => {
      const note = midiNote(e, r);
      if (!note || note.channel !== 10) return [];
      const step = note.at / sixteenth;
      return [{ note: note.note, step, length: note.end / sixteenth - step, velocity: note.velocity }];
    }),
  );
  return { hits: sorted(hits), diagnostics: plan.result.diagnostics.map((d) => d.message) };
}

const sorted = (hits: readonly Hit[]) => [...hits].sort((a, b) => a.step - b.step || a.note - b.note || a.velocity - b.velocity);
/** E31's check: the same note, step, written length and velocity, a step's time within a millionth of a step. */
const sameHit = (a: Hit, b: Hit) => a.note === b.note && Math.abs(a.step - b.step) < 1e-6 && Math.abs(a.length - b.length) < 1e-6 && a.velocity === b.velocity;

/**
 * The names whose line two texts share, as a reader would find them: a line word for word in both whose every reference
 * to a name the second defines is to a shared line too (written as a recursion, where the union iterates its renames).
 */
function sameLines(first: string, second: string): string[] {
  const lineOf = (text: string) => new Map(text.split('\n').map((l) => [l.split(' ')[0]!, l]));
  const [one, two] = [lineOf(first), lineOf(second)];
  const same = (name: string, seen: readonly string[]): boolean =>
    one.get(name) === two.get(name) &&
    [...two.get(name)!.matchAll(/&\w+/g)].map((m) => m[0]).every((ref) => ref === name || !two.has(ref) || seen.includes(ref) || same(ref, [...seen, name]));
  return [...two.keys()].filter((name) => same(name, [])).sort();
}

describe('two drum bars on one workbench', () => {
  // (each bar's lines, as a collection's: the union of two texts by their lines; a groove taken by its `from` line, #637, is the cost test's workbench)
  // (a rim stroke where the bar's euclid's levels are metric_accent's, #799: at its sixteenth's level, 127·√level, as MIDI
  // out strikes it; every other hit as E31's band wrote it)
  const heard = (hits: (typeof e31.witnesses)[number]['hits'], text: string) => {
    const line = text.split('\n').find((l) => l.startsWith('&euclidLevel map=amp step=16n '));
    const levels = line
      ? line
          .replace(/^&euclidLevel map=amp step=16n /, '')
          .split(' ')
          .map(Number)
      : null;
    return levels ? hits.map((h) => (h.note === 37 ? { ...h, velocity: Math.round(127 * Math.sqrt(Math.min(1, levels[h.step]!))) } : h)) : hits;
  };
  const bars = e31.witnesses.map((w) => {
    const id = wordOf(`${w.preset} drums`);
    const text = linesAlone(rhythm(id));
    return { preset: w.preset, bpm: w.bpm, hits: /from metric_accent/.test(rhythm(id)) ? heard(w.hits, text) : w.hits, text };
  });
  const pairs = bars.flatMap((a) => bars.filter((b) => b !== a).map((b) => [a.preset, b.preset, a, b] as const));
  const lines = (text: string) => text.split('\n');

  it('every ordered pair of E31’s eight bars: 56', () => expect(pairs).toHaveLength(56));

  it.each(pairs)('%s on the workbench, %s added: every shared line kept once, every colliding name renamed, both bars’ hits played as alone', (_, __, a, b) => {
    const workbench = bench('bar', a.bpm, a.text);
    const f = fitOf(b.text, workbench);
    expect(f.fits).toBe(true);
    const u = f.union!;
    // (the workbench as written, then the added bar's lines that aren't on it)
    expect(lines(u.text).slice(0, lines(workbench).length)).toEqual(lines(workbench));
    // (the same line: word for word in both, and every name of the bar's own it reads the same line too; at least the
    // two every bar strikes, `&bd` and `&sd`. The union is the workbench and the rest of the added bar)
    const names = (text: string) => lines(text).map((l) => l.split(' ')[0]!);
    expect([...u.shared].sort()).toEqual(sameLines(a.text, b.text));
    expect(lines(u.text)).toHaveLength(lines(workbench).length + lines(b.text).length - u.shared.length);
    expect(new Set(lines(u.text)).size).toBe(lines(u.text).length);
    // (every other name the two both define is renamed, and no name is declared twice)
    const collide = names(b.text).filter((n) => names(a.text).includes(n) && !u.shared.includes(n));
    expect([...u.renamed.keys()].sort()).toEqual(collide.sort());
    expect(new Set(names(u.text)).size).toBe(names(u.text).length);
    // (each bar plays E31's hits, at the workbench's tempo, as it does alone)
    const { hits, diagnostics } = played(
      `${u.text}\n${KIT}\n${drumCard([...headsOf(a.text), ...headsOf(b.text).map((h) => (u.renamed.get(`&${h}`) ?? `&${h}`).slice(1))])}`,
      a.bpm,
    );
    expect(diagnostics).toEqual([]);
    const want = sorted([...a.hits, ...b.hits]);
    expect(hits).toHaveLength(want.length);
    want.forEach((h, i) => expect(sameHit(hits[i]!, h), `${JSON.stringify(h)}, played ${JSON.stringify(hits[i])}`).toBe(true));
  });

  it('E31’s 144 hits, each bar’s checked in every pair it is in: 144 × 14 = 2016 of 2016', () => {
    let matched = 0;
    for (const [, , a, b] of pairs) {
      const union = unionOf(b.text, bench('bar', a.bpm, a.text));
      const { hits } = played(`${union.text}\n${KIT}\n${drumCard([...headsOf(a.text), ...headsOf(b.text).map((h) => (union.renamed.get(`&${h}`) ?? `&${h}`).slice(1))])}`, a.bpm);
      const left = [...hits];
      for (const h of [...a.hits, ...b.hits]) {
        const i = left.findIndex((p) => sameHit(p, h));
        if (i >= 0) (left.splice(i, 1), matched++);
      }
    }
    expect(matched).toBe(2016);
  });
});

describe('a query given the workbench', () => {
  it('ranks only the fragments that fit, in the order they rank without it', () => {
    const r = createRepository(LIBRARY);
    const all = r.query(BOSSA_NOVA, LIBRARY.length).map((f) => f.fragment.id);
    const fitting = r.query(BOSSA_NOVA, LIBRARY.length, {}, { workbench: bench('bar') }).map((f) => f.fragment.id);
    // (the rhythms that fit 4/4, and the kits, the vibrato, the envelopes, the styles and the modules that take no input,
    // which fit any workbench: they use no name, or read what they take in as a sound; a filter module's input is its main
    // argument, `&in`, which a workbench of a meter alone has no cell for, #587; and the band, which declares every input
    // it reads, each a tacet or the centre by default, #560)
    // (not the song forms: their kinds read the main argument in a sum a section plan splices, a value held a section long,
    // which a meter's levels, a value a step of the meter, are not: #920)
    const open = [...INSTRUMENT_FRAGMENTS, ...EXPRESSION_FRAGMENTS, ...STYLE_FRAGMENTS, ...BAND_FRAGMENTS, ...MODULE_FRAGMENTS.filter((f) => !signatureOf(f.text)?.main)].map(
      (f) => f.id,
    );
    // (and a melodic scale that leaves the key reads its tonic too, the blues, #719)
    const modes = [...MODE_FRAGMENTS, ...MELODIC_FRAGMENTS.filter((f) => signatureOf(f.text)?.main === '&tonic')].map((f) => f.id);
    // (the rhythms that fit 4/4: all but the waltz's, #542, whose lines lap three beats)
    // (and the fills and the counts, each where its lines lap the bar: the counts every meter, a fill its own)
    const layerFits = (id: string, meter: string) => {
      const layer = LAYER_FRAGMENTS.find((f) => f.id === id);
      return !!layer && fitOf(layer.text, bench(meter)).fits;
    };
    const isRhythm = (id: string) => (RHYTHM_FRAGMENTS.some((f) => f.id === id) && FITS[id]!.includes('bar')) || layerFits(id, 'bar');
    // (a mode's main parameter is its tonic, and a query that names no argument takes the one cell that meets it, decision
    // 075: on a workbench of a meter alone, none, since a meter read as a tonic is said to be no note, #613; a query that
    // names the mode's argument fits a mode only where that cell is, #587)
    expect(fitting).toEqual(all.filter((id) => isRhythm(id) || open.includes(id)));
    const named = { arguments: { mode: '&tonic' } };
    expect(r.query(BOSSA_NOVA, LIBRARY.length, {}, { workbench: bench('bar'), ...named }).map((f) => f.fragment.id)).toEqual(all.filter((id) => isRhythm(id) || open.includes(id)));
    const toned = r.query(BOSSA_NOVA, LIBRARY.length, {}, { workbench: `${bench('bar')}\n&tonic D`, ...named }).map((f) => f.fragment.id);
    expect(toned).toEqual(all.filter((id) => isRhythm(id) || open.includes(id) || modes.includes(id)));
    // (of the rhythms, only Ghost drums, Kinderlied drums and the three beats read from the examples (#572) fit 7/8: their lines
    // lap the bar, its half, the beat or the eighth, and nothing a sixteenth off the beat; and the aksak's, written for it, #646)
    expect(r.query(BOSSA_NOVA, LIBRARY.length, {}, { workbench: bench('odd_meter(meter="7/8")'), ...named }).map((f) => f.fragment.id)).toEqual(
      all.filter(
        (id) =>
          open.includes(id) ||
          layerFits(id, 'odd_meter(meter="7/8")') ||
          ['ghost_drums', 'kinderlied_drums', 'acid_drums', 'happy_hardcore_drums', 'elektro_drums', 'shanty_drums', 'quiet_pulse', 'aksak_drums'].includes(id),
      ),
    );
    expect(r.query(BOSSA_NOVA, LIBRARY.length, {}, { facet: 'meter', workbench: bench('bar') })).toEqual([]);
    expect(r.query(BOSSA_NOVA, 2, {}, { facet: 'rhythm', workbench: bench('bar') }).map((f) => f.fragment.id)).toEqual(
      fitting.filter((id) => RHYTHM_FRAGMENTS.some((f) => f.id === id) && isRhythm(id)).slice(0, 2),
    );
  });

  it('a meter meets a song form’s intensity nowhere, a count’s levels still (#920): a section plan holds a value a section, a meter’s levels a step', () => {
    const r = createRepository(LIBRARY);
    const songs = SONG_FRAGMENTS.map((f) => f.id);
    const fit = (bench: string) => r.query(BOSSA_NOVA, LIBRARY.length, {}, { workbench: bench }).map((f) => f.fragment.id);
    const onBar = fit(bench('bar'));
    expect(onBar.filter((id) => songs.includes(id))).toEqual([]);
    expect(onBar).toEqual(expect.arrayContaining(['click', 'stick_count']));
    // (a song's intensity, a cell that is one number, is what a song form takes)
    const onSong = fit(`${bench('bar')}\n&song .55`);
    expect(songs.every((id) => onSong.includes(id))).toBe(true);
  });

  it('without a workbench, every query is what it was', () => {
    const r = createRepository(LIBRARY);
    for (const facet of [undefined, 'meter', 'rhythm', 'bass'])
      expect(r.query(FUNK, LIBRARY.length, {}, { facet, workbench: undefined })).toEqual(r.query(FUNK, LIBRARY.length, {}, { facet }));
  });
});

describe('what it costs', () => {
  // A workbench of five fragments, built as a composer builds it: the meter, then each rhythm taken by its `from` line,
  // its heads renamed clear of the workbench's where they collide (`&kick2=kick`, #637).
  const workbench = ['funk_drums', 'techno_drums', 'rumba_clave_3_2', 'bossa_nova_clave_one_bar'].reduce(
    (text, id) => fitsAs(id, text, { resolve: resolveSeed }).text,
    bench('bar', 104),
  );

  it('the workbench of five compiles clean and every rhythm that fits 4/4 still fits it, renamed where it collides', () => {
    // (the claves' voice is a hole an instrument fills: the General MIDI kit's line; the waltz's beat fits no 4/4, #542)
    expect(compileSource(`${workbench}\n${KIT}`, undefined, { resolve: resolveSeed }).diagnostics).toEqual([]);
    expect(workbench).toMatch(/^&kick2=kick, /m);
    for (const f of RHYTHM_FRAGMENTS) expect(fitOf(f.text, workbench).fits, f.id).toBe(FITS[f.id]!.includes('bar'));
  });

  // The bound, as the work it bounds: the compiles a query makes (counted at `compileSource`, which the cache stands in
  // front of), not the milliseconds they take, which a loaded machine changes. A workbench the repository hasn't seen
  // costs its own compile and at most two a fragment tried, where the query names each facet's argument (#587): the copy
  // or the union, and the workbench with its sound holes stood in. Where it names none, a template's main argument is
  // looked for among the workbench's cells, a compile each until a second meets it, so at most one more a cell. A query
  // for k stops at the k-th that fits, so k = 1 tries the first that fits; the same workbench again, every fit cached by
  // its text, the workbench and the argument (`cachedFit`), compiles nothing. Their milliseconds: `timing.slow.test.ts` (#237).
  // (it compiles the whole library for real, 14 s alone: its own timeout, not the quick 20 s, #867)
  it('a fitting query over the library compiles at most two a fragment for a new workbench, one more a cell where no argument is named, and none the second time', async () => {
    // (the repository loaded afresh, so it compiles through the counted compile: with isolate off, a file that ran earlier
    // in this worker may have loaded it with the real one)
    vi.resetModules();
    const compiles = vi.mocked((await import('../engine/compile')).compileSource);
    const count = <T>(run: () => T): [T, number] => {
      const before = compiles.mock.calls.length;
      return [run(), compiles.mock.calls.length - before];
    };
    const named = { arguments: { bass: '&harm', motif: '&key', harmony: '&key', mode: '&tonic', meter: '&tempo', form: '&call', stab: '&harm', module: '&in' } };
    const cells = workbench.split('\n').length;
    for (const options of [named, {}]) {
      const r = (await import('./fragments')).createRepository(LIBRARY);
      r.query(FUNK, LIBRARY.length, {}, { workbench: bench('bar'), ...options });
      const [first, fresh] = count(() => r.query(FUNK, LIBRARY.length, {}, { workbench, ...options }));
      // (the rhythms, the instruments, the vibrato, the envelopes, the styles, the band and the modules, a filter over the one voice that meets its input;
      // not the 9 modes, named or not: no cell of a workbench of drums meets a tonic, its meter said to be no note (#613); a
      // performer's part, a filter's input and a stab line's &harm are holes no workbench of drums fills)
      // (and the song forms, the bar their intensity: decision 104's limit, #920)
      const kinds = [
        ...RHYTHM_FRAGMENTS,
        ...LAYER_FRAGMENTS,
        ...INSTRUMENT_FRAGMENTS,
        ...EXPRESSION_FRAGMENTS,
        ...STYLE_FRAGMENTS,
        ...MODULE_FRAGMENTS,
        ...BAND_FRAGMENTS,
        ...SONG_FRAGMENTS,
      ];
      // (and a melodic scale that leaves the key reads its tonic too, the blues, #719)
      const modes = [...MODE_FRAGMENTS, ...MELODIC_FRAGMENTS.filter((f) => signatureOf(f.text)?.main === '&tonic')].map((f) => f.id);
      expect(
        first.every((f) => kinds.some((k) => k.id === f.fragment.id)),
        JSON.stringify(first.map((f) => f.fragment.id)),
      ).toBe(true);
      expect(first.some((f) => modes.includes(f.fragment.id))).toBe(false);
      expect(fresh).toBeGreaterThan(0);
      expect(fresh).toBeLessThanOrEqual(1 + LIBRARY.length * (options === named ? 2 : 2 + cells));
      expect(count(() => r.query(FUNK, LIBRARY.length, {}, { workbench, chosen: ['funk_drums'], ...options }))[1]).toBe(0);
      const [one, tried] = count(() => r.query(FUNK, 1, {}, { workbench: `${workbench}\n&more loop=A4`, ...options }));
      expect(one).toHaveLength(1);
      // (the workbench, the workbench with its own sound holes stood in, and the first fragment that fits on it, as written and
      // with its stand-ins: a fragment that fails a cheaper check compiles none; where no argument is named, a template ranked
      // before it looks for its argument among the cells first, within the bound of a whole query)
      expect(tried).toBeLessThanOrEqual(options === named ? 4 : 1 + LIBRARY.length * (2 + cells));
    }
  }, 60_000);

  it('a cached compile is the compile, and keeps the last texts it was asked for', () => {
    const compiled = cachedCompile(2);
    const a = compiled('&a loop=A4');
    expect(compiled('&a loop=A4')).toBe(a);
    expect(a).toEqual(compileSource('&a loop=A4'));
    compiled('&b loop=A4');
    compiled('&c loop=A4');
    expect(compiled('&a loop=A4')).not.toBe(a);
  });
});

describe('a fragment given as its text, and the union without the judging (#716, ask 2)', () => {
  const bench = ['&bar meter("4/4")', '&key scale(ionian, C)', '&harm over=&key step=1m 0 3'].join('\n');
  const library = (id: string) => LIBRARY.find((f) => f.id === id)!;
  const resolve = (id: string, hash?: string) => (id === 'mine' ? rhythm : resolveSeed(id, hash));
  const rhythm = '&kick s=bd step=8n x ~ x ~\n&hat s=hh step=8n x x x x\n&groove [&kick, &hat]';
  const template = library('walking_bass').text;

  it('fits a collection given as text as it fits given by its id, and says what reads its text', () => {
    const byId = fitsAs('mine', bench, { resolve });
    const byText = fitsAs({ text: rhythm }, bench, { resolve });
    expect(byText.text).toBe(byId.text);
    expect([byText.fits, byText.missing, byText.sounds, byText.unmet]).toEqual([byId.fits, byId.missing, byId.sounds, byId.unmet]);
    expect(byText.union).toEqual(byId.union);
    expect(byId.resolve).toBe(resolve);
  });

  it('takes a template given as text: its from line names an id of cells’ own, which the result’s resolve reads, with no id of the frontend’s', () => {
    const byText = fitsAs({ text: template }, bench, { resolve, main: '&harm' });
    expect(byText.use?.line).toMatch(/^&\w+ from fit_[0-9a-f]+/);
    const id = /from (fit_[0-9a-f]+)/.exec(byText.text)![1]!;
    expect(byText.resolve(id)).toBe(template);
    expect(byText.resolve('mine')).toBe(rhythm);
    const said = (text: string, read: typeof resolve) => compileSource(text, undefined, { resolve: read }).diagnostics.map((d) => d.message);
    const byId = fitsAs('walking_bass', bench, { resolve, main: '&harm' });
    expect(said(byText.text, byText.resolve)).toEqual(said(byId.text, resolve));
    expect(byText.fits).toBe(fitsAs('walking_bass', bench, { resolve, main: '&harm' }).fits);
    // (the same text, the same id: a compile kept by text serves it again)
    expect(useOn(bench, { text: template }, { resolve, main: '&harm' }).text).toBe(byText.text);
  });

  it('takes the head’s name from the text’s own, and tells a compile it is given the resolve that reads the text by its id', () => {
    const seen: string[] = [];
    const compiled = (text: string, read: typeof resolve) => {
      seen.push(text);
      return compileSource(text, undefined, { resolve: read });
    };
    const taken = useOn(bench, { text: template, head: '&walk' }, { resolve, main: '&harm', compiled });
    expect(taken.heads).toEqual(['&walk']);
    expect(taken.line).toMatch(/^&walk from fit_/);
    expect(seen.length).toBeGreaterThan(0);
    expect(taken.used).not.toBeNull();
  });

  it('writes the union of a collection with a workbench without a compile, as the fit’s own, and renames what collides', () => {
    expect(unionWithoutJudging(rhythm, bench)).toEqual(fitsAs('mine', bench, { resolve }).union);
    const there = '&bar meter("4/4")\n&kick s=bd';
    const kicks = '&kick s=sd step=8n x ~ x ~\n&groove [&kick]';
    const union = unionWithoutJudging(kicks, there);
    expect(union.renamed.get('&kick')).toBe('&kick2');
    expect(union.text).toContain('&kick2 s=sd');
    // (a text no compile would read: the union is only text)
    expect(unionWithoutJudging('&a foo(', '&b 1').text).toBe('&b 1\n&a foo(');
  });
});

describe('collides: whether a union would rename a name, without writing it (#879)', () => {
  // (each rhythm on every meter's workbench, then every rhythm asked beside it, as a composer's warm-up asks)
  const benches = METER_FRAGMENTS.map((m) => bench(m.id)).flatMap((b) => RHYTHM_FRAGMENTS.map((f) => unionWithoutJudging(f.text, b).text));

  it('answers as the union does, for every rhythm beside every rhythm on every meter’s workbench', () => {
    const differ: string[] = [];
    let yes = 0;
    for (const b of benches)
      for (const f of RHYTHM_FRAGMENTS) {
        const it = collides(f.text, b);
        if (it) yes++;
        if (it !== unionWithoutJudging(f.text, b).renamed.size > 0) differ.push(`${f.id} on ${b}`);
      }
    expect(differ).toEqual([]);
    expect(yes).toBeGreaterThan(0);
    expect(yes).toBeLessThan(benches.length * RHYTHM_FRAGMENTS.length);
  });

  it('reads each text once: 11,594 checks (Jambot’s warm-up) under 100 ms, the best of 3', () => {
    const pairs = Array.from(
      { length: 11_594 },
      (_, i) => [RHYTHM_FRAGMENTS[i % RHYTHM_FRAGMENTS.length]!.text, benches[Math.floor(i / RHYTHM_FRAGMENTS.length) % benches.length]!] as const,
    );
    const times = [0, 1, 2].map(() => {
      const from = performance.now();
      for (const [f, b] of pairs) collides(f, b);
      return performance.now() - from;
    });
    expect(Math.min(...times)).toBeLessThan(100);
  });
});
