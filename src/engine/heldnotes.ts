/**
 * Live held notes into a piece (decision 128, #1053): the keys a player holds now, written as the line an import of the
 * same notes writes (decision 119), `&held`, a stack in the order struck as semitones from C4, or a rest where none is
 * held. A host writes it at each key struck or let go and loads the text (`createPlayer`'s `load`): the player swaps it
 * in at the next window, its beat kept, and a line that reads `over=&held` (an arpeggiator, `held_arp`) follows the
 * hands. The text stays the one source of truth: what plays is what is written, and Keep writes it as it is.
 * Pure.
 */

/** The most notes a stack holds, as the import's (decision 119 §5): past it, the lowest. */
export const MAX_HELD = 16;

/** A line that starts `&held`, written or imported: its head, then a space, `=` or the end. */
const HELD_LINE = /^&held(?=[\s=]|$)/;
const HELD_LEVEL = /^&heldLevel(?=[\s=]|$)/;

/**
 * The `&held` line of the keys held now (MIDI keys, 0–127, in the order struck): `&held [0,4,7]`, each key less 60,
 * or `&held ~` for none. A key struck again while held counts where it was first struck; past `MAX_HELD`, the lowest.
 */
export function heldLine(keys: readonly number[]): string {
  for (const k of keys) if (!Number.isInteger(k) || k < 0 || k > 127) throw new Error(`a held key is a MIDI key, a whole number from 0 to 127: ${k}`);
  let held = [...new Set(keys)];
  if (held.length > MAX_HELD) {
    const lowest = new Set([...held].sort((a, b) => a - b).slice(0, MAX_HELD));
    held = held.filter((k) => lowest.has(k));
  }
  return held.length ? `&held [${held.map((k) => k - 60).join(',')}]` : '&held ~';
}

/**
 * The `&heldLevel` line of the keys held now (decision 119's, live): the loudest of their velocities (MIDI, 1–127) on
 * the square law MIDI out reads a gain by, `(v/127)²`, to two digits, as the import writes it; `&heldLevel map=amp 0`
 * where none is held. A line multiplied by it plays at the level the keys were struck at.
 */
export function heldLevelLine(velocities: readonly number[]): string {
  for (const v of velocities) if (!(v >= 0 && v <= 127)) throw new Error(`a velocity is a MIDI velocity, 0 to 127: ${v}`);
  const loudest = velocities.length ? Math.max(...velocities) : 0;
  return `&heldLevel map=amp ${Number(((loudest / 127) ** 2).toFixed(2))}`;
}

/** The text with `line` in place of the line `head` matches, or added at its end. */
function put(source: string, head: RegExp, line: string): string {
  const lines = source.split('\n');
  const at = lines.findIndex((l) => head.test(l));
  if (at >= 0) {
    lines[at] = line;
    return lines.join('\n');
  }
  return `${source.replace(/\n*$/, '')}\n${line}`;
}

/**
 * The text with the keys held now as its `&held` line (`heldLine`): the line it writes replaced, an imported one
 * included, or added at its end where it writes none. With their velocities (in the keys' order), its `&heldLevel`
 * line too (`heldLevelLine`). Every other line is as it was, so a load of it moves nothing else (L1).
 */
export function withHeldNotes(source: string, keys: readonly number[], velocities?: readonly number[]): string {
  if (velocities && velocities.length !== keys.length) throw new Error(`a velocity for each key: ${keys.length} keys, ${velocities.length} velocities`);
  const held = put(source, HELD_LINE, heldLine(keys));
  return velocities ? put(held, HELD_LEVEL, heldLevelLine(velocities)) : held;
}
