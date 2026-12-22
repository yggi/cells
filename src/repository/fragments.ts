/**
 * The repository of fragments (decision 041): a fragment is cells text with an index entry, an id and an association, the
 * places in style space it is found at, each of which may name the facet it is found under. A query takes a style point
 * and k and returns the k fragments nearest to it, over their points of the facet it names. Fragments come in groups
 * (decision 043): a query weighs how often two were used together with what is already chosen, beside the distance
 * (decision 046), as strongly as the frontend asks (`pull`); how well a group is known saturates, and what was used lately
 * is the frontend's workbench, not the repository's (#151).
 *
 * The repository is built from the seed library and keeps nothing a jam learns (decision 047, point 7; decision 048): a
 * query may be handed a learned layer (`LearnedLayer`: fragments the frontend filed, association points use added,
 * counts of use together), merged with the seed at that query and never stored, so a repository answers the same query
 * with the same layer alike, every time. What changes a layer (filing, use) is `learned.ts`, which returns a new one.
 *
 * The repository doesn't know the axes, nor the facets. A style point maps axis names to numbers, and the frontend names
 * them (Jambot's `sync`, `harm`, …): a distance compares only the axes a query and a point share, so an axis no fragment
 * has is ignored. A facet is a name too (`meter`, `rhythm`), compared and never read: a hint of what a fragment is
 * associated as there (a bell a rhythm in one style, a scale in another), not a classifier. What a fragment can fill is
 * read off its text by the fit (`fit.ts`, decision 047), never off its facets: a query given the workbench ranks only the
 * fragments that fit it.
 */
import { variantsOf } from './variants';
import { RENAMED_IDS } from '../engine/renamed';
import type { FragmentFile } from './files';
import { cachedFit } from './fit';
import type { Resolve } from '../engine/program';

/** A place in style space: axis names to numbers. */
export type StylePoint = Readonly<Record<string, number>>;

/** One place a fragment is associated with, and how strongly: a weight > 0 (use adds such places, `learned.ts`). */
export interface WeightedPoint {
  readonly point: StylePoint;
  readonly weight: number;
  /** The facet it is associated as here (`meter`, `rhythm`): a hint a query names. With none, the point counts for every facet. */
  readonly facet?: string;
  /**
   * A template's arguments at this point (`{ mode: 'aeolian' }`), in a seed file: the seed reads each set as a fragment of its
   * own, `diatonic(mode=aeolian)`, the template with them bound (`seed.ts`, #387). A fragment as a repository holds it has none.
   */
  readonly args?: Readonly<Record<string, string>>;
  /**
   * Its area on each axis it names one on, half its width: written `bite=0.45..0.65`, or `bite=.55 ± .1`, or carried by a
   * style's name, `style=&pop` (decisions 089 §6, 132). A query inside it is at 0, outside it as far as from the point, blended in over one reach past its edge (`pointDistance`, decision 145).
   */
  readonly reach?: StylePoint;
}

/** A fragment: cells text and its index entry. */
export interface Fragment {
  /** Names it in the repository: unique, never empty. */
  readonly id: string;
  /** The cells text, never empty. */
  readonly text: string;
  /** The places in style space it is found at, one or more. */
  readonly association: readonly WeightedPoint[];
}

/** A fragment a query found, how far it is from the query's point, and the score it was ranked by. */
export interface Found {
  readonly fragment: Fragment;
  /** Its distance from the query's point (`fragmentDistance`): the style alone. */
  readonly distance: number;
  /** What it is ranked by: the distance less the pull of its uses with what is already chosen (`coUseScore`); the distance when it has none. */
  readonly score: number;
  /** True on the fragment a query kept because it was playing (`QueryOptions.playing`), moved first though another is nearer. */
  readonly held?: true;
}

/**
 * What a frontend has learned (decision 048): plain data, JSON as it stands, kept by the frontend (files, a database, a
 * store) and handed to each query. cells never stores it, and `learned.ts` returns a new one for each change.
 */
export interface LearnedLayer {
  /** Fragments the frontend filed (the composer's on a miss, the Muse's), each as a file reads and writes (`writeFragment`). Use moves their associations in place. */
  readonly filed: readonly FragmentFile[];
  /** Association points use added to fragments the layer doesn't hold itself (the seed's), each naming its fragment. */
  readonly points: readonly LearnedPoint[];
  /** How often two fragments were used together, each pair once. */
  readonly together: readonly UsedPair[];
}

/**
 * An association point use added to a fragment the layer doesn't hold (a seed fragment): its id, and the point, with the
 * `reach` of the area use found it by (#1276), so learning scales the area's distance, blended edge and all, as it does a
 * point's. One with no `reach`, as a layer stored before cells v0.37.0 holds, is a point.
 */
export interface LearnedPoint extends WeightedPoint {
  readonly id: string;
}

/** How often two fragments were used together: their ids, in code-unit order, and the count, a whole number > 0. */
export interface UsedPair {
  readonly ids: readonly [string, string];
  readonly count: number;
}

/** A layer with nothing learned: a query handed it answers as one handed none. */
export const EMPTY_LAYER: LearnedLayer = Object.freeze({ filed: Object.freeze([]), points: Object.freeze([]), together: Object.freeze([]) });

/** The seed and a learned layer merged, as a query sees them. */
export interface Merged {
  /** The seed's fragments, then the filed ones, each with the points use added to it after its own. */
  readonly fragments: readonly Fragment[];
  /** The ids of the filed fragments. */
  readonly filed: ReadonlySet<string>;
  /** How often each pair was used together, both ways round: id → id → count. */
  readonly together: ReadonlyMap<string, ReadonlyMap<string, number>>;
  /** Ids the layer names (a point, a pair) that neither the seed nor the layer holds, left out (a seed fragment a later release dropped). */
  readonly unheld: readonly string[];
}

/** What a query may say beside its point: the facet it asks for, the fragments already chosen, the workbench, the learned layer. */
export interface QueryOptions {
  /** Measure each fragment over its points of this facet and those that name none, and rank only fragments that have one; every point of every fragment where it says none. */
  readonly facet?: string;
  /** The ids already chosen (on the composer's workbench): a fragment used with them often ranks nearer. An id the repository doesn't hold counts no use. */
  readonly chosen?: readonly string[];
  /**
   * How strongly use together with what is chosen pulls (`coUseScore`), a number ≥ 0: `CO_USE_PULL` where it says none, 0
   * for none (a query that ranks as one with nothing chosen). The frontend sets it from where it is on its novelty ladder
   * (decision 043, point 5): strong to repeat and vary, weak or 0 to fetch nearby and far. cells knows no ladder.
   */
  readonly pull?: number;
  /**
   * The workbench, a cells text: rank only the fragments that fit it (`fitsAs`, #587: a template taken by a `from` line with
   * its main argument, a collection by its lines; their clock's needs met, compiled with no new diagnostic). Each fragment
   * is tested in the order it ranks, until k fit; the repository caches each compile by its text. Its `from` lines take from
   * the repository's own fragments.
   */
  readonly workbench?: string;
  /**
   * Each facet's main argument on the workbench, as a `from` line writes it (`{ bass: '&harm', motif: '&key', harmony:
   * '&key', mode: '&tonic' }`, #587): what a template of that facet is taken with. The query's facet names it; with none,
   * the first of the fragment's own facets that the map names. A template of a facet it doesn't name is taken with the one
   * cell that meets its main parameter, of what the workbench offers (`&harm, &key from`) or else all its cells, and fits
   * nowhere that several do (decision 075). No name of the workbench is read by convention.
   */
  readonly arguments?: Readonly<Record<string, string>>;
  /** What the frontend has learned, merged with the seed for this query only (`merge`); none, or `EMPTY_LAYER`, ranks the seed alone. */
  readonly layer?: LearnedLayer;
  /**
   * The farthest a fragment may lie from the point (`Found.distance`, the style alone), a number ≥ 0: none past it is
   * returned. A frontend's miss: where nothing lies within it, the answer is empty. With none, every fragment is a candidate.
   */
  readonly reach?: number;
  /**
   * The query's own area: its reach on each axis it names one on, half the area's width, around the point (a genre's,
   * `STYLES[i].reach`, decision 132). A fragment whose point or area overlaps it on every axis both name is at 0, and of
   * those the one whose point is nearest the query's comes first; one that doesn't is as far as from its point. With none,
   * the query is a point.
   */
  readonly area?: StylePoint;
  /** Ids not to return (a frontend's rejected, those it has tired of): the next nearest is found in their place. */
  readonly exclude?: readonly string[];
  /**
   * A fragment the frontend can use or not, which only it can judge (a read under the section's meter): tried in rank order,
   * after the fit, until `k` are accepted. A fragment it refuses is left out as one that doesn't fit is.
   */
  readonly accept?: (fragment: Fragment) => boolean;
  /**
   * How near the best a fragment must score to be returned (the best's score plus (`within` − 1) × its distance), a number
   * ≥ 1: a frontend that draws among what is on offer. The best is the first fragment that is returned, past `reach`,
   * `exclude`, the fit and `accept`. With none, the `k` best are returned whatever their scores.
   */
  readonly within?: number;
  /**
   * The fragment now playing, kept: it is returned first, `held`, where it lies within `hold` of the nearest returned, though
   * another scores nearer, so a point walking along a border between two fragments doesn't change what plays at every
   * query. It may lie `slack` past `reach` (0 where none); it is kept only if it is accepted and fits as any other. cells
   * has no default for `hold`: the margin is the frontend's.
   */
  readonly playing?: { readonly id: string; readonly hold: number; readonly slack?: number };
}

export interface Repository {
  /** The seed: the fragments it was built from. */
  readonly fragments: readonly Fragment[];
  /**
   * The k fragments that rank first, by score (`coUseScore`), then a filed fragment before a seed one, then by id; each
   * with its distance (`fragmentDistance`, over its points of the facet asked for) and its score, which is the distance
   * when nothing is chosen or the pull is 0. A fragment that shares no axis with the point is infinitely far, and comes
   * last. `axisWeights` weighs the axes against each other (1 where it says nothing): the frontend knows that its tempo is
   * not on the scale of its other axes. Throws on a malformed layer (`layerProblems`), or a pull that isn't a number ≥ 0.
   */
  query(point: StylePoint, k: number, axisWeights?: StylePoint, options?: QueryOptions): Found[];
  /** The seed and a layer merged, as a query sees them; throws on a malformed layer, or one that files a seed's id. */
  merge(layer: LearnedLayer): Merged;
  /** Whether the repository holds this id, or names it known (`RepositoryOptions.known`): a use together counts for it. */
  knows(id: string): boolean;
}

/** What a repository may be told beside its fragments. */
export interface RepositoryOptions {
  /**
   * Ids the repository doesn't hold but are fragments all the same, the library's (`isLibraryFragment`): a frontend's
   * repository of one facet's fragments still counts the use of one of them together with a meter's, a bass line's. A pair
   * of known ids is counted (a query's `chosen` finds it, `useFragments` takes it); a known id has no points here, so a
   * use of it moves no association (its own repository's does), and a query finds no fragment of it. An id neither held nor
   * known is as before: left out (`Merged.unheld`), and refused by `useFragments`.
   */
  readonly known?: (id: string) => boolean;
}

/** The pull of use together a query has where it names none (`QueryOptions.pull`): λ in `coUseScore`. */
export const CO_USE_PULL = 0.1;

/** The count of uses together past which more add nothing: a group used together 10 times is known (#151). */
export const CO_USE_KNOWN = 10;

/**
 * How far a known group pulls, in units of the pull: 0.01 in distance at the default, half Jambot's hold distance, a
 * thirtieth of its miss distance (0.3). Over the lock-in measure's 256 runs (`lockin.ts`, `lockin.slow.test.ts`) use
 * together then adds 1.5 points to the rhythms' share among a run's 3 most used, on top of use moves' 2.5, 4.05 in all,
 * under the bound then, 5 points with twice its standard error (#162; since #533 the bound is relative, decision 048); at 0.2 the total is 5.1, at 0.05 3.4. Any pull adds some,
 * since among fragments that fit the style about as well a known group wins the tie, and stays (#151).
 */
export const CO_USE_REACH = 0.1;

/**
 * A fragment's score: its distance less pull · reach · ln(1 + min(n, known)) / ln(1 + known), n its uses with the
 * fragments already chosen, summed over them (decision 046, amended by #151). The logarithm makes each doubling of uses
 * pull the same, until the group is known; past that, more uses add nothing, so a group a long jam keeps never pulls past
 * `CO_USE_REACH` · pull and the style stays in charge. The sum is taken before it, so how many fragments are chosen
 * doesn't change what a count can do. With a pull of 0, or no uses, the score is the distance.
 */
export const coUseScore = (distance: number, uses: number, pull: number = CO_USE_PULL): number =>
  uses > 0 && pull > 0 ? distance - (pull * CO_USE_REACH * Math.log1p(Math.min(uses, CO_USE_KNOWN))) / Math.log1p(CO_USE_KNOWN) : distance;

const isFiniteNumber = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

/** What is wrong with a style point: an axis whose value isn't a finite number. A point with no axes is no style (`isAnyStyle`: no query finds it, decision 090). */
function pointProblems(point: unknown, where: string): string[] {
  if (typeof point !== 'object' || point === null) return [`${where}: not a style point`];
  return Object.entries(point).flatMap(([axis, value]) => (isFiniteNumber(value) ? [] : [`${where}: ${axis} is ${String(value)}, not a number`]));
}

/** What is wrong with an index entry, each problem a sentence; none for a well-formed one. */
export function fragmentProblems(entry: Fragment): string[] {
  const problems: string[] = [];
  const { id, text, association } = entry as Partial<Record<keyof Fragment, unknown>>;
  if (typeof id !== 'string' || !id.trim()) problems.push('no id');
  const name = typeof id === 'string' && id.trim() ? id : '(no id)';
  if (typeof text !== 'string' || !text.trim()) problems.push(`${name}: no text`);
  if (!Array.isArray(association) || !association.length) problems.push(`${name}: no style point in its association`);
  else association.forEach((wp: Partial<WeightedPoint> | null, i) => problems.push(...weightedPointProblems(wp, `${name}: point ${i + 1}`)));
  return problems;
}

/** What is wrong with one weighted point: its weight, its facet, its point. */
function weightedPointProblems(wp: Partial<WeightedPoint> | null, where: string): string[] {
  const problems: string[] = [];
  if (!wp || !isFiniteNumber(wp.weight) || wp.weight <= 0) problems.push(`${where}: weight ${String(wp?.weight)}, not a number > 0`);
  const facet: unknown = wp?.facet;
  if (facet !== undefined && (typeof facet !== 'string' || !facet.trim())) problems.push(`${where}: facet ${String(facet)}, not a name`);
  problems.push(...pointProblems(wp?.point, where));
  // (its area, half the width on each axis it names: 0 or more, on an axis the point has; none is a point)
  const reach: unknown = wp?.reach;
  if (reach !== undefined) {
    if (typeof reach !== 'object' || reach === null) problems.push(`${where}: its reach is not a map of axes`);
    else
      for (const [axis, r] of Object.entries(reach)) {
        if (!isFiniteNumber(r) || r < 0) problems.push(`${where}: its reach on ${axis} is ${String(r)}, not a number ≥ 0`);
        else if (typeof wp?.point === 'object' && wp.point !== null && !Object.hasOwn(wp.point, axis)) problems.push(`${where}: a reach on ${axis}, which its point doesn't name`);
      }
  }
  return problems;
}

/** What is wrong with a learned layer's shape, each problem a sentence; none for a well-formed one. Which ids it may name is the seed's (`merge`). */
export function layerProblems(layer: LearnedLayer): string[] {
  const { filed, points, together } = layer as Partial<Record<keyof LearnedLayer, unknown>>;
  const problems: string[] = [];
  if (!Array.isArray(filed)) problems.push('the layer: filed is not a list');
  else {
    const seen = new Set<string>();
    filed.forEach((file: Partial<FragmentFile> | null, i) => {
      const where = `filed ${i + 1}`;
      if (!file?.fragment) return void problems.push(`${where}: no fragment`);
      problems.push(...fragmentProblems(file.fragment).map((p) => `${where}: ${p}`));
      if (typeof file.meta !== 'object' || file.meta === null || Array.isArray(file.meta)) problems.push(`${where}: its meta is not a map`);
      if (typeof file.prose !== 'string') problems.push(`${where}: its prose is not a string`);
      if (seen.has(file.fragment.id)) problems.push(`${where}: the id ${file.fragment.id} is filed twice`);
      seen.add(file.fragment.id);
    });
  }
  if (!Array.isArray(points)) problems.push('the layer: points is not a list');
  else
    points.forEach((lp: Partial<LearnedPoint> | null, i) => {
      const where = `learned point ${i + 1}`;
      if (typeof lp?.id !== 'string' || !lp.id.trim()) problems.push(`${where}: no id`);
      problems.push(...weightedPointProblems(lp, where));
    });
  if (!Array.isArray(together)) problems.push('the layer: together is not a list');
  else {
    const seen = new Set<string>();
    together.forEach((pair: Partial<UsedPair> | null, i) => {
      const where = `pair ${i + 1}`;
      const ids: unknown = pair?.ids;
      const [a, b] = Array.isArray(ids) ? (ids as unknown[]) : [];
      if (!Array.isArray(ids) || ids.length !== 2 || typeof a !== 'string' || typeof b !== 'string' || !a.trim() || !b.trim())
        return void problems.push(`${where}: its ids are not two names`);
      if (!(byId(a, b) < 0)) problems.push(`${where}: its ids ${a} and ${b} are not two, in order`);
      if (!(Number.isInteger(pair?.count) && pair!.count! > 0)) problems.push(`${where}: its count ${String(pair?.count)} is not a whole number > 0`);
      const key = JSON.stringify([a, b]);
      if (seen.has(key)) problems.push(`${where}: ${a} and ${b} are counted twice`);
      seen.add(key);
    });
  }
  return problems;
}

/**
 * How far apart two points are, over the axes both have: the root of the weighted mean of the squared differences, so
 * that sharing more axes doesn't make a point farther. Infinite when they share none. It is *the* distance between two
 * styles: a query's, `nearestStyle`'s, and a frontend's (a glow, a name for where a style is), so none keeps its own.
 *
 * With `reach`, `a` is an area (decision 132, #644, the owner 2026-12-13): `b` inside it on every axis both name is at
 * 0. Outside it, the distance from its centre is scaled by how far past the edge `b` lies (`edgeBlend`, decision 145,
 * the owner 2026-12-21): 0 at the edge, the whole centre distance from one reach out. So a style anywhere in Pop's area
 * finds what is placed at Pop at 0, the distance has no step at the edge, and Pop pulls nothing from past one reach. An
 * axis with no reach is a point's: inside only at it, and any way off it is past one reach.
 */
export function pointDistance(a: StylePoint, b: StylePoint, axisWeights: StylePoint = {}, reach?: StylePoint): number {
  let sum = 0;
  let weights = 0;
  // (how far past the area's edge `b` lies, in reaches, on the axis it lies farthest past: 0 inside on every axis)
  let past = 0;
  for (const axis of Object.keys(a)) {
    if (!Object.hasOwn(b, axis)) continue;
    const w = axisWeights[axis] ?? 1;
    const off = Math.abs(a[axis]! - b[axis]!);
    const r = reach?.[axis] ?? 0;
    if (off > r + 1e-12) past = Math.max(past, r > 0 ? (off - r) / r : Infinity);
    sum += w * off ** 2;
    weights += w;
  }
  if (!(weights > 0)) return Infinity;
  const centre = Math.sqrt(sum / weights);
  return reach === undefined ? centre : centre * edgeBlend(past);
}

/**
 * The share of the centre distance a query is at, `past` reaches past an area's edge (decision 145, #1155): 0 at the
 * edge, the whole from one reach out, and between them an ease-out, `1 − (1 − t)²`, which rises at twice a straight
 * line's slope from the edge and meets the centre distance with no kink at one reach. So the distance is continuous at
 * the edge, an area pulls a little past it, and nothing past one reach.
 */
export function edgeBlend(past: number): number {
  const t = Math.min(1, Math.max(0, past));
  return 1 - (1 - t) ** 2;
}

/**
 * How wide a point's area is where a query measures it: the weighted mean of its reach over the axes both name, 0 for a
 * point with none. A query ranks the narrower first of two at one score (decision 132): inside both, the more specific.
 */
export function breadthAt(wp: WeightedPoint, point: StylePoint, axisWeights: StylePoint = {}): number {
  if (!wp.reach) return 0;
  let sum = 0;
  let weights = 0;
  for (const axis of Object.keys(wp.point)) {
    if (!Object.hasOwn(point, axis)) continue;
    const w = axisWeights[axis] ?? 1;
    sum += w * (wp.reach[axis] ?? 0);
    weights += w;
  }
  return weights > 0 ? sum / weights : 0;
}

/** A fragment's association points a query of this facet measures: those of the facet and those that name none; all, for no facet. */
export const pointsOf = (fragment: Fragment, facet?: string): readonly WeightedPoint[] =>
  facet === undefined ? fragment.association : fragment.association.filter((wp) => wp.facet === undefined || wp.facet === facet);

/** Whether a point is no style: it names no axis (`- facet: module`: a kind and no style, decision 090). */
export const isAnyStyle = (point: StylePoint): boolean => Object.keys(point).length === 0;

/**
 * The points a query finds a fragment by (decision 090, the owner, 2026-11-14): its association's points of the facet
 * (`pointsOf`) that place it in a style. A point of no style says what kind of fragment it is, and nothing a query finds:
 * a fragment with no other is never returned, only taken by its name (`from id`, in a piece or in a fragment that has a
 * style). This replaced #765's `ANY_DISTANCE`, unreleased.
 */
export const styledPointsOf = (fragment: Fragment, facet?: string): readonly WeightedPoint[] => pointsOf(fragment, facet).filter((wp) => !isAnyStyle(wp.point));

/**
 * How far a fragment is from a point: the nearest of its styled points (of the facet, where one is named), each
 * distance divided by that point's weight, and 0 inside its area where it has a reach (decision 132).
 * Infinite when it has no styled point of that facet.
 */
export function fragmentDistance(fragment: Fragment, point: StylePoint, axisWeights: StylePoint = {}, facet?: string): number {
  return nearestOf(fragment, point, axisWeights, facet).distance;
}

/** A fragment's distance from a point (`fragmentDistance`), and the breadth there of the point it is nearest by (`breadthAt`; the narrowest of those at that distance). */
function nearestOf(fragment: Fragment, point: StylePoint, axisWeights: StylePoint, facet?: string, area?: StylePoint): { distance: number; centre: number; breadth: number } {
  let best = { distance: Infinity, centre: Infinity, breadth: 0 };
  for (const wp of styledPointsOf(fragment, facet)) {
    // (two areas overlap where, on each axis, their centres lie within the sum of their reaches: decision 132)
    const reach = area ? Object.fromEntries(Object.keys(wp.point).map((a) => [a, (wp.reach?.[a] ?? 0) + (area[a] ?? 0)])) : wp.reach;
    const distance = pointDistance(wp.point, point, axisWeights, reach) / wp.weight;
    const centre = area ? pointDistance(wp.point, point, axisWeights) / wp.weight : distance;
    const breadth = breadthAt(wp, point, axisWeights);
    if (distance < best.distance || (distance === best.distance && (centre < best.centre || (centre === best.centre && breadth < best.breadth))))
      best = { distance, centre, breadth };
  }
  return best;
}

/** The order of two ids, by code unit: how a layer writes a pair, and a query breaks a tie. */
/** A renamed seed id's old spelling (#387), so ties keep the order they had: a query answers as it did before the rename. */
// (a word renamed twice, `4/4` to `meter_4_4` to `meter` (#387, #507), breaks ties by its oldest id: the first)
const WAS = new Map([...RENAMED_IDS].reverse().map(([old, word]) => [word, old]));
const tieKey = (id: string) => WAS.get(id) ?? id;
export const byId = (a: string, b: string): number => {
  const [x, y] = [tieKey(a), tieKey(b)];
  return x < y ? -1 : x > y ? 1 : 0;
};

/** A fragment's variants (`variantsOf`), or none, with a problem, where its arguments don't bind (no signature, a parameter it lacks). */
function expanded(fragment: Fragment, problems: string[]): Fragment[] {
  try {
    return variantsOf(fragment);
  } catch (e) {
    problems.push(`${String(fragment?.id)}: ${e instanceof Error ? e.message : String(e)}`);
    return [];
  }
}

/**
 * A repository of these fragments, the seed; it throws on a malformed entry or an id given twice, naming each problem. It
 * keeps nothing between calls but a cache of compiles by text (`cachedFit`), which changes no answer.
 */
export function createRepository(given: readonly Fragment[], { known = () => false }: RepositoryOptions = {}): Repository {
  // (a template whose points carry its arguments is a fragment for each set, `diatonic(mode=aeolian)`: #387, B1)
  const problems: string[] = [];
  const entries = given.flatMap((f) => expanded(f, problems));
  problems.push(...entries.flatMap(fragmentProblems));
  const seen = new Set<string>();
  for (const { id } of entries) {
    if (seen.has(id)) problems.push(`${id}: the id is given twice`);
    seen.add(id);
  }
  if (problems.length) throw new Error(`A malformed repository: ${problems.join('; ')}`);
  const seed = [...entries];
  // (the fragments as a from line takes them: each by its id, a template whose points carry its arguments by its own too)
  const resolverOf = (fragments: readonly Fragment[]): Resolve => {
    const byId = new Map([...given, ...fragments].map((f): [string, string] => [f.id, f.text]));
    return (id) => byId.get(id) ?? null;
  };
  const fits = cachedFit(resolverOf(seed));
  const alone: Merged = { fragments: seed, filed: new Set(), together: new Map(), unheld: [] };

  // A layer is never changed (filing and use return a new one, `learned.ts`), so it merges alike at every query, and merging counts
  // every pair it holds: 25 ms for a layer of every pair of the library, 35 times a query's own cost (#840). Kept by the layer
  // object, and merged again if its lists have grown or shrunk in place, which is no way to change one.
  const mergedBy = new WeakMap<LearnedLayer, { readonly sizes: string; readonly value: Merged }>();
  const sizesOf = (l: LearnedLayer) => `${l.filed?.length}|${l.points?.length}|${l.together?.length}`;
  function merge(layer: LearnedLayer): Merged {
    const kept = typeof layer === 'object' && layer !== null ? mergedBy.get(layer) : undefined;
    if (kept && kept.sizes === sizesOf(layer)) return kept.value;
    const value = mergeLayer(layer);
    if (typeof layer === 'object' && layer !== null) mergedBy.set(layer, { sizes: sizesOf(layer), value });
    return value;
  }

  function mergeLayer(layer: LearnedLayer): Merged {
    const wrong = layerProblems(layer);
    for (const { fragment } of Array.isArray(layer.filed) ? layer.filed : []) if (seen.has(fragment?.id)) wrong.push(`the layer files ${fragment.id}, a seed fragment's id`);
    if (wrong.length) throw new Error(`A malformed learned layer: ${wrong.join('; ')}`);
    if (!layer.filed.length && !layer.points.length && !layer.together.length) return alone;
    // (a filed template whose points carry its arguments is a fragment for each set, as the seed's is)
    const filedFragments = layer.filed.flatMap((f) => expanded(f.fragment, wrong));
    for (const { id } of filedFragments) if (seen.has(id) && !layer.filed.some((f) => f.fragment.id === id)) wrong.push(`the layer files ${id}, a seed fragment's id`);
    if (wrong.length) throw new Error(`A malformed learned layer: ${wrong.join('; ')}`);
    const filed = new Set(filedFragments.map((f) => f.id));
    const held = (id: string) => seen.has(id) || filed.has(id);
    // (a use together counts for an id the repository only knows: the library's, of another facet)
    const counted = (id: string) => held(id) || known(id);
    const added = new Map<string, WeightedPoint[]>();
    const unheld = new Set<string>();
    for (const { id, point, weight, facet, reach } of layer.points) {
      if (!held(id)) {
        unheld.add(id);
        continue;
      }
      const list = added.get(id) ?? [];
      // (a use of an area is an area: its reach merges with it, #1276; a row with none, as an older layer's, is a point)
      list.push({ point, weight, ...(facet === undefined ? {} : { facet }), ...(reach === undefined ? {} : { reach }) });
      added.set(id, list);
    }
    const withAdded = (f: Fragment): Fragment => {
      const more = added.get(f.id);
      return more ? { ...f, association: [...f.association, ...more] } : f;
    };
    const together = new Map<string, Map<string, number>>();
    const count = (a: string, b: string, n: number) => {
      const counts = together.get(a) ?? new Map<string, number>();
      counts.set(b, (counts.get(b) ?? 0) + n);
      together.set(a, counts);
    };
    for (const { ids, count: n } of layer.together) {
      const [a, b] = ids;
      for (const id of ids) if (!counted(id)) unheld.add(id);
      if (!counted(a) || !counted(b)) continue;
      count(a, b, n);
      count(b, a, n);
    }
    return { fragments: [...seed.map(withAdded), ...filedFragments.map(withAdded)], filed, together, unheld: [...unheld].sort(byId) };
  }

  return {
    fragments: seed,
    merge,
    knows: (id) => seen.has(id) || known(id),
    query(point, k, axisWeights = {}, { facet, chosen = [], workbench, layer, pull = CO_USE_PULL, arguments: mains = {}, reach, area, exclude, accept, within, playing } = {}) {
      if (!(Number.isInteger(k) && k >= 0)) throw new Error(`query: k is ${k}, not a whole number ≥ 0`);
      if (!(isFiniteNumber(pull) && pull >= 0)) throw new Error(`query: pull is ${String(pull)}, not a number ≥ 0`);
      const wrong = [
        ...Object.entries(point).flatMap(([axis, v]) => (isFiniteNumber(v) ? [] : [`${axis} is ${String(v)}`])),
        ...Object.entries(axisWeights).flatMap(([axis, w]) => (isFiniteNumber(w) && w > 0 ? [] : [`${axis}'s weight is ${String(w)}`])),
      ];
      if (wrong.length) throw new Error(`query: ${wrong.join(', ')}`);
      const number = (name: string, x: number | undefined, least: number) => {
        if (x !== undefined && !(isFiniteNumber(x) && x >= least)) throw new Error(`query: ${name} is ${String(x)}, not a number ≥ ${least}`);
      };
      number('reach', reach, 0);
      for (const [axis, r] of Object.entries(area ?? {})) number(`area's ${axis}`, r, 0);
      number('within', within, 1);
      number('playing.hold', playing?.hold, 0);
      number('playing.slack', playing?.slack, 0);
      const { fragments, filed, together } = layer ? merge(layer) : alone;
      const chosenIds = [...new Set(chosen)];
      const usesWith = (id: string) => {
        const counts = together.get(id);
        let n = 0;
        if (counts) for (const other of chosenIds) n += counts.get(other) ?? 0;
        return n;
      };
      const ranked = fragments
        // (a fragment of no style is found by no query: it is taken by its name, decision 090)
        .filter((fragment) => styledPointsOf(fragment, facet).length > 0)
        .map((fragment) => {
          const { distance, centre, breadth } = nearestOf(fragment, point, axisWeights, facet, area);
          return { fragment, distance, score: coUseScore(distance, usesWith(fragment.id), pull), centre: area ? centre : 0, breadth };
        })
        // (at one score, for a query with an area the nearest to its point, then the narrower area, decision 132: inside
        // both, the more specific; a point is 0 wide)
        .sort(
          (a, b) =>
            a.score - b.score ||
            a.centre - b.centre ||
            a.breadth - b.breadth ||
            Number(filed.has(b.fragment.id)) - Number(filed.has(a.fragment.id)) ||
            byId(a.fragment.id, b.fragment.id),
        )
        .map(({ fragment, distance, score }) => ({ fragment, distance, score }));
      if (workbench === undefined && reach === undefined && !exclude && !accept && within === undefined && !playing) return ranked.slice(0, k);
      // (a layer's filed fragments are the from lines' to take too: a fit of its own, for this query)
      const fit = workbench !== undefined && layer && fragments !== seed ? cachedFit(resolverOf([...fragments, ...layer.filed.map((f) => f.fragment)])) : fits;
      const mainOf = (f: Fragment): string | undefined => {
        if (facet !== undefined) return mains[facet];
        for (const wp of f.association) if (wp.facet !== undefined && mains[wp.facet] !== undefined) return mains[wp.facet];
        return undefined;
      };
      // (what a frontend asks beyond the ranking, in this order: reach, exclude, the fit, accept, within, then the playing one kept)
      const slack = playing ? (playing.slack ?? 0) : 0;
      const cap = reach === undefined ? Infinity : reach + slack;
      const left = new Set(exclude);
      const candidates = ranked.filter((f) => f.distance <= cap && !left.has(f.fragment.id));
      const passes = (f: Found) => (workbench === undefined || fit(f.fragment.text, workbench, mainOf(f.fragment)).fits) && (!accept || accept(f.fragment));
      const passing: Found[] = [];
      let edge = Infinity;
      for (const found of candidates) {
        if (passing.length >= k || found.score > edge) break;
        if (!passes(found)) continue;
        passing.push(found);
        if (passing.length === 1 && within !== undefined) edge = found.score + (within - 1) * found.distance + 1e-9;
      }
      const inReach = passing.filter((f) => f.distance <= (reach ?? Infinity));
      if (!playing) return inReach;
      // (the playing one may lie past the k that were taken: it is tried by itself)
      const kept = passing.find((f) => f.fragment.id === playing.id) ?? candidates.find((f) => f.fragment.id === playing.id && passes(f));
      const nearest = passing[0] ?? kept;
      if (!kept || !nearest || kept.distance - nearest.distance > playing.hold) return inReach;
      return [{ ...kept, held: true as const }, ...inReach.filter((f) => f !== kept)].slice(0, k);
    },
  };
}
