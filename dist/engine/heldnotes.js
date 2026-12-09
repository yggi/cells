export const MAX_HELD = 16;
const HELD_LINE = /^&held(?=[\s=]|$)/;
const HELD_LEVEL = /^&heldLevel(?=[\s=]|$)/;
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
export function heldLevelLine(velocities) {
    for (const v of velocities)
        if (!(v >= 0 && v <= 127))
            throw new Error(`a velocity is a MIDI velocity, 0 to 127: ${v}`);
    const loudest = velocities.length ? Math.max(...velocities) : 0;
    return `&heldLevel map=amp ${Number(((loudest / 127) ** 2).toFixed(2))}`;
}
function put(source, head, line) {
    const lines = source.split('\n');
    const at = lines.findIndex((l) => head.test(l));
    if (at >= 0) {
        lines[at] = line;
        return lines.join('\n');
    }
    return `${source.replace(/\n*$/, '')}\n${line}`;
}
export function withHeldNotes(source, keys, velocities) {
    if (velocities && velocities.length !== keys.length)
        throw new Error(`a velocity for each key: ${keys.length} keys, ${velocities.length} velocities`);
    const held = put(source, HELD_LINE, heldLine(keys));
    return velocities ? put(held, HELD_LEVEL, heldLevelLine(velocities)) : held;
}
