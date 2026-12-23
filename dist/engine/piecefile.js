import { readBlocks, rewrite, writeBody } from "./literate.js";
import { readYaml, writeYaml, yamlValue } from "../repository/yaml.js";
import { references, throughLines } from "./references.js";
import { expansion, resolvedHash } from "./use.js";
const CELLS_FENCE = /^`{3,}\s*cells\s*$/m;
export const isPieceFile = (source) => /^---\r?\n/.test(source) || CELLS_FENCE.test(source);
function keyProblems(root) {
    const problems = [];
    for (const { key, line, value } of root.entries) {
        const v = yamlValue(value);
        if (key === 'title' && (typeof v !== 'string' || !v.trim()))
            problems.push({ line, message: `the title is ${JSON.stringify(v)}, not a text: title: "A name"` });
        if (key === 'description' && typeof v !== 'string')
            problems.push({ line, message: `the description is ${JSON.stringify(v)}, not a text: description: "What it is"` });
        if (key === 'tags' && !(Array.isArray(v) && v.every((t) => typeof t === 'string' && t.trim())))
            problems.push({ line, message: `the tags are ${JSON.stringify(v)}, not a list of names: tags: [genre:jazz, rhythm]` });
        if (key === 'tier' && !(typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 9999))
            problems.push({ line, message: `the tier is ${JSON.stringify(v)}: a tier of the tutorial is a whole number, 1 to 9999` });
        if (key === 'trim' && !(typeof v === 'number' && Number.isFinite(v) && v > 0))
            problems.push({ line, message: `the trim is ${JSON.stringify(v)}: the loudness check's gain is a number above 0, trim: .8 (npm run loudness)` });
        if (key === 'uses' && !(Array.isArray(v) && v.every(isLocked)))
            problems.push({ line, message: `the uses are ${JSON.stringify(v)}, not a lockfile: uses: a list of - id: gm_kit, hash: e2:…` });
        if (key === 'answers' && !(Array.isArray(v) && v.every(isAnswer)))
            problems.push({ line, message: `the answers are ${JSON.stringify(v)}, not a lockfile's: answers: a list of - id: …, fill: …, args: a1:…, text: …` });
    }
    return problems;
}
export function readPiece(markdown) {
    const lines = markdown.split(/\r?\n/);
    if (lines[0] !== '---') {
        if (!CELLS_FENCE.test(markdown))
            return { problems: [{ line: 1, message: 'no frontmatter: a piece file starts with a line `---`, or holds a ```cells block' }] };
        const body = readBlocks(lines, 0);
        if ('problems' in body)
            return body;
        return { frontmatter: {}, text: body.text, prose: body.prose, map: body.map, layout: body.layout, bare: true };
    }
    const close = lines.indexOf('---', 1);
    if (close < 0)
        return { problems: [{ line: 1, message: 'the frontmatter is never closed: no second line `---`' }] };
    const yaml = readYaml(lines.slice(1, close).join('\n'), 2);
    if ('problems' in yaml)
        return yaml;
    const root = yaml.node;
    if (root.kind !== 'map')
        return { problems: [{ line: root.line, message: 'the frontmatter is a map (`title: …`, `tags: […]`)' }] };
    const body = readBlocks(lines, close + 1);
    const problems = [...keyProblems(root), ...('problems' in body ? body.problems : [])];
    if ('problems' in body || problems.length)
        return { problems: problems.sort((a, b) => a.line - b.line) };
    return { frontmatter: yamlValue(root), text: body.text, prose: body.prose, map: body.map, layout: body.layout };
}
function isLocked(v) {
    if (typeof v !== 'object' || v === null || Array.isArray(v))
        return false;
    const m = v;
    return Object.keys(m).sort().join() === 'hash,id' && typeof m.id === 'string' && typeof m.hash === 'string';
}
function isAnswer(v) {
    if (typeof v !== 'object' || v === null || Array.isArray(v))
        return false;
    const m = v;
    return Object.keys(m).sort().join() === 'args,fill,id,text' && ['id', 'fill', 'args', 'text'].every((k) => typeof m[k] === 'string');
}
export const answersOf = ({ frontmatter }) => Array.isArray(frontmatter.answers) ? frontmatter.answers.filter(isAnswer).map(({ id, fill, args, text }) => ({ id, fill, args, text })) : [];
const answersIn = (takes) => {
    const all = takes.flatMap((u) => u.answers ?? []);
    return all.filter((a, i) => all.findIndex((b) => b.id === a.id && b.fill === a.fill && b.args === a.args) === i);
};
const asYaml = (entries) => entries.map(({ id, hash }) => ({ id, hash }));
export const lockfileOf = ({ frontmatter }) => Array.isArray(frontmatter.uses) ? frontmatter.uses.filter(isLocked).map(({ id, hash }) => ({ id, hash })) : [];
function lockedOf(takes, had) {
    const key = (u) => (u.part ? `${u.id}/${u.part}` : u.id);
    const entries = takes.flatMap((u) => (u.hash ? [{ id: key(u), hash: u.hash }] : had.filter((k) => k.id === key(u))));
    return entries.filter((k, i) => entries.findIndex((e) => e.id === k.id) === i);
}
export function withLockfile(file, takes) {
    const answers = answersIn(takes);
    const { answers: _had, ...rest } = file.frontmatter;
    return {
        ...file,
        frontmatter: {
            ...rest,
            uses: asYaml(lockedOf(takes, lockfileOf(file))),
            ...(answers.length ? { answers: answers.map(({ id, fill, args, text }) => ({ id, fill, args, text })) } : {}),
        },
    };
}
const takesOf = (text, options) => [
    ...expansion(text, options).takes,
    ...throughLines(text).flatMap((l) => l.through.map(({ id }) => ({ id, hash: resolvedHash(id, options)?.hash ?? null }))),
];
export const textLockfile = (text, resolve) => lockedOf(takesOf(text, { resolve }), []);
export function lockChanges(text, locked, resolve) {
    const named = new Map(takesOf(text, { resolve, locked }).flatMap((u) => [[u.part ? `${u.id}/${u.part}` : u.id, u.hash]]));
    return locked.flatMap(({ id, hash }) => {
        if (!named.has(id))
            return [];
        const now = named.get(id);
        return now === hash ? [] : [{ id, was: hash, now }];
    });
}
const usedIds = (text) => new Set([...references(text).map((r) => r.id), ...throughLines(text).flatMap((l) => l.through.map((t) => t.id))]);
function pruned(frontmatter, text) {
    if (!('uses' in frontmatter) || !Array.isArray(frontmatter.uses))
        return frontmatter;
    const named = usedIds(text);
    const kept = lockfileOf({ frontmatter }).filter((k) => named.has(k.id));
    return Object.fromEntries(Object.entries(frontmatter).flatMap(([k, v]) => (k !== 'uses' ? [[k, v]] : kept.length ? [[k, asYaml(kept)]] : [])));
}
export function writePiece(file) {
    const { text, prose, layout, bare } = file;
    const frontmatter = pruned(file.frontmatter, text);
    const body = layout ? rewrite(layout, text) : { blocks: [[text]], gaps: [['', '```cells'], ['```']] };
    if (bare && layout && !Object.keys(frontmatter).length) {
        const first = body.gaps[0];
        const out = writeBody(body, prose);
        return first.every((l, j) => !l.trim() || j === first.length - 1) ? out.slice(1) : out;
    }
    return `---\n${writeYaml(frontmatter)}---\n${writeBody(body, prose)}`;
}
