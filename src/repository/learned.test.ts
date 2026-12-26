// The learned layer (#145, decision 048): merged with the seed at each query and never stored, so an empty one changes no
// query and two repositories answer alike; filing (a point at the query's point, weight 0.1, `source` and `created`, a
// file); identity after renaming; use moving an association (the point that finds a fragment raised, to 1.2).
import { readFrom } from '../engine/parser/use';
import { describe, expect, it } from 'vitest';
import { renameCell } from '../engine/edit';
import { chanceOf } from '../engine/realize';
import { readFragment, writeFragment } from './files';
import { byId, createRepository, EMPTY_LAYER, layerProblems, type Fragment, type LearnedLayer, type QueryOptions, type StylePoint } from './fragments';
import { canonicalText, FILING_WEIGHT, fileFragment, sameText, USE_CAP, USE_STEP, usedTogether, useFragments, type Filing } from './learned';
import { LIBRARY, resolveSeed } from './library';
import { EXAMPLES } from '../engine/examples';
import { identityOf } from '../engine/use';
import { extract } from './extract';
import { AMBIENT, BOSSA_NOVA, DEEP_HOUSE, FUNK, LO_FI, SWING_JAZZ, SYNTH_POP, TECHNO } from './styles';
import { seedFragments } from './seed';

const METER_FRAGMENTS = seedFragments('meters');

const library = createRepository(LIBRARY);
const PRESETS = [SYNTH_POP, TECHNO, DEEP_HOUSE, AMBIENT, LO_FI, FUNK, BOSSA_NOVA, SWING_JAZZ];
const AXES = ['sync', 'harm', 'artic', 'energy'] as const;

/** n points on the four axes, each drawn by `chanceOf` on its index: the same points every run. */
const drawn = (n: number, tag: string): StylePoint[] =>
  Array.from({ length: n }, (_, i) => Object.fromEntries(AXES.map((axis) => [axis, Math.round(chanceOf(`${tag}|${i}|${axis}`) * 1e6) / 1e6])));

const ranked = (found: ReturnType<typeof library.query>) => found.map((f) => [f.fragment.id, f.distance, f.score]);

/** A deep copy, frozen all the way down: a function that changed it would throw. */
const frozen = <T>(value: T): T => {
  const copy = JSON.parse(JSON.stringify(value)) as T;
  const freeze = (v: unknown) => {
    if (typeof v === 'object' && v !== null) {
      Object.values(v).forEach(freeze);
      Object.freeze(v);
    }
  };
  freeze(copy);
  return copy;
};

const filing = (point: StylePoint, more: Partial<Filing> = {}): Filing => ({
  text: '&bar meter("9/8")',
  point,
  facet: 'meter',
  source: 'composer',
  created: '2026-10-18T21:04:00Z',
  ...more,
});

/** A template's lines, its signature and its own `from` lines aside: what a groove heard and filed is (#637). */
const linesAlone = (text: string) =>
  text
    .split('\n')
    .filter((l) => readFrom(l.trim()) === undefined)
    .join('\n');

describe('an empty layer', () => {
  const POINTS = drawn(1_000, 'empty');
  const options: QueryOptions[] = [{}, { facet: 'meter' }, { facet: 'rhythm', chosen: ['meter'] }, { chosen: ['funk_drums', 'lofi_meter'] }];

  it('changes no query: over 1,000 points, each query handed it ranks as the seed’s alone', () => {
    expect(POINTS).toHaveLength(1_000);
    for (const [i, point] of POINTS.entries()) {
      const o = options[i % options.length]!;
      expect(ranked(library.query(point, 26, {}, { ...o, layer: EMPTY_LAYER })), JSON.stringify(point)).toEqual(ranked(library.query(point, 26, {}, o)));
      expect(ranked(library.query(point, 26, {}, { ...o, layer: { filed: [], points: [], together: [] } }))).toEqual(ranked(library.query(point, 26, {}, o)));
    }
  });

  // (#840: a layer merges alike at every query and merging counts every pair it holds, so a layer is merged once)
  it('merges a layer once: the same layer gives the same merge, a new one its own, and a layer grown in place is merged again', () => {
    const layer = useFragments(library, EMPTY_LAYER, [{ id: 'funk_drums', point: FUNK, facet: 'rhythm' }]);
    const merged = library.merge(layer);
    expect(library.merge(layer)).toBe(merged);
    const other = { ...layer };
    expect(library.merge(other)).not.toBe(merged);
    expect(library.merge(other).fragments).toEqual(merged.fragments);
    // (grown in place, which is no way to change one: it is still read as it is)
    const pairs: { ids: [string, string]; count: number }[] = [];
    const grown: LearnedLayer = { ...layer, together: pairs };
    const before = library.merge(grown);
    pairs.push({ ids: ['funk_drums', 'son_clave_3_2'], count: 7 });
    const after = library.merge(grown);
    expect(after).not.toBe(before);
    expect(after.together.get('funk_drums')?.get('son_clave_3_2')).toBe(7);
  });

  it('a malformed layer throws at every merge, kept or not', () => {
    const wrong = { filed: [], points: [], together: [{ ids: ['funk_drums'], count: 1 }] } as unknown as LearnedLayer;
    expect(() => library.merge(wrong)).toThrow(/malformed learned layer/);
    expect(() => library.merge(wrong)).toThrow(/malformed learned layer/);
  });

  it('merges to the seed itself', () => {
    expect(library.merge(EMPTY_LAYER).fragments).toBe(library.fragments);
  });

  // (Jambot's meter query: `createRepository(METER_FRAGMENTS).query(point)`, no options, yggi/jambot packages/engine/src/repository.ts)
  it('leaves Jambot’s meter query as it is, and so does a layer that learned only rhythms', () => {
    const meters = createRepository(METER_FRAGMENTS);
    const onRhythms = useFragments(library, EMPTY_LAYER, [
      { id: 'funk_drums', point: FUNK, facet: 'rhythm' },
      { id: 'son_clave_3_2', point: BOSSA_NOVA, facet: 'rhythm' },
    ]);
    for (const point of [...PRESETS, ...POINTS.slice(0, 200)]) {
      expect(ranked(meters.query(point, 13, {}, { layer: EMPTY_LAYER }))).toEqual(ranked(meters.query(point, 13)));
      expect(ranked(library.query(point, 13, {}, { facet: 'meter', layer: onRhythms }))).toEqual(ranked(meters.query(point, 13)));
    }
  });
});

// The pull a query option (#151): at 0 it ranks as a query with nothing chosen, and with nothing chosen no pull changes
// anything, so Jambot's meter query, which chooses nothing, ranks as it did.
describe('the pull', () => {
  const POINTS = drawn(1_000, 'pull');
  const ids = LIBRARY.map((f) => f.id);
  const pick = (tag: string) => ids[Math.floor(chanceOf(tag) * ids.length)]!;
  // (a layer that has learned: every pair of the library used together, 1 to 500 times, drawn; and a jam's points and filings)
  const together = ids.flatMap((a, i) => ids.slice(i + 1).map((b) => ({ ids: [a, b].sort(byId) as [string, string], count: 1 + Math.floor(chanceOf(`count|${a}|${b}`) * 500) })));
  let layer: LearnedLayer = fileFragment(library, EMPTY_LAYER, filing(AMBIENT)).layer;
  layer = useFragments(library, layer, [
    { id: 'swing_meter', point: LO_FI, facet: 'meter' },
    { id: 'lo_fi_hip_hop_drums', point: LO_FI, facet: 'rhythm' },
  ]);
  layer = { ...layer, together: [...together, ...layer.together.filter((p) => p.ids.includes('composer 2026-10-18T21:04:00Z'))] };
  const facets = [undefined, 'meter', 'rhythm'] as const;
  const optionsAt = (i: number): QueryOptions => {
    const facet = facets[i % 3];
    return { ...(facet ? { facet } : {}), layer, chosen: Array.from({ length: 1 + (i % 3) }, (_, j) => pick(`chosen|${i}|${j}`)) };
  };

  // (a layer that counts every pair merges once, not at each query: #840. Each query cost 25 ms to merge it before, so these were
  // cut in quarters, then eighths, to stay within the 20 s timeout as the library grew; whole, they take under a second)
  it('at 0, ranks as a query with nothing chosen: over 1,000 points, with a layer that counts every pair', () => {
    expect(POINTS).toHaveLength(1_000);
    let moved = 0;
    for (const [i, point] of POINTS.entries()) {
      const { chosen, ...unchosen } = optionsAt(i);
      const none = ranked(library.query(point, 27, {}, unchosen));
      expect(ranked(library.query(point, 27, {}, { ...unchosen, chosen, pull: 0 })), JSON.stringify(point)).toEqual(none);
      if (JSON.stringify(ranked(library.query(point, 27, {}, { ...unchosen, chosen }))) !== JSON.stringify(none)) moved++;
    }
    // (and the default pull, over the same, does move them: the 0 is what holds)
    expect(moved).toBeGreaterThan(896);
  });

  it('with nothing chosen, no pull changes a query: over 1,000 points', () => {
    for (const [i, point] of POINTS.entries()) {
      const { chosen: _, ...unchosen } = optionsAt(i);
      const asked = ranked(library.query(point, 27, {}, unchosen));
      for (const pull of [0, 0.5, 10]) expect(ranked(library.query(point, 27, {}, { ...unchosen, pull })), `${JSON.stringify(point)} pull ${pull}`).toEqual(asked);
      expect(ranked(library.query(point, 27, {}, { ...unchosen, chosen: [] }))).toEqual(asked);
    }
  });
});

describe('canonicalText is kept per text (#867)', () => {
  it('reads again as it read, a text renamed as one text, and the same after the cache is full and started afresh', () => {
    const first = LIBRARY.slice(0, 20).map((f) => canonicalText(f.text));
    expect(LIBRARY.slice(0, 20).map((f) => canonicalText(f.text))).toEqual(first);
    expect(canonicalText('&bar meter("3/4")')).toBe(canonicalText('&m meter("3/4")'));
    // (4,096 texts fill it: it is cleared and the first is read afresh, the same)
    for (let i = 0; i < 4_200; i++) canonicalText(`&bar meter("${i}/4")`);
    expect(LIBRARY.slice(0, 20).map((f) => canonicalText(f.text))).toEqual(first);
  });
});

describe('a text of from lines alone (#941)', () => {
  it('is no library fragment: the vamp and bass of Kinderlied, extracted, match none of the 245 (stick_count, hat_count, clave_count before)', () => {
    const k = EXAMPLES.kinderlied!.source;
    const at = (head: string) => k.split('\n').findIndex((l) => l.startsWith(head)) + 1;
    const r = extract(k, [at('&harm '), at('&bassline ')], { id: 'my_vamp_bass', resolve: resolveSeed });
    if (!('fragment' in r)) throw new Error('no extraction');
    expect(LIBRARY.filter((f) => sameText(r.fragment, f.text)).map((f) => f.id)).toEqual([]);
  });

  it('and no two fragments of the library share an identity, the names free', () => {
    const ids = new Map<string, string[]>();
    for (const f of LIBRARY) {
      const hash = identityOf(f.text, 'free').hash;
      ids.set(hash, [...(ids.get(hash) ?? []), f.id]);
    }
    expect(LIBRARY).toHaveLength(293); // (#1291: the twelve processors; #1264: the lane; #1217: progression; the quick-change blues; #1129: the seven engines and twelve patches; #1086: the ensemble’s four instruments; #1053: held_arp; #947: Pop's two harmonies, Pachelbel's and bebop's; #968: morse; #1035: the four guides)
    expect([...ids.values()].filter((v) => v.length > 1)).toEqual([]);
  });
});

describe('filing', () => {
  // (each point files into a fresh layer and asks it once, about 45 ms a point: the 200 points and the presets together ran
  // past the 20 s timeout on CI's runner, #961, so they are cut in quarters, as the pull test was cut in eighths)
  const filedAt = [...drawn(200, 'filed'), ...PRESETS];
  const QUARTERS = 4;
  it.each(Array.from({ length: QUARTERS }, (_, q) => q))(
    'a filed fragment is found first at its point, at distance 0: at 200 points, and at each preset’s, where a seed fragment sits at 0 too (quarter %i)',
    (q) => {
      const size = Math.ceil(filedAt.length / QUARTERS);
      for (const point of filedAt.slice(q * size, (q + 1) * size)) {
        const { layer, id } = fileFragment(library, EMPTY_LAYER, filing(point));
        const [first] = library.query(point, 1, {}, { facet: 'meter', layer });
        expect([first!.fragment.id, first!.distance]).toEqual([id, 0]);
      }
    },
  );

  it('files and asks every point of those quarters: 200 drawn and each preset’s', () => {
    expect(filedAt).toHaveLength(200 + PRESETS.length);
  });

  it('gives it one point, at the query’s point, of weight 0.1, its facet, and `source` and `created`', () => {
    const { layer, id, file, renamed } = fileFragment(library, EMPTY_LAYER, filing(FUNK, { meta: { tags: ['maker faire'] }, prose: 'Made on a miss.' }));
    expect(FILING_WEIGHT).toBe(0.1);
    expect(id).toBe('composer 2026-10-18T21:04:00Z');
    expect(file).toEqual({
      fragment: { id, text: '&bar meter("9/8")', association: [{ point: FUNK, weight: 0.1, facet: 'meter' }] },
      meta: { source: 'composer', created: '2026-10-18T21:04:00Z', tags: ['maker faire'] },
      prose: 'Made on a miss.',
    });
    expect(layer.filed).toEqual([file]);
    expect(renamed.size).toBe(0);
  });

  it('is found only near its point: a tenth of the distance to the nearest seed fragment', () => {
    // (a meter's point, on the three axes a meter has, decision 076: a step of d·√3 on bite is d away over three;
    // a point where that step keeps its nearest seed: at (.95, .05, .05), since #542, it reaches Blues shuffle's swung 4/4
    // first, so the test sits at (.95, .95, .05), whose nearest, the plain 4/4, holds)
    const point = { sync: 0.95, harm: 0.95, bite: 0.05 };
    const seedFirst = library.query(point, 1, {}, { facet: 'meter' })[0]!;
    const { layer } = fileFragment(library, EMPTY_LAYER, filing(point));
    const off = (d: number) => ({ ...point, bite: point.bite + d * Math.sqrt(3) });
    expect(library.query(off(seedFirst.distance * 0.05), 1, {}, { facet: 'meter', layer })[0]!.fragment.text).toBe('&bar meter("9/8")');
    expect(library.query(off(seedFirst.distance * 0.2), 1, {}, { facet: 'meter', layer })[0]!.fragment.id).toBe(seedFirst.fragment.id);
  });

  it('writes a file that reads back as the fragment filed', () => {
    const { file } = fileFragment(library, EMPTY_LAYER, filing(LO_FI, { meta: { heard: '2026-10-18T21:05:00Z' } }));
    const text = writeFragment(file!);
    expect(text).toContain('source: composer\ncreated: "2026-10-18T21:04:00Z"');
    expect(readFragment(text)).toEqual({ ...file, layout: expect.anything() });
  });

  it('names a second filing at the same time apart, and refuses an id that is taken', () => {
    const first = fileFragment(library, EMPTY_LAYER, filing(FUNK));
    const second = fileFragment(library, first.layer, filing(FUNK, { text: '&bar meter("11/8")' }));
    expect(second.id).toBe('composer 2026-10-18T21:04:00Z 2');
    expect(() => fileFragment(library, EMPTY_LAYER, filing(FUNK, { id: 'bar' }))).toThrow(/the id bar is taken/);
    expect(fileFragment(library, EMPTY_LAYER, filing(FUNK, { id: 'nine eighths' })).id).toBe('nine eighths');
  });

  it('refuses a filing with no text, source or created, a malformed point, or metadata the file writes itself', () => {
    expect(() => fileFragment(library, EMPTY_LAYER, filing(FUNK, { text: ' ' }))).toThrow(/no text/);
    expect(() => fileFragment(library, EMPTY_LAYER, filing(FUNK, { source: '' }))).toThrow(/no source/);
    expect(() => fileFragment(library, EMPTY_LAYER, filing(FUNK, { created: '' }))).toThrow(/no created/);
    expect(() => fileFragment(library, EMPTY_LAYER, filing({ sync: NaN }))).toThrow(/sync is NaN/);
    expect(() => fileFragment(library, EMPTY_LAYER, filing(FUNK, { meta: { source: 'muse' } }))).toThrow(/meta names source/);
  });
});

describe('identity, until the hash', () => {
  const son = LIBRARY.find((f) => f.id === 'son_clave_3_2')!;

  it('a text is the same as another after renaming its own names, with comments and spacing aside', () => {
    // (`&claves` is a hole, no cell of the text's own: a name an instrument gives, which a rename leaves. The son is a
    // template, #637: its lines as a groove heard and filed are, with no signature, the seed's)
    const renamedSon = renameCell(renameCell(linesAlone(son.text), 'clave', 'cl'), 'percussion', 'perc');
    expect(renamedSon).not.toBe(linesAlone(son.text));
    expect(sameText(renamedSon, son.text)).toEqual(
      new Map([
        ['&cl', '&clave'],
        ['&perc', '&percussion'],
      ]),
    );
    expect(sameText(`${linesAlone(son.text).replace(' &claves', '   &claves')} // the son`, son.text)?.size).toBe(0);
    // (a template renamed in its signature is another template: its heads are its interface, decision 075)
    expect(sameText(renameCell(son.text, 'clave', 'cl'), son.text)).toBeNull();
    // (a cell that comes round by its own count, %2m, reads its units: its runs as written, decision 077 §3)
    expect(canonicalText(linesAlone(son.text))).toBe(['&#1 role=clave step=16n%2m &claves ~!5 &claves ~!5 &claves ~!7 &claves ~!3 &claves ~!7', '&#2 [&#1 * .5]'].join('\n'));
  });

  it('a run is counted as the core counts it: x x is x!2 where nothing reads the cell’s units, and two texts where something does (#710)', () => {
    expect(sameText('&h over=&key step=1m [0,2,4] [0,2,4] [4,6,8]', '&h over=&key step=1m [0,2,4]!2 [4,6,8]')).toEqual(new Map());
    expect(canonicalText('&x step=4n 0 0 0 2 [1 1] 3*2')).toBe('&#1 step=4n 0!3 2 [1!2] [3!2]');
    // (a count that differs is another text)
    expect(sameText('&h step=1m [0,2,4]!2', '&h step=1m [0,2,4] [0,2,4] [0,2,4]')).toBeNull();
    // (a cell picked, or counting its own laps, reads `x!2` as one unit and `x x` as two: decision 077 §3)
    expect(sameText('&a 0 0 2\n&b step=4n &a[1]', '&a 0!2 2\n&b step=4n &a[1]')).toBeNull();
    // (so Korobeiniki's changes, step=1m%8, are not the seed written as Jambot's `progressionText` writes them, `!2`: Jambot
    // writes the chord twice, as the seed does)
    const korobeiniki = LIBRARY.find((f) => f.id === 'korobeiniki_changes')!;
    const asCounted = korobeiniki.text.replace('[0,2,4] [0,2,4] [4,6,8]', '[0,2,4]!2 [4,6,8]');
    expect(asCounted).not.toBe(korobeiniki.text);
    expect(sameText(linesAlone(asCounted), korobeiniki.text)).toBeNull();
    expect(sameText(linesAlone(korobeiniki.text), korobeiniki.text)?.size).toBe(0);
  });

  it('but not one that differs, nor one that renames a name its signature declares or a name it uses and doesn’t define', () => {
    expect(sameText(son.text.replace('~!3', '~!4'), son.text)).toBeNull();
    // (no name is kept by convention, #454: &bar is renamed as any other; a template's head and parameters are its signature's)
    expect(sameText('&b meter("3/4")', '&bar meter("3/4")')).toEqual(new Map([['&b', '&bar']]));
    expect(sameText('&b from (&s) &t\n&b meter("3/4") step=&t swing=&s\n&s 8n:.6', '&bar from (&s) &t\n&bar meter("3/4") step=&t swing=&s\n&s 8n:.6')).toBeNull();
    expect(sameText('&x step=16n &harm', '&x step=16n &chord')).toBeNull();
    // (the order of the lines is no part of a text's identity, L19, #945)
    expect(sameText('&a step=16n 0 2\n&b step=16n 4', '&b step=16n 4\n&a step=16n 0 2')?.size).toBe(0);
  });

  it('a filed text held already adds a point to the fragment that holds it, not a second fragment', () => {
    const point = { sync: 0.2, harm: 0.2, bite: 0.55, mood: 0.875 };
    const text = renameCell(linesAlone(son.text), 'clave', 'cl');
    const { layer, id, file, renamed } = fileFragment(library, EMPTY_LAYER, { text, point, facet: 'rhythm', source: 'muse', created: '2026-10-18T22:00:00Z' });
    expect([id, file, [...renamed]]).toEqual(['son_clave_3_2', null, [['&cl', '&clave']]]);
    expect(layer).toEqual({ filed: [], points: [{ id: 'son_clave_3_2', point: son.association[0]!.point, weight: 1.1, facet: 'rhythm' }], together: [] });
  });

  it('and so does a text the layer filed itself', () => {
    const first = fileFragment(library, EMPTY_LAYER, filing(FUNK));
    const again = fileFragment(library, first.layer, filing({ ...FUNK, energy: 0.7 }, { text: '&bar  meter("9/8") // nine', source: 'muse', created: 'later' }));
    expect([again.id, again.file]).toEqual([first.id, null]);
    expect(again.layer.filed).toHaveLength(1);
    expect(again.layer.filed[0]!.fragment.association).toEqual([{ point: FUNK, weight: 0.2, facet: 'meter' }]);
  });
});

describe('use moves an association', () => {
  const at = (id: string, x: number, weight = 1): Fragment => ({ id, text: '&bar meter("4/4")', association: [{ point: { x }, weight, facet: 'meter' }] });
  const r = createRepository([at('a', 0), at('b', 1)]);

  it('raises the seed point that finds it by 0.1, as a point of the layer at its place, to 1.2 at most', () => {
    expect([USE_STEP, USE_CAP]).toEqual([0.1, 1.2]);
    let layer = EMPTY_LAYER;
    const weights: number[] = [];
    for (let n = 0; n < 4; n++) {
      layer = useFragments(r, layer, [{ id: 'a', point: { x: 0.4 }, facet: 'meter' }]);
      weights.push(...layer.points.map((p) => p.weight));
    }
    expect(weights).toEqual([1.1, 1.2, 1.2, 1.2]);
    expect(layer.points).toEqual([{ id: 'a', point: { x: 0 }, weight: 1.2, facet: 'meter' }]);
    expect(useFragments(r, layer, [{ id: 'a', point: { x: 0.4 }, facet: 'meter' }])).toBe(layer);
  });

  it('so it is found there more readily: a query between two fragments turns to the one used', () => {
    const point = { x: 0.52 };
    expect(r.query(point, 1)[0]!.fragment.id).toBe('b');
    const layer = useFragments(r, EMPTY_LAYER, [{ id: 'a', point: { x: 0.45 }, facet: 'meter' }]);
    const [first] = r.query(point, 1, {}, { layer });
    expect([first!.fragment.id, first!.distance]).toEqual(['a', 0.52 / 1.1]);
  });

  it('but never past a seed point by more than the cap: a fragment more than 1.2 times as far stays behind', () => {
    let layer = EMPTY_LAYER;
    for (let n = 0; n < 50; n++) layer = useFragments(r, layer, [{ id: 'a', point: { x: 0.3 }, facet: 'meter' }]);
    expect(r.query({ x: 0.54 }, 1, {}, { layer })[0]!.fragment.id).toBe('a'); // (0.54 / 0.46 ≈ 1.17)
    expect(r.query({ x: 0.55 }, 1, {}, { layer })[0]!.fragment.id).toBe('b'); // (0.55 / 0.45 ≈ 1.22)
  });

  // (#1276: a use of an area is an area; before, the merge dropped its reach, so just past the edge, where the blend is under
  // 1/1.2, the seed's area was nearer than the point learned and learning moved nothing)
  describe('of an area', () => {
    const area: Fragment = { id: 'a', text: '&bar meter("4/4")', association: [{ point: { x: 0 }, weight: 1, facet: 'meter', reach: { x: 0.2 } }] };
    const wide = createRepository([area, at('b', 0.4)]);
    let layer = EMPTY_LAYER;
    for (let n = 0; n < 3; n++) layer = useFragments(wide, layer, [{ id: 'a', point: { x: 0.1 }, facet: 'meter' }]);
    const old: LearnedLayer = { ...layer, points: layer.points.map(({ reach: _, ...bare }) => bare) };
    const firsts = (l: LearnedLayer) => Array.from({ length: 401 }, (_, i) => wide.query({ x: i / 1000 }, 1, {}, { layer: l })[0]!.fragment.id);
    const border = (l: LearnedLayer) => firsts(l).indexOf('b') / 1000;

    it('keeps the area’s reach, in the layer and merged, so the blended distance is scaled past the edge', () => {
      expect(layer.points).toEqual([{ id: 'a', point: { x: 0 }, weight: 1.2, facet: 'meter', reach: { x: 0.2 } }]);
      expect(wide.merge(layer).fragments[0]!.association[1]).toEqual({ point: { x: 0 }, weight: 1.2, facet: 'meter', reach: { x: 0.2 } });
      for (const x of [0.21, 0.25, 0.3, 0.39, 0.5]) {
        const own = (l: LearnedLayer) => wide.query({ x }, 2, {}, { layer: l }).find((f) => f.fragment.id === 'a')!.distance;
        expect(own(layer), `at ${x}`).toBeCloseTo(own(EMPTY_LAYER) / 1.2, 12);
      }
    });

    it('so its border moves just past the edge, where a bare point’s doesn’t', () => {
      expect(border(old)).toBe(border(EMPTY_LAYER));
      expect(border(EMPTY_LAYER)).toBeGreaterThan(0.2);
      expect(border(layer)).toBeGreaterThan(border(EMPTY_LAYER));
    });

    it('a stored layer whose point has no reach reads as it did: a point, and the next use learns the area', () => {
      expect(layerProblems(old)).toEqual([]);
      const far = wide.query({ x: 0.5 }, 2, {}, { layer: old }).find((f) => f.fragment.id === 'a')!;
      expect(far.distance).toBeCloseTo(0.5 / 1.2, 12);
      const next = useFragments(wide, old, [{ id: 'a', point: { x: 0.1 }, facet: 'meter' }]);
      expect(next.points.at(-1)).toEqual({ id: 'a', point: { x: 0 }, weight: 1.1, facet: 'meter', reach: { x: 0.2 } });
    });

    it('moves the plain meter’s border toward the odd meter’s in the seed library, as Jambot’s layer test walks it', () => {
      const meters = createRepository(METER_FRAGMENTS);
      const [from, to] = ['bar', 'odd_meter'].map((id) => meters.fragments.find((f) => f.id === id)!.association[0]!.point);
      let used = EMPTY_LAYER;
      for (let n = 0; n < 3; n++) used = useFragments(meters, used, [{ id: 'bar', point: from!, facet: 'meter' }]);
      const walk = Array.from({ length: 201 }, (_, i) => Object.fromEntries(Object.keys(from!).map((axis) => [axis, from![axis]! + (i / 200) * (to![axis]! - from![axis]!)])));
      const first = (p: StylePoint, l: LearnedLayer) => meters.query(p, 1, {}, { facet: 'meter', layer: l })[0]!.fragment.id;
      expect(walk.filter((p) => first(p, used) !== first(p, EMPTY_LAYER)).length).toBeGreaterThan(0);
    });
  });

  it('raises a filed fragment’s own point in place, so its file carries its whole association', () => {
    const filed = fileFragment(r, EMPTY_LAYER, filing({ x: 0.5 }));
    const layer = useFragments(r, filed.layer, [{ id: filed.id, point: { x: 0.51 }, facet: 'meter' }]);
    expect(layer.points).toEqual([]);
    expect(layer.filed[0]!.fragment.association).toEqual([{ point: { x: 0.5 }, weight: 0.2, facet: 'meter' }]);
  });

  it('adds a point at the use’s place where the fragment has none of that facet', () => {
    const layer = useFragments(r, EMPTY_LAYER, [{ id: 'a', point: { x: 0.3 }, facet: 'rhythm' }]);
    expect(layer.points).toEqual([{ id: 'a', point: { x: 0.3 }, weight: 0.1, facet: 'rhythm' }]);
  });

  it('a use that names no point counts toward use together and moves nothing', () => {
    const layer = useFragments(r, EMPTY_LAYER, [{ id: 'a' }, { id: 'b', facet: 'meter' }]);
    expect(layer).toEqual({ filed: [], points: [], together: [{ ids: ['a', 'b'], count: 1 }] });
    expect(usedTogether(layer, 'b', 'a')).toBe(1);
  });
});

describe('cells stateless', () => {
  const POINTS = drawn(300, 'stateless');
  const learned = (): LearnedLayer => {
    let layer = fileFragment(library, EMPTY_LAYER, filing(AMBIENT)).layer;
    layer = fileFragment(library, layer, { text: '&perc step=16n euclid(5,16)', point: FUNK, facet: 'rhythm', source: 'muse', created: 't1' }).layer;
    layer = useFragments(library, layer, [
      { id: 'swing_meter', point: LO_FI, facet: 'meter' },
      { id: 'lo_fi_hip_hop_drums', point: LO_FI, facet: 'rhythm' },
    ]);
    return useFragments(library, layer, [
      { id: 'bar(meter="3/4")', point: SWING_JAZZ, facet: 'meter' },
      { id: 'muse t1', point: { ...FUNK, sync: 0.9 }, facet: 'rhythm' },
    ]);
  };
  const ask = (repository: typeof library, layer: LearnedLayer) =>
    POINTS.map((point, i) => ranked(repository.query(point, 5, {}, { facet: i % 2 ? 'rhythm' : 'meter', chosen: ['swing_meter'], layer })));

  it('two repositories built from the same seed and handed the same layer answer alike', () => {
    expect(ask(createRepository(LIBRARY), learned())).toEqual(ask(createRepository(LIBRARY), learned()));
  });

  it('a repository keeps nothing of a layer it was handed: asked with another between, it answers as before', () => {
    const repository = createRepository(LIBRARY);
    const before = ask(repository, learned());
    ask(repository, EMPTY_LAYER);
    ask(repository, useFragments(repository, learned(), [{ id: 'bar', point: AMBIENT, facet: 'meter' }]));
    expect(ask(repository, learned())).toEqual(before);
    expect(ask(repository, EMPTY_LAYER)).toEqual(ask(createRepository(LIBRARY), EMPTY_LAYER));
  });

  it('filing and use return a new layer and never change the one they were given', () => {
    const layer = frozen(learned());
    const copy = JSON.stringify(layer);
    fileFragment(library, layer, filing(TECHNO, { text: '&bar meter("5/8")' }));
    fileFragment(library, layer, filing(TECHNO, { text: '&bar meter("3/4")' }));
    useFragments(library, layer, [
      { id: 'composer 2026-10-18T21:04:00Z', point: AMBIENT, facet: 'meter' },
      { id: 'techno_drums', point: TECHNO, facet: 'rhythm' },
    ]);
    expect(JSON.stringify(layer)).toBe(copy);
  });

  it('the layer is plain data: read back from JSON, it answers alike', () => {
    const layer = learned();
    expect(ask(library, JSON.parse(JSON.stringify(layer)) as LearnedLayer)).toEqual(ask(library, layer));
  });
});

describe('a malformed layer', () => {
  const file = fileFragment(library, EMPTY_LAYER, filing(FUNK)).file!;
  const malformed: [string, unknown, RegExp][] = [
    ['filed not a list', { ...EMPTY_LAYER, filed: {} }, /filed is not a list/],
    ['a filed fragment with no text', { ...EMPTY_LAYER, filed: [{ ...file, fragment: { ...file.fragment, text: '' } }] }, /filed 1: .*no text/],
    ['an id filed twice', { ...EMPTY_LAYER, filed: [file, file] }, /filed twice/],
    ['a point with no id', { ...EMPTY_LAYER, points: [{ point: { x: 0 }, weight: 1 }] }, /learned point 1: no id/],
    ['a point of weight 0', { ...EMPTY_LAYER, points: [{ id: 'bar', point: { x: 0 }, weight: 0 }] }, /learned point 1: weight 0/],
    ['a reach below 0', { ...EMPTY_LAYER, points: [{ id: 'bar', point: { x: 0 }, weight: 1, reach: { x: -0.1 } }] }, /learned point 1: its reach on x is -0.1/],
    [
      'a reach on an axis the point lacks',
      { ...EMPTY_LAYER, points: [{ id: 'bar', point: { x: 0 }, weight: 1, reach: { y: 0.1 } }] },
      /a reach on y, which its point doesn't name/,
    ],
    ['a pair out of order', { ...EMPTY_LAYER, together: [{ ids: ['b', 'a'], count: 1 }] }, /not two, in order/],
    ['a pair of one', { ...EMPTY_LAYER, together: [{ ids: ['a', 'a'], count: 1 }] }, /not two, in order/],
    ['a count that is no whole number', { ...EMPTY_LAYER, together: [{ ids: ['a', 'b'], count: 1.5 }] }, /count 1.5/],
    [
      'a pair counted twice',
      {
        ...EMPTY_LAYER,
        together: [
          { ids: ['a', 'b'], count: 1 },
          { ids: ['a', 'b'], count: 2 },
        ],
      },
      /counted twice/,
    ],
  ];
  it.each(malformed)('%s', (_, layer, message) => {
    expect(layerProblems(layer as LearnedLayer).join('; ')).toMatch(message);
    expect(() => library.query(FUNK, 1, {}, { layer: layer as LearnedLayer })).toThrow(/A malformed learned layer/);
  });

  it('one that files a seed fragment’s id', () => {
    const layer = { ...EMPTY_LAYER, filed: [{ ...file, fragment: { ...file.fragment, id: 'bar' } }] };
    expect(layerProblems(layer)).toEqual([]);
    expect(() => library.merge(layer)).toThrow(/files bar, a seed fragment's id/);
  });

  it('a point or a pair naming a fragment nobody holds is left out, and named', () => {
    const layer: LearnedLayer = { ...EMPTY_LAYER, points: [{ id: 'gone', point: FUNK, weight: 1 }], together: [{ ids: ['bar', 'gone'], count: 3 }] };
    expect(library.merge(layer).unheld).toEqual(['gone']);
    expect(ranked(library.query(FUNK, 26, {}, { chosen: ['bar'], layer }))).toEqual(ranked(library.query(FUNK, 26, {}, { chosen: ['bar'] })));
  });
});
