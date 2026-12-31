// The site's pages (decision 137): what each block plays, where each link goes, and the tutorial's pieces by tier.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EXAMPLE_FILES } from '../src/engine/examples.generated';
import { ORDER } from '../src/engine/order';
import { TIERS } from '../src/engine/ladder';
import { SEED_FILES } from '../src/repository/seed.generated';
import { languagePages, linkTo, routeOf, slug, titleOf } from './links';
import { referenceIndex, referenceOf, sectionAt, sectionPage } from './reference';
import { render } from './markdown';
import { blocksOf, fragmentsByFacet, hearExample, hearFragment, hearPiece, hearSample, pieces, ROLL_SECONDS, tagsOf, taughtBy, tutorial } from './pages';

const language = Object.fromEntries(readdirSync('docs/language').map((f) => [f.replace(/\.md$/, ''), readFileSync(`docs/language/${f}`, 'utf8')]));

describe('a block', () => {
  it('plays a sample alone where it sounds, through audition where it does not', () => {
    const alone = hearSample('&a loop=A4');
    expect(alone.via).toBe('alone');
    expect(alone.events.length).toBeGreaterThan(0);
    const hosted = hearSample('&tune step=8n 0 2 4 7');
    expect(hosted.via).toBe('audition');
    expect(hosted.text).toContain('&tune step=8n 0 2 4 7');
    expect(hosted.events.length).toBeGreaterThan(0);
  });

  it('gives the roll any later page, so its playhead follows a piece that does not come round in ROLL_SECONDS', () => {
    const heard = hearSample(`&tune step=4n ${Array.from({ length: 40 }, (_, i) => i).join(' ')}`);
    const first = heard.events;
    const later = heard.page(ROLL_SECONDS);
    expect(first.length).toBeGreaterThan(0);
    expect(later.length).toBeGreaterThan(0);
    expect(first.every((e) => e.at >= 0 && e.at < ROLL_SECONDS)).toBe(true);
    expect(later.every((e) => e.at >= ROLL_SECONDS && e.at < 2 * ROLL_SECONDS)).toBe(true);
    // (the later page plays the run's later, higher notes: not the first page again)
    expect(Math.min(...later.map((e) => e.freq))).toBeGreaterThan(Math.max(...first.map((e) => e.freq)));
    expect(heard.page(0)).toEqual(first);
  });

  it('says what the compiler said on the line it said it of', () => {
    const heard = hearSample('&a loop=A4\n&b zz=3 0 1');
    expect(heard.said.find((s) => s.severity === 'error')?.line).toBe(2);
  });

  it('hears a piece as its blocks joined, each block its own diagnostics', () => {
    const blocks = ['&bar step=120bpm', '&n step=&bar 0 2\n&v s=sine loop=A3', '&out map=sample [&n * &v * .5]'];
    expect(hearPiece(blocks).events.length).toBeGreaterThan(0);
    const wrong = hearPiece([blocks[0]!, `${blocks[1]} zz=1`, blocks[2]!]);
    expect(wrong.said.map((s) => s.map((d) => d.line))).toEqual([[], [2], []]);
  });

  it('fills each place a page leaves for one, a fence in a list’s item too', () => {
    expect(blocksOf('- a\n\n  ```cells\n  &a loop=A4\n  &b 0\n  ```\n\n```cells\n&c 1\n```\n')).toEqual(['&a loop=A4\n&b 0', '&c 1']);
    expect(blocksOf('````markdown\n```cells\n&a 1\n```\n````\n')).toEqual([]);
    const files = { ...language, README: readFileSync('README.md', 'utf8'), ...EXAMPLE_FILES, ...SEED_FILES };
    for (const [name, f] of Object.entries(files)) expect(blocksOf(f).length, name).toBe(render(f, 'README.md').split('class="cell-slot"').length - 1);
  });

  // The language pages and the README: every block compiles (docs.test.ts), and all but one sound, alone or through
  // audition (2026-12-18: 1 of style.md's, a form shown). A ceiling that only falls.
  it('sounds on every language page but for at most one block', () => {
    const silent = [...Object.values(language), readFileSync('README.md', 'utf8')].flatMap(blocksOf).filter((b) => hearSample(b).text === null);
    expect(silent.length).toBeLessThanOrEqual(1);
  });

  // The seed library: each fragment through audition, its `from` lines read from the library (2026-12-18: all but
  // bands/01-band, whose host has no voice to stand in for its &sound; 2026-12-21: generators/01-progression, a built-in's fill, which a block shows unanswered). A ceiling that only falls.
  it('sounds for every fragment but at most one', () => {
    const silent = Object.entries(SEED_FILES)
      .filter(([, f]) => hearFragment(blocksOf(f)[0]!).text === null)
      .map(([p]) => p);
    expect(silent.length, silent.join(', ')).toBeLessThanOrEqual(2);
  });

  // The reference's examples, each the code that ends a form's line, heard as a sample is (2026-12-18: 92 of 126; the
  // rest show a form with nothing to hear, a table or a note). A floor that only rises.
  it('sounds for the reference’s examples', () => {
    const examples = [...readFileSync('docs/language/reference.md', 'utf8').matchAll(/^- .*`(&[^`]+)`$/gm)].map((m) => m[1]!);
    const sounding = examples.filter((e) => hearSample(e).text !== null).length;
    expect(sounding, `${sounding} of ${examples.length}`).toBeGreaterThanOrEqual(92);
  });

  it('sounds on every tutorial piece', () => {
    for (const t of tutorial(EXAMPLE_FILES)) for (const p of t.pieces) expect(hearPiece(blocksOf(EXAMPLE_FILES[p.key]!)).events.length, p.key).toBeGreaterThan(0);
  });
});

describe('a slider', () => {
  it('is each played free() the text writes, and each live knob, never a built one', () => {
    const heard = hearSample('&tempo step=free(120bpm, 60..200)\n&n step=&tempo 0 2 4\n&v s=saw loop=C3 lpf=free(800, 100..5000)\n&out map=sample [&n * &v * .3]');
    expect(heard.sliders.map((s) => [s.kind, s.lo, s.hi, s.log])).toEqual([
      ['free', 60, 200, false],
      ['free', 100, 5000, true],
    ]);
    expect(heard.sliders[0]?.value).toBe(120);
  });

  it('is a copy’s live knob, a share from 0 to 1', () => {
    const swing = hearPiece(blocksOf(EXAMPLE_FILES['swing']!));
    expect(swing.sliders.map((s) => s.label)).toEqual(['tempo tempo', 'swing swing']);
    const knobs = Object.keys(EXAMPLE_FILES)
      .map((k) => hearPiece(blocksOf(EXAMPLE_FILES[k]!)).sliders.filter((s) => s.kind === 'knob'))
      .find((k) => k.length);
    expect(knobs?.every((k) => k.lo === 0 && k.hi === 1)).toBe(true);
  });
});

describe('the tutorial', () => {
  it('lists every tier, each with its pieces in the library’s order, and every tutorial piece once', () => {
    const tiers = tutorial(EXAMPLE_FILES);
    expect(tiers.map((t) => t.name)).toEqual(TIERS.map((t) => t.name));
    for (const t of tiers) expect(t.pieces.length, t.name).toBeGreaterThan(0);
    const listed = tiers.flatMap((t) => t.pieces.map((p) => p.key));
    const tagged = ORDER.filter((k) => /^tier: \d+$/m.test(EXAMPLE_FILES[k] ?? ''));
    expect(listed).toEqual(tagged.filter((k) => listed.includes(k)));
    expect(new Set(listed)).toEqual(new Set(tagged));
  });

  /** The anchors of a page of the site, by its route; null where the site has no such page. */
  const anchorsAt = (route: string): string[] | null => {
    const reference = referenceOf(language['reference']!);
    const [, kind, name = ''] = /^#\/([\w-]+)(?:\/(.+))?$/.exec(route) ?? [];
    const section = reference.sections.find((s) => s.slug === name);
    const at = (dir: string) => (existsSync(`${dir}/${name}.md`) ? readFileSync(`${dir}/${name}.md`, 'utf8') : null);
    const markdown =
      kind === 'language'
        ? (language[name] ?? null)
        : kind === 'piece'
          ? (EXAMPLE_FILES[name] ?? null)
          : kind === 'fragment'
            ? (SEED_FILES[name] ?? null)
            : kind === 'decision'
              ? at('docs/decisions')
              : kind === 'reference' && section
                ? sectionPage(section, reference.sections, {})
                : null;
    return markdown === null ? null : [...render(markdown, 'README.md').matchAll(/<h\d[^>]* id="([^"]*)"/g)].map((m) => m[1]!);
  };

  it('is shown firing: a page or a heading that is not there', () => {
    expect(anchorsAt('#/language/time')).toContain('taps');
    expect(anchorsAt('#/language/time')).not.toContain('tap');
    expect(anchorsAt('#/reference/modifiers')).toContain('modifiers');
    expect(anchorsAt('#/language/tempo')).toBeNull();
  });

  it('links its prose to pages and headings that are there', () => {
    for (const { key } of tutorial(EXAMPLE_FILES).flatMap((t) => t.pieces))
      for (const [, href] of render(EXAMPLE_FILES[key]!, `examples/${key}.md`).matchAll(/href="(#[^"]*)"/g)) {
        const [, page, anchor] = /^(#\/[^#]*)(?:#(.+))?$/.exec(href!)!;
        const anchors = anchorsAt(page!);
        expect(anchors, `${key} → ${href}`).not.toBeNull();
        if (anchor) expect(anchors, `${key} → ${href}`).toContain(anchor);
      }
  });

  it('is linked back from each page its prose links to, under the heading it links to, each piece once', () => {
    const time = taughtBy(EXAMPLE_FILES).get('#/language/time')!;
    expect(time.filter((t) => t.anchor === 'taps').map((t) => t.key)).toEqual(['clock', 'rhythm', 'breve']);
    expect(time.filter((t) => t.anchor === 'step-and-loop').map((t) => t.key)).toEqual(['oscillator', 'tone', 'clock', 'effects', 'rhythm']);
    const two = {
      a: '',
      oscillator: '---\ntier: 1\n---\n[x](../docs/language/mix.md) [y](../docs/language/mix.md) [z](tone.md)\n```cells\n&a loop=A4 # [n](../docs/language/cell.md)\n```\n',
    };
    expect([...taughtBy(two)]).toEqual([['#/language/mix', [{ key: 'oscillator', title: 'oscillator', anchor: null }]]]);
  });
});

describe('the library', () => {
  it('lists every example once, with its tags by kind', () => {
    const all = pieces(EXAMPLE_FILES);
    expect(all.map((p) => p.key)).toEqual(ORDER.filter((k) => EXAMPLE_FILES[k] !== undefined));
    expect(all.every((p) => p.tags.length > 0)).toBe(true);
    const kinds = tagsOf(all);
    expect(kinds.map((k) => k.kind)).toEqual(['genre', 'artist', 'tutorial', 'topic']);
    expect(kinds.find((k) => k.kind === 'tutorial')?.tags[0]?.n).toBe(all.filter((p) => p.tier !== null).length);
  });

  it('lists every seed fragment once, by its folder', () => {
    const facets = fragmentsByFacet(SEED_FILES);
    expect(facets.flatMap((f) => f.fragments.map((x) => x.path)).sort()).toEqual(Object.keys(SEED_FILES).sort());
    const vamp = facets.find((f) => f.facet === 'harmony')?.fragments.find((x) => x.id === 'tonic_vamp');
    expect(vamp?.lede).toMatch(/^A vamp of Jambot's themes/);
  });
});

describe('a link', () => {
  it('goes to a page of the site where the site renders the file, else to GitHub', () => {
    expect(linkTo('mix.md', 'docs/language/sound.md')).toBe('#/language/mix');
    expect(linkTo('time.md#swing', 'docs/language/sound.md')).toBe('#/language/time#swing');
    expect(linkTo('../../examples/style.md', 'docs/language/style.md')).toBe('#/piece/style');
    expect(linkTo('docs/language/overview.md', 'README.md')).toBe('#/language/overview');
    expect(linkTo('../testing.md', 'docs/language/cell.md')).toBe('https://github.com/yggi/cells/blob/main/docs/testing.md');
    expect(linkTo('https://github.com/yggi/cells/issues/1', 'README.md')).toBe('https://github.com/yggi/cells/issues/1');
    expect(linkTo('#free', 'docs/language/sound.md')).toBe('#/language/sound#free');
    expect(linkTo('../harmony/01-tonic-vamp.md', 'fragments/bass/01-x.md')).toBe('#/fragment/harmony/01-tonic-vamp');
    expect(routeOf('docs/decisions/README.md')).toBe('#/decisions');
    expect(linkTo('../decisions/051-literate-cells.md#decision', 'docs/language/cell.md')).toBe('#/decision/051-literate-cells#decision');
    expect(linkTo('124-the-host-shell.md', 'docs/decisions/137-cells-documents-itself.md')).toBe('#/decision/124-the-host-shell');
    expect(routeOf('docs/testing.md')).toBeNull();
    expect(linkTo('reference.md', 'docs/language/mix.md')).toBe('#/reference');
    expect(linkTo('docs/language/reference.md#step--and-loop-', 'README.md')).toBe('#/reference/step--and-loop-');
  });

  it('lands on a heading by GitHub’s anchor', () => {
    expect(slug('The tutorial: tier')).toBe('the-tutorial-tier');
    expect(slug('Loudness: the loudness check&#39;s trim')).toBe('loudness-the-loudness-checks-trim');
    expect(slug('Q &amp; A')).toBe('q--a');
    expect(slug('<code>from</code>: where a line’s cells come from')).toBe('from-where-a-lines-cells-come-from');
  });

  it('lists the language pages in docs/INDEX.md’s order, each by its first heading', () => {
    const titles = Object.fromEntries(Object.entries(language).map(([k, v]) => [k, titleOf(v) ?? k]));
    const pages = languagePages(readFileSync('docs/INDEX.md', 'utf8'), titles);
    expect(pages[0]).toEqual({ slug: 'overview', title: 'The language' });
    expect(new Set(pages.map((p) => p.slug))).toEqual(new Set(Object.keys(language)));
  });
});

describe('the reference', () => {
  const markdown = readFileSync('docs/language/reference.md', 'utf8');
  const reference = referenceOf(markdown);

  it('is a page for each section, every form of the page on one of them', () => {
    expect(reference.sections.map((s) => s.title)).toEqual([...markdown.matchAll(/^## (.+)$/gm)].map((m) => m[1]));
    expect(reference.sections.flatMap((s) => s.entries).length).toBe([...markdown.matchAll(/^- /gm)].length);
    for (const s of reference.sections) expect(new Set(s.entries.map((e) => e.id)).size, s.title).toBe(s.entries.length);
    expect(reference.lede).toMatch(/^Every form the parser reads/);
  });

  it('makes every example of a section a block of its page, and links each form from the front page', () => {
    const titles = Object.fromEntries(Object.entries(language).map(([k, v]) => [k, titleOf(v) ?? k]));
    for (const s of reference.sections) expect(blocksOf(sectionPage(s, reference.sections, titles)), s.title).toEqual(s.entries.flatMap((e) => e.examples));
    const index = referenceIndex(reference);
    for (const s of reference.sections) for (const e of s.entries) expect(index).toContain(`#/reference/${s.slug}#${e.id}`);
  });

  // Each example heard as a sample, or as a fragment where alone it says more than it plays (2026-12-19: 172 of 217
  // sound; 43 say an error, 69 errors in all, where heard as samples alone 145). A floor and a ceiling that only tighten.
  it('hears its examples, saying as few errors as it can', () => {
    const heard = reference.sections.flatMap((s) => s.entries.flatMap((e) => e.examples)).map(hearExample);
    expect(heard.filter((h) => h.text !== null).length).toBeGreaterThanOrEqual(172);
    expect(heard.flatMap((h) => h.said).filter((s) => s.severity === 'error').length).toBeLessThanOrEqual(69);
  });

  it('finds a section by its own slug or the README’s anchor for it', () => {
    const readme = [...readFileSync('README.md', 'utf8').matchAll(/docs\/language\/reference\.md#([\w-]+)/g)].map((m) => m[1]!);
    expect(readme.length).toBe(reference.sections.length);
    for (const anchor of readme) expect(sectionAt(reference.sections, anchor), anchor).toBeDefined();
    expect(sectionAt(reference.sections, 'step-and-loop')?.title).toBe('step= and loop=');
  });
});
