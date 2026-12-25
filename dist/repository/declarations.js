import { splitComment } from "../engine/edit.js";
import { topTokens } from "../engine/parser/use.js";
import { AXIS_NAMES, breadthOf } from "../engine/style.js";
export const FOLDER_FACETS = {
    bands: 'band',
    bass: 'bass',
    counts: 'count',
    endings: 'ending',
    expression: 'expression',
    fills: 'fill',
    forms: 'form',
    generators: 'generator',
    guides: 'guide',
    harmony: 'harmony',
    instruments: 'instrument',
    laws: 'law',
    codes: 'code',
    melodic: 'melodic',
    meters: 'meter',
    modes: 'mode',
    modules: 'module',
    motifs: 'motif',
    performers: 'performer',
    rhythms: 'rhythm',
    sections: 'section',
    processors: 'processor',
    songs: 'song',
    stab: 'stab',
    styles: 'style',
};
export const FACET_AXES = Object.fromEntries(['meter', 'rhythm', 'performer', 'module', 'form'].map((f) => [f, AXIS_NAMES.filter((a) => a !== 'mood')]));
const onAxes = (point, facet) => {
    const axes = facet === undefined ? undefined : FACET_AXES[facet];
    return axes ? Object.fromEntries(Object.entries(point).filter(([a]) => axes.includes(a))) : point;
};
export const RESERVED = ['style', 'facet'];
const NUMBER = /^-?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)$/;
const NAMES = /^&[A-Za-z_][A-Za-z0-9_]*(?:\s*,\s*&[A-Za-z_][A-Za-z0-9_]*)*$/;
export function isDeclaration(code) {
    return declarationAttributes(code) !== null;
}
function declarationAttributes(code) {
    const tokens = topTokens(code);
    const from = tokens.findIndex((t) => t.text === 'from');
    if (from < 1)
        return null;
    const left = code.slice(0, tokens[from].at).trim();
    const after = tokens.slice(from + 1).map((t) => t.text);
    const isAttr = (t) => /^[A-Za-z_][A-Za-z0-9_]*=/.test(t) || t === '*' || NUMBER.test(t);
    if (left === '*')
        return after.every(isAttr) ? after : null;
    if (!NAMES.test(left))
        return null;
    let i = 0;
    if (after[i]?.startsWith('('))
        i++;
    if (after[i]?.startsWith('&') && !after[i].startsWith('&('))
        i++;
    if (i === 0 && after.length && !isAttr(after[0]))
        return null;
    return after.slice(i).every(isAttr) ? after.slice(i) : null;
}
function readSum(text, styles, facet) {
    const terms = splitTop(text.slice(1, -1), '+').map((t) => t.trim());
    if (terms.length < 2 || terms.some((t) => !t))
        return `style=${text}: a sum of points, [&acid + &(map=style bite=.1)]`;
    const point = {};
    for (const term of terms) {
        const read = readPoint(term, styles, facet);
        if (typeof read === 'string')
            return read;
        if (read.reach)
            return `style=${text}: a term of a sum has no reach (± r)`;
        for (const [axis, v] of Object.entries(read.point))
            point[axis] = (point[axis] ?? 0) + v;
    }
    for (const axis of Object.keys(point))
        point[axis] = Math.round(Math.min(1, Math.max(0, point[axis])) * 1e9) / 1e9;
    return { point };
}
function readPoint(text, styles, facet, areas) {
    if (/^\[[\s\S]*\]$/.test(text))
        return readSum(text, styles, facet);
    if (/^&[A-Za-z_][A-Za-z0-9_]*$/.test(text)) {
        const point = styles.get(text.slice(1));
        if (!point)
            return `style=${text}: no style of that name in styles`;
        const area = areas?.get(text.slice(1));
        const reach = area ? onAxes(area, facet) : undefined;
        return reach && Object.keys(reach).length ? { point: onAxes(point, facet), reach } : { point: onAxes(point, facet) };
    }
    const inline = /^&\(\s*map=style\s+([\s\S]*)\)$/.exec(text);
    if (!inline)
        return `style=${text}: a style, &funk, an inline one, &(map=style sync=.3 bite=.55), or a sum, [&acid + &(map=style bite=.1)]`;
    const body = inline[1].trim();
    const ordered = body.split(/\s+/);
    if (ordered.length === AXIS_NAMES.length && ordered.every((v) => NUMBER.test(v)))
        return { point: Object.fromEntries(AXIS_NAMES.map((a, i) => [a, parseFloat(ordered[i])])) };
    const point = {};
    const reach = {};
    const AXIS = /([A-Za-z_]+)=(-?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+))(?:\s*(?:±|\+-)\s*([0-9]+(?:\.[0-9]+)?|\.[0-9]+)|\s*\.\.\s*(-?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)))?/y;
    let at = 0;
    while (at < body.length) {
        while (body[at] === ' ')
            at++;
        if (at >= body.length)
            break;
        AXIS.lastIndex = at;
        const m = AXIS.exec(body);
        if (!m)
            return `style=${text}: an axis by name, sync=.3, or an area on it, bite=0.45..0.65 (or bite=.55 ± .1)`;
        const [, axis, value, r, hi] = m;
        if (!AXIS_NAMES.includes(axis))
            return `style=${text}: ${axis} is no axis (the axes: ${AXIS_NAMES.join(' ')})`;
        if (axis in point)
            return `style=${text}: ${axis}= twice`;
        if (hi !== undefined) {
            const [lo, top] = [parseFloat(value), parseFloat(hi)];
            if (!(lo <= top))
                return `style=${text}: ${axis}=${value}..${hi}: an area's ends run low to high`;
            [point[axis], reach[axis]] = breadthOf(lo, top);
        }
        else
            point[axis] = parseFloat(value);
        if (r !== undefined)
            reach[axis] = parseFloat(r);
        at = AXIS.lastIndex;
    }
    if (!Object.keys(point).length)
        return `style=${text}: a point names an axis at least`;
    return Object.keys(reach).length ? { point, reach } : { point };
}
function readStyle(text, styles, facet, areas) {
    const set = /^\(([\s\S]*)\)$/.exec(text);
    const members = set ? splitTop(set[1], '|') : [text];
    const out = [];
    for (const raw of members) {
        const m = /^([\s\S]*?)(?:\s*\*\s*(-?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)))?$/.exec(raw.trim());
        const read = readPoint(m[1].trim(), styles, facet, areas);
        if (typeof read === 'string')
            return read;
        const weight = m[2] === undefined ? 1 : parseFloat(m[2]);
        if (!(weight > 0))
            return `style=${text}: a weight is a number above 0`;
        out.push({ ...read, weight });
    }
    return out;
}
function splitTop(text, sep) {
    const out = [];
    let depth = 0;
    let start = 0;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (c === '(' || c === '[')
            depth++;
        else if (c === ')' || c === ']')
            depth--;
        else if (c === sep && depth === 0) {
            out.push(text.slice(start, i));
            start = i + 1;
        }
    }
    out.push(text.slice(start));
    return out;
}
export function readDeclaration(code, options) {
    const attrs = declarationAttributes(code);
    if (attrs === null)
        return null;
    const problems = [];
    let style = null;
    let facet = options.facet;
    const args = {};
    for (let i = 0; i < attrs.length; i++) {
        const t = attrs[i];
        const eq = t.indexOf('=');
        if (eq < 0) {
            problems.push(`${t}: an attribute, name=value`);
            continue;
        }
        const name = t.slice(0, eq);
        let value = t.slice(eq + 1);
        if (name === 'style' && attrs[i + 1] === '*' && NUMBER.test(attrs[i + 2] ?? '')) {
            value = `${value} * ${attrs[i + 2]}`;
            i += 2;
        }
        if (name === 'style')
            style = value;
        else if (name === 'facet')
            facet = value;
        else if (!options.template)
            problems.push(`${name}=: a collection's declaration has no arguments (style= and facet= only)`);
        else if (/^[A-Za-z0-9_.#:/+*(),"' -]+$/.test(value) && !/[&=]/.test(value))
            args[name] = value;
        else
            problems.push(`${name}=${value}: an argument is a value (a word, a number, 8n:2/3, meter("7/8"))`);
    }
    const extra = { ...(facet === undefined ? {} : { facet }), ...(Object.keys(args).length ? { args } : {}) };
    if (style === null)
        return { points: [{ point: {}, weight: 1, ...extra }], problems };
    const read = readStyle(style, options.styles, facet, options.areas);
    if (typeof read === 'string')
        return { points: [], problems: [...problems, read] };
    return { points: read.map(({ point, weight, reach }) => ({ point, weight, ...extra, ...(reach ? { reach } : {}) })), problems };
}
export function associationOf(text, options) {
    const lines = text.split('\n').map((raw) => splitComment(raw)[0].trim());
    const template = lines.some((code) => {
        const a = declarationAttributes(code);
        return a !== null && !code.startsWith('*');
    });
    const association = [];
    const problems = [];
    let found = false;
    let explicit = false;
    for (const code of lines) {
        const d = readDeclaration(code, { ...options, template });
        if (!d)
            continue;
        found = true;
        if (code.startsWith('*') || declarationAttributes(code).length)
            explicit = true;
        association.push(...d.points);
        problems.push(...d.problems);
    }
    return found ? { association, problems, explicit } : null;
}
export function placeOf(text, options) {
    const own = text
        .split('\n')
        .filter((raw) => splitComment(raw)[0].trim().startsWith('*'))
        .join('\n');
    const read = associationOf(own, options);
    return read?.explicit ? { association: read.association, problems: read.problems } : null;
}
export function withoutDeclarations(text) {
    const seen = new Set();
    return text
        .split('\n')
        .flatMap((raw) => {
        const code = splitComment(raw)[0].trim();
        const attrs = declarationAttributes(code);
        if (attrs === null)
            return [raw];
        if (code.startsWith('*'))
            return [];
        const bare = attrs.length ? code.slice(0, code.lastIndexOf(attrs[0])).trimEnd() : code;
        if (seen.has(bare))
            return [];
        seen.add(bare);
        return [attrs.length ? bare : raw];
    })
        .join('\n');
}
