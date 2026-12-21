/** The bytecode's version: a change to the layout or the opcodes, not to the dictionary (its hash says that). */
export declare const BYTECODE_VERSION = 2;
/** The dictionary: every word of the parser's tables, then the line words, each once, in order. */
export declare const DICTIONARY: readonly string[];
/** FNV-1a over the dictionary's words, each ended by a zero: the header's check that writer and reader agree. */
export declare function dictionaryHash(words?: readonly string[]): number;
/**
 * The opcodes, in the low seven bits of a token's first byte; the eighth says a space follows it. 0 and 1 the layout, 2 to
 * 30 the marks, 31 to 39 the tokens with an operand, 40 to 44 a decimal of 1 to 5 fractional digits, 45 to 60 the whole
 * numbers 0 to 15, 61 to 84 the first 24 names, 85 to 126 the short words; 127 is no form, kept for a later version.
 */
export declare const OP: Record<string, number>;
/**
 * The words and attributes a core writes most (counted over the examples' and the seed fragments' cores, 2026-12-18), each
 * an opcode of its own; the rest are `WORD` or `KEY` and an index into the dictionary.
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
/** What a signature's parameter stands for, read from its default's own line (decision 143; I4, never its name: I10). */
export type ParameterKind = 'meter' | 'level' | 'notes' | 'harmony' | 'value';
/** A parameter of the piece's signature: a stand-in a host replaces (`&in`, `&bar`), or a panel's knob (`&cutoff`). */
export interface ParameterEntry {
    readonly name: string;
    readonly kind: ParameterKind;
}
/** What a bytecode says before its body. */
export interface BytecodeHeader {
    readonly version: number;
    readonly dictionary: number;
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
