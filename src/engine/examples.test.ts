// The language's half of yggi/cell-studio src/engine/examples.test.ts @ e168c8d: every example is listed, compiles, and
// says what it is; the library's index and miniatures stay with the workbench. Each is a piece file (piecefile.ts,
// decision 047): its title, description, tags and tier in the frontmatter, the piece in a cells block, with no card (#196).
import { describe, expect, test } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { EXAMPLES } from './examples';
import { compileSource } from './compile';
import { pieceMeta } from './parser';
import { readPiece } from './piecefile';
import { canonicalTag, parseTag, VOCABULARY } from './tags';
import { resolveSeed } from '../repository/library';

/** The examples' `use` lines read the seed library (docs/language/use.md), as a frontend's library would. */
const seed = { resolve: resolveSeed };
/**
 * The examples whose card writes `postgain=` as a choice of their own (#1215): the tutorial's first card, where the master
 * is taught. Every other example's level is its loudness check's `trim:`.
 */
const POSTGAIN_CHOSEN: ReadonlySet<string> = new Set(['tone']);

/** The kinds' order a piece's tags are written in: the tutorial, its genres, its artists, its topics (each kind in its own order). */
const KIND_ORDER = ['tutorial', 'genre', 'artist', 'topic'];
const inKindOrder = (tags: readonly string[]) => tags.every((t, i) => i === 0 || KIND_ORDER.indexOf(parseTag(tags[i - 1]!).kind) <= KIND_ORDER.indexOf(parseTag(t).kind));

describe('examples/*.md', () => {
  test('the order of the tags is checked: a genre after a topic, or the tutorial after a genre, is out of it', () => {
    expect(inKindOrder(['tutorial', 'genre:jazz', 'artist:Coltrane', 'modal', 'rhythm'])).toBe(true);
    expect(inKindOrder(['tutorial', 'MIDI', 'genre:electronic'])).toBe(false);
    expect(inKindOrder(['genre:jazz', 'tutorial'])).toBe(false);
    expect(inKindOrder(['artist:Bach', 'genre:classical'])).toBe(false);
  });

  test('every file is listed, and every listed piece has a file', () => {
    const files = readdirSync('examples')
      .filter((f) => f.endsWith('.md'))
      .map((f) => f.slice(0, -3));
    expect(
      readdirSync('examples').filter((f) => !f.endsWith('.md')),
      'a file that is no piece file',
    ).toEqual([]);
    expect(Object.keys(EXAMPLES).sort()).toEqual(files.sort());
  });
  for (const [key, p] of Object.entries(EXAMPLES)) {
    test(`${key}: compiles without diagnostics, has a title, a description, tags, and a card written or the built-in card`, () => {
      const r = compileSource(p.source, undefined, seed);
      expect(r.diagnostics).toEqual([]);
      const m = pieceMeta(p.file);
      expect(m?.title, 'title:').toBeTruthy();
      const piece = readPiece(p.file);
      expect('frontmatter' in piece && typeof piece.frontmatter.description === 'string' && piece.frontmatter.description, 'description:').toBeTruthy();
      expect(m?.tags.length, 'tags:').toBeGreaterThan(0);
      // tags are the vocabulary's, written with their kind (genre:jazz, artist:Bach; a topic bare)
      for (const t of m?.tags ?? []) {
        const { kind, name } = parseTag(t);
        expect(VOCABULARY[kind], `tag ${t}: not in the vocabulary (src/engine/tags.ts)`).toContain(name);
        expect(canonicalTag(t), `tag ${t}: written ${canonicalTag(t)}`).toBe(t);
      }
      expect(inKindOrder(m?.tags ?? []), `tags [${m?.tags.join(', ')}]: tutorial, genres, artists, topics`).toBe(true);
      // its level is the loudness check's, its frontmatter's trim: (#1215, loudness.slow.test.ts); a card written, or none
      // and the built-in card (decision 028); postgain= only where it is the piece's own choice (POSTGAIN_CHOSEN)
      const cards = [...r.cells.values()].filter((c) => c.sink && !c.implicit);
      expect(cards.length, 'sound cards').toBeLessThanOrEqual(1);
      const chosen = cards.some((c) => c.params.postgain !== undefined);
      expect(
        chosen,
        chosen
          ? 'postgain= written: the loudness check sets the level (trim:), postgain= is a choice named in POSTGAIN_CHOSEN'
          : 'postgain= named in POSTGAIN_CHOSEN and not written',
      ).toBe(POSTGAIN_CHOSEN.has(key));
      if (!cards.length) expect(r.builtinCard, 'no card written: the built-in card').toBeDefined();
    });
  }

  for (const [key, p] of Object.entries(EXAMPLES)) {
    test(`${key}: no card (the frontmatter says what the piece is), and its notes are named …Note`, () => {
      const r = compileSource(p.source, undefined, seed);
      expect(r.cells.has('piece'), 'a card, &piece: its label is the description').toBe(false);
      for (const c of r.cells.values()) if (c.note) expect(c.name, `note &${c.name}`).toMatch(/Note$/);
    });
  }
});

describe('EXAMPLES is their name (#551)', () => {
  /** Every TypeScript file under `dir`, recursively. */
  const tsFiles = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? tsFiles(`${dir}/${e.name}`) : e.name.endsWith('.ts') ? [`${dir}/${e.name}`] : []));
  /** The deprecated aliases' homes, until the minor after: the module, the key's line and the root's export. */
  const ALIASES = new Set(['src/engine/presets.ts', 'src/engine/order.ts', 'src/index.ts']);

  test('the old names and the old module appear only in the alias lines', () => {
    const files = [...tsFiles('src/engine'), ...tsFiles('tools'), 'src/index.ts', 'src/docs.test.ts', ...tsFiles('src/repository').filter((f) => f.endsWith('.test.ts'))];
    const found = files.flatMap((f) =>
      readFileSync(f, 'utf8')
        .split('\n')
        .flatMap((line, i) => {
          // In src/repository, `PRESETS` is Jambot's style points (local tables lifted from it), a true name there.
          const old = f.startsWith('src/repository') ? /\bPresetKey\b|\bPreset\b|engine\/presets'/ : /\bPRESETS\b|\bPresetKey\b|\bPreset\b|engine\/presets'|'\.\.?\/presets'/;
          return old.test(line) && !(ALIASES.has(f) && /preset/i.test(line)) && f !== 'src/engine/examples.test.ts' ? [`${f}:${i + 1}`] : [];
        }),
    );
    expect(found).toEqual([]);
  });
});
