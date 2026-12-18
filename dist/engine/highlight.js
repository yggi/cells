const FUNCS = /^(scan|free|geo|sin|cycle|scale|ed|euclid)\(/;
const RULES = [
    [/^"[^"]*"?/, 'string'],
    [/^\.\.(?=[0-9.-])/, 'punct'],
    [/^&\(/, 'ref'],
    [/^&[A-Za-z_][A-Za-z0-9_]*/, 'ref'],
    [/^[a-z][A-Za-z]*(?==)/, 'attr'],
    [/^[A-G](?:#|b)?-?[0-9](?![0-9A-Za-z])/, 'note'],
    [/^-?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)(?:\/[0-9]+)?(?:bpm|hz)?(?:#|b)*/, 'num'],
    [/^~/, 'rest'],
    [/^(?:\^\$?|[@!*/])(?:-?[0-9]+(?:\.[0-9]+)?)?/, 'mod'],
    [/^\?(?:[0-9]*\.?[0-9]+)?/, 'mod'],
    [/^[A-Za-z_][A-Za-z0-9_]*/, 'word'],
    [/^\s+/, 'space'],
];
export function tokenize(line) {
    const out = [];
    const push = (text, kind) => {
        const last = out[out.length - 1];
        if (last && last.kind === kind)
            out[out.length - 1] = { text: last.text + text, kind };
        else
            out.push({ text, kind });
    };
    let i = 0;
    while (i < line.length) {
        const rest = line.slice(i);
        if ((rest[0] === '#' && (i === 0 || /\s/.test(line[i - 1]))) || rest.startsWith('//')) {
            push(rest, 'comment');
            break;
        }
        const fn = FUNCS.exec(rest);
        if (fn) {
            push(fn[1], 'func');
            push('(', 'punct');
            i += fn[0].length;
            continue;
        }
        let matched = false;
        for (const [re, kind] of RULES) {
            const m = re.exec(rest);
            if (m && m[0].length) {
                push(m[0], kind);
                i += m[0].length;
                matched = true;
                break;
            }
        }
        if (!matched) {
            push(rest[0], 'punct');
            i++;
        }
    }
    return out;
}
export function withLinks(tokens, links) {
    if (!links.length)
        return [...tokens];
    const out = [];
    let at = 0;
    for (const t of tokens) {
        const end = at + t.text.length;
        let i = at;
        const cuts = [...new Set(links.flatMap((l) => [l.from, l.to]).filter((c) => c > at && c < end))].sort((a, b) => a - b);
        for (const c of [...cuts, end]) {
            const piece = t.text.slice(i - at, c - at);
            const link = links.find((l) => i >= l.from && c <= l.to);
            if (piece)
                out.push(link ? { ...t, text: piece, link: link.id } : { ...t, text: piece });
            i = c;
        }
        at = end;
    }
    return out;
}
