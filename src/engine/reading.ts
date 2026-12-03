/**
 * The reading's lines (#715, #917): what cells adds to a text compiled with `CompileOptions.reading`, so a frontend reads its
 * bar starts and chords from the plan (`readOf`, `readback.ts`) with no line of its own. A cell stepping `1m` through a
 * voice on C4, and the chord cell named through another, each at gain 0 (heard nowhere: `Played.unheard`) and sent on no
 * MIDI channel (`routable` leaves the reading's voices out): the text's own notes are as they were. Their names are clear
 * of every word the text writes. Pure.
 */

/** The reading a compile is asked for (`CompileOptions.reading`): the cell to read as a chord (`&harm` or `harm`), if any. */
export interface ReadingOption {
  readonly chord?: string;
}

/** The reading a plan was compiled with (`CompileResult.reading`): the voices its bar starts and chords sound on. */
export interface ReadingVoices {
  /** The voice the bar tap sounds on. */
  readonly bars: string;
  /** The voice the chord cell sounds on, or null where none is read (none named, or none the text defines). */
  readonly chords: string | null;
}

/** A name no word of the text is: `base`, else `base2`, … */
const unused = (taken: ReadonlySet<string>, base: string): string => {
  let name = base;
  for (let k = 2; taken.has(name); k++) name = `${base}${k}`;
  return name;
};

/**
 * The reading's lines for a text, and the voices they sound on: with the chord's lines only where `readChord`. Where the text
 * writes a card (`card`), each line is a sound card of its own; where it writes none, they are sounds the built-in card plays,
 * since a card of theirs would leave the text's sounds with none.
 */
export function readingLines(text: string, { chord }: ReadingOption, readChord = true, card = true): { lines: string[]; voices: ReadingVoices } {
  const taken = new Set(text.match(/[A-Za-z_]\w*/g) ?? []);
  const tap = unused(taken, '_barTap');
  const barV = unused(taken, '_barV');
  const chordV = unused(taken, '_chordV');
  const bars = unused(taken, '_bars');
  const chords = unused(taken, '_chords');
  const cell = chordCell(chord);
  const read = readChord && cell !== undefined;
  const sample = card ? ' map=sample' : '';
  const lines = [
    `&${tap} step=1m 0`,
    `&${barV} loop=C4 gain=0`,
    `&${bars}${sample} [&${tap} * &${barV}]`,
    ...(read ? [`&${chordV} loop=C4 gain=0`, `&${chords}${sample} [&${cell} * &${chordV}]`] : []),
  ];
  return { lines, voices: { bars: barV, chords: read ? chordV : null } };
}

/** The chord cell's name, without its `&`. */
export const chordCell = (chord: string | undefined): string | undefined => chord?.replace(/^&/, '');
