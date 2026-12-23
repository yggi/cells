import { parse } from "./parser/index.js";
import { signatureOf } from "./use.js";
export const playsInput = (d) => String(d.params.s).startsWith('input(');
function kindOf(d) {
    if (!d)
        return 'value';
    if (playsInput(d))
        return 'sound';
    const b = d.braid;
    if (b.kind === 'list' && b.perBeat !== undefined)
        return 'meter';
    if (d.map?.kind === 'amp')
        return 'level';
    if (b.kind === 'list' && b.tokens.length === 1 && b.tokens[0].atom.kind === 'mix')
        return 'notes';
    if (!d.step && b.kind === 'list' && b.tokens.length === 1 && b.tokens[0].atom.kind === 'note')
        return 'value';
    return 'harmony';
}
export function parametersOf(text) {
    const sig = signatureOf(text);
    if (!sig)
        return [];
    const decls = new Map(parse(text).cells.map((d) => [d.name, d]));
    const bare = (n) => n.replace(/^&/, '');
    return [...sig.optional, ...(sig.main ? [sig.main] : [])].map(bare).map((name) => ({ name, kind: kindOf(decls.get(name)) }));
}
