/**
 * Every attribute a cell's line can carry (`key=value`), in one table: what it
 * means, what it takes, what it acts on and where it is documented. The parser,
 * the compiler, the node editor and the docs test read it from here.
 */
/**
 * What a cell is, as far as an attribute cares. A cell can be several: a meter
 * with a motor is a `clock` and a `motor`.
 */
export type Role = 'voice' | 'clock' | 'driven' | 'motor' | 'tape' | 'head' | 'resonator' | 'scope' | 'law' | 'card' | 'note' | 'carrier' | 'modulator' | 'gate' | 'section' | 'performer' | 'selector';
export interface Attribute {
    /** What it means, as the node editor shows it. */
    readonly help: string;
    /** The page under docs/language/ that explains it (the docs test checks `key=` is written there). */
    readonly doc: string;
    /** What it takes, beyond its own syntax: `number` (or free()), `word` (a name), `cell` (&x). */
    readonly value: 'number' | 'word' | 'cell' | 'syntax';
    /** The roles it acts on; anywhere else it does nothing (a warning). Absent: any cell. */
    readonly on?: readonly Role[];
    /** How it is written, where that is more than its value (`swing=8n:.67`); absent: from `value`. */
    readonly form?: string;
    /** It makes the cell a voice (a sound parameter). */
    readonly voice?: true;
    /** It can move: lpf=&sweep, lpf=200..3000 * &fenv. A numeric one that doesn't says why (`stillBecause`). */
    readonly moves?: true;
    /** It takes values below 0 (a threshold in dB, a gain that inverts): any other that moves is held at 0. */
    readonly signed?: true;
    /**
     * It is a length, in seconds, and takes any time as one (decision 154): a tap (8n), a clock's step (&bar*2), its lap
     * (cycle(&bar)), a rate (120bpm). `alone`: so is a cell alone, whatever it holds (delaytime=&bar); `counted`: a cell alone
     * is its values, but for one that has none, a rate or a meter.
     */
    readonly clock?: 'alone' | 'counted';
    /** It is a frequency or a rate, in Hz (lpf=1200, wanderhz=.5): its slider over a wide range runs on a log scale. */
    readonly hz?: true;
    /** Not in the reference: one only a built-in plugin-fragment's block writes (`law=`): what says it now. */
    readonly old?: string;
    /** Named before it is built (some of its values warn and play as the default): in the reference, taught on no tier yet. */
    readonly stub?: true;
    /** Sent on MIDI, not heard (decision 125): a voice's program, bank and controllers, which the device reads. */
    readonly midi?: true;
    /** One of a family written with a number (`cc74=`): the reference, the docs and the messages name the family (`ccN`). */
    readonly family?: string;
}
/** The attributes with a syntax of their own (the parser reads each): every cell can carry these. */
export declare const CORE: Readonly<Record<string, Attribute>>;
/**
 * Strudel's and dough's other names for parameters that mean the same here, in the same units (decision 027,
 * #337): each reads as ours. The text keeps what was written; the parser and everything after it see ours, so an
 * alias and its name on one line are one parameter given twice. Strudel's registerControl lists
 * (`@strudel/core/controls.mjs`) and dough's (`dough.h`); left out, because the meaning or the scale differs:
 * `size` `sz` `roomsize` `rsize` (a reverb's size; size= is how large a cell is drawn), `dist` (Strudel's
 * distort, on another scale than ours), `fm` `fmi` `fmh` (Strudel's FM is a number on the carrier; ours names a
 * cell, its ratio= on the modulator), `vel` `velocity` (a gate's old spelling here), `att` `dec` `sus` `rel` and
 * the filter envelopes (an envelope is a cell). Strudel's `clip` is its `legato`, read as ours with a warning (the parser), for Normalise to rewrite (#94, #28).
 */
export declare const PARAM_ALIASES: Readonly<Record<string, string>>;
/** A parameter's own name for a key as written: ours for an alias (cutoff → lpf), the key itself otherwise. */
export declare const canonicalParam: (key: string) => string;
/** Every attribute: the core ones, then the parameters. */
/**
 * What acts on a sound whoever makes it (decision 149): on a voice's notes, on what a mix sums (decision 067) and on what a
 * tape's head reads (decision 116). A tape's wear (tone=, drive=, hiss=) is the medium's, each pass a generation more.
 */
export declare const PROCESSORS: ReadonlySet<string>;
/** A sound tape's wear, which a tape of notes ignores (decision 116): said where written there. */
export declare const NOTE_TAPE_IGNORES: readonly string[];
/** The highest controller a voice can send (decision 125): 120 to 127 are MIDI's channel mode messages, not a device's knobs. */
export declare const LAST_CC = 119;
export declare const PARAMS: Readonly<Record<string, Attribute>>;
/** Parameters MIDI sends and the sound doesn't read (decision 125): a note's own tracks leave them out. */
export declare const SENT_PARAMS: ReadonlySet<string>;
/** The parameters as a reader is told them: a family (cc0= … cc119=) once, as its name (`ccN`). */
export declare const paramNames: () => string[];
export declare const ATTRIBUTES: Readonly<Record<string, Attribute>>;
/** Parameters that name a cell (fm=&op, write=&melody …): the parser reads a reference. */
export declare const CELL_PARAMS: ReadonlySet<string>;
/** Parameters that are lengths: they take any time as well as seconds (delaytime=&bar*2, glide=8n). */
export declare const TIME_PARAMS: ReadonlySet<string>;
/** The lengths a cell alone is the clock of, whatever it holds: delaytime=&bar. On any other length it is its values. */
export declare const CLOCKED_PARAMS: ReadonlySet<string>;
/** An envelope's slots that are lengths. */
export declare const TIME_SLOTS: ReadonlySet<string>;
/** Attributes that can move (given by cells): lpf=&sweep, lpf=200..3000 * &fenv, pitch=0..30 * &drop. */
export declare const MOVING_PARAMS: ReadonlySet<string>;
/** Why a number stays as written (decision 151): what is made of it once, by what it acts on; null for one that moves, or isn't a number. */
export declare function stillBecause(key: string): string | null;
/**
 * The moving parameters a renderer turns live (decision 123): a knob that multiplies one of these is turned without a
 * load. A voice's or an instrument's processors, its place aside; a resonator's ring and mallet (#1185).
 */
export declare const LIVE_KNOBS: ReadonlySet<string>;
/** Parameters that make a cell a voice; the rest are a physical cell's (motor=, write=, scope= …) and make none. */
export declare const VOICE_PARAMS: ReadonlySet<string>;
/**
 * The sound parameters that make a cell a voice: all of a voice's but `pan=`, which a line may carry too, as `legato=`
 * (#739): the place of the notes it plays. A cell with pan= alone is no voice.
 */
export declare const VOICE_MAKERS: ReadonlySet<string>;
/** A read head: play= (or read=) naming a tape, with no braid of notes, which would make it a gate. */
export declare const isHeadDecl: (d: {
    readonly params: Readonly<Record<string, unknown>>;
    readonly gate?: unknown;
}) => boolean;
/**
 * Do a cell's own sound parameters make it a voice? A read head's never do: a head takes a voice's processors
 * (`PROCESSORS`, decision 116) and stays a head.
 */
export declare const makesVoice: (d: {
    readonly params: Readonly<Record<string, unknown>>;
    readonly gate?: unknown;
} | undefined) => boolean;
/** A line's own parameters, its timing (legato= swing= beat= …), acting on a clocked or driven line and never on a voice; not a motor's. */
export declare const LINE_PARAMS: ReadonlySet<string>;
/** What a line is played as by the default performer (part= role=, decision 075): a word about the line, which makes it no kit's member and keeps a stack a stack (#708). */
export declare const PLAYED_AS: ReadonlySet<string>;
/**
 * The attributes no listener hears, and no identity reads (#945, decisions 098, 106): how a cell is drawn (`label=` `show=` `size=`
 * `about=` `tags=`), what it is played as (`part=` `role=`), and an instrument's `range=` (advice to a frontend, decision 123
 * item 2; `instrumentOf` reads it from the text). One list: the core cuts them (`toCore`), a measure of structure
 * counts them free, and a cell's identity (its draws, its fragment's hash) leaves them out.
 */
export declare const NOT_HEARD: ReadonlySet<string>;
/**
 * Does a cell's line give it a parameter of a kit's member: any but a line's own (legato= on a part makes it no voice, so
 * a braid splicing it, or a gate playing it moved, &bassline^$-12, is no kit: #282), or what it is played as (part=bass
 * on that line, #708).
 */
export declare const memberParams: (params: Readonly<Record<string, unknown>>) => boolean;
/** Who an attribute acts on, in words: "a voice", "a tape or a read head". */
export declare function rolesText(on: readonly Role[]): string;
/** The nearest attribute to a misspelt one (one or two edits away), or null. */
export declare function nearestAttribute(word: string): string | null;
/** The filters' models `ftype=` names (decision 074), at superdough's numbers for them: 0 `12db`, 1 `ladder`, 2 `24db`. */
export declare const FILTER_MODELS: readonly ["12db", "ladder", "24db"];
export type FilterModel = (typeof FILTER_MODELS)[number];
/** A `ftype=` as written, as its model: a word, or superdough's number for one; null for neither. */
export declare function filterModel(v: number | string | undefined): FilterModel | null;
