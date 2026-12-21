import { splitComment } from "./edit.js";
import { BY_FRAGMENT } from "./fills.js";
import { compileSource } from "./compile.js";
import { readFrom } from "./parser/use.js";
import { eventsBetween, plan } from "./realize.js";
import { levelSeries, valueThen } from "./series.js";
import { expand, writesLevels } from "./use.js";
const level = (x) => String(+x.toFixed(6));
const HEAD = /^&([A-Za-z_][A-Za-z0-9_]*)[\s,]/;
const CLOCK = /^&([A-Za-z_][A-Za-z0-9_]*) (?!\[).*\bstep=(\S+)/;
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
function playedLevels(head, lines, resolve) {
    const clocks = lines.flatMap((l) => {
        const m = CLOCK.exec(l);
        return m ? [{ name: m[1], step: m[2] }] : [];
    });
    const steps = [...new Set(clocks.map((c) => c.step))];
    if (steps.length !== 1)
        return null;
    const bar = lines.some((l) => l.startsWith('&bar ')) ? [] : ['&bar meter("4/4") step=120bpm'];
    const probe = (n) => [`&answer_v s=sine loop=C5`, `&answer_h step=${steps[0]} &answer_v!${n}`, '&answer_out map=sample [&answer_h]'];
    const first = compileSource([...bar, ...lines, ...probe(1)].join('\n'), undefined, { resolve });
    if (!first.ok || first.diagnostics.some((d) => d.severity === 'error'))
        return null;
    const n = clocks.map((c) => first.cells.get(c.name)?.steps ?? 0).reduce((a, b) => (a && b ? (a * b) / gcd(a, b) : 0));
    if (!n)
        return null;
    const r = compileSource([...bar, ...lines, ...probe(n)].join('\n'), undefined, { resolve });
    const p = plan(r, () => 0);
    let at = [];
    for (let span = 2; at.length < n && span <= 2048; span *= 2)
        at = eventsBetween(p, 0, span)
            .filter((e) => e.voice === 'answer_v')
            .slice(0, n)
            .map((e) => e.at);
    if (at.length !== n)
        return null;
    const m = p.seriesOf(head);
    const levels = at.map((t) => level(valueThen(levelSeries(p, m, t, t + 1), t, (x) => x.level)));
    return `&${head} map=amp step=${steps[0]} ${levels.join(' ')}`;
}
export const answeredIn = (text, resolve) => text
    .split('\n')
    .flatMap((l) => {
    const f = readFrom(splitComment(l)[0].trim());
    if (f?.kind !== 'use')
        return [l];
    if (BY_FRAGMENT.has(f.id))
        return expand(l.trim(), resolve).split('\n').filter(Boolean);
    if (!writesLevels(f.id, resolve))
        return [l];
    const lines = expand(l.trim(), resolve).split('\n').filter(Boolean);
    const head = HEAD.exec(l.trim())?.[1];
    const played = head && !/,/.test(l.split(' from ')[0]) ? playedLevels(head, lines, resolve) : null;
    return played ? [played] : lines;
})
    .join('\n');
