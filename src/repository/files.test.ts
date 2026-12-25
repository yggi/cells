// Fragment files (#143, decision 047): every seed file writes back byte for byte and every seed fragment reads back
// unchanged; metadata keeps its unknown keys in order; a malformed file names its problem and its line; the seed library
// built from the files is the meters and the rhythms.
import { newPoint } from './oldaxes.testutil';
import { describe, expect, it } from 'vitest';
import { readFragment, readFragments, styleAreasIn, styleNamesIn, writeFragment, type FragmentFile, type ReadOptions } from './files';
import { FOLDER_FACETS } from './declarations';
import { LIBRARY, ofFacet, PARTS } from './library';
import { AMBIENT, BOSSA_NOVA, DEEP_HOUSE, ELECTRO_SWING, FUNK, KINDERLIED, LO_FI, SPOOKY, stylePoint, SWING_JAZZ, SYNTH_POP, TECHNO } from './styles';

// (the three styles read from the examples, #572)

const METER_FRAGMENTS = seedFragments('meters');
const METER_IDS = new Set(METER_FRAGMENTS.map((f) => f.id));
const RHYTHM_FRAGMENTS = seedFragments('rhythms');
const BASS_FRAGMENTS = seedFragments('bass');
const HARMONY_FRAGMENTS = seedFragments('harmony');
const INSTRUMENT_FRAGMENTS = seedFragments('instruments');
const MODE_FRAGMENTS = seedFragments('modes');
const STAB_FRAGMENTS = seedFragments('stab');
const MOTIF_FRAGMENTS = ofFacet('motif');
const ACID = stylePoint('acid');
const HAPPY_HARDCORE = stylePoint('happyHardcore');
const ELEKTRO = stylePoint('elektro');
const DARK_AMBIENT = stylePoint('darkAmbient');
// (#542's first four)
const BAROQUE = stylePoint('baroque');
const BLUES_SHUFFLE = stylePoint('bluesShuffle');
const SEA_SHANTY = stylePoint('seaShanty');
const CHIPTUNE = stylePoint('chiptune');
// (#542's second four, placed by hand)
const SALSA = stylePoint('salsa');
const WALTZ = stylePoint('waltz');
const MARCH = stylePoint('march');
const TRIP_HOP = stylePoint('tripHop');
/** A second choice near a style (#540): 0.1 above its point in bite (below, where bite is above 0.9). */
const near = (p: Readonly<Record<string, number>>) => ({ ...p, bite: Math.round((p.bite! <= 0.9 ? p.bite! + 0.1 : p.bite! - 0.1) * 1e6) / 1e6 });
import { fragmentsOf, SEED, seedFragments } from './seed';
import { SEED_FILES } from './seed.generated';

/** How a seed file at a path reads its association from its text (decision 089): its folder's facet, the seed's styles. */
const optionsAt = (path: string): ReadOptions => ({ facet: FOLDER_FACETS[path.split('/')[0]!]!, styles: styleNamesIn(SEED_FILES), areas: styleAreasIn(SEED_FILES) });
const read = (markdown: string, options: ReadOptions = {}): FragmentFile => {
  const r = readFragment(markdown, options);
  if ('problems' in r) throw new Error(JSON.stringify(r.problems));
  return r;
};
/** A file read without its layout (the blocks and the prose between them, literate.ts), to compare what it holds. */
const bare = ({ layout: _, ...file }: FragmentFile) => file;
const problems = (markdown: string) => {
  const r = readFragment(markdown);
  return 'problems' in r ? r.problems : [];
};

/** A well-formed file, a line each, to break one line of. */
const GOOD = [
  '---', //  1
  'id: a fragment', //  2
  'association:', //  3
  '  - point:', //  4
  '      sync: 0.5', //  5
  '    weight: 1', //  6
  '    facet: rhythm', //  7
  'source: seed', //  8
  '---', //  9
  '', // 10
  '```cells', // 11
  '&x step=16n 0', // 12
  '```', // 13
  '', // 14
  'Some prose.', // 15
];
const good = (change: (lines: string[]) => void = () => {}) => {
  const lines = [...GOOD];
  change(lines);
  return `${lines.join('\n')}\n`;
};

describe('the seed files', () => {
  const files = Object.entries(SEED_FILES);
  it('are the seed files (the law five_to_twelve, #772; the seven mode files one, diatonic, #387; the nine modules, #457, decision 074, and the wander, #576; the thirteen meters one, meter, #507, then bar and three style meters and the odd ones, #902; the cinquillo, #507; the twenty-one read from the examples for Spooky, Kinderlied, Acid, Happy hardcore, Elektro and Dark ambient, #572; and #542’s; #540’s five harmonies; #646’s two drum bars, for 7/8 and 12/8; and Kinderlied’s six tunes its own parts since decision 082; the nine section kinds and the seven song forms, #810; the built-in braid fill metric_accent and the breathing pulse that takes it, #799; the four melodic scales, #719; the eight fills and the four counts, #718 and #720; the ending, #720: two hundred and twenty-nine, with #720’s five more endings, the solo, the coro, the mambo and son_montuno, and #947’s four harmonies; and #968’s morse: two hundred and thirty; and #1035’s four guides: two hundred and thirty-four; and #1053’s held_arp: two hundred and thirty-five; and #1086’s four ensemble instruments: two hundred and thirty-nine; and the quick-change blues: two hundred and forty)', () =>
    expect(files).toHaveLength(273)); // (#1291: the twelve processors; #1217: the default harmony, progression; #1264: the lane)

  it.each(files)('%s writes back byte for byte', (path, markdown) => {
    expect(writeFragment(read(markdown, optionsAt(path)), optionsAt(path))).toBe(markdown);
  });

  it.each(SEED.map((f) => [f.fragment.id, f]))('%s reads back from what it writes, fragment, metadata and prose', (_, { path, fragment, meta, prose }) => {
    expect(bare(read(writeFragment({ fragment, meta, prose }, optionsAt(path)), optionsAt(path)))).toEqual({ fragment, meta, prose });
  });

  it('build the meters, the rhythms, the bass lines, the harmonies, the instruments and the modes, each in file order, and the library is all of them, then the parts the examples give', () => {
    // (a file whose points carry a template's arguments is a fragment for each set: diatonic is seven, #387; meter thirteen, #507)
    const seeded = LIBRARY.filter((f) => !PARTS.includes(f));
    expect(SEED.flatMap(fragmentsOf)).toEqual(
      [...seeded].sort((a, b) => SEED.findIndex((f) => fragmentsOf(f).some((x) => x.id === a.id)) - SEED.findIndex((f) => fragmentsOf(f).some((x) => x.id === b.id))),
    );
    expect(SEED.flatMap(fragmentsOf).length + PARTS.length).toBe(LIBRARY.length);
    expect(LIBRARY.slice(-PARTS.length)).toEqual(PARTS);
    expect(SEED.filter((f) => f.path.startsWith('meters/')).flatMap(fragmentsOf)).toEqual(METER_FRAGMENTS);
    expect(SEED.filter((f) => f.path.startsWith('rhythms/')).map((f) => f.fragment)).toEqual(RHYTHM_FRAGMENTS);
    expect(SEED.filter((f) => f.path.startsWith('bass/')).map((f) => f.fragment)).toEqual(BASS_FRAGMENTS);
    expect(SEED.filter((f) => f.path.startsWith('harmony/')).map((f) => f.fragment)).toEqual(HARMONY_FRAGMENTS);
    expect(SEED.filter((f) => f.path.startsWith('instruments/')).map((f) => f.fragment)).toEqual(INSTRUMENT_FRAGMENTS);
    expect(SEED.filter((f) => f.path.startsWith('modes/')).flatMap(fragmentsOf)).toEqual(MODE_FRAGMENTS);
  });

  // (the points that come from Jambot's presets, read from the collection `styles` (styles.ts): a file must write each exactly; the points placed
  // by hand, the other meters' and the claves', have the files as their source)
  it("write Jambot's presets' points exactly, where a meter, a drum bar, a bass line or a mode is at a preset", () => {
    const AT_PRESETS: Record<string, readonly object[]> = {
      // (and Kinderlied's 4/4 and the three read from the examples', #572)
      // (and Ambient's, its lean on 16n dropped: decision 103)
      bar: [SYNTH_POP, TECHNO, AMBIENT, BOSSA_NOVA, KINDERLIED, ACID, HAPPY_HARDCORE, ELEKTRO, DARK_AMBIENT, BAROQUE, SEA_SHANTY, CHIPTUNE, SALSA, TRIP_HOP],
      swing_meter: [BLUES_SHUFFLE, SWING_JAZZ, ELECTRO_SWING],
      // (its own point, placed on the old axes at sync .4 harm .9 artic .5 energy .3, moved by decision 076's rule, #572)
      odd_meter: [newPoint({ sync: 0.4, harm: 0.9, artic: 0.5, energy: 0.3 }), SPOOKY],
      lofi_meter: [LO_FI],
      // (and near Acid, a second meter behind its plain 4/4, #540)
      funk_meter: [DEEP_HOUSE, FUNK, { ...ACID, bite: 0.95 }],
      // (and Pop's, #947)
      synth_pop_drums: [SYNTH_POP, stylePoint('pop')],
      techno_drums: [TECHNO],
      deep_house_drums: [DEEP_HOUSE],
      ambient_drums: [AMBIENT],
      lo_fi_hip_hop_drums: [LO_FI],
      funk_drums: [FUNK],
      bossa_nova_drums: [BOSSA_NOVA],
      swing_jazz_drums: [SWING_JAZZ],
      funk_bass: [FUNK, LO_FI, BOSSA_NOVA],
      walking_bass: [SWING_JAZZ, ELECTRO_SWING],
      creeping_bass: [SPOOKY],
      dark_cadence: [SPOOKY],
      spooky_drums: [SPOOKY],
      kinderlied_drums: [KINDERLIED],
      acid_drums: [ACID],
      happy_hardcore_drums: [HAPPY_HARDCORE],
      elektro_drums: [ELEKTRO],
      acid_bass: [ACID],
      octave_bass: [ELEKTRO, CHIPTUNE],
      continuo_bass: [BAROQUE],
      blues_walk: [BLUES_SHUFFLE],
      quarter_bass: [SEA_SHANTY],
      ride_shuffle: [BLUES_SHUFFLE],
      shanty_drums: [SEA_SHANTY],
      chip_drums: [CHIPTUNE],
      quiet_pulse: [BAROQUE],
      salsa_drums: [SALSA],
      waltz_drums: [WALTZ],
      march_drums: [MARCH],
      trip_hop_drums: [TRIP_HOP],
      tumbao_bass: [SALSA],
      waltz_bass: [WALTZ],
      oom_pah_bass: [MARCH],
      dub_bass: [TRIP_HOP],
      drone_bass: [DARK_AMBIENT],
      industrial_drums: [DARK_AMBIENT],
      harmonic_minor: [ELECTRO_SWING, SPOOKY, CHIPTUNE],
      'diatonic(mode=aeolian)': [SYNTH_POP, TECHNO, LO_FI, ACID, HAPPY_HARDCORE, ELEKTRO, DARK_AMBIENT, TRIP_HOP],
      'diatonic(mode=dorian)': [DEEP_HOUSE, FUNK, SEA_SHANTY],
      'diatonic(mode=ionian)': [AMBIENT, BOSSA_NOVA, SWING_JAZZ, KINDERLIED, BAROQUE, WALTZ, MARCH, stylePoint('pop')],
      // (and the shares, #540: on a style's point where it has none of the voice, near it where it has)
      upright_bass: [ELECTRO_SWING, SWING_JAZZ, BLUES_SHUFFLE, near(BOSSA_NOVA)],
      brass_stab: [ELECTRO_SWING, FUNK, SALSA],
      clarinet: [ELECTRO_SWING, near(SWING_JAZZ)],
      muted_trumpet: [ELECTRO_SWING, SWING_JAZZ, near(BLUES_SHUFFLE)],
      round_bass: [SPOOKY],
      organ: [SPOOKY, BLUES_SHUFFLE],
      theremin: [SPOOKY],
      celesta: [SPOOKY, BAROQUE],
      sine_bass: [KINDERLIED, AMBIENT],
      recorder: [KINDERLIED, near(BAROQUE)],
      tb303: [ACID, near(TECHNO)],
      rave_lead: [HAPPY_HARDCORE],
      square_bass: [ELEKTRO, CHIPTUNE],
      prepared_piano: [DARK_AMBIENT],
      drone_pad: [DARK_AMBIENT, near(AMBIENT)],
      moog: [BAROQUE],
      blues_horn: [BLUES_SHUFFLE],
      fiddle: [SEA_SHANTY, near(WALTZ)],
      pulse_lead: [CHIPTUNE],
      montuno_piano: [SALSA, near(BOSSA_NOVA)],
      accordion: [WALTZ, near(SEA_SHANTY)],
      brass_band: [MARCH, near(SALSA)],
      electric_piano: [TRIP_HOP, near(LO_FI), near(DEEP_HOUSE)],
    };
    // (two bass lines sit first at a point of their own, placed by hand, and then at presets: #209)
    const AFTER_OWN_POINT: Record<string, readonly object[]> = {
      root_bass: [SYNTH_POP, DEEP_HOUSE, AMBIENT, KINDERLIED, stylePoint('pop')],
      pumping_bass: [TECHNO, HAPPY_HARDCORE],
    };
    // (a meter or a drum bar speaks to no mode, so its point leaves mood out: the preset's other axes, exactly, decision 076)
    const NO_MODE = (id: string) => METER_IDS.has(id) || RHYTHM_FRAGMENTS.some((f) => f.id === id);
    const onItsAxes = (id: string, p: object) => (NO_MODE(id) ? Object.fromEntries(Object.entries(p).filter(([axis]) => axis !== 'mood')) : p);
    for (const [id, points] of Object.entries(AT_PRESETS))
      expect(
        // (a groove's points as a fill, #718, are its own and the styles its fill is placed at: rhythms.test.ts)
        LIBRARY.find((f) => f.id === id)!
          .association.filter((wp) => wp.facet !== 'fill')
          .map((wp) => wp.point),
        id,
      ).toEqual(points.map((p) => onItsAxes(id, p)));
    for (const [id, points] of Object.entries(AFTER_OWN_POINT))
      expect(
        LIBRARY.find((f) => f.id === id)!
          .association.slice(1)
          .map((wp) => wp.point),
        id,
      ).toEqual(points);
  });

  // (the seeds written by hand for the point proposed for a Spooky preset, #349, or near it, and lifted from nothing)
  const WRITTEN = new Set([
    // (#1086: the ensemble’s four instruments, written for the instrument interface's conformance case)
    'ensemble_kit',
    'ensemble_bass',
    'ensemble_keys',
    'ensemble_lead',
    // (#1129, decision 131: the seed's engines and the patches the examples play on, written with them, lifted from none)
    ...['drumkit', 'synthbass', 'acidbass', 'synthlead', 'synthstab', 'synthpad', 'synthfx'],
    ...['zell_bass', 'zell_arp', 'zell_lead', 'hypercell_kit', 'hypercell_stab', 'hypercell_hook'],
    ...['brothers_kit', 'brothers_stab', 'brothers_sub', 'brothers_fx', 'wales_kit', 'wales_bleep'],
    // (#799: the breathing pulse, written for the space beside Ambient, its hats' levels metric_accent's)
    'breathing_drums',
    // (#947: Pop's two progressions, written for it, lifted from no example)
    'authentic_cadence',
    'four_chord_pop',
    // (#947: Pachelbel's canon and bebop's ii–V–I, written beside Baroque and Swing jazz)
    'pachelbel_canon',
    'bebop_ii_v_i',
    // (the blues' other chorus beside twelve_bar, written for Blues shuffle, lifted from no example, yggi/jambot#760)
    'quick_change',
    // (#540: the harmonies written for the presets whose first harmony missed, lifted from no example)
    'ninth_vamp',
    'ninth_loop',
    'turnaround',
    'ii_v_i',
    'minor_swing',
    // (#542's second four: the styles placed by hand, their parts written for them, lifted from no example)
    'salsa_drums',
    'waltz_drums',
    'march_drums',
    'trip_hop_drums',
    'tumbao_bass',
    'waltz_bass',
    'oom_pah_bass',
    'dub_bass',
    'montuno',
    'montuno_piano',
    'accordion',
    'brass_band',
    'electric_piano',
    // (#542: written for Baroque, lifted from no example)
    'continuo_bass',
    'fifths_sequence',
    'quiet_pulse',
    'spooky_drums',
    'creeping_bass',
    'dark_cadence',
    'ghost_drums',
    'tiptoe_bass',
    'haunted_progression',
    'haunted_pad',
    'kinderlied_drums',
    'axis_progression',
    // (#646: the drum bars for 7/8 and 12/8, written for their examples, lifted from none)
    'aksak_drums',
    'twelve_eight_drums',
  ]);
  it('each says it is a seed, every drum bar, bass line and harmony and what an example gave where it was lifted from, but those written for Spooky, and each has prose', () => {
    expect(SEED.every((f) => f.meta.source === 'seed' && f.prose.length > 0)).toBe(true);
    expect(new Set(SEED.filter((f) => f.meta.lifted).map((f) => f.fragment.id))).toEqual(
      new Set(
        [
          // (the drum bars, and the ride shuffle, #542, lifted from the jazz example)
          ...RHYTHM_FRAGMENTS.filter((f) => (f.id.endsWith('_drums') || f.id === 'ride_shuffle') && !WRITTEN.has(f.id)),
          ...BASS_FRAGMENTS.filter((f) => !WRITTEN.has(f.id)),
          ...HARMONY_FRAGMENTS.filter((f) => !WRITTEN.has(f.id)),
          ...STAB_FRAGMENTS,
          // (the default harmony, Jambot's themes, #1217)
          ...SEED.filter((f) => f.fragment.id === 'progression').map((f) => f.fragment),
          ...MODE_FRAGMENTS.filter((f) => f.id === 'harmonic_minor'),
          // (the ending's drums, Jambot's finale, #720)
          ...SEED.filter((f) => f.fragment.id === 'landing' || f.fragment.id === 'finale').map((f) => f.fragment),
          ...MOTIF_FRAGMENTS.filter((f) =>
            ['gypsy', 'raveHook', 'sequencer', 'melodie', 'ghostPhrase', 'royalTheme', 'bluesRiff', 'drunkenSailor', 'korobeinikiBar'].includes(f.id),
          ),
          ...INSTRUMENT_FRAGMENTS.filter((f) => !['gm_kit', 'bass', 'keys', 'pad', 'lead'].includes(f.id) && !WRITTEN.has(f.id)),
        ].map((f) => f.id),
      ),
    );
    expect(new Set(SEED.map((f) => f.meta.lifted).filter(Boolean))).toEqual(
      new Set([
        'yggi/jambot packages/score/experiments/drums-in-cells.ts @ 327d6a8',
        'yggi/jambot packages/engine/src/bass.ts @ 1037a80',
        'yggi/jambot packages/engine/src/ending.ts @ b98e69f',
        'yggi/jambot packages/engine/src/themes.ts @ 0a56da9',
        'yggi/jambot packages/engine/src/themes.ts @ 7ad2f5d',
        'yggi/cells examples/electroswing.md @ 2c120d4',
        'yggi/cells examples/electroswing.md @ 7622a87',
        'yggi/cells examples/electroswing.md @ 6d1bfa7',
        'yggi/cells examples/spooky.md @ 6d1bfa7',
        // (#572: the parts of Spooky and Kinderlied by facet, and of the three styles read from the examples)
        'yggi/cells examples/spooky.md @ a8de625f',
        'yggi/cells examples/kinderlied.md @ a8de625f',
        'yggi/cells examples/acid.md @ 014c4c73',
        'yggi/cells examples/hypercell.md @ 014c4c73',
        'yggi/cells examples/zell.md @ 014c4c73',
        'yggi/cells examples/ghosts.md @ a8de625f',
        // (#542's first four styles)
        'yggi/cells examples/jazz.md @ b3c0acea',
        'yggi/cells examples/korobeiniki.md @ a8de625f',
        'yggi/cells examples/prelude.md @ a8de625f',
        'yggi/cells examples/ricercar.md @ 3504291b',
        'yggi/cells examples/sailor.md @ 014c4c73',
      ]),
    );
  });
});

describe('a fragment file', () => {
  it('reads its entry, its metadata and its prose', () => {
    expect(bare(read(good()))).toEqual({
      fragment: { id: 'a fragment', text: '&x step=16n 0', association: [{ point: { sync: 0.5 }, weight: 1, facet: 'rhythm' }] },
      meta: { source: 'seed' },
      prose: 'Some prose.',
    });
  });

  it('keeps every metadata key it doesn’t know, in order, and writes it back so', () => {
    const file = good((l) =>
      l.splice(
        8,
        0,
        'zeta: last letter',
        'tags: [Maker Faire, jam]',
        'heard: "2026-10-18T21:00:00Z"',
        'muse:',
        '  confidence: 0.8',
        '  bars: [1, 2]',
        'alpha: 1',
        'created: "2026-10-18"',
      ),
    );
    const { meta } = read(file);
    expect(Object.keys(meta)).toEqual(['source', 'zeta', 'tags', 'heard', 'muse', 'alpha', 'created']);
    expect(meta.muse).toEqual({ confidence: 0.8, bars: [1, 2] });
    expect(meta.heard).toBe('2026-10-18T21:00:00Z');
    expect(writeFragment(read(file))).toBe(file);
  });

  it('with no prose, or a text of several lines, writes back so', () => {
    const bare = good((l) => l.splice(13));
    expect(read(bare).prose).toBe('');
    expect(writeFragment(read(bare))).toBe(bare);
    const two = good((l) => l.splice(12, 0, '&y step=16n 1'));
    expect(read(two).fragment.text).toBe('&x step=16n 0\n&y step=16n 1');
    expect(writeFragment(read(two))).toBe(two);
  });

  it('a point with no facet counts for every facet, and is written with none', () => {
    const file = good((l) => l.splice(6, 1));
    expect(read(file).fragment.association).toEqual([{ point: { sync: 0.5 }, weight: 1 }]);
    expect(writeFragment(read(file))).toBe(file);
  });

  it('takes blank lines around the block and the prose as they come, and writes one', () => {
    const loose = good((l) => l.splice(9, 1, '', '', '')).replace('Some prose.\n', '\n\nSome prose.\n\n\n');
    expect(bare(read(loose))).toEqual(bare(read(good())));
    expect(writeFragment(read(loose))).toBe(good());
  });

  it('a writer refuses metadata named as the entry', () => {
    expect(() => writeFragment({ ...read(good()), meta: { id: 'x' } })).toThrow(/id/);
  });
});

describe('a malformed file names its problem and its line', () => {
  const cases: [string, string, number, RegExp][] = [
    ['no frontmatter', good((l) => l.splice(0, 9)), 1, /no frontmatter/],
    ['frontmatter never closed', good((l) => l.splice(8, 1)), 1, /never closed/],
    ['no cells block', good((l) => l.splice(10, 3)), 9, /no ```cells block/],
    ['a second cells block never closed', good((l) => l.push('', '```cells', '&y 0')), 17, /never closed/],
    ['a cells block never closed', good((l) => l.splice(12)), 11, /never closed/],
    ['an association point without a number', good((l) => (l[4] = '      sync: high')), 5, /sync is "high", not a number/],
    ['a weight that is no number', good((l) => (l[5] = '    weight: heavy')), 6, /weight is "heavy", not a number/],
    ['a point with no weight', good((l) => l.splice(5, 1)), 4, /no weight/],
    ['a weight of 0', good((l) => (l[5] = '    weight: 0')), 4, /weight 0, not a number > 0/],
    ['a point with no axes', good((l) => l.splice(4, 1)), 4, /a map of axes to numbers/],
    ['a facet that is no name', good((l) => (l[6] = '    facet: 3')), 7, /facet is 3, not a name/],
    ['a key a point doesn’t read', good((l) => l.splice(6, 0, '    colour: red')), 7, /colour is none of point, weight, facet/],
    ['an association that is no list', good((l) => l.splice(3, 4, '  sync: 0.5')), 4, /a list of points/],
    ['no id', good((l) => l.splice(1, 1)), 1, /no id/],
    ['an id that is a number', good((l) => (l[1] = 'id: 5')), 2, /the id is 5, not a string: quote it/],
    ['no association', good((l) => l.splice(2, 5)), 1, /no association/],
    ['an empty text', good((l) => (l[11] = ' ')), 11, /no text/],
    ['YAML the subset refuses', good((l) => (l[7] = 'source: &who seed')), 8, /anchor/],
  ];
  it.each(cases)('%s', (_, markdown, line, message) => {
    const found = problems(markdown);
    expect(found.length).toBeGreaterThan(0);
    expect(found[0]).toEqual({ line, message: expect.stringMatching(message) });
  });

  it('an id given twice in a library, with the path and line of the second', () => {
    const twice = readFragments({ 'one/a': good(), 'one/b': good((l) => (l[7] = 'source: muse')) });
    expect(twice).toEqual({ problems: ['one/b:2: the id a fragment is given twice (first in one/a)'] });
  });

  it('every file’s problems in a library, each with its path', () => {
    const r = readFragments({ ok: good(), bad: good((l) => (l[4] = '      sync: high')) });
    expect(r).toEqual({ problems: ['bad:5: point 1: sync is "high", not a number'] });
  });
});
