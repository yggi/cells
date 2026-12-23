import { splitComment } from "./edit.js";
import { leftOf, readFrom, readThrough, throughAt, throughText, topTokens } from "./parser/use.js";
export { throughText } from "./parser/use.js";
export function references(text) {
    return text.split('\n').flatMap((raw, i) => {
        const code = splitComment(raw)[0];
        const trimmed = code.trim();
        const form = readFrom(trimmed);
        if (!form || form.kind !== 'use')
            return [];
        const lead = code.length - code.trimStart().length;
        const tokens = topTokens(trimmed);
        const at = tokens.findIndex((t) => t.text === 'from');
        const token = tokens[at + 1];
        if (at < 0 || !token)
            return [];
        const len = token.text.startsWith('"') ? form.id.length + 2 : form.id.length;
        return [
            {
                id: form.id,
                span: { line: i + 1, col: lead + token.at + 1, len },
                names: form.names,
                takes: form.takes,
                head: form.head,
                ...(form.each ? { each: form.each } : {}),
                args: form.args,
                main: form.main,
                ...(form.through ? { through: form.through } : {}),
            },
        ];
    });
}
const idOf = (id) => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(id) ? id : `"${id}"`);
export function fromLine({ names, takes = names, head = [], each, id, args = null, main = null, through }) {
    const written = args?.length ? `(${args.map((a) => `${a.name}=${a.value}`).join(', ')})` : '';
    return [leftOf(names, takes, each), ...head, 'from', `${idOf(id)}${written}`, ...(main ? [main] : [])].join(' ') + throughText(through);
}
export function throughLines(text) {
    return text.split('\n').flatMap((raw, i) => {
        const code = splitComment(raw)[0].trimEnd();
        const at = throughAt(code);
        const through = at < 0 ? null : readThrough(code.slice(at));
        if (!through)
            return [];
        const taking = readFrom(code.slice(0, at).trim());
        const own = /^\s*&([A-Za-z_][A-Za-z0-9_]*)/.exec(code)?.[1];
        const voices = taking?.kind === 'use' ? (taking.names ?? []).map((n) => n.slice(1)) : own === undefined || taking !== undefined ? [] : [own];
        return [{ voices, through, span: { line: i + 1, col: at + 1, len: code.length - at } }];
    });
}
