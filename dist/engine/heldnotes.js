export const MAX_HELD = 16;
const HELD_LINE = /^&held(?=[\s=]|$)/;
export function heldLine(keys) {
    for (const k of keys)
        if (!Number.isInteger(k) || k < 0 || k > 127)
            throw new Error(`a held key is a MIDI key, a whole number from 0 to 127: ${k}`);
    let held = [...new Set(keys)];
    if (held.length > MAX_HELD) {
        const lowest = new Set([...held].sort((a, b) => a - b).slice(0, MAX_HELD));
        held = held.filter((k) => lowest.has(k));
    }
    return held.length ? `&held [${held.map((k) => k - 60).join(',')}]` : '&held ~';
}
export function withHeldNotes(source, keys) {
    const line = heldLine(keys);
    const lines = source.split('\n');
    const at = lines.findIndex((l) => HELD_LINE.test(l));
    if (at >= 0) {
        lines[at] = line;
        return lines.join('\n');
    }
    return `${source.replace(/\n*$/, '')}\n${line}`;
}
