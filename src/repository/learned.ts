/**
 * The learned layer, changed (decision 048; decision 043, points 1–2; decision 047, point 7): what a jam learns is the
 * frontend's, plain data it keeps and hands to each query (`LearnedLayer`, `fragments.ts`). Every function here takes a
 * layer and returns a new one, never changing the one it was given, so cells keeps no state between calls.
 *
 * - **Filing** (`fileFragment`): a fragment the composer made on a miss, or the Muse heard, gets an association of one
 *   point, at the query's point, of weight `FILING_WEIGHT`, with `source` and `created` set: a `FragmentFile`, which
 *   `writeFragment` writes as a file.
 * - **Identity, until the hash** (#46, #28): a filed text that is a held fragment's text after renaming (`sameText`: the
 *   two read alike once each one's own names are numbered in the order it declares them) adds to that fragment, as a
 *   use of it at the filing's point, instead of becoming a second.
 * - **Use** (`useFragments`): the fragments a frontend kept together have each pair's count raised by one (decision 046),
 *   and each moves its association at the point it was kept: the point that finds it there (its least distance over
 *   weight, of the facet kept) is raised by `USE_STEP`, to `USE_CAP` at most. A seed point is cells' and stays as written:
 *   the layer raises it by a point of its own at the same place, its area's reach with it (#1276), which the merge then
 *   finds first. A fragment with no
 *   point of that facet gets one at the use's place, of weight `FILING_WEIGHT`. So use never adds a place a fragment is
 *   found at (a point added where it was kept would drag it along a walking style, one section behind, and lock the
 *   composer onto it: in each of 8 runs of 1,250 sections, its 3 most used meters and rhythms held every section, against
 *   76 to 100 % with nothing learned, in the lock-in measure's first draft, `lockin.ts`); it makes the places it has
 *   reach farther, by a fifth at most.
 */
import type { FragmentFile, Meta } from './files';
import { declarations } from './fit';
import { byId, fragmentProblems, pointDistance, pointsOf, type LearnedLayer, type Repository, type StylePoint, type UsedPair, type WeightedPoint } from './fragments';
import { identityOf, signatureOf, type Identity } from '../engine/use';
import { readFrom } from '../engine/parser/use';
import { counts } from '../engine/core/desugar';
import { splitComment } from '../engine/edit';
import { argsOf, ofArgs } from './variants';
import { answered } from './answered';

/**
 * A filed fragment's weight at its point. A fragment is first at a query when its distance divided by its weight is the
 * least, so at 0.1 a filed fragment is first only within a tenth of its nearest rival's distance: where the composer
 * files, on a miss, nothing lies within 0.3 (Jambot's `MISS_DISTANCE`), so what it made holds the next 0.03 around its
 * point (two sections of the radio's walk at entropy 0.3, 0.014 a section), and use takes it farther; where a seed
 * fragment sits 0.05 away, a fragment the Muse filed is first only within 0.005 of where it was heard.
 */
export const FILING_WEIGHT = 0.1;

/** What a use adds to the weight of the point that found the fragment: a filing's weight, so a filed fragment kept at ten sections is as strong as a seed point. */
export const USE_STEP = 0.1;

/**
 * The most use can raise a point's weight to. A seed point weighs 1, so use shortens a seed fragment's distances by a
 * sixth at most (1/1.2), and moves its border with a fragment nothing used from halfway to six elevenths of the way: a
 * fragment more than 1.2 times as far as one used is never found first. Over the lock-in measure's 256 runs of 1,250
 * sections at entropy 0.3 (`lockin.ts`, `lockin.slow.test.ts`), use moves add 1.5 points to the share of sections whose
 * fragment is among its run's 3 most used (meters) and 2.5 (rhythms), and 4.05 to the rhythms' with use together, each
 * under the bound then, 5 points with twice its standard error (0.2 to 0.4 points; since #533 the bound is relative, decision 048); at 1.25 they add 2.2 and 3.9, and 6.1 with
 * use together at 046's first reach (#162); at 1.5, 4.9 and 7.2; at 1.1, −0.4 and 0.4. The step barely matters (0.02,
 * 0.05 or 0.1, within half a point): the cap decides.
 */
export const USE_CAP = 1.2;

/** A fragment to file: its text, where it was made or heard, and who and when. */
export interface Filing {
  readonly text: string;
  /** The query's point: where the composer missed, or where the Muse heard it. */
  readonly point: StylePoint;
  /** The facet it was made as (`meter`, `rhythm`), a hint on its point; none for every facet. */
  readonly facet?: string;
  /** Who filed it: `composer`, `muse`, a person's name. */
  readonly source: string;
  /** When, as the frontend writes a timestamp (cells has no clock): `2026-10-18T21:04:00Z`. */
  readonly created: string;
  /** Its id; by default `<source> <created>`, then ` 2`, ` 3` … while that is taken. A given id that is taken is an error. */
  readonly id?: string;
  /** More metadata (`tags`, `heard`, anything): kept after `source` and `created`. */
  readonly meta?: Meta;
  readonly prose?: string;
}

/** What filing did: the new layer, and the fragment the text is now held as. */
export interface Filed {
  readonly layer: LearnedLayer;
  /** The id it is held under: the new fragment's, or the held fragment's whose text it is. */
  readonly id: string;
  /** The file filed, as `writeFragment` writes it; null when the text was held already and the filing added to it. */
  readonly file: FragmentFile | null;
  /** Where it was held: its own names to the held fragment's (`&bd` → `&kick`), those that differ. Empty for a new one. */
  readonly renamed: ReadonlyMap<string, string>;
}

/** A fragment kept: its id, and where it was kept (the query's point and facet). A use with no point counts toward use together and moves nothing. */
export interface Use {
  readonly id: string;
  readonly point?: StylePoint;
  readonly facet?: string;
}

const NAME = /&([A-Za-z_][A-Za-z0-9_]*)/g;

/** The names a template's signature declares (decision 065), bare: its heads, its optional parameters and its main one; none for a collection. */
const declared = (text: string): ReadonlySet<string> => {
  const s = signatureOf(text);
  return new Set(s ? [...s.names, ...s.optional, ...(s.main ? [s.main] : [])].map((n) => n.slice(1)) : []);
};

/**
 * A text's own names, bare, in the order it declares them: those it defines, but those its signature declares (a
 * template's heads and parameters, what a `from` line names: its interface). No name is kept by convention (#454).
 */
const ownNames = (text: string): string[] => {
  const kept = declared(text);
  return [...new Set(declarations(text).map((l) => l.name))].filter((name) => !kept.has(name));
};

/**
 * A text as identity reads it, until the hash: each declaration's code as the union reads it (`fit.ts`: comments aside,
 * whitespace collapsed, a line and those it continues onto as one), its own names numbered in the order it declares
 * them (`&#1`, `&#2`, no name a text can write), the names a template's signature declares and the names it uses but
 * doesn't define as written: `&bar meter("3/4")` and `&m meter("3/4")` are one text (#454); and each run counted as the
 * core counts it, `x x` as `x!2` where nothing reads the cell's units (decision 077 §3, #710). Two texts that read alike are one fragment, renamed.
 */
export function canonicalText(text: string): string {
  const kept = canonicals.get(text);
  if (kept !== undefined) return kept;
  const value = canonicalOf(text);
  // (bounded: a library's worth of texts, then started afresh)
  if (canonicals.size >= CANONICALS) canonicals.clear();
  canonicals.set(text, value);
  return value;
}

/** Texts' canonical forms, kept: filing compares a text with every fragment of the library, and re-reading those was 87 % of its 45 ms (#867). */
const canonicals = new Map<string, string>();
const CANONICALS = 4096;

function canonicalOf(text: string): string {
  const index = new Map(ownNames(text).map((name, i) => [name, i + 1]));
  // (each run counted as the core counts it, decision 077 §3: where nothing reads a cell's units, `x x` is `x!2`)
  return counts(
    declarations(text)
      .map((l) => l.code)
      .join('\n'),
  )
    .split('\n')
    .map((code) => code.replace(NAME, (written, name: string) => (index.has(name) ? `&#${index.get(name)}` : written)))
    .join('\n');
}

/**
 * A template's lines as a text with no signature reads them: its signature and its own `from` lines aside (a plugin's
 * written out as its answer, `answered`), so the lines
 * read its parameters by their names (a groove's `&bd`, decision 075, #637). What a host's text of the same lines is.
 */
const linesAlone = (text: string): string =>
  kept(alone, text, () =>
    answered(text)
      .split('\n')
      .filter((l) => readFrom(splitComment(l)[0].trim()) === undefined)
      .join('\n'),
  );

/**
 * A value of a text, kept: filing compares a text with every fragment of the library (`sameText`), and the library's
 * texts don't change between filings, so each one's lines alone and its identity are read once (#842; #867 kept
 * `canonicalText` so, until decision 106 read identities instead). Bounded: a library's worth of texts, then started afresh.
 */
function kept<T>(cache: Map<string, T>, text: string, read: () => T): T {
  const held = cache.get(text);
  if (held !== undefined) return held;
  const value = read();
  if (cache.size >= KEPT) cache.clear();
  cache.set(text, value);
  return value;
}
const KEPT = 4096;
const alone = new Map<string, string>();
const identities = new Map<string, Identity>();
/** A text's identity with its names free (`identityOf`, decision 106), kept per text. */
const freeIdentity = (text: string): Identity => kept(identities, text, () => identityOf(text, 'free'));

/**
 * Whether text `a` is text `b` after renaming: then its own names to `b`'s, those that differ (`&bd` → `&kick`); else
 * null. A text with no signature is a template held (`b`) where it is the template's lines alone (`linesAlone`): a groove
 * heard and filed as its lines is the seed groove it plays (#637). Two templates are one only with their signatures alike.
 */
export function sameText(a: string, b: string): ReadonlyMap<string, string> | null {
  if (!signatureOf(a) && signatureOf(b)) return sameText(a, linesAlone(b));
  const x = freeIdentity(a);
  const y = freeIdentity(b);
  if (x.hash !== y.hash) return null;
  // (the cells paired by their identities, in the order each text declares them; those alike are one whichever is which)
  const left = new Map<string, string[]>();
  for (const [name, id] of y.cells) left.set(id, [...(left.get(id) ?? []), name]);
  return new Map(
    [...x.cells].flatMap(([name, id]) => {
      const held = left.get(id)?.shift();
      return held === undefined || held === name ? [] : [[`&${name}`, `&${held}`] as const];
    }),
  );
}

/** How often two fragments were used together, in a layer (0 for a fragment with itself). */
export function usedTogether(layer: LearnedLayer, a: string, b: string): number {
  if (a === b) return 0;
  const [x, y] = byId(a, b) < 0 ? [a, b] : [b, a];
  return layer.together.find((p) => p.ids[0] === x && p.ids[1] === y)?.count ?? 0;
}

const rounded = (weight: number) => Math.round(weight * 1e9) / 1e9;

/**
 * A fragment's association moved by a use at a point (see the module's comment): the layer with the point that finds it
 * there (the least distance over weight, of the facet) raised by `USE_STEP`, to `USE_CAP` at most; the same layer when
 * that point is at the cap. A seed point is raised by a point of the layer's at its place, a filed fragment's in place.
 */
function movedAt(repository: Repository, layer: LearnedLayer, id: string, point: StylePoint, facet: string | undefined): LearnedLayer {
  // Every point of the fragment, where it lives: its own (the seed's, fixed; a filed one's, in the layer), then the layer's points for it.
  // (a filed template's variant, `mine(mode=x)`, lives in the template's own association, as the points carrying those args)
  const file = layer.filed.find((f) => f.fragment.id === id) ?? layer.filed.find((f) => argsOf(f.fragment, id) !== undefined);
  const args = file && file.fragment.id !== id ? argsOf(file.fragment, id) : undefined;
  const own = file ? file.fragment.association : repository.fragments.find((f) => f.id === id)!.association;
  type Place = { readonly wp: WeightedPoint; readonly own?: number; readonly row?: number };
  const places: Place[] = own.flatMap((wp, i) => (!file || ofArgs(wp, args) ? [{ wp, own: i }] : []));
  layer.points.forEach((lp, i) => {
    if (lp.id === id) places.push({ wp: lp, row: i });
  });
  const ofFacet = new Set(pointsOf({ id, text: '-', association: places.map((p) => p.wp) }, facet));
  let found: Place | undefined;
  let best = Infinity;
  // (the last of equals: a layer's point at a seed point's place, which it raised, before that seed point)
  for (const place of places) {
    const d = ofFacet.has(place.wp) ? pointDistance(place.wp.point, point, {}, place.wp.reach) / place.wp.weight : Infinity;
    if (d <= best && d < Infinity) [found, best] = [place, d];
  }
  if (!found) return addedAt(layer, id, file, { point: { ...point }, weight: FILING_WEIGHT, ...(facet === undefined ? {} : { facet }), ...(args ? { args } : {}) });
  const { wp } = found;
  if (wp.weight >= USE_CAP) return layer;
  const weight = rounded(Math.min(USE_CAP, wp.weight + USE_STEP));
  if (found.row !== undefined) return { ...layer, points: layer.points.map((lp, i) => (i === found.row ? { ...lp, weight } : lp)) };
  if (!file) return addedAt(layer, id, file, { ...wp, weight });
  const association = own.map((p, i) => (i === found.own ? { ...p, weight } : p));
  return { ...layer, filed: layer.filed.map((f) => (f === file ? { ...f, fragment: { ...f.fragment, association } } : f)) };
}

/** The layer with a point added to a fragment: to a filed one's own association, else as a point of the layer's naming it. */
function addedAt(layer: LearnedLayer, id: string, file: FragmentFile | undefined, wp: WeightedPoint): LearnedLayer {
  if (!file) return { ...layer, points: [...layer.points, { id, ...wp }] };
  const fragment = { ...file.fragment, association: [...file.fragment.association, wp] };
  return { ...layer, filed: layer.filed.map((f) => (f === file ? { ...f, fragment } : f)) };
}

/** The layer with the count of each pair among these ids raised by one (an id given twice counts once). */
function countedTogether(layer: LearnedLayer, ids: readonly string[]): LearnedLayer {
  const distinct = [...new Set(ids)].sort(byId);
  if (distinct.length < 2) return layer;
  const together: UsedPair[] = [...layer.together];
  const at = new Map(together.map((p, i) => [JSON.stringify(p.ids), i]));
  for (let i = 0; i < distinct.length; i++)
    for (let j = i + 1; j < distinct.length; j++) {
      const ids: readonly [string, string] = [distinct[i]!, distinct[j]!];
      const key = JSON.stringify(ids);
      const k = at.get(key);
      if (k === undefined) {
        at.set(key, together.length);
        together.push({ ids, count: 1 });
      } else together[k] = { ids, count: together[k]!.count + 1 };
    }
  return { ...layer, together };
}

/**
 * What using these fragments together teaches (see the module's comment): each pair's count raised by one, and each use
 * that names its point moving its fragment's association there. An id the repository only knows (`RepositoryOptions.known`)
 * counts together and moves nothing. Throws on an id neither the seed, the layer nor `known` holds, and returns a new layer,
 * the one given unchanged.
 */
export function useFragments(repository: Repository, layer: LearnedLayer, uses: readonly Use[]): LearnedLayer {
  const held = new Set(repository.merge(layer).fragments.map((f) => f.id));
  const unknown = uses.filter((u) => !held.has(u.id) && !repository.knows(u.id)).map((u) => `'${u.id}'`);
  if (unknown.length) throw new Error(`useFragments: no fragment ${unknown.join(', ')}`);
  let next = countedTogether(
    layer,
    uses.map((u) => u.id),
  );
  for (const { id, point, facet } of uses) if (point && held.has(id)) next = movedAt(repository, next, id, point, facet);
  return next;
}

/**
 * A fragment filed (see the module's comment): a new fragment of one point at the filing's point, weight
 * `FILING_WEIGHT`, its metadata `source`, `created` and the rest; or, where its text is a held fragment's after renaming,
 * a use of that fragment at the point. Throws on a filing that isn't one (no text, no source or created, a malformed
 * point, a taken id, metadata that names what the file writes itself).
 */
export function fileFragment(repository: Repository, layer: LearnedLayer, filing: Filing): Filed {
  const { text, point, facet, source, created, meta = {}, prose = '' } = filing;
  const problems: string[] = [];
  if (typeof source !== 'string' || !source.trim()) problems.push('no source');
  if (typeof created !== 'string' || !created.trim()) problems.push('no created');
  const clash = ['id', 'association', 'source', 'created'].filter((key) => Object.hasOwn(meta, key));
  if (clash.length) problems.push(`its meta names ${clash.join(', ')}, which filing writes itself`);
  const association: WeightedPoint[] = [{ point: { ...point }, weight: FILING_WEIGHT, ...(facet === undefined ? {} : { facet }) }];
  problems.push(...fragmentProblems({ id: filing.id ?? 'filed', text, association }));
  if (problems.length) throw new Error(`fileFragment: ${problems.join('; ')}`);

  const merged = repository.merge(layer);
  for (const held of merged.fragments) {
    const renamed = sameText(text, held.text);
    if (renamed) return { layer: movedAt(repository, layer, held.id, point, facet), id: held.id, file: null, renamed };
  }
  const taken = new Set([...merged.fragments.map((f) => f.id), ...merged.unheld]);
  if (filing.id !== undefined && taken.has(filing.id)) throw new Error(`fileFragment: the id ${filing.id} is taken`);
  let id = filing.id ?? `${source} ${created}`;
  for (let n = 2; taken.has(id); n++) id = `${source} ${created} ${n}`;
  const file: FragmentFile = { fragment: { id, text, association }, meta: { source, created, ...meta }, prose };
  return { layer: { ...layer, filed: [...layer.filed, file] }, id, file, renamed: new Map() };
}
