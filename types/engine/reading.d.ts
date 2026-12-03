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
/**
 * The reading's lines for a text, and the voices they sound on: with the chord's lines only where `readChord`. Where the text
 * writes a card (`card`), each line is a sound card of its own; where it writes none, they are sounds the built-in card plays,
 * since a card of theirs would leave the text's sounds with none.
 */
export declare function readingLines(text: string, { chord }: ReadingOption, readChord?: boolean, card?: boolean): {
    lines: string[];
    voices: ReadingVoices;
};
/** The chord cell's name, without its `&`. */
export declare const chordCell: (chord: string | undefined) => string | undefined;
