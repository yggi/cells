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
import { canonicalTag, parseTag, VOCABULARY, type TagKind } from '../src/engine/tags';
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
  const hosted = audition(block, OPTIONS).text;
  const events = hosted !== block ? eventsOf(hosted) : [];
  if (events.length) return { text: hosted, via: 'audition', events, said: said.filter((s) => s.severity === 'error') };
  return { text: null, via: null, events: [], said };
}

/** A fragment heard alone, through `audition`: the stand-ins it was given said in the note. */
export function hearFragment(block: string): Heard & { readonly fills: readonly string[]; readonly why?: string } {
  const a = audition(block, OPTIONS);
  const lines = block.split('\n').length;
  // (what the compiler said of the text heard, the fragment and its host: a hole a fragment leaves is no error)
  const said = saidOf(a.text, 0, lines).filter((s) => s.severity === 'error');
  const events = eventsOf(a.text);
  const fills = a.host.flatMap((h) => (h.fills ? [h.fills] : []));
  return { text: events.length ? a.text : null, via: events.length ? 'audition' : null, events, said, fills, ...(a.why ? { why: a.why } : {}) };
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
  readonly tags: readonly string[];
}

/** An example's entry, from its file's frontmatter. */
export function listed(key: string, file: string): Listed {
  const read = readPiece(file);
  const fm: PieceFrontmatter = 'frontmatter' in read ? read.frontmatter : {};
  const text = (v: unknown, fallback: string) => (typeof v === 'string' ? v : fallback);
  const tags = Array.isArray(fm['tags']) ? fm['tags'].filter((t): t is string => typeof t === 'string').map(canonicalTag) : [];
  return { key, title: text(fm['title'], key), description: text(fm['description'], ''), tier: typeof fm['tier'] === 'number' ? fm['tier'] : null, tags };
}

/** Every example, in the library's order. */
export function pieces(files: Readonly<Record<string, string>>): Listed[] {
  return ORDER.filter((k) => files[k] !== undefined).map((k) => listed(k, files[k]!));
}

/** The tags the pieces carry, by kind (the vocabulary's order of kinds), each with how many pieces carry it. */
export function tagsOf(list: readonly Listed[]): { readonly kind: TagKind; readonly tags: readonly { readonly tag: string; readonly name: string; readonly n: number }[] }[] {
  const counts = new Map<string, number>();
  for (const p of list) for (const t of p.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
  return (Object.keys(VOCABULARY) as TagKind[]).map((kind) => ({
    kind,
    tags: [...counts]
      .filter(([t]) => parseTag(t).kind === kind)
      .map(([tag, n]) => ({ tag, name: parseTag(tag).name, n }))
      .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)),
  }));
}

/** A seed fragment, as the site lists it: its path under fragments/, its id, its facet (its folder), its first sentence. */
export interface FragmentListed {
  readonly path: string;
  readonly id: string;
  readonly facet: string;
  readonly lede: string;
}

/** The seed library, by facet (its folders, in path order). */
export function fragmentsByFacet(files: Readonly<Record<string, string>>): { readonly facet: string; readonly fragments: FragmentListed[] }[] {
  const out = new Map<string, FragmentListed[]>();
  for (const [path, file] of Object.entries(files)) {
    const facet = path.split('/')[0]!;
    const id = /^id: *(.+)$/m.exec(file)?.[1]?.trim() ?? path;
    const after = file.split(/^```\s*$/m)[1] ?? '';
    const lede = (/\S[^\n]*/.exec(after)?.[0] ?? '')
      .replace(/`/g, '')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\*\*/g, '');
    const sentence = /^.*?[.:](?=\s|$)/.exec(lede)?.[0] ?? lede;
    if (!out.has(facet)) out.set(facet, []);
    out.get(facet)!.push({ path, id, facet, lede: sentence });
  }
  return [...out].map(([facet, fragments]) => ({ facet, fragments }));
}

/** The tutorial: its tiers in order (`TIERS`), each with its pieces in the library's order (`ORDER`). */
export function tutorial(files: Readonly<Record<string, string>>): { readonly n: number; readonly name: string; readonly concept: string; readonly pieces: Listed[] }[] {
  const pieces = ORDER.filter((k) => files[k] !== undefined).map((k) => listed(k, files[k]!));
  return TIERS.map((t, i) => ({ n: i + 1, name: t.name, concept: t.concept, pieces: pieces.filter((p) => p.tier === i + 1) }));
}
