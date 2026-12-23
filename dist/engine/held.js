import { attrValue, declWords, setAttr, setFree, withFromArgs, withThroughArgs } from "./edit.js";
export const freeList = (r) => [...r.cells.values()].flatMap((c) => c.frees).sort((a, b) => a.span.line - b.span.line || a.span.col - b.span.col);
export const freeIndex = (r, spec) => freeList(r).findIndex((f) => f.span.line === spec.span.line && f.span.col === spec.span.col);
export function withHeld(src, r, held) {
    const fs = freeList(r);
    const lines = src.split('\n');
    const here = (f) => (lines[f.span.line - 1] ?? '').slice(f.span.col - 1).startsWith('free(');
    const expanded = r.expanded?.split('\n') ?? [];
    let out = src;
    const copied = new Map();
    for (let i = fs.length - 1; i >= 0; i--) {
        if (!held.has(i))
            continue;
        const f = fs[i];
        if (here(f))
            out = setFree(out, f, held.get(i));
        else if (expanded[f.span.line - 1] !== undefined) {
            const line = copied.get(f.span.line) ?? expanded[f.span.line - 1];
            copied.set(f.span.line, setFree(line, { ...f, span: { ...f.span, line: 1 } }, held.get(i)));
        }
    }
    for (const [n, line] of [...copied].sort(([a], [b]) => a - b)) {
        const name = /^&([A-Za-z_][A-Za-z0-9_]*)/.exec(line)?.[1];
        if (name === undefined)
            continue;
        const onLine = (r.takes ?? []).filter((t) => t.span.line === r.origins?.get(name)?.[0]?.line);
        const take = onLine.find((t) => t.gave.includes(`&${name}`)) ?? onLine.find((t) => !t.through);
        if (!take)
            continue;
        const heads = (take.names ?? []).map((h) => h.replace(/^&/, ''));
        const isHead = heads.includes(name);
        const own = isHead ? take.through?.head : heads.map((h) => new RegExp(`^${h}\\d*_(.+)$`).exec(name)?.[1]).find((x) => x !== undefined);
        const attributes = fs.flatMap((f, i) => (f.span.line === n && held.has(i) && !here(f) ? [attributeOf(expanded[n - 1], f.span.col) ?? ''] : []));
        const keys = [...new Set(attributes)].filter(Boolean);
        if (isHead && !take.through) {
            for (const key of keys) {
                const v = attrValue(line, key);
                if (!v)
                    continue;
                const value = line.slice(v.start, v.end);
                const set = setAttr(out, name, key, value);
                out = set !== out ? set : headAttr(out, name, key, value);
            }
            continue;
        }
        if (own === undefined)
            continue;
        const args = keys.flatMap((key) => {
            const v = attrValue(line, key);
            return v ? [[`${own}.${key}`, inTemplate(line.slice(v.start, v.end), take, heads)]] : [];
        });
        const braid = declWords(line, name)?.braid ?? [];
        if (attributes.includes('') && braid.length && !isHead)
            args.push([own, braid.join(' ')]);
        if (!args.length)
            continue;
        const at = take.span.line - 1;
        out = out
            .split('\n')
            .map((l, i) => (i !== at ? l : take.through ? withThroughArgs(l, take.through.index, args) : withFromArgs(l, take.id, args)))
            .join('\n');
    }
    return out;
}
function inTemplate(value, take, heads) {
    const bound = new Map(Object.entries(take.args ?? {}).map(([k, v]) => [v.trim(), k]));
    return value.replace(/&([A-Za-z_][A-Za-z0-9_]*)/g, (whole, n) => {
        if (bound.has(whole))
            return `&${bound.get(whole)}`;
        const own = take.gave.includes(whole) ? heads.map((h) => new RegExp(`^${h}\\d*_(.+)$`).exec(n)?.[1]).find((x) => x !== undefined) : undefined;
        return own === undefined ? whole : `&${own}`;
    });
}
function attributeOf(code, col) {
    let found = null;
    for (const m of code.matchAll(/(?:^|\s)([a-z][a-z0-9]*)=/g)) {
        const at = m.index + m[0].length;
        const v = attrValue(code, m[1]);
        if (v && at <= col - 1 && col - 1 < v.end)
            found = m[1];
    }
    return found;
}
function headAttr(source, name, key, value) {
    const lines = source.split('\n');
    const i = lines.findIndex((l) => new RegExp(`^&${name}\\b[^\\n]*\\sfrom\\s`).test(l));
    if (i < 0)
        return source;
    const line = lines[i];
    const from = line.search(/\sfrom\s/);
    const head = line.slice(0, from);
    const v = attrValue(head, key);
    lines[i] = (v ? head.slice(0, v.start) + value + head.slice(v.end) : `&${name} ${key}=${value}${head.slice(name.length + 1)}`) + line.slice(from);
    return lines.join('\n');
}
