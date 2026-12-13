/**
 * A fragment as a file (decision 047, #143): Markdown, with YAML frontmatter (`yaml.ts`, the subset parsed here), then
 * ```` ```cells ```` blocks among free prose; its text is the join of the blocks (decision 051, `engine/literate.ts`).
 *
 * ```
 * ---
 * id: 4/4 swung on 8n
 * association:
 *   - point:
 *       sync: 0.35
 *       harm: 1
 *       bite: 0.45
 *       mood: 0.25
 *     weight: 1
 *     facet: meter
 * source: seed
 * ---
 *
 * ```cells
 * &bar meter("4/4") swing=8n:2/3
 * ```
 *
 * Jambot's swing 1: the triplet swing, on the eighths.
 * ```
 *
 * The frontmatter holds the index entry, `id` and `association` (each point's `point`, `weight` and optional `facet`),
 * and any other key is metadata (`source`, `tags`, `created`, `heard`, or whatever a frontend or a person adds), kept with
 * its value in its order. The blocks' lines are the fragment's text; `prose` is what follows the last block. A reader
 * takes blank lines around them as they come; `writeFragment` of a file that was read keeps the prose between the blocks
 * byte for byte, and one made new has a single block with one blank line before it and before the prose, and ends the
 * file with a newline, so a file written that way reads and writes back byte for byte.
 */
import type { Layout } from '../engine/literate';
import { readPiece, writePiece } from '../engine/piecefile';
import { parse } from '../engine/parser';
import { AXIS_NAMES } from '../engine/style';
import { associationOf, FOLDER_FACETS, type StyleAreas, type StyleNames } from './declarations';
import { fragmentProblems, type Fragment, type StylePoint, type WeightedPoint } from './fragments';
import { readYaml, yamlValue, type YamlNode, type YamlProblem, type YamlValue } from './yaml';

/** A fragment's metadata: every frontmatter key but `id` and `association`, in the order the file gives them. */
export type Meta = { readonly [key: string]: YamlValue };

/** What a fragment file holds. */
export interface FragmentFile {
  readonly fragment: Fragment;
  readonly meta: Meta;
  /** The Markdown after the last cells block, without the blank lines around it; empty for none. */
  readonly prose: string;
  /** The blocks and the prose between them, as the file has them (a file that was read); a file made new has none. */
  readonly layout?: Layout;
}

/** What is wrong with a file, each problem with its line. */
export interface FragmentFileProblems {
  readonly problems: readonly YamlProblem[];
}

const ENTRY_KEYS = ['id', 'association'];
const POINT_KEYS = ['point', 'weight', 'facet', 'args'];

/** The entry of a map node with this key. */
const entry = (node: YamlNode & { kind: 'map' }, key: string) => node.entries.find((e) => e.key === key);

/** The association's points, or the problems with them, each with its line. */
function association(node: YamlNode, problems: YamlProblem[]): WeightedPoint[] {
  if (node.kind !== 'list') {
    problems.push({ line: node.line, message: 'the association is a list of points (`- point: …`)' });
    return [];
  }
  return node.items.map((item, i) => {
    const where = `point ${i + 1}`;
    if (item.kind !== 'map') {
      problems.push({ line: item.line, message: `${where} is a map (point, weight, facet)` });
      return { point: {}, weight: 0 };
    }
    for (const e of item.entries) if (!POINT_KEYS.includes(e.key)) problems.push({ line: e.line, message: `${where}: ${e.key} is none of point, weight, facet, args` });
    const point: Record<string, number> = {};
    const axes = entry(item, 'point');
    // (no point: a kind and no style, found by no query, taken by its name: decision 090; its weight 1 where it states none)
    if (!axes) {
      if (!entry(item, 'facet')) problems.push({ line: item.line, message: `${where} has no point and no facet: a fragment of no style names the facet it is found as` });
    } else if (axes.value.kind !== 'map' || !axes.value.entries.length) problems.push({ line: axes.line, message: `${where}: its point is a map of axes to numbers` });
    else
      for (const axis of axes.value.entries) {
        if (axis.value.kind === 'scalar' && typeof axis.value.value === 'number') point[axis.key] = axis.value.value;
        else problems.push({ line: axis.line, message: `${where}: ${axis.key} is ${JSON.stringify(yamlValue(axis.value))}, not a number` });
      }
    const weight = entry(item, 'weight');
    const w = weight?.value.kind === 'scalar' ? weight.value.value : !weight && !axes ? 1 : undefined;
    if (typeof w !== 'number')
      problems.push({ line: weight?.line ?? item.line, message: `${where}: ${weight ? `its weight is ${JSON.stringify(yamlValue(weight.value))}, not a number` : 'no weight'}` });
    const facet = entry(item, 'facet');
    const f = facet?.value.kind === 'scalar' ? facet.value.value : undefined;
    if (facet && typeof f !== 'string') problems.push({ line: facet.line, message: `${where}: its facet is ${JSON.stringify(yamlValue(facet.value))}, not a name` });
    // (the template's arguments at this point, each a word or a number: a query answers with the fragment so taken, #387)
    const argsEntry = entry(item, 'args');
    const args: Record<string, string> = {};
    if (argsEntry && (argsEntry.value.kind !== 'map' || !argsEntry.value.entries.length))
      problems.push({ line: argsEntry.line, message: `${where}: its args are a map of parameters to values` });
    else if (argsEntry && argsEntry.value.kind === 'map')
      for (const a of argsEntry.value.entries) {
        const v = a.value.kind === 'scalar' ? a.value.value : undefined;
        // (a value as a line writes it: a word, a number, a swing `8n:2/3`, a meter `meter("7/8")`; never a reference or a second argument)
        if ((typeof v === 'string' && /^[A-Za-z0-9_.#:/+*(),"' -]+$/.test(v) && !/[&=]/.test(v)) || typeof v === 'number') args[a.key] = String(v);
        else problems.push({ line: a.line, message: `${where}: its arg ${a.key} is ${JSON.stringify(yamlValue(a.value))}, not a value (a word, a number, 8n:2/3, meter("7/8"))` });
      }
    return { point, weight: typeof w === 'number' ? w : 0, ...(typeof f === 'string' ? { facet: f } : {}), ...(Object.keys(args).length ? { args } : {}) };
  });
}

/** A fragment file read: its fragment, metadata and prose, or what is wrong with it, each problem naming its line. */
/** How a file's association is read from its text (decision 089): the facet its folder gives, and the styles a declaration names. */
export interface ReadOptions {
  /** The facet of the fragment's folder (`FOLDER_FACETS`), where it has one. */
  readonly facet?: string;
  /** The styles `&funk` names; none where the library has no `styles`. */
  readonly styles?: StyleNames;
  /** The areas of those that have one (`styleAreasIn`), which a name carries (decision 132); none, each name a point. */
  readonly areas?: StyleAreas;
}

export function readFragment(markdown: string, options: ReadOptions = {}): FragmentFile | FragmentFileProblems {
  const lines = markdown.split(/\r?\n/);
  // (the piece reader's own reading, with the words of a fragment file; it takes a file with no frontmatter, a fragment can't)
  if (lines[0] !== '---') return { problems: [{ line: 1, message: 'no frontmatter: a fragment file starts with a line `---`' }] };
  const piece = readPiece(markdown);
  if ('problems' in piece)
    return { problems: piece.problems.map((p) => (/^the frontmatter is a map/.test(p.message) ? { ...p, message: 'the frontmatter is a map (`id: …`, `association: …`)' } : p)) };
  // (the lines of the entry's problems come from the nodes, which a read piece no longer has)
  const close = lines.indexOf('---', 1);
  const root = (readYaml(lines.slice(1, close).join('\n'), 2) as { node: YamlNode & { kind: 'map' } }).node;

  const problems: YamlProblem[] = [];
  const id = entry(root, 'id');
  const idValue = id?.value.kind === 'scalar' ? id.value.value : undefined;
  if (!id) problems.push({ line: 1, message: 'no id in the frontmatter' });
  else if (typeof idValue !== 'string') problems.push({ line: id.line, message: `the id is ${JSON.stringify(yamlValue(id.value))}, not a string: quote it` });
  const assoc = entry(root, 'association');
  // (the association is the text's declarations, decision 089; a frontmatter's `association:` reads for a release, as `use` did)
  const declared = associationOf(piece.text, {
    ...(options.facet === undefined ? {} : { facet: options.facet }),
    styles: options.styles ?? new Map(),
    ...(options.areas ? { areas: options.areas } : {}),
  });
  const firstLine = (piece.map?.[0]?.line ?? close + 2) - 1;
  if (assoc && declared?.explicit)
    problems.push({ line: assoc.line, message: 'the association is written twice: in the frontmatter and in the text’s declarations (decision 089): keep the declarations' });
  else if (!assoc && !declared)
    problems.push({ line: 1, message: 'no association: no declaration in the text (`* from style=…`, a signature with style=) and none in the frontmatter' });
  if (declared && !assoc) problems.push(...declared.problems.map((message) => ({ line: firstLine, message })));
  const points = assoc ? association(assoc.value, problems) : (declared?.association ?? []);
  if (problems.length) return { problems: problems.sort((a, b) => a.line - b.line) };

  const fragment: Fragment = { id: idValue as string, text: piece.text, association: points };
  // What is left to check is the entry's own sense (an empty id or text, a weight ≤ 0, a blank facet): fragments.ts says it.
  const wrong = fragmentProblems(fragment);
  if (wrong.length)
    return {
      problems: wrong.map((message) => {
        const point = /point (\d+)/.exec(message);
        const line =
          point && assoc
            ? (assoc!.value as YamlNode & { kind: 'list' }).items[Number(point[1]) - 1]!.line
            : /no text/.test(message)
              ? (piece.map?.[0]?.line ?? close + 2) - 1
              : id!.line;
        return { line, message };
      }),
    };
  const meta = Object.fromEntries(Object.entries(piece.frontmatter).filter(([key]) => !ENTRY_KEYS.includes(key)));
  return { fragment, meta, prose: piece.prose, layout: piece.layout! };
}

/** A fragment file's text: frontmatter (the entry, then the metadata), the cells block, the prose. */
export function writeFragment({ fragment, meta, prose, layout }: FragmentFile, options: ReadOptions = {}): string {
  const clash = ENTRY_KEYS.filter((key) => Object.hasOwn(meta, key));
  if (clash.length) throw new Error(`writeFragment: the metadata has ${clash.join(' and ')}, which the entry writes`);
  const association = fragment.association.map(({ point, weight, facet, args }) => ({
    // (a point of no style is written as its facet alone, its weight where it isn't 1, #540)
    ...(Object.keys(point).length ? { point, weight } : weight === 1 ? {} : { weight }),
    ...(facet === undefined ? {} : { facet }),
    ...(args === undefined ? {} : { args }),
  }));
  // (where the text declares its association, decision 089, the frontmatter doesn't repeat it: an explicit declaration,
  // or a text whose declarations, read as `options` read them, give the association it has)
  const derived = associationOf(fragment.text, {
    ...(options.facet === undefined ? {} : { facet: options.facet }),
    styles: options.styles ?? new Map(),
    ...(options.areas ? { areas: options.areas } : {}),
  });
  const declares = derived !== null && (derived.explicit || sameAssociation(derived.association, fragment.association));
  return writePiece({ frontmatter: { id: fragment.id, ...(declares ? {} : { association }), ...meta }, text: fragment.text, prose, layout });
}

/** A fragment file read from a library of files, with the path it was read from. */
export interface LibraryFile extends FragmentFile {
  readonly path: string;
}

/**
 * A library of fragment files, by path, read in the order given: each file read, or every problem named with its path
 * and line, an id given twice among them too.
 */
export function readFragments(files: Readonly<Record<string, string>>): { files: LibraryFile[] } | { problems: string[] } {
  const read: LibraryFile[] = [];
  const problems: string[] = [];
  const firstPath = new Map<string, string>();
  const styles = styleNamesIn(files);
  const areas = styleAreasIn(files);
  for (const [path, markdown] of Object.entries(files)) {
    const facet = FOLDER_FACETS[path.split('/')[0]!];
    const file = readFragment(markdown, { ...(facet === undefined || !path.includes('/') ? {} : { facet }), styles, areas });
    if ('problems' in file) {
      problems.push(...file.problems.map((p) => `${path}:${p.line}: ${p.message}`));
      continue;
    }
    const { id } = file.fragment;
    const first = firstPath.get(id);
    if (first !== undefined) problems.push(`${path}:${markdown.split('\n').findIndex((l) => /^id:/.test(l)) + 1}: the id ${id} is given twice (first in ${first})`);
    else firstPath.set(id, path);
    read.push({ path, ...file });
  }
  return problems.length ? { problems } : { files: read };
}

/**
 * The styles a library's declarations name (decision 089 §2): the cells of its `styles`, each a `map=style` cell with a
 * value on each axis, by name. Read from the file's text alone, before any association, since `styles` declares its own
 * points by its cells' names.
 */
export function styleNamesIn(files: Readonly<Record<string, string>>): StyleNames {
  return new Map(styleCellsIn(files).map((cell) => [cell.name, cell.point] as const));
}

/**
 * The areas of a library's styles that have one, by name (decisions 108, 132): each style's reach, half its area's width,
 * on the axes it writes one on, `sync=0.15..0.45`. A name in `style=` carries it, so `style=&pop` is found anywhere in
 * Pop's area (the owner, 2026-12-13).
 */
export function styleAreasIn(files: Readonly<Record<string, string>>): StyleAreas {
  return new Map(styleCellsIn(files).flatMap((cell) => (cell.reach ? [[cell.name, cell.reach] as const] : [])));
}

/** The cells of a library's `styles`: each a `map=style` cell with a value on each axis, its reach where it writes one. */
function styleCellsIn(files: Readonly<Record<string, string>>): { name: string; point: StylePoint; reach?: StylePoint }[] {
  for (const markdown of Object.values(files)) {
    if (!/^id: styles$/m.test(markdown.slice(0, markdown.indexOf('\n---', 3) + 1))) continue;
    const piece = readPiece(markdown);
    if ('problems' in piece) return [];
    return parse(piece.text).cells.flatMap((cell) => {
      const values = cell.braid.kind === 'list' ? cell.braid.tokens.map((t) => (t.atom.kind === 'note' ? t.atom.value : NaN)) : [];
      return cell.map?.kind === 'style' && values.length === AXIS_NAMES.length && values.every(Number.isFinite)
        ? [{ name: cell.name, point: Object.fromEntries(AXIS_NAMES.map((a, i) => [a, values[i]!])), ...(cell.reach ? { reach: { ...cell.reach } } : {}) }]
        : [];
    });
  }
  return [];
}

/** Whether two associations are one: the same points, weights, facets and arguments, in the same order. */
const sameAssociation = (a: readonly WeightedPoint[], b: readonly WeightedPoint[]): boolean => JSON.stringify(a) === JSON.stringify(b);
