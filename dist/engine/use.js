import { splitComment } from "./edit.js";
import { NOT_HEARD } from "./attributes.js";
import { FROM_FORM, HEAD_FLAGS, isAttribute, readFrom, throughAt, throughText, topTokens } from "./parser/use.js";
import { counts, sumsWritten } from "./core/desugar.js";
import { STYLE } from "./style.js";
import { BY_FRAGMENT } from "./fills.js";
import { WIRE, wireArg } from "./wire.js";
export const argsHash = (args) => `a1:${hash64(JSON.stringify(Object.keys(args)
    .sort()
    .map((k) => [k, args[k]])))}`;
function fillOrder(uses, plugin, say) {
    const gives = uses.map((u, i) => (plugin(i) ? (u.from.names ?? []).map((n) => n.slice(1)) : []));
    const reads = uses.map((u) => [...[...(u.from.args ?? []).map((a) => a.value), u.from.main ?? ''].join(' ').matchAll(/&([A-Za-z_][A-Za-z0-9_]*)/g)].map((m) => m[1]));
    const after = uses.map((_, i) => uses.flatMap((_, j) => (j !== i && gives[j].some((n) => reads[i].includes(n)) ? [j] : [])));
    const order = [];
    const left = new Set(uses.map((_, i) => i));
    while (left.size) {
        const next = [...left].find((i) => after[i].every((j) => !left.has(j)));
        if (next === undefined) {
            const stuck = [...left];
            for (const i of stuck) {
                const other = after[i].find((j) => left.has(j));
                if (other !== undefined)
                    say(i, `${quoted(uses[i].id)} and ${quoted(uses[other].id)} read each other's fills: neither can be answered first (decision 085 §8.3)`);
            }
            order.push(...stuck);
            break;
        }
        order.push(next);
        left.delete(next);
    }
    return order;
}
const withoutFrom = (text) => text
    .split('\n')
    .filter((raw) => !readFrom(splitComment(raw)[0].trim()))
    .join('\n');
const FILL = /(^|\s)fill\(\s*\)/;
export const FROM_DEPTH = 8;
const via = (lines, step) => lines.map((l) => ({ ...l, origin: [step, ...(l.origin ?? [])] }));
const HEAD = /^&([A-Za-z_][A-Za-z0-9_]*)(?=\s|$)/;
const READS = /&([A-Za-z_][A-Za-z0-9_]*)/g;
const CONTINUES = /[+*,[]\s*$/;
function linesOf(text) {
    const out = [];
    let carry = null;
    text.split('\n').forEach((raw, i) => {
        const code = splitComment(raw)[0];
        carry ??= { written: [], code: [], line: i + 1 };
        carry.written.push(raw);
        carry.code.push(code);
        if (CONTINUES.test(code))
            return;
        const whole = carry.code.join(' ').trim().split(/\s+/).join(' ');
        if (whole)
            out.push(lineOf(whole, carry.written.join('\n'), carry.line));
        carry = null;
    });
    return out;
}
function lineOf(code, written = code, line = 0) {
    const from = readFrom(code);
    if (from !== undefined)
        return { name: null, from, reads: [], written, code, line };
    const head = HEAD.exec(code);
    const reads = head ? [...new Set([...code.slice(head[0].length).matchAll(READS)].map((m) => m[1]))] : [];
    return { name: head?.[1] ?? null, reads, written, code, line };
}
export function partOf(text, head) {
    const lines = linesOf(text);
    const sigs = oneSignatureEach(lines.flatMap((l) => (l.from?.kind === 'signature' ? [{ line: l, sig: l.from }] : [])), (s) => s.sig);
    const found = sigs.find((s) => s.sig.names.includes(`&${head}`));
    if (!found)
        return null;
    if (sigs.length === 1)
        return text;
    const { line: sigLine, sig } = found;
    const main = sig.main ? sig.main.slice(1) : null;
    const defines = new Map();
    for (const l of lines) {
        if (l.name)
            defines.set(l.name, l);
        else if (l.from?.kind === 'use')
            for (const n of l.from.names ?? [])
                defines.set(n.slice(1), l);
    }
    const readsOf = (l) => (l.from?.kind === 'use' ? [...l.code.slice(l.code.search(/\sfrom\s/)).matchAll(READS)].map((m) => m[1]) : l.reads);
    const keep = new Set();
    const seen = new Set();
    for (const queue = [...sig.names, ...sig.optional].map((n) => n.slice(1)); queue.length;) {
        const n = queue.shift();
        if (seen.has(n) || n === main)
            continue;
        seen.add(n);
        const l = defines.get(n);
        if (!l || keep.has(l))
            continue;
        keep.add(l);
        queue.push(...readsOf(l));
    }
    return [sigLine.written.trim(), ...lines.filter((l) => keep.has(l)).map((l) => l.written)].join('\n');
}
export function givenOf(text, head) {
    const lines = linesOf(text);
    const sigs = oneSignatureEach(lines.flatMap((l) => (l.from?.kind === 'signature' ? [{ line: l, sig: l.from }] : [])), (s) => s.sig);
    const found = sigs.find((s) => s.sig.names.includes(`&${head}`));
    if (!found)
        return null;
    if (sigs.length === 1 || !found.sig.main)
        return '';
    const defines = new Map();
    for (const l of lines) {
        if (l.name)
            defines.set(l.name, l);
        else if (l.from?.kind === 'use')
            for (const n of l.from.names ?? [])
                defines.set(n.slice(1), l);
    }
    const readsOf = (l) => (l.from?.kind === 'use' ? [...l.code.slice(l.code.search(/\sfrom\s/)).matchAll(READS)].map((m) => m[1]) : l.reads);
    const keep = new Set();
    const seen = new Set();
    for (const queue = [found.sig.main.slice(1)]; queue.length;) {
        const n = queue.shift();
        if (seen.has(n))
            continue;
        seen.add(n);
        const l = defines.get(n);
        if (!l || keep.has(l))
            continue;
        keep.add(l);
        queue.push(...readsOf(l));
    }
    return lines
        .filter((l) => keep.has(l))
        .map((l) => l.written)
        .join('\n');
}
export const usesIn = (text, head) => linesOf(text).flatMap((l) => l.from?.kind === 'use' && l.from.main?.trim().split(/\s+/).at(-1) === `&${head}`
    ? [{ id: l.from.id, args: Object.fromEntries((l.from.args ?? []).map((a) => [a.name, a.value.trim()])) }]
    : []);
export const partsOf = (text) => oneSignatureEach(linesOf(text).flatMap((l) => (l.from?.kind === 'signature' ? [l.from] : []))).map((s) => s.names.map((n) => n.slice(1)));
function oneSignatureEach(items, sigOf = (t) => t) {
    const seen = new Set();
    return items.filter((t) => {
        const s = sigOf(t);
        const key = JSON.stringify([s.names, s.optional, s.main]);
        if (seen.has(key))
            return false;
        seen.add(key);
        return true;
    });
}
function pickPart(id, text, from, say) {
    const parts = partsOf(text);
    if (parts.length < 2)
        return { text };
    const heads = parts.map((p) => p.map((h) => `&${h}`).join(', ')).join(' · ');
    const asked = (from.takes ?? from.names)?.[0]?.slice(1);
    if (!asked) {
        say(`${quoted(id)} gives ${parts.length} parts, each taken by its head (${heads}): name one, not *`);
        return null;
    }
    const part = partOf(text, asked);
    if (part === null) {
        say(`${quoted(id)} gives no part headed &${asked}: its parts are ${heads}`);
        return null;
    }
    return { text: part, part: asked };
}
export const hasFrom = (text) => /^\s*(?:\*|&[A-Za-z_][A-Za-z0-9_]*)(?=[\s,=]).*\sfrom(?:\s|$)/m.test(text);
export const signatureHeads = (text) => text.split('\n').flatMap((line) => {
    const form = readFrom(splitComment(line)[0].trim());
    return form?.kind === 'signature' ? form.names : [];
});
export function signatureOf(text) {
    for (const l of linesOf(text))
        if (l.from?.kind === 'signature')
            return l.from;
    return null;
}
export const bodyOf = (text) => text
    .split('\n')
    .filter((raw) => {
    const kind = readFrom(splitComment(raw)[0].trim())?.kind;
    return kind !== 'signature' && kind !== 'declaration';
})
    .join('\n');
function hash64(s) {
    let a = 0x811c9dc5;
    let b = 0x01000193 ^ 0x5bd1e995;
    for (let i = 0; i < s.length; i++) {
        const c = s.charCodeAt(i);
        a = Math.imul(a ^ c, 0x01000193);
        b = Math.imul(b ^ c, 0x01000193) ^ (b >>> 15);
    }
    return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
}
export const fragmentHashE1 = (text) => `e1:${hash64(linesOf(text)
    .map((l) => l.code)
    .join('\n'))}`;
function withoutAssociation(code) {
    const tokens = topTokens(code);
    const from = tokens.findIndex((t) => t.text === 'from');
    if (from < 1)
        return code;
    const after = tokens.slice(from + 1);
    const weightOfStyle = (i) => (after[i]?.text === '*' && after[i - 1]?.text.startsWith('style=')) || (after[i - 1]?.text === '*' && after[i - 2]?.text.startsWith('style='));
    if (tokens[0].text === '*' && from === 1 && after.every((t, i) => isAttribute(t.text) || weightOfStyle(i)))
        return null;
    if (after.length && !after[0].text.startsWith('(') && !after[0].text.startsWith('&') && !isAttribute(after[0].text))
        return code;
    const kept = after.filter((t, i) => !isAttribute(t.text) && !(t.text === '*' && after[i - 1]?.text.startsWith('style=')) && !(after[i - 1]?.text === '*' && after[i - 2]?.text.startsWith('style=')));
    if (kept.length === after.length)
        return code;
    return [...tokens.slice(0, from + 1), ...kept].map((t) => t.text).join(' ');
}
const WRITTEN = /&([A-Za-z_][A-Za-z0-9_]*)/g;
export function identityText(text) {
    const seen = new Set();
    const lines = linesOf(text).flatMap((l) => {
        const code = withoutAssociation(l.code);
        if (code === null)
            return [];
        if (readFrom(code) !== undefined && seen.has(code))
            return [];
        seen.add(code);
        return [{ code, name: l.name }];
    });
    const signature = signatureOf(lines.map((l) => l.code).join('\n'));
    const kept = new Set(signature ? [...signature.names, ...signature.optional, ...(signature.main ? [signature.main] : [])].map((n) => n.slice(1)) : []);
    const own = signature ? [...new Set(lines.flatMap((l) => (l.name && !kept.has(l.name) ? [l.name] : [])))] : [];
    const index = new Map(own.map((name, i) => [name, i + 1]));
    return counts(lines.map((l) => l.code).join('\n'))
        .split('\n')
        .map((code) => code.replace(WRITTEN, (written, name) => (index.has(name) ? `&#${index.get(name)}` : written)))
        .join('\n');
}
function withoutMetadata(code) {
    const tokens = topTokens(code);
    const role = tokens.some((t) => t.text === 'map=role');
    const kept = tokens.filter((t) => !(isAttribute(t.text) && NOT_HEARD.has(keyOf(t.text)) && !(role && /^(?:part|role)=/.test(t.text))));
    return kept.length === tokens.length ? code : kept.map((t) => t.text).join(' ');
}
export function identityOf(text, names = 'interface') {
    const seen = new Set();
    const lines = linesOf(text).flatMap((l) => {
        const code = withoutAssociation(l.code);
        if (code === null)
            return [];
        if (readFrom(code) !== undefined && seen.has(code))
            return [];
        seen.add(code);
        return [{ code: withoutMetadata(code), name: l.name }];
    });
    const signature = signatureOf(lines.map((l) => l.code).join('\n'));
    const kept = new Set(signature ? [...signature.names, ...signature.optional, ...(signature.main ? [signature.main] : [])].map((n) => n.slice(1)) : []);
    const own = new Set(lines.flatMap((l) => ((signature || names === 'free') && l.name && !kept.has(l.name) ? [l.name] : [])));
    const codes = counts(lines.map((l) => l.code).join('\n')).split('\n');
    const rows = lines.map((l, i) => ({ name: l.name, code: codes[i] }));
    const memo = new Map();
    const read = (code, head, inner) => code.replace(WRITTEN, (written, name) => (own.has(name) ? `&#${name === head ? '' : idOf(name, inner)}` : written));
    const idOf = (name, inner) => {
        const known = memo.get(name);
        if (known !== undefined)
            return known;
        if (inner.has(name))
            return '↺';
        const next = new Set([...inner, name]);
        const id = hash64(rows
            .filter((r) => r.name === name)
            .map((r) => read(r.code, name, next))
            .sort()
            .join('\n'));
        if (!inner.size)
            memo.set(name, id);
        return id;
    };
    const cells = new Map([...own].map((name) => [name, idOf(name, new Set())]));
    const final = rows.map((r) => read(r.code, r.name, new Set())).sort();
    return { hash: `e3:${hash64(final.join('\n'))}`, cells };
}
const hashes = new Map();
const HASHES = 4096;
export const fragmentHashE2 = (text) => `e2:${hash64(identityText(text))}`;
export const fragmentHash = (text) => {
    const known = hashes.get(text);
    if (known !== undefined)
        return known;
    const hash = identityOf(text).hash;
    if (hashes.size >= HASHES)
        hashes.clear();
    hashes.set(text, hash);
    return hash;
};
export const hashIs = (recorded, text) => recorded === (recorded.startsWith('e1:') ? fragmentHashE1(text) : recorded.startsWith('e2:') ? fragmentHashE2(text) : fragmentHash(text));
const quoted = (id) => JSON.stringify(id);
const pathOf = (path) => path.map(quoted).join(' → ');
function merge(own, used, say, host) {
    const defined = new Set(own.flatMap((l) => (l.name ? [l.name] : [])));
    const readHere = new Set(own.flatMap((l) => l.reads));
    const given = new Map();
    const lines = own.filter((l) => l.name);
    const per = used.map(({ id, names, lines: theirs, resolved }, i) => {
        const byName = new Map();
        for (const l of theirs)
            if (l.name && !byName.has(l.name))
                byName.set(l.name, l);
        if (names && resolved) {
            const lacking = [...names].filter((n) => !byName.has(n));
            for (const n of lacking)
                say(i, `&${n} is not in ${quoted(id)}: it defines ${[...byName.keys()].map((m) => `&${m}`).join(', ')}`);
        }
        const shadowed = new Set();
        if (!names)
            for (let more = true; more;) {
                more = false;
                for (const n of byName.keys()) {
                    if (defined.has(n) || shadowed.has(n) || readHere.has(n))
                        continue;
                    const readers = theirs.filter((l) => l.name && l.name !== n && l.reads.includes(n));
                    if (readers.length && readers.every((l) => defined.has(l.name) || shadowed.has(l.name))) {
                        shadowed.add(n);
                        more = true;
                    }
                }
            }
        const asked = names ?? new Set([...byName.keys()].filter((n) => !shadowed.has(n)));
        const overrode = [...asked].filter((n) => byName.has(n) && defined.has(n)).map((n) => `&${n}`);
        const take = new Set();
        const clashed = new Set();
        const queue = [...asked].filter((n) => byName.has(n) && !defined.has(n));
        for (let n = queue.shift(); n !== undefined; n = queue.shift()) {
            if (take.has(n))
                continue;
            take.add(n);
            for (const r of byName.get(n).reads) {
                if (!byName.has(r) || take.has(r) || asked.has(r) || clashed.has(r))
                    continue;
                if (!defined.has(r))
                    queue.push(r);
                else if (r === STYLE)
                    continue;
                else {
                    clashed.add(r);
                    say(i, `&${r} is ${quoted(id)}'s, read by its &${n}, and ${host}'s too: rename ${host}'s, or name &${r} in the use to override it`);
                }
            }
        }
        if (byName.has(STYLE))
            say(i, `&${STYLE} is the composer's, the section's style: ${quoted(id)} defines it, where a fragment only reads it (the score writes &${STYLE} style=…; a reader with none plays the centre)`);
        const gave = new Set();
        for (const l of theirs) {
            if (!l.name || !take.has(l.name))
                continue;
            if (l.name === STYLE)
                continue;
            const there = given.get(l.name);
            if (there) {
                if (there.id !== id && there.code === l.code)
                    gave.add(`&${l.name}`);
                else if (there.id !== id)
                    say(i, `&${l.name} is defined by ${quoted(there.id)} and by ${quoted(id)}, by different lines: write it in the piece, or drop one use`);
                continue;
            }
            given.set(l.name, { id, code: l.code });
            gave.add(`&${l.name}`);
            lines.push(l);
        }
        const read = overrode.filter((n) => [...take].some((t) => byName.get(t).reads.includes(n.slice(1))));
        return { gave: [...gave], overrode, read };
    });
    return { lines, per };
}
const namesOf = (u) => (u.names ? new Set(u.names.map((n) => n.slice(1))) : null);
const entryOf = (l) => l.from?.kind === 'use' ? { id: l.from.id, names: l.from.names, from: l.from } : null;
const renamed = (code, names) => code.replace(/"[^"]*"|&([A-Za-z_][A-Za-z0-9_]*)/g, (m, n) => (n && names.has(n) ? `&${names.get(n)}` : m));
const keyOf = (attribute) => attribute.slice(0, attribute.indexOf('='));
function withAttributes(code, attributes) {
    const flags = attributes.filter((a) => HEAD_FLAGS.has(a));
    const set = attributes.filter((a) => !HEAD_FLAGS.has(a));
    const keys = new Set(set.map(keyOf));
    const [name, ...rest] = topTokens(code).map((t) => t.text);
    return [name, ...flags, ...rest.filter((t) => !(isAttribute(t) && keys.has(keyOf(t))) && !flags.includes(t)), ...set].join(' ');
}
const READINGS = new Set(['hold', 'ramp', 'edge']);
function inherited(name, defaultCode, body) {
    const set = new Set(topTokens(body).flatMap((t) => (isAttribute(t.text) ? [keyOf(t.text)] : [])));
    const reads = topTokens(body).some((t) => READINGS.has(isAttribute(t.text) ? keyOf(t.text) : t.text));
    const kept = topTokens(defaultCode)
        .slice(1)
        .filter((t) => (isAttribute(t.text) ? !set.has(keyOf(t.text)) : READINGS.has(t.text) && !reads))
        .map((t) => t.text);
    return [`&${name}`, ...kept, body].join(' ');
}
function unwrapped(argument) {
    const v = argument.trim();
    if (!v.startsWith('&(') || !v.endsWith(')'))
        return argument;
    let depth = 0;
    let quoted = false;
    for (let i = 1; i < v.length; i++) {
        const c = v[i];
        if (c === '"')
            quoted = !quoted;
        if (quoted)
            continue;
        if (c === '(')
            depth++;
        else if (c === ')' && --depth === 0 && i < v.length - 1)
            return argument;
    }
    return v.slice(2, -1).trim();
}
const ALONE = new Set(['step', 'loop', 'swing']);
function asCell(body, parameter, lines) {
    if (topTokens(body).some((t) => isAttribute(t.text)))
        return body;
    const turned = /^&([A-Za-z_][A-Za-z0-9_]*)\[(?:<<|>>)\d*\]$/.exec(body);
    if (turned && lines.some((l) => new RegExp(`\\bstep=&${parameter}(?![A-Za-z0-9_])|\\bfigure\\(`).test(l.code)))
        return `step=&${turned[1]} ${body}`;
    const keys = new Set();
    let other = false;
    const ref = new RegExp(`&${parameter}(?![A-Za-z0-9_])`);
    for (const l of lines)
        for (const t of topTokens(l.code).slice(1)) {
            if (!ref.test(t.text))
                continue;
            const read = new RegExp(`^([A-Za-z_][A-Za-z0-9_]*)=&${parameter}(?![A-Za-z0-9_])`).exec(t.text);
            if (read)
                keys.add(read[1]);
            else
                other = true;
        }
    const [key] = keys;
    return keys.size === 1 && !other && ALONE.has(key) ? `${key}=${body}` : body;
}
export function readsAsValue(code, name) {
    const stack = [];
    const attribute = [false];
    let quoted = false;
    let tokenStart = true;
    for (let i = 0; i < code.length; i++) {
        const c = code[i];
        if (c === '"')
            quoted = !quoted;
        if (quoted || c === '"')
            continue;
        const body = stack.every((k) => k === 'lambda');
        if (/\s/.test(c)) {
            if (body)
                attribute[attribute.length - 1] = false;
            tokenStart = true;
            continue;
        }
        if (tokenStart && body && /^[A-Za-z_][A-Za-z0-9_]*=/.test(code.slice(i)))
            attribute[attribute.length - 1] = true;
        tokenStart = false;
        if (c === '(') {
            const before = code[i - 1] ?? '';
            const kind = before === '&' ? 'lambda' : /[A-Za-z0-9_]/.test(before) ? 'call' : 'group';
            stack.push(kind);
            if (kind === 'lambda') {
                attribute.push(attribute.at(-1));
                tokenStart = true;
            }
            continue;
        }
        if (c === ')') {
            if (stack.pop() === 'lambda')
                attribute.pop();
            continue;
        }
        if (c !== '&')
            continue;
        const m = /^&([A-Za-z_][A-Za-z0-9_]*)/.exec(code.slice(i));
        if (m?.[1] !== name)
            continue;
        const after = code[i + m[0].length];
        if (attribute.some(Boolean) || stack.includes('call') || after === '^' || after === '[')
            return true;
    }
    return false;
}
export function resolvedHash(id, { resolve, locked }) {
    const recorded = locked?.find((x) => x.id === id)?.hash;
    const text = resolve?.(id, ...(recorded ? [recorded] : [])) ?? null;
    if (text === null)
        return null;
    const kept = recorded !== undefined && hashIs(recorded, text);
    return { text, hash: kept ? recorded : fragmentHash(text), changed: recorded !== undefined && !kept };
}
function renamesOf(from, lines, id, say) {
    if (!from.names || !from.takes || from.takes.every((t, i) => t === from.names[i]))
        return null;
    const defined = new Set(lines.flatMap((l) => (l.name ? [l.name] : [])));
    const names = new Map();
    const lacking = new Set();
    from.names.forEach((n, i) => {
        const [mine, theirs] = [n.slice(1), from.takes[i].slice(1)];
        if (!defined.has(theirs)) {
            say(`&${theirs} is not in ${quoted(id)}: it defines ${[...defined].map((m) => `&${m}`).join(', ')}`);
            lacking.add(mine);
        }
        else if (mine !== theirs) {
            if (defined.has(mine) && !from.takes.includes(`&${mine}`))
                say(`&${mine}=${theirs}: ${quoted(id)} defines &${mine} too, by its own line: take &${theirs} under another name`);
            names.set(theirs, mine);
        }
    });
    return { names, lacking };
}
const sharedLines = (lines) => lines.map((l) => (l.shared ? l : { ...l, shared: true }));
function give(entry, path, text, resolve, run, say, taken, level) {
    const { id, from } = entry;
    const signatures = oneSignatureEach(linesOf(text).flatMap((l) => (l.from?.kind === 'signature' ? [l.from] : [])));
    if (!signatures.length) {
        if (from.head.length || from.each || from.args || from.main !== null)
            say(`${quoted(id)} has no signature, so it takes no arguments: a collection gives the cells it defines by name (${entry.names ? entry.names.join(', ') : '*'} from ${from.id})`);
        const lines = sharedLines(fragmentLines(path, text, resolve, run, say));
        const renames = renamesOf(from, lines, id, say);
        if (!renames)
            return { taken: { id, names: namesOf(entry), lines, resolved: true }, copy: [] };
        const asked = new Set(from.names.map((n) => n.slice(1)).filter((n) => !renames.lacking.has(n)));
        const touches = (l) => (l.name !== null && renames.names.has(l.name)) || l.reads.some((r) => renames.names.has(r));
        const theirs = lines.map((l) => touches(l) ? { ...lineOf(renamed(l.code, renames.names), renamed(l.written, renames.names), l.line), ...(l.origin ? { origin: l.origin } : {}) } : l);
        return { taken: { id, names: asked, lines: sharedLines(theirs), resolved: true }, copy: [] };
    }
    if (signatures.length > 1)
        say(`${quoted(id)} has ${signatures.length} signatures: a fragment has one (&head from (&optional) &main)`);
    return instantiate(from, id, signatures[0], path, text, resolve, run, say, taken, level);
}
function withCellAttributes(lines, from, id, say) {
    const set = new Map();
    for (const { name, value } of from.args ?? []) {
        const [cell, attribute] = name.split('.');
        if (attribute === undefined)
            continue;
        if (lines.some((l) => !l.shared && l.name === cell))
            set.set(cell, [...(set.get(cell) ?? []), `${attribute}=${value}`]);
        else
            say(`${quoted(id)} takes no ${name}=: it has no cell &${cell} of its own`);
    }
    if (!set.size)
        return lines;
    return lines.map((l) => {
        const attributes = l.shared || !l.name ? undefined : set.get(l.name);
        if (!attributes)
            return l;
        const [head, ...rest] = topTokens(l.code).map((t) => t.text);
        const written = (a) => rest.some((t) => isAttribute(t) && keyOf(t) === keyOf(a));
        const code = [head, ...attributes.filter((a) => !written(a)), ...rest.map((t) => (isAttribute(t) && attributes.find((a) => keyOf(a) === keyOf(t))) || t)].join(' ');
        return { ...l, code, written: code, reads: lineOf(code).reads };
    });
}
function instantiate(from, id, signature, path, text, resolve, run, say, taken, level) {
    const full = withCellAttributes(fragmentLines(path, text, resolve, run, say), from, id, say);
    const own = full.filter((l) => !l.shared && l.name);
    const shared = full.filter((l) => l.shared && l.name);
    const definesOwn = new Set(own.map((l) => l.name));
    const defines = new Set(full.flatMap((l) => (l.name ? [l.name] : [])));
    const bare = (n) => n.slice(1);
    const heads = signature.names.map(bare);
    const optional = signature.optional.map(bare);
    const main = signature.main ? bare(signature.main) : null;
    for (const h of heads)
        if (!definesOwn.has(h))
            say(`${quoted(id)}'s signature names &${h} its head, and it doesn't define it`);
    for (const o of optional)
        if (!defines.has(o))
            say(`${quoted(id)}'s &${o} is an optional parameter: its line in the fragment is its default, and it has none`);
    if (main && defines.has(main))
        say(`${quoted(id)}'s &${main} is its main parameter: it has no line, the argument is it`);
    const names = new Map();
    const takes = from.takes?.map(bare) ?? heads;
    const binds = from.names?.map(bare) ?? heads;
    if (binds.length === 1 && heads.length === 1 && (takes[0] === binds[0] || takes[0] === heads[0]))
        names.set(heads[0], binds[0]);
    else
        takes.forEach((t, i) => {
            if (heads.includes(t))
                names.set(t, binds[i]);
            else
                say(`&${t} is not a head of ${quoted(id)}: its head${heads.length > 1 ? 's are' : ' is'} ${heads.map((h) => `&${h}`).join(', ')}`);
        });
    const one = names.size === 1;
    const headAttrs = new Map();
    if (one) {
        if (from.head.length)
            headAttrs.set([...names.keys()][0], from.head);
    }
    else
        takes.forEach((t, i) => {
            const a = from.each?.[i] ?? (i === takes.length - 1 ? from.head : []);
            if (a.length && heads.includes(t))
                headAttrs.set(t, a);
        });
    const args = new Map((from.args ?? []).flatMap((a) => (a.name.includes('.') ? [] : [[a.name, a.value]])));
    const passable = (k) => optional.includes(k) || (definesOwn.has(k) && !heads.includes(k) && k !== main);
    for (const k of args.keys())
        if (!passable(k))
            say(`${quoted(id)} takes no ${k}=: ${optional.length ? `its optional parameters are ${optional.map((o) => `${o}=`).join(', ')}` : 'it has no optional parameters'}${heads.includes(k) ? `, and &${k} is its head` : k === main ? `, and &${k} is its main argument, written after its id` : ', nor a cell of that name'}`);
    if (main && from.main === null)
        say(`${quoted(id)} needs its main argument, &${main}, after its id: ${from.names?.[0] ?? `&${heads[0]}`} from ${from.id} …`);
    if (!main && from.main !== null)
        say(`${quoted(id)} takes no main argument: its signature has none (&${heads[0]} from ${signature.optional.length ? `(${signature.optional.join(', ')})` : ''})`);
    const BARE = /^&([A-Za-z_][A-Za-z0-9_]*)$/;
    const values = new Map();
    for (const [k, v] of args)
        if (passable(k))
            values.set(k, unwrapped(v));
    if (main && from.main !== null)
        values.set(main, unwrapped(from.main));
    const byReference = new Set();
    for (const [p, v] of values) {
        const ref = BARE.exec(v);
        if (ref) {
            names.set(p, ref[1]);
            byReference.add(p);
        }
    }
    const reached = new Set();
    const byName = new Map(full.flatMap((l) => (l.name ? [[l.name, l]] : [])));
    const readsOf = (n) => {
        const l = byName.get(n);
        if (!l)
            return [];
        return heads.includes(n) && headAttrs.has(n) ? lineOf(withAttributes(l.code, headAttrs.get(n))).reads : l.reads;
    };
    for (const queue = [...heads.filter((h) => names.has(h))]; queue.length;) {
        const n = queue.shift();
        if (reached.has(n))
            continue;
        reached.add(n);
        if (byReference.has(n))
            continue;
        for (const r of readsOf(n))
            if (byName.has(r))
                queue.push(r);
    }
    const prefix = names.get(heads[0]) ?? [...names.values()][0] ?? heads[0];
    for (const n of [...names.values()])
        taken.add(n);
    const sharedValued = optional.filter((o) => !definesOwn.has(o) && values.has(o) && !byReference.has(o));
    for (const n of [...definesOwn, ...(main ? [main] : []), ...sharedValued]) {
        if (names.has(n))
            continue;
        let mine = `${prefix}_${n}`;
        for (let k = 2; taken.has(mine) || defines.has(mine); k++)
            mine = `${prefix}${k}_${n}`;
        taken.add(mine);
        names.set(n, mine);
    }
    const declared = new Set([...defines, ...(main ? [main] : [])]);
    const undeclared = new Set();
    for (const l of own)
        for (const r of l.reads)
            if (!declared.has(r) && !undeclared.has(r) && readsAsValue(l.code, r)) {
                undeclared.add(r);
                say(`${quoted(id)}'s &${l.name} reads &${r}, which it neither defines nor declares: name it in its signature (&${heads[0]} from (&${r}) …), or define it`);
            }
    const overridden = from.names === null && level ? heads.filter((h) => level.defines.has(h)) : [];
    if (overridden.length) {
        const back = new Map([...names].map(([t, mine]) => [mine, t]));
        reached.clear();
        const read = [...level.reads.values()].flat();
        const seeds = [...heads.filter((h) => !overridden.includes(h)), ...read.flatMap((r) => back.get(r) ?? (byName.has(r) && !definesOwn.has(r) ? [r] : []))];
        for (const queue = seeds.filter((n) => !overridden.includes(n)); queue.length;) {
            const n = queue.shift();
            if (reached.has(n) || overridden.includes(n))
                continue;
            reached.add(n);
            if (byReference.has(n))
                continue;
            for (const r of readsOf(n))
                if (byName.has(r))
                    queue.push(r);
        }
    }
    const argsOf = () => {
        const args = {};
        const wire = run.plugins.get(id)?.wire ?? 1;
        if (wire > WIRE)
            return { refused: `it reads wire ${wire}, and cells speaks wire ${WIRE} (docs/language/plugin-wire.md)` };
        for (const o of [...optional, ...(main ? [main] : [])]) {
            const given = values.get(o);
            const v = given ??
                byName
                    .get(o)
                    ?.code.replace(new RegExp(`^&${o}\\s*`), '')
                    .trim();
            if (v === undefined)
                continue;
            const w = wireArg(v, given !== undefined ? run.context : withoutFrom(text));
            if ('refused' in w)
                return { refused: `its ${o}= ${w.refused}` };
            args[o] = w.text;
            if (w.key !== undefined)
                args[`${o}:key`] = w.key;
        }
        return { args };
    };
    const plugin = run.plugins.get(id);
    const copied = (l) => !byReference.has(l.name) && reached.has(l.name) && !overridden.includes(l.name);
    const filled = own.filter((l) => copied(l) && FILL.test(l.code)).map((l) => l.name);
    const named = plugin ? Object.keys(plugin.fills).filter((n) => filled.includes(n)) : [];
    const asked = new Map();
    for (const p of [...named, ...filled.filter((n) => !named.includes(n))]) {
        const fill = plugin?.fills[p];
        if (plugin ? fill && fill.lap === undefined : run.locked.some((x) => x.id === id && x.fill === p)) {
            const given = argsOf();
            let answer = 'args' in given ? null : given;
            if ('args' in given) {
                const key = argsHash(given.args);
                const kept = run.locked.find((x) => x.id === id && x.fill === p && x.args === key);
                answer = kept
                    ? kept.text
                    : plugin && fill
                        ? answered(id, p, () => (fill.fuel === undefined ? { refused: `its fill ${p} declares no fuel, and a braid fill must (decision 085 §8)` } : plugin.fill(p, 0, given.args, fill.fuel)), say)
                        : null;
                if (typeof answer === 'string')
                    run.made.push({ id, fill: p, args: key, text: answer });
            }
            if (answer && typeof answer !== 'string')
                run.warn(`${quoted(id)} refused: ${answer.refused}`);
            asked.set(p, { braid: answer });
        }
        else if (plugin && fill?.lap !== undefined) {
            const first = answered(id, p, () => plugin.fill(p, 0, {}), say);
            if (first && typeof first !== 'string' && first.late)
                run.warn(`${quoted(id)} is filling: ${first.refused}`);
            asked.set(p, { first: typeof first === 'string' ? first : '' });
        }
    }
    const copy = [];
    for (const l of own) {
        const p = l.name;
        if (!copied(l))
            continue;
        let code = renamed(l.code, names);
        if (FILL.test(code)) {
            const answer = asked.get(p);
            if (typeof answer?.braid === 'string')
                code = code.replace(FILL, `$1${answer.braid}`);
            else {
                const first = answer?.first ?? '';
                code = code.replace(FILL, `$1fill(${id}, ${p}${main && names.has(main) ? `, &${names.get(main)}` : ''})${first ? ` ${first}` : ''}`);
            }
        }
        if (values.has(p))
            code = inherited(names.get(p), code, asCell(values.get(p), p, own));
        if (heads.includes(p) && headAttrs.has(p))
            code = withAttributes(code, headAttrs.get(p));
        copy.push({ ...lineOf(code), ...(l.origin ? { origin: l.origin } : {}) });
    }
    if (main && from.main !== null && !byReference.has(main))
        copy.push(lineOf(`&${names.get(main)} ${asCell(values.get(main), main, own)}`));
    for (const p of sharedValued)
        copy.push({ ...lineOf(inherited(names.get(p), byName.get(p).code, asCell(values.get(p), p, own))), origin: byName.get(p).origin ?? [] });
    if (level?.warn)
        for (const o of optional)
            if (!definesOwn.has(o) && !values.has(o) && level.defines.has(o) && reached.has(o) && level.codes.get(o) !== byName.get(o)?.code)
                level.warn(`The piece defines &${o}, and ${quoted(id)} takes its &${o} from a collection by default: pass yours, ${from.id}(${o}=&${o}), or rename it`);
    const sharing = shared.filter((l) => reached.has(l.name) && !byReference.has(l.name) && !sharedValued.includes(l.name));
    const given = { id, names: new Set(sharing.map((l) => l.name)), lines: sharing, resolved: true };
    const number = (v) => v !== undefined && /^-?(\d+\.?\d*|\.\d+)$/.test(v.trim());
    const knobs = {};
    for (const o of optional) {
        const mine = names.get(o);
        if (!mine || byReference.has(o) || mine === o)
            continue;
        const value = values.get(o) ?? byName.get(o)?.code.replace(new RegExp(`^&${o}\\s*`), '');
        if (number(value))
            knobs[o] = mine;
    }
    return { taken: given, copy, args: Object.fromEntries(values), overrode: overridden.map((h) => `&${h}`), ...(Object.keys(knobs).length ? { knobs } : {}) };
}
function answered(id, fill, call, say) {
    try {
        return call();
    }
    catch (e) {
        say(`${quoted(id)}'s code failed on its fill ${fill}: ${e instanceof Error ? e.message : String(e)}`);
        return null;
    }
}
function fragmentLines(path, text, resolve, run, say) {
    const here = path.at(-1);
    const own = linesOf(text).map((l) => ({ ...l, origin: [{ id: here, line: l.line }] }));
    const where = ` (in ${pathOf(path)})`;
    const sayHere = (message) => say(`${message}${where}`);
    for (const l of own)
        if (throughAt(l.code) >= 0)
            sayHere(`${l.name ? `&${l.name}` : 'A line'} goes through a processor, and only a piece's own line may: write it on the line that takes ${quoted(here)}, from ${here} through …`);
    const taken = new Set(own.flatMap((l) => (l.name ? [l.name] : [])));
    const copies = [];
    const used = own.flatMap((l) => {
        if (l.from === null) {
            sayHere(FROM_FORM);
            return [];
        }
        const entry = entryOf(l);
        if (!entry)
            return [];
        const { id } = entry;
        const names = namesOf(entry);
        const next = [...path, id];
        if (path.includes(id))
            say(`use ${quoted(id)} is a cycle: ${pathOf(next)}`);
        else if (next.length > FROM_DEPTH)
            say(`use ${quoted(id)} nests past ${FROM_DEPTH} deep: ${pathOf(next)}`);
        else {
            const whole = resolve(id);
            const theirs = whole === null ? null : (pickPart(id, whole, entry.from, sayHere)?.text ?? null);
            if (whole === null)
                sayHere(`No fragment ${quoted(id)} to use`);
            else if (theirs !== null) {
                const g = give(entry, next, sumsWritten(theirs), resolve, { ...run, warn: (message) => run.warn(`${message}${where}`), context: withoutFrom(text) }, say, taken);
                const step = { id: here, line: l.line };
                copies.push(...via(g.copy, step));
                return [{ ...g.taken, lines: via(g.taken.lines, step) }];
            }
        }
        return [{ id, names, lines: [], resolved: false }];
    });
    return merge([...own, ...copies], used, (_, message) => sayHere(message), quoted(path.at(-1))).lines;
}
export function expansion(text, { resolve, locked = [], plugins: theirs = [], answers: lockedAnswers = [] } = {}) {
    const plugins = theirs.length ? new Map([...BY_FRAGMENT, ...theirs.map((f) => [f.fragment, f])]) : BY_FRAGMENT;
    const own = linesOf(text);
    const uses = own.flatMap((l) => {
        const entry = entryOf(l);
        return entry ? [{ line: l, ...entry }] : [];
    });
    const diagnostics = [];
    const spanOf = (l) => {
        const first = l.written.split('\n')[0] ?? '';
        const col = first.search(/\S/);
        return { line: l.line, col: col + 1, len: first.trimEnd().length - col };
    };
    const hashes = [];
    const copies = [];
    const args = [];
    const overrodes = [];
    const knobsOf = [];
    const parts = [];
    const answers = uses.map(() => []);
    const taken = new Set(own.flatMap((l) => (l.name ? [l.name] : [])));
    const copiedSoFar = [];
    const level = {
        defines: new Set(taken),
        reads: new Map(own.flatMap((l) => (l.name ? [[l.name, l.reads]] : []))),
        codes: new Map(own.flatMap((l) => (l.name ? [[l.name, l.code]] : []))),
    };
    const takeOf = (u, i) => {
        const { id } = u;
        const names = namesOf(u);
        const span = spanOf(u.line);
        const say = (message) => diagnostics.push({ severity: 'error', message, span });
        const head = (u.from.takes ?? u.from.names)?.[0]?.slice(1);
        const recorded = (locked.find((k) => head !== undefined && k.id === `${id}/${head}`) ?? locked.find((k) => k.id === id))?.hash;
        const whole = resolve ? resolve(id, ...(recorded ? [recorded] : [])) : null;
        const picked = whole === null ? null : pickPart(id, whole, u.from, say);
        const theirs = picked?.text ?? null;
        parts[i] = picked?.part;
        if (theirs === null) {
            if (whole === null)
                say(resolve ? `No fragment ${quoted(id)} to use` : `No library to use ${quoted(id)} from: compileSource(text, env, { resolve })`);
            hashes[i] = null;
            copies[i] = [];
            args[i] = undefined;
            return { id, names, lines: [], resolved: false };
        }
        const hash = recorded && hashIs(recorded, theirs) ? recorded : fragmentHash(theirs);
        hashes[i] = hash;
        if (recorded && !hashIs(recorded, theirs))
            diagnostics.push({ severity: 'warning', message: `${quoted(id)} has changed since this piece was saved: its current version plays`, span });
        const g = give(u, [id], sumsWritten(theirs), resolve, {
            plugins,
            warn: (message) => diagnostics.push({ severity: 'warning', message, span }),
            context: [withoutFrom(text), ...copiedSoFar].join('\n'),
            locked: lockedAnswers,
            made: answers[i],
        }, say, taken, {
            ...level,
            warn: (message) => diagnostics.push({ severity: 'warning', message, span }),
        });
        const step = { id: null, line: u.line.line };
        copies[i] = via(g.copy, step);
        args[i] = g.args;
        overrodes[i] = g.overrode ?? [];
        knobsOf[i] = g.knobs;
        copiedSoFar.push(...g.copy.map((l) => l.code));
        return { ...g.taken, lines: via(g.taken.lines, step) };
    };
    const used = [];
    for (const i of fillOrder(uses, (i) => plugins.has(uses[i].id), (i, message) => diagnostics.push({ severity: 'error', message, span: spanOf(uses[i].line) })))
        used[i] = takeOf(uses[i], i);
    const merged = merge([...own, ...copies.flat()], used, (i, message) => diagnostics.push({ severity: 'error', message, span: spanOf(uses[i].line) }), 'the piece');
    uses.forEach((u, i) => {
        const { gave, overrode, read } = merged.per[i];
        if (!used[i].resolved || args[i])
            return;
        const warn = (message) => diagnostics.push({ severity: 'warning', message, span: spanOf(u.line) });
        const { id, names } = u;
        const earlier = uses.findIndex((v) => v.id === id && !args[uses.indexOf(v)]);
        if (!gave.length && earlier < i)
            warn(`${quoted(id)} is used already, on line ${uses[earlier].line.line}: this use adds nothing`);
        else if (names)
            for (const n of overrode.filter((o) => !read.includes(o)))
                warn(`The piece defines ${n}, so taking it from ${quoted(id)} adds nothing`);
        else if (!gave.length && overrode.length)
            warn(`The piece defines all ${quoted(id)} gives (${overrode.join(', ')}): this use adds nothing`);
    });
    const head = text.split('\n').length;
    const from = new Map([...copies.flatMap((c, i) => c.map((l) => [l, i])), ...used.flatMap((u, i) => u.lines.map((l) => [l, i]))]);
    const added = merged.lines.filter((l) => from.has(l));
    const through = [];
    for (const l of added)
        for (let k = l.written.split('\n').length; k > 0; k--)
            through.push(spanOf(uses[from.get(l)].line));
    return {
        text: added.length ? [text, ...added.map((l) => l.written)].join('\n') : text,
        takes: uses.map((u, i) => {
            const copied = copies[i].filter((l) => from.get(l) === i && l.name).map((l) => `&${l.name}`);
            const visible = args[i] ? (u.names ?? []).filter((n) => copied.includes(n)) : [];
            return {
                id: u.id,
                names: u.names,
                span: spanOf(u.line),
                hash: hashes[i] ?? null,
                gave: args[i] ? [...new Set([...visible, ...copied, ...merged.per[i].gave])] : merged.per[i].gave,
                overrode: [...new Set([...merged.per[i].overrode, ...(overrodes[i] ?? [])])],
                ...(args[i] ? { args: args[i] } : {}),
                ...(knobsOf[i] ? { knobs: knobsOf[i] } : {}),
                ...(parts[i] ? { part: parts[i] } : {}),
                ...(answers[i].length ? { answers: answers[i] } : {}),
            };
        }),
        given: new Set(added.flatMap((l) => (l.name && l.shared ? [l.name] : []))),
        diagnostics,
        through: (line) => (line > head ? (through[line - head - 1] ?? null) : null),
        origins: new Map(added.flatMap((l) => (l.name && l.origin ? [[l.name, l.origin]] : []))),
    };
}
export function expand(text, resolve, locked, plugins) {
    if (!hasFrom(text))
        return text;
    const x = expansion(text, { resolve, ...(locked ? { locked } : {}), ...(plugins ? { plugins } : {}) });
    const kept = new Set(x.takes.filter((u) => u.hash === null).map((u) => u.span.line));
    const own = text
        .split('\n')
        .filter((raw, i) => readFrom(splitComment(raw)[0])?.kind !== 'use' || kept.has(i + 1))
        .join('\n');
    const through = new Map(text.split('\n').flatMap((raw, i) => {
        const form = kept.has(i + 1) ? null : readFrom(splitComment(raw)[0].trim());
        return form?.kind === 'use' && form.through && form.names ? [[form.names[0].slice(1), throughText(form.through)]] : [];
    }));
    const added = x.text
        .split('\n')
        .slice(text.split('\n').length)
        .map((l) => l + (through.get(HEAD.exec(l)?.[1] ?? '') ?? ''));
    return [own.replace(/\s+$/, ''), ...added].join('\n') + (text.endsWith('\n') ? '\n' : '');
}
export function writesLevels(id, resolve) {
    const text = resolve(id);
    const sig = text === null ? null : signatureOf(text);
    if (!text || !sig || sig.main)
        return false;
    const lines = linesOf(text);
    const mix = (h) => lines.some((l) => l.name === h.replace(/^&/, '') && /^&\S+ \[/.test(l.code) && !/\bmap=/.test(l.code));
    return sig.names.every(mix);
}
