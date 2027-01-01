import { type ParameterEntry } from '../parameters';
/** The bytecode's version: a change to the layout or the opcodes, the short words among them. A new word of the language is none. */
export declare const BYTECODE_VERSION = 3;
/** The words a core may write: every word of the parser's tables, then the line words, each once, in order. A reader's list of what it may meet; no bytecode refers to it. */
export declare const DICTIONARY: readonly string[];
/**
 * The opcodes, in the low seven bits of a token's first byte; the eighth says a space follows it. 0 and 1 the layout, 2 to
 * 30 the marks, 31 to 38 the tokens with an operand, 39 to 43 a decimal of 1 to 5 fractional digits, 44 to 59 the whole
 * numbers 0 to 15, 60 to 83 the first 24 names, 84 to 126 the short words; 127 is no form, kept for a later version.
 */
export declare const OP: Record<string, number>;
/**
 * The words and attributes that save the most bytes as an opcode of their own, each a byte a use and its place in the
 * pool, counted over the native vectors' cores (every example, seed instrument and processor, 2027-01-01); the rest are
 * `WORD` or `KEY` and an index into the piece's own words. Recounting them is a new version, never a silent change.
 */
export declare const SHORT_WORDS: readonly string[];
/** Each opcode's form, as a reader names it when it refuses one. */
export declare const FORMS: Readonly<Record<number, string>>;
/** An instrument head's interface (decision 123): its range as MIDI notes, low and high, and its `oneshot=`. */
export interface InstrumentEntry {
    readonly name: string;
    readonly range?: readonly [number, number];
    readonly oneshot?: number;
}
/** What a control is, as a device draws it: a number, one of named choices, a note by name, a braid left free, a text. */
export type ControlKind = 'number' | 'choice' | 'note' | 'braid' | 'text';
/**
 * A control a device binds (decision 143): `controlsOf`'s, so a device draws it without parsing the body. Its address is
 * stable under edits elsewhere (`arp/param:legato`, `steps/braid`); a braid's steps as written, its length `hi`.
 */
export interface ControlEntry {
    readonly address: string;
    readonly kind: ControlKind;
    readonly value: number;
    readonly lo: number;
    readonly hi: number;
    readonly unit: string;
    /** Moved while the piece plays, with no compile (decision 122). */
    readonly played: boolean;
    /** A whole number: a count, an index, a turn. */
    readonly whole: boolean;
    /** A knob that multiplies as it turns (a frequency, a rate). */
    readonly log: boolean;
    readonly choices?: readonly string[];
    readonly braid?: string;
    readonly text?: string;
}
export type { ParameterEntry, ParameterKind } from '../parameters';
/** What a bytecode says before its body. */
export interface BytecodeHeader {
    readonly version: number;
    readonly profile: number;
    readonly cells: string;
    readonly instruments: readonly InstrumentEntry[];
    readonly parameters: readonly ParameterEntry[];
    readonly controls: readonly ControlEntry[];
}
/** The options of `encode`: the cells version that cored the text. */
export interface EncodeOptions {
    readonly cells?: string;
}
/** The least profile of yggi/microcell#61 a core needs, and the first word or mark that needs it. */
export declare function profileNeeds(core: string): {
    profile: number;
    why?: string;
};
/** A core text as bytecode (decision 139). */
export declare function encode(core: string, options?: EncodeOptions): Uint8Array;
/** A bytecode's header, its pools and tables read, its body not. */
export declare function header(bytes: Uint8Array): BytecodeHeader;
/** A bytecode as its core text (decision 139): `decode(encode(core)) === core`. An opcode this reader lacks is refused by its number. */
export declare function decode(bytes: Uint8Array): string;
