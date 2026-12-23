/**
 * The site's pages and what each block of them plays (decision 137): no DOM, so the tests read it under Node. The
 * Markdown in the repository is the site's only content: a page is a file rendered, and a ```cells fence is a block that
 * plays. A language page's fences are samples, each read alone (decision 051 §7); an example's are one piece, joined
 * (§1). A sample that doesn't sound alone is heard through `audition`, which gives it the tempo, key, voice and card it
 * lacks, as a fragment is heard alone.
 */
import { controlsOf } from '../src/engine/addresses';
import { compileSource } from '../src/engine/compile';
import { knobsOf } from '../src/engine/instrument';
import { TIERS } from '../src/engine/ladder';
import { ORDER } from '../src/engine/order';
import { readPiece, type PieceFrontmatter } from '../src/engine/piecefile';
import { canonicalTag, parseTag, VOCABULARY, type TagKind } from '../src/engine/tags';
import { codeShifts, type CompileResult } from '../src/engine/program';
import { plan, type Played } from '../src/engine/realize';
import { windowAt } from '../src/engine/schedule';
import { audition } from '../src/repository/audition';
import { resolveSeed } from '../src/repository/library';
import { marked } from 'marked';
import { linkTo } from './links';
import { withoutFrontmatter } from './markdown';

/** The seconds a block's roll draws, from the piece's start. */
export const ROLL_SECONDS = 8;

/**
 * Every text a `from` line has read on this page, by its id: the page compiles each text before the worker plays it, so
 * these are all the worker needs, and it is handed them (`player.ts`) rather than holding the seed library and the
 * examples itself.
 */
export const RESOLVED = new Map<string, string>();

const OPTIONS = {
  resolve: (id: string) => {
    const text = resolveSeed(id);
    if (text !== null) RESOLVED.set(id, text);
    return text;
  },
};

/**
 * A page's ```cells fences, in order: one for each place `render` leaves (markdown.ts), so read as Markdown is, a fence
 * in a list's item without its indent, one shown inside another fence none.
 */
export function blocksOf(markdown: string): string[] {
  const out: string[] = [];
  marked.walkTokens(marked.lexer(withoutFrontmatter(markdown)), (t) => {
    if (t.type === 'code' && t['lang'] === 'cells') out.push(String(t['text']));
  });
  return out;
}

/** A diagnostic placed on a block: its line within the block, 1-based (0 where it is the host's, not the block's). */
export interface Said {
  readonly severity: 'error' | 'warning' | 'info';
  readonly message: string;
  readonly line: number;
}

/**
 * A number a block's reader can move while it plays, with no compile: a played `free()` the text writes (decision
 * 122, moved by the shell's `set`) or a live knob of an instrument's copy (decision 123, a share from 0 to 1, moved by
 * `knob`).
 */
export interface Slider {
  readonly kind: 'free' | 'knob';
  /** The free()'s place among the text's, or the knob's cell. */
  readonly target: number | string;
  readonly label: string;
  readonly value: number;
  readonly lo: number;
  readonly hi: number;
  /** A step of the slider; 0 where it is read on a log scale (a rate over a wide range). */
  readonly step: number;
  readonly log: boolean;
  /** The words a choice's numbers name, where it is one. */
  readonly choices?: readonly string[];
}

/** What a block plays: the text loaded, how, the notes of its first seconds, and what the compiler said about it. */
export interface Heard {
  /** The text the player loads; null where nothing sounds, alone or through `audition`. */
  readonly text: string | null;
  /** `alone`: the block as written; `audition`: with a host's lines after it; `piece`: the page's blocks joined. */
  readonly via: 'alone' | 'audition' | 'piece' | null;
  /** The notes of its first `ROLL_SECONDS`. */
  readonly events: readonly Played[];
  /** The notes of the `ROLL_SECONDS` from `from` (s), for the roll to follow what plays past its first page. */
  readonly page: Page;
  readonly said: readonly Said[];
  /** What the reader can move while it plays (of the text heard). */
  readonly sliders: readonly Slider[];
}

/** The notes of a roll's page: the `ROLL_SECONDS` from `from`. */
export type Page = (from: number) => readonly Played[];
const NOTHING: Page = () => [];

/** A text compiled once: what the compiler said, the notes of its first seconds and of any page later, and its sliders. */
function compiled(text: string): { readonly result: CompileResult; readonly events: readonly Played[]; readonly page: Page; readonly sliders: Slider[] } {
  const result = compileSource(text, undefined, OPTIONS);
  let page: Page;
  try {
    const planned = plan(result, codeShifts(result), result.off);
    page = (from) => {
      try {
        return windowAt(planned, from, ROLL_SECONDS).events;
      } catch {
        return [];
      }
    };
  } catch {
    page = NOTHING;
  }
  return { result, events: page(0), page, sliders: result.diagnostics.some((d) => d.severity === 'error') ? [] : slidersOf(result, text) };
}

/** The played free()s a text writes and its copies' live knobs, as sliders. */
function slidersOf(result: CompileResult, text: string): Slider[] {
  const frees = controlsOf(result, text)
    .filter((c) => c.played && c.written && c.scale !== 'text')
    .map((c): Slider => ({
      kind: 'free',
      target: c.index,
      label: `${c.cell} ${c.label}`,
      value: c.value,
      lo: c.lo,
      hi: c.hi,
      step: c.scale === 'log' ? 0 : c.step,
      log: c.scale === 'log',
      ...(c.choices ? { choices: c.choices } : {}),
    }));
  const knobs = knobsOf(result)
    .filter((k) => k.live)
    .map((k): Slider => ({ kind: 'knob', target: k.cell, label: k.address, value: k.value, lo: 0, hi: 1, step: 0.01, log: false }));
  return [...frees, ...knobs];
}

function saidOf(text: string, from: number, lines: number, result = compileSource(text, undefined, OPTIONS)): Said[] {
  return result.diagnostics.map((d) => {
    const line = d.span.line - from;
    return { severity: d.severity, message: d.message, line: line >= 1 && line <= lines ? line : 0 };
  });
}

/** A sample heard: alone where it sounds, else through `audition`. */
export function hearSample(block: string): Heard {
  const lines = block.split('\n').length;
  const alone = compiled(block);
  const said = saidOf(block, 0, lines, alone.result);
  if (alone.events.length) return { text: block, via: 'alone', events: alone.events, page: alone.page, said, sliders: alone.sliders };
  const hosted = audition(block, OPTIONS).text;
  const heard = hosted !== block ? compiled(hosted) : null;
  if (heard?.events.length)
    return { text: hosted, via: 'audition', events: heard.events, page: heard.page, said: said.filter((s) => s.severity === 'error'), sliders: heard.sliders };
  return { text: null, via: null, events: [], page: NOTHING, said, sliders: [] };
}

/** A fragment heard alone, through `audition`: the stand-ins it was given said in the note. */
export function hearFragment(block: string): Heard & { readonly fills: readonly string[]; readonly why?: string } {
  const a = audition(block, OPTIONS);
  const lines = block.split('\n').length;
  const heard = compiled(a.text);
  // (what the compiler said of the text heard, the fragment and its host: a hole a fragment leaves is no error)
  const said = saidOf(a.text, 0, lines, heard.result).filter((s) => s.severity === 'error');
  const fills = a.host.flatMap((h) => (h.fills ? [h.fills] : []));
  const sounds = heard.events.length > 0;
  return {
    text: sounds ? a.text : null,
    via: sounds ? 'audition' : null,
    events: heard.events,
    page: heard.page,
    said,
    sliders: sounds ? heard.sliders : [],
    fills,
    ...(a.why ? { why: a.why } : {}),
  };
}

/**
 * A reference's example, heard as a sample is, or where that says more than it plays (an error, or nothing heard) as a
 * fragment is: a line that reads cells it doesn't write is heard with stand-ins for them, as `audition` gives a
 * fragment, where that says no more. The note says which.
 */
export function hearExample(block: string): Heard & { readonly note?: string } {
  const sample = hearSample(block);
  const errors = (h: Heard) => h.said.filter((s) => s.severity === 'error').length;
  if (sample.via === 'alone' && errors(sample) === 0) return sample;
  const fragment = hearFragment(block);
  if (fragment.text === null || errors(fragment) > errors(sample)) return sample;
  return { ...fragment, note: fragment.fills.length ? `heard with stand-ins for ${fragment.fills.join(', ')}` : 'heard with a tempo, a key and a voice added' };
}

/** A piece's blocks heard as one text; each block's own diagnostics by its lines in the join. */
export function hearPiece(blocks: readonly string[]): {
  readonly text: string;
  readonly events: readonly Played[];
  readonly page: Page;
  readonly said: readonly Said[][];
  readonly sliders: readonly Slider[];
} {
  const text = blocks.join('\n');
  const heard = compiled(text);
  const all = heard.result.diagnostics;
  let from = 0;
  const said = blocks.map((b) => {
    const lines = b.split('\n').length;
    const own = all.filter((d) => d.span.line > from && d.span.line <= from + lines).map((d) => ({ severity: d.severity, message: d.message, line: d.span.line - from }));
    from += lines;
    return own;
  });
  return { text, events: heard.events, page: heard.page, said, sliders: heard.sliders };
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

/** A tutorial piece whose prose links to a page of the site, at a heading of it (null: the page). */
export interface TaughtBy {
  readonly key: string;
  readonly title: string;
  readonly anchor: string | null;
}

/**
 * Which tutorial pieces' prose links to each page, by the page's route, in the tutorial's order: a link written once, in
 * the piece, and shown at both its ends. A piece is listed once under a heading; a link to another piece isn't one.
 */
export function taughtBy(files: Readonly<Record<string, string>>): ReadonlyMap<string, readonly TaughtBy[]> {
  const out = new Map<string, TaughtBy[]>();
  for (const { key, title } of tutorial(files).flatMap((t) => t.pieces))
    for (const [, href] of files[key]!.replace(/^```[\s\S]*?^```/gm, '').matchAll(/\]\(([^)\s]+)\)/g)) {
      const [, page, anchor = null] = /^(#\/[^#]*)(?:#(.+))?$/.exec(linkTo(href!, `examples/${key}.md`)) ?? [];
      if (page === undefined || page.startsWith('#/piece/')) continue;
      const at = out.get(page) ?? [];
      if (!at.some((t) => t.key === key && t.anchor === anchor)) at.push({ key, title, anchor });
      out.set(page, at);
    }
  return out;
}

/** The tutorial: its tiers in order (`TIERS`), each with its pieces in the library's order (`ORDER`). */
export function tutorial(files: Readonly<Record<string, string>>): { readonly n: number; readonly name: string; readonly concept: string; readonly pieces: Listed[] }[] {
  const pieces = ORDER.filter((k) => files[k] !== undefined).map((k) => listed(k, files[k]!));
  return TIERS.map((t, i) => ({ n: i + 1, name: t.name, concept: t.concept, pieces: pieces.filter((p) => p.tier === i + 1) }));
}
