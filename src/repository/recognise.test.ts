// Recognition (decision 055, #224): each of the 277 variations on E31's bars (Jambot's 284 until #911), each of the bass seeds' 48, and each of
// the seed progressions' 979 but thirteen (decision 052, points 8 and 10), is
// recognised as its source's, by its operator, at distance 0, against the whole library; random bars of hits are
// recognised as nothing; a recognition on a warmed recogniser compiles only the heard text (its milliseconds:
// `timing.slow.test.ts`).
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { readFrom } from '../engine/parser/use';
import { gmDrumNote } from '../engine/midi';
import { describe, expect, it, vi } from 'vitest';
import e31 from '../../fixtures/jambot-e31.json';
import { HARMONY_OPERATORS, PITCHED_OPERATORS, variations } from '../engine/vary';
import { LIBRARY, resolveSeed } from './library';
import { expand } from '../engine/use';
import { createRepository, EMPTY_LAYER, type Fragment } from './fragments';
import { fileFragment } from './learned';
import { createRecogniser, RECOGNISER_CAPACITY, type RecogniseOptions, type Recognised } from './recognise';
import { seedFragments } from './seed';
import { answered } from './answered';

const BASS_FRAGMENTS = seedFragments('bass');
const HARMONY_FRAGMENTS = seedFragments('harmony');

vi.mock('../engine/compile', async (original) => {
  const actual = await original<typeof import('../engine/compile')>();
  return { ...actual, compileSource: vi.fn(actual.compileSource) };
});

/** E31's drum bars on Jambot's workbench, varied as Jambot varies them (`src/engine/vary/rhythm.test.ts`). */
const kit = (id: string) => LIBRARY.find((f) => f.id === id)!.text;
// (the rhythms leave their voices as holes, #244: the workbench brings 13 of the General MIDI kit's voices)
const DRUMS = `&bar meter("4/4") step=120bpm\n${expand('&bd, &rim, &sd, &cp, &lt, &hh, &ph, &mt, &oh, &ht, &cr, &rd, &claves from gm_kit', resolveSeed).trim()}`;
const DRUM_OPTIONS = { workbench: DRUMS, keep: ['&fill'], fewest: 3, resolve: resolveSeed };
const BARS = e31.witnesses.map((w) => ({
  preset: w.preset,
  fragment: w.text
    .split('\n')
    .slice(1)
    .filter((l) => !/^&\w+ s=white$/.test(l))
    .join('\n')
    // (its card is the workbench's: the seed's mix is &groove, #291)
    .replace('&drums map=midi(10) [', '&groove ['),
}));
/** The bass seeds' workbench over I–vi–IV–V (`src/engine/vary/pitched.test.ts`). */
const BASS = `&bar meter("4/4") step=120bpm\n&key scale(major, C)\n&harm over=&key step=1m [0,2,4] [5,7,9] [3,5,7] [4,6,8]\n${kit('bass')}`;

/** A fragment's lines, its `from` lines aside (a groove's signature and the kit it takes, decision 075). */
const linesAlone = (text: string) =>
  answered(text)
    .split('\n')
    .filter((l) => readFrom(l.trim()) === undefined)
    .join('\n');

const recogniser = createRecogniser();

describe('a variation is recognised as its source’s, by its operator, at distance 0', () => {
  it('each of the 277 on E31’s eight bars (284 until #911); first for 275, and the other 2 also as the bar they play', () => {
    let n = 0;
    const second: string[] = [];
    for (const b of BARS) {
      // (the seed whose lines E31's bar is: its signature and its own from lines aside, decision 075; but its euclid's
      // levels, which metric_accent writes since #799)
      const unlevelled = (t: string) =>
        t
          .split('\n')
          .filter((l) => !l.startsWith('&euclidLevel '))
          .join('\n');
      const id = LIBRARY.find((f) => unlevelled(linesAlone(f.text).replace(/ role=\w+/g, '')) === unlevelled(b.fragment))!.id;
      for (const v of variations(b.fragment, DRUM_OPTIONS)) {
        const found = recogniser.recognise(v.apply(b.fragment), LIBRARY, DRUM_OPTIONS);
        const mine = found.find((r) => r.fragment.id === id);
        expect([mine?.path.map((s) => s.by), mine?.distance], `${b.preset}, ${v.by}`).toEqual([[v.by], 0]);
        if (found[0] !== mine) second.push(`${id}, ${v.by}: ${found.map((r) => `${r.fragment.id} ${r.path.length} ${r.distance}`).join('; ')}`);
        n++;
      }
    }
    expect(n).toBe(277);
    // (Lo-fi hip hop's bar and Bossa nova's differ by one hat, and their levels: each one's variation plays the other's notes)
    expect(second).toEqual([
      'lo_fi_hip_hop_drums, drop &hat 4: bossa_nova_drums 0 0; lo_fi_hip_hop_drums 1 0',
      'bossa_nova_drums, add &hat 4: lo_fi_hip_hop_drums 0 0; bossa_nova_drums 1 0',
    ]);
  });

  it('each of the bass seeds’ 120 (73, and the 47 bends and trims, #267; the new basses among them, #572, #542)', () => {
    const options = { workbench: BASS, operators: PITCHED_OPERATORS };
    let n = 0;
    for (const f of BASS_FRAGMENTS)
      for (const v of variations(f.text, options)) {
        const [first] = recogniser.recognise(v.apply(f.text), LIBRARY, { workbench: BASS });
        // (the walking bass bent up a semitone at its end plays the blues walk's line, 0 1 2 3, a seed of its own since #542:
        // recognised as that seed, as it is; named on #542)
        // (and the blues walk's bends and trim, its last note moved, are the walking bass's same ones, which ranks first by id)
        const walked = f.id === 'blues_walk' && /^(bend|trim) /.test(v.by);
        // (and the oom-pah, half a bar, is heard as a window of half a bar of each seed a bar long (`windowsOf`): five of its
        // six variations are the first half bar of another seed's, or of its variation's, which ranks first; named on #542.
        // Moved down two chord tones it keeps its anchored root and moves its fifth onto it, the quarter bass's 0 0)
        const halfOf: Readonly<Record<string, [string, string[], number]>> = {
          'transpose &bassline -2': ['quarter_bass', [], 0],
          'transpose &bassline -1': ['walking_bass', [], 0],
          'transpose &bassline 1': ['walking_bass', ['transpose &bassline 2'], 0],
          'invert &bassline': ['quarter_bass', ['transpose &bassline -2'], 0],
          'bend &bassline -1': ['walking_bass', ['transpose &bassline -2'], 0],
        };
        const as: [string, string[], number] =
          f.id === 'walking_bass' && v.by === 'bend &bassline 1'
            ? ['blues_walk', [], 0]
            : f.id === 'oom_pah_bass' && halfOf[v.by]
              ? halfOf[v.by]!
              : walked
                ? ['walking_bass', [v.by], 0]
                : [f.id, [v.by], 0];
        expect([first?.fragment.id, first?.path.map((s) => s.by), first?.distance], `${f.id}, ${v.by}`).toEqual(as);
        n++;
      }
    expect(n).toBe(120);
  });

  // (a variation that plays what another seed plays, or one of its variations, is recognised as that, at distance 0 too:
  // I–IV–V–I and I–V–vi–IV share their chords with the Korobeiniki changes (I I V I IV I V I), the montuno (I IV V IV)
  // and the minor swing's I–IV–V, #947)
  const ALSO: Readonly<Record<string, [string, string[], number]>> = {
    'montuno, substitute &harm 2 1': ['vamp_to_the_fourth', [], 0],
    'authentic_cadence, rotate &harm': ['korobeiniki_changes', [], 0],
    'authentic_cadence, swap &harm 0': ['korobeiniki_changes', [], 0],
    'authentic_cadence, substitute &harm 1 0': ['korobeiniki_changes', [], 0],
    'authentic_cadence, substitute &harm 1 2': ['korobeiniki_changes', ['substitute &harm 1 2'], 0],
    'authentic_cadence, substitute &harm 2 0': ['vamp_to_the_fourth', ['substitute &harm 1 4'], 0],
    'authentic_cadence, substitute &harm 2 1': ['minor_swing', [], 0],
    'four_chord_pop, third &harm 2 -2': ['montuno', ['swap &harm 1'], 0],
    'four_chord_pop, swap &harm 1': ['montuno', ['third &harm 1 2'], 0],
    'four_chord_pop, substitute &harm 1 0': ['minor_swing', ['third &harm 2 2'], 0],
    'four_chord_pop, substitute &harm 2 0': ['korobeiniki_changes', [], 0],
    'four_chord_pop, substitute &harm 2 1': ['montuno', ['substitute &harm 1 2'], 0],
    // (bebop's ii7 given the tonic's chord: I V I I in sevenths, a window of the twelve-bar's)
    'bebop_ii_v_i, substitute &harm 0 2': ['twelve_bar', [], 0],
    // (three play four bars of an eight- or twelve-bar seed's variation, since #948 freed their bar 4: found as that window)
    'montuno, third &harm 2 2': ['fifths_sequence', ['substitute &harm 3 1'], 0],
    'authentic_cadence, third &harm 2 2': ['fifths_sequence', ['third &harm 3 -2'], 0],
    'bebop_ii_v_i, third &harm 0 2': ['twelve_bar', ['reverse &harm'], 0],
    // (the twelve-bar blues with the IV in its second bar is the quick-change blues, a seed, and back)
    'twelve_bar, substitute &harm 1 4': ['quick_change', [], 0],
    'quick_change, substitute &harm 1 0': ['twelve_bar', [], 0],
    // (a variation of its second bar, or a swap that moves its IV, is the twelve-bar's variation: found as the older seed's)
    'quick_change, swap &harm 0': ['twelve_bar', ['substitute &harm 0 4'], 0],
    'quick_change, swap &harm 1': ['twelve_bar', ['substitute &harm 2 4'], 0],
    'quick_change, substitute &harm 1 8': ['twelve_bar', ['substitute &harm 1 8'], 0],
  };

  it('each of the seed progressions’ 1188 (593 in C major, 595 in C minor), by its operator asked, at distance 0; twenty-one are another seed or its variation', () => {
    let n = 0;
    for (const mode of ['major', 'minor']) {
      const workbench = `&bar meter("4/4") step=120bpm\n&key scale(${mode}, C)`;
      for (const f of HARMONY_FRAGMENTS)
        for (const v of variations(f.text, { workbench, operators: HARMONY_OPERATORS })) {
          const [first] = recogniser.recognise(v.apply(f.text), LIBRARY, { workbench, operators: HARMONY_OPERATORS });
          // (the montuno's third bar given its second's chord is the vamp to the fourth, a seed: recognised as that seed; and
          // twelve of #947's play what an older seed plays, or its variation, and three a window of another's, the same in both modes, below)
          const as = ALSO[`${f.id}, ${v.by}`] ?? [f.id, [v.by], 0];
          expect([first?.fragment.id, first?.path.map((s) => s.by), first?.distance], `${mode}: ${f.id}, ${v.by}`).toEqual(as);
          n++;
        }
    }
    expect(n).toBe(1188);
  });

  it('a fragment itself by no operator, and a variation of a variation only at depth 2', () => {
    const funk = LIBRARY.find((f) => f.id === 'funk_drums')!;
    expect(recogniser.recognise(funk.text, LIBRARY, DRUM_OPTIONS).map((r) => [r.fragment.id, r.path.length, r.distance])).toEqual([['funk_drums', 0, 0]]);
    const [rotate] = variations(funk.text, DRUM_OPTIONS);
    const once = rotate!.apply(funk.text);
    const twice = variations(once, DRUM_OPTIONS)
      .find((w) => w.rule === 'drop')!
      .apply(once);
    expect(recogniser.recognise(twice, LIBRARY, DRUM_OPTIONS)).toEqual([]);
    const [deep] = recogniser.recognise(twice, LIBRARY, { ...DRUM_OPTIONS, depth: 2 });
    expect([deep?.fragment.id, deep?.path.map((s) => s.operator), deep?.distance]).toEqual(['funk_drums', ['rotate', 'drop'], 0]);
  });

  it('within a tolerance: a bar two notes from its source is that far, and nothing at tolerance 1', () => {
    const funk = LIBRARY.find((f) => f.id === 'funk_drums')!;
    const drops = variations(funk.text, DRUM_OPTIONS).filter((v) => v.rule === 'drop');
    const twice = variations(drops[0]!.apply(funk.text), DRUM_OPTIONS)
      .find((w) => w.rule === 'drop')!
      .apply(drops[0]!.apply(funk.text));
    const at = (tolerance: number) => recogniser.recognise(twice, [funk], { ...DRUM_OPTIONS, tolerance, depth: 0 }).map((r) => r.distance);
    expect([at(1), at(2)]).toEqual([[], [2]]);
    expect(recogniser.recognise(twice, [funk], { ...DRUM_OPTIONS, tolerance: 1 }).map((r) => [r.path[0]?.operator, r.distance])).toEqual([['drop', 1]]);
  });

  it('throws on a tolerance or a depth out of range', () => {
    expect(() => recogniser.recognise('&a loop=A4', LIBRARY, { tolerance: -1 })).toThrow(/tolerance/);
    expect(() => recogniser.recognise('&a loop=A4', LIBRARY, { depth: 3 as 2 })).toThrow(/depth/);
  });
});

/** A seeded draw in [0, 1) (mulberry32). */
function draws(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A bar of random hits: a kick, a snare and a hat line, each step struck with chance 1/4, on Jambot's card. */
function randomBar(draw: () => number): string {
  const line = (name: string, voice: string) => `&${name} step=16n ${Array.from({ length: 16 }, () => (draw() < 0.25 ? voice : '~')).join(' ')}`;
  return [line('kick', '&bd'), line('backbeat', '&sd'), line('hat', '&hh'), '&drums map=midi(10) [&kick, &backbeat, &hat]'].join('\n');
}

/** What a recognition found, one string each: its id, its path, the bar it was matched from and its distance. */
const found = (rs: readonly Recognised[]) => rs.map((r) => `${r.fragment.id} [${r.path.map((p) => p.by).join('; ')}] bar ${r.bar} at ${r.distance}`);

describe('a pitched voice by its place, a bar of a longer fragment, and the learned layer', () => {
  it('a bass seed and its variation with every name changed are recognised as the seed’s, at distance 0', () => {
    const walking = BASS_FRAGMENTS.find((f) => f.id === 'walking_bass')!;
    // (the line is renamed, not its voice: `&bassV` is the bass instrument's name, the hole it fills)
    const renamed = (text: string) => text.replace(/&bass\b/g, '&low');
    expect(found(recogniser.recognise(renamed(walking.text), LIBRARY, { workbench: BASS }))).toEqual(['walking_bass [] bar 0 at 0']);
    const [down] = variations(walking.text, { workbench: BASS, operators: PITCHED_OPERATORS });
    expect(found(recogniser.recognise(renamed(down!.apply(walking.text)), LIBRARY, { workbench: BASS }))).toEqual([`walking_bass [${down!.by}] bar 0 at 0`]);
  });

  it('a bar of the two-bar bossa nova clave, its second, is recognised as the clave from its bar 1', () => {
    // (its strokes an eighth long, struck from even on its eighths: #531, decision 093 §6)
    const second = '&clave step=8n ~!2 &claves ~!2 &claves ~!2\n&percussion map=midi(10) [&clave * .5]';
    expect(found(recogniser.recognise(second, LIBRARY, DRUM_OPTIONS))).toEqual(['bossa_nova_clave [] bar 1 at 0']);
  });

  it('a bar of a vamp, its fifth, is recognised as the vamp to the seventh from its bar 4', () => {
    // (and, since #572, as the axis progression's fourth bar, its VII, found first: named on #572, #542)
    // (and, since #542, as the circle of fifths' third bar, its vii°)
    // (and, since the harmony's operators joined recognition's default, decision 052 point 8, as a bar of four seeds with
    // one chord moved a third onto vii°, each after the seeds that play it as written; and #947's three that hold it, the same way)
    expect(found(recogniser.recognise('&harm over=&key step=1m [6,8,10]', LIBRARY, { workbench: BASS }))).toEqual([
      'fifths_sequence [] bar 2 at 0',
      'axis_progression [] bar 3 at 0',
      'vamp_to_the_seventh [] bar 4 at 0',
      'four_chord_pop [third &harm 1 2] bar 1 at 0',
      'pachelbel_canon [third &harm 1 2] bar 1 at 0',
      'korobeiniki_changes [third &harm 2 2] bar 2 at 0',
      'montuno [third &harm 2 2] bar 2 at 0',
      'authentic_cadence [third &harm 2 2] bar 2 at 0',
      'haunted_progression [third &harm 3 2] bar 3 at 0',
      'vamp_to_the_fifth [third &harm 4 2] bar 4 at 0',
    ]);
  });

  it('a groove the band filed and the composer’s variation of it, recognised by the `by` it was filed with', () => {
    const repository = createRepository(LIBRARY);
    const groove = randomBar(draws(7));
    const filed = fileFragment(repository, EMPTY_LAYER, { text: groove, point: { energy: 0.5 }, facet: 'rhythm', source: 'muse', created: '2026-10-21T14:00:00Z' });
    const variation = variations(groove, DRUM_OPTIONS).find((v) => v.rule === 'add')!;
    const varied = fileFragment(repository, filed.layer, {
      text: variation.apply(groove),
      point: { energy: 0.5 },
      facet: 'rhythm',
      source: 'composer',
      created: '2026-10-21T14:01:00Z',
      meta: { varies: filed.id, by: variation.by },
    });
    const library = repository.merge(varied.layer).fragments;
    const by = varied.file!.meta['by'];
    expect(found(recogniser.recognise(variation.apply(groove), library, DRUM_OPTIONS))).toEqual([`${varied.id} [] bar 0 at 0`, `${filed.id} [${String(by)}] bar 0 at 0`]);
    expect(found(recogniser.recognise(groove, library, DRUM_OPTIONS))[0]).toBe(`${filed.id} [] bar 0 at 0`);
  });
});

describe('random bars, and the cost', () => {
  const draw = draws(224);
  const bars = Array.from({ length: 1000 }, () => randomBar(draw));

  it('of 1,000 random bars, at least 99 % are recognised as nothing at tolerance 0', () => {
    const recognised = bars.filter((text) => recogniser.recognise(text, LIBRARY, DRUM_OPTIONS).length > 0).length;
    expect(recognised).toBeLessThanOrEqual(10);
  });

  // The bound, as the work it bounds (#194, as `fit.test.ts` counts it): a recognition on a warmed recogniser compiles
  // the heard text and nothing else, one compile (2 ms on Funk's bar), the library's readings kept. Alone it takes 2.7 ms at
  // p95 (decision 055); a loaded machine moves the milliseconds, so the wall clock is `timing.slow.test.ts`'s (#237).
  it('on a warmed recogniser, a recognition compiles only the heard text: one compile', async () => {
    // (the recogniser loaded afresh, so it compiles through the counted compile: with isolate off, a file that ran earlier
    // in this worker may have loaded Vary with the real one, as `fit.test.ts` says)
    vi.resetModules();
    const compiles = vi.mocked((await import('../engine/compile')).compileSource);
    const warm = (await import('./recognise')).createRecogniser();
    warm.recognise(BARS[0]!.fragment, LIBRARY, DRUM_OPTIONS);
    for (const text of bars.slice(0, 200)) {
      const before = compiles.mock.calls.length;
      warm.recognise(text, LIBRARY, DRUM_OPTIONS);
      expect(compiles.mock.calls.length - before).toBe(1);
    }
  });

  // (#337: a bar's text read once, as heard, is the reading it has when it joins the next bar's library, what was played lately)
  it('a heard text joining the next bar’s library is not compiled again', async () => {
    vi.resetModules();
    const compiles = vi.mocked((await import('../engine/compile')).compileSource);
    const warm = (await import('./recognise')).createRecogniser();
    warm.recognise(BARS[0]!.fragment, LIBRARY, DRUM_OPTIONS);
    for (const [played, next] of bars.slice(0, 50).map((t, i) => [t, bars[i + 1]!] as const)) {
      warm.recognise(played, LIBRARY, DRUM_OPTIONS);
      const lately: Fragment = { id: 'lately', text: played, association: [] };
      const before = compiles.mock.calls.length;
      warm.recognise(next, [...LIBRARY, lately], DRUM_OPTIONS);
      expect(compiles.mock.calls.length - before).toBe(1);
      expect(warm.recognise(played, [...LIBRARY, lately], DRUM_OPTIONS).some((r) => r.fragment === lately)).toBe(true);
    }
  });
});

/**
 * The recognitions of a 3-hour E45 walk (#277, `fixtures/jambot-e45.json.gz`): each call's bar, heard text, options, its
 * library's texts and what an unbounded recogniser found, as indices; `recognise.slow.test.ts` replays all of it.
 */
interface E45 {
  readonly bars: number;
  readonly seconds: readonly number[];
  readonly options: readonly RecogniseOptions[];
  readonly texts: readonly string[];
  readonly calls: readonly (readonly [bar: number, text: number, options: number, library: readonly number[], found: readonly number[]])[];
}
// (recorded before a drum's note was its note= (decision 075, #626): its workbench's stand-ins, named as General MIDI's,
// written with the note their names gave, as Migrate's `notes` rule writes a kit's; Vary reads a drum by its note=, #617)
const noted = (workbench: string) =>
  workbench.replace(/^&(\w+) (?!note=)(?=.*\bs=)/gm, (line, name: string) => (gmDrumNote(name) === null ? line : `&${name} note=${gmDrumNote(name)} `));
const e45 = ((e) => ({ ...e, options: e.options.map((o) => (o.workbench ? { ...o, workbench: noted(o.workbench) } : o)) }))(
  JSON.parse(gunzipSync(readFileSync('fixtures/jambot-e45.json.gz')).toString('utf8')) as E45,
);

describe('a bounded recogniser (#277)', () => {
  it('keeps 512 texts by default, and throws on a capacity that isn’t a whole number ≥ 1 or Infinity', () => {
    expect(RECOGNISER_CAPACITY).toBe(512);
    expect(createRecogniser({ capacity: Infinity }).size).toBe(0);
    for (const capacity of [0, -1, 1.5, NaN]) expect(() => createRecogniser({ capacity }), String(capacity)).toThrow(/capacity/);
  });

  it('a capacity of 4 on E31’s variations: never more than 4 kept, and the same answers', () => {
    const small = createRecogniser({ capacity: 4 });
    for (const b of BARS.slice(0, 2))
      for (const v of variations(b.fragment, DRUM_OPTIONS).slice(0, 3)) {
        expect(found(small.recognise(v.apply(b.fragment), LIBRARY, DRUM_OPTIONS)), `${b.preset}, ${v.by}`).toEqual(
          found(recogniser.recognise(v.apply(b.fragment), LIBRARY, DRUM_OPTIONS)),
        );
        expect(small.size).toBeLessThanOrEqual(4);
      }
  });

  // (its whole run, at the default capacity, in `recognise.slow.test.ts`)
  it('a capacity of 32 over E45’s first 32 bars: never more than 32 kept, and what the unbounded one found', () => {
    const small = createRecogniser({ capacity: 32 });
    for (const [bar, text, options, library, hits] of e45.calls.filter(([bar]) => bar < 32)) {
      const fragments: Fragment[] = library.map((i) => ({ id: String(i), text: e45.texts[i]!, association: [] }));
      const got = small.recognise(e45.texts[text]!, fragments, e45.options[options]).map((r) => fragments.indexOf(r.fragment));
      expect(got, `bar ${bar}`).toEqual(hits);
      expect(small.size).toBeLessThanOrEqual(32);
    }
  });
});
