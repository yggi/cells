/**
 * The site's pages and what each block of them plays (decision 137): no DOM, so the tests read it under Node. The
 * Markdown in the repository is the site's only content: a page is a file rendered, and a ```cells fence is a block that
 * plays. A language page's fences are samples, each read alone (decision 051 §7); an example's are one piece, joined
 * (§1). A sample that doesn't sound alone is heard through `audition`, which gives it the tempo, key, voice and card it
 * lacks, as a fragment is heard alone.
 */
import { compileSource } from '../src/engine/compile';
import { planOf } from '../src/engine/host';
import { TIERS } from '../src/engine/ladder';
import { ORDER } from '../src/engine/order';
import { readPiece, type PieceFrontmatter } from '../src/engine/piecefile';
import type { Played } from '../src/engine/realize';
import { windowAt } from '../src/engine/schedule';
import { audition } from '../src/repository/audition';
import { resolveSeed } from '../src/repository/library';

/** The seconds a block's roll draws, from the piece's start. */
export const ROLL_SECONDS = 8;

const OPTIONS = { resolve: resolveSeed };

/** A page's ```cells fences, in order. */
export function blocksOf(markdown: string): string[] {
  return [...markdown.matchAll(/^```cells\n([\s\S]*?)^```/gm)].map((m) => m[1]!.replace(/\n$/, ''));
}

/** A file's frontmatter cut off: what the page renders. */
export function withoutFrontmatter(markdown: string): string {
  return markdown.replace(/^---\n[\s\S]*?\n---\n/, '');
}

/** A diagnostic placed on a block: its line within the block, 1-based (0 where it is the host's, not the block's). */
export interface Said {
  readonly severity: 'error' | 'warning' | 'info';
  readonly message: string;
  readonly line: number;
}

/** What a block plays: the text loaded, how, the notes of its first seconds, and what the compiler said about it. */
export interface Heard {
  /** The text the player loads; null where nothing sounds, alone or through `audition`. */
  readonly text: string | null;
  /** `alone`: the block as written; `audition`: with a host's lines after it; `piece`: the page's blocks joined. */
  readonly via: 'alone' | 'audition' | 'piece' | null;
  /** The notes of its first `ROLL_SECONDS`. */
  readonly events: readonly Played[];
  readonly said: readonly Said[];
}

function eventsOf(text: string): Played[] {
  try {
    return [...windowAt(planOf(text, undefined, OPTIONS), 0, ROLL_SECONDS).events];
  } catch {
    return [];
  }
}

function saidOf(text: string, from: number, lines: number): Said[] {
  return compileSource(text, undefined, OPTIONS).diagnostics.map((d) => {
    const line = d.span.line - from;
    return { severity: d.severity, message: d.message, line: line >= 1 && line <= lines ? line : 0 };
  });
}

/** A sample heard: alone where it sounds, else through `audition`. */
export function hearSample(block: string): Heard {
  const lines = block.split('\n').length;
  const said = saidOf(block, 0, lines);
  const alone = eventsOf(block);
  if (alone.length) return { text: block, via: 'alone', events: alone, said };
  const hosted = audition(block).text;
  const events = hosted !== block ? eventsOf(hosted) : [];
  if (events.length) return { text: hosted, via: 'audition', events, said: said.filter((s) => s.severity === 'error') };
  return { text: null, via: null, events: [], said };
}

/** A piece's blocks heard as one text; each block's own diagnostics by its lines in the join. */
export function hearPiece(blocks: readonly string[]): { readonly text: string; readonly events: readonly Played[]; readonly said: readonly Said[][] } {
  const text = blocks.join('\n');
  const all = compileSource(text, undefined, OPTIONS).diagnostics;
  let from = 0;
  const said = blocks.map((b) => {
    const lines = b.split('\n').length;
    const own = all.filter((d) => d.span.line > from && d.span.line <= from + lines).map((d) => ({ severity: d.severity, message: d.message, line: d.span.line - from }));
    from += lines;
    return own;
  });
  return { text, events: eventsOf(text), said };
}

/** A piece of the library, as the site lists it. */
export interface Listed {
  readonly key: string;
  readonly title: string;
  readonly description: string;
  readonly tier: number | null;
}

/** An example's entry, from its file's frontmatter. */
export function listed(key: string, file: string): Listed {
  const read = readPiece(file);
  const fm: PieceFrontmatter = 'frontmatter' in read ? read.frontmatter : {};
  const text = (v: unknown, fallback: string) => (typeof v === 'string' ? v : fallback);
  return { key, title: text(fm['title'], key), description: text(fm['description'], ''), tier: typeof fm['tier'] === 'number' ? fm['tier'] : null };
}

/** The tutorial: its tiers in order (`TIERS`), each with its pieces in the library's order (`ORDER`). */
export function tutorial(files: Readonly<Record<string, string>>): { readonly n: number; readonly name: string; readonly concept: string; readonly pieces: Listed[] }[] {
  const pieces = ORDER.filter((k) => files[k] !== undefined).map((k) => listed(k, files[k]!));
  return TIERS.map((t, i) => ({ n: i + 1, name: t.name, concept: t.concept, pieces: pieces.filter((p) => p.tier === i + 1) }));
}

/** The repository's address, where a link the site doesn't render goes. */
const REPOSITORY = 'https://github.com/yggi/cells/blob/main/';

/**
 * Where a link on a page goes: a language page, an example or the README is a page of the site (`#/…`); anything else
 * in the repository is its file on GitHub; a link off the repository is left as it is. `page` is the linking file's
 * path in the repository.
 */
export function linkTo(href: string, page: string): string {
  if (/^[a-z]+:/i.test(href) || href.startsWith('#/')) return href;
  if (href.startsWith('#')) return `${routeOf(page) ?? ''}${href}`;
  const [path = '', anchor] = href.split('#');
  const parts = page.split('/').slice(0, -1);
  for (const p of path.split('/')) {
    if (p === '..') parts.pop();
    else if (p !== '.' && p !== '') parts.push(p);
  }
  const target = parts.join('/');
  const route = routeOf(target);
  if (route) return anchor ? `${route}#${anchor}` : route;
  return `${REPOSITORY}${target}${anchor ? `#${anchor}` : ''}`;
}

/** A repository file's page on the site, or null where the site doesn't render it. */
export function routeOf(path: string): string | null {
  if (path === 'README.md') return '#/';
  const language = /^docs\/language\/([\w-]+)\.md$/.exec(path);
  if (language) return `#/language/${language[1]}`;
  const example = /^examples\/([\w-]+)\.md$/.exec(path);
  if (example) return `#/piece/${example[1]}`;
  return null;
}

/** A heading's anchor as GitHub writes it, so the repository's own `#…` links land. */
export function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/<[^>]*>/g, '')
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .trim()
    .replace(/\s/g, '-');
}

/** The language pages in the order docs/INDEX.md lists them, each with its title (its first heading). */
export function languagePages(index: string, pages: Readonly<Record<string, string>>): { readonly slug: string; readonly title: string }[] {
  return [...index.matchAll(/^- \[language\/([\w-]+)\.md\]/gm)]
    .map((m) => m[1]!)
    .filter((s) => pages[s] !== undefined)
    .map((s) => ({ slug: s, title: /^# (.+)$/m.exec(pages[s]!)?.[1]?.replace(/`/g, '') ?? s }));
}
