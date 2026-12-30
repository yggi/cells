import type { CellDecl, MapSpec, ParamCells, Ref, Span, StepSpec, StyleSpec } from '../ast';
import { CORE } from '../attributes';
import { LineScanner } from './scanner';
import { type Syntax } from './syntax';
/** What a cell's attributes have set so far, as its line is read. */
interface Body {
    over: Ref | null;
    base: Ref | null;
    shift: number | null;
    step: StepSpec | null;
    map: MapSpec | null;
    stride: number | null;
    env: Ref | null;
    pitch: Ref | null;
    on: Ref | null;
    snap: {
        n: number;
        from?: string;
        at: number;
        len: number;
    } | null;
    show: string | null;
    label: string | null;
    laps: number | null;
    helix: number | null;
    tags: string | null;
    about: Ref[] | null;
    style: StyleSpec | null;
    reach: Record<string, number> | null;
    chance: number | null;
    chanceFrom?: string;
    seed: number | null;
    size: number | null;
    swing: {
        level: string;
        share: number;
    }[] | null;
    bend: {
        level: string;
        table: Ref;
        depth?: number;
        depthMoves?: ParamCells;
    } | null;
    swingMoves: ({
        level: string;
    } & ParamCells) | null;
    legato: {
        level: string;
        share: number;
    }[] | null;
    readonly params: Record<string, number | string>;
    readonly paramSpans: Record<string, Span>;
    readonly paramCells: Record<string, ParamCells>;
    readonly paramClocks: Record<string, StepSpec>;
    /** play=&x^$n or ^n: a gate's move (decision 058), where its caret is (a read head's move is ignored, and warns). */
    playMove: {
        transpose?: number;
        degree?: number;
        shift?: number;
        at: number;
        len: number;
        as: string;
    } | null;
    /** read=&tape (#782): a read head, spelled as a tape's twin of write=; held as play= is, the head's tape. */
    read: {
        at: number;
        len: number;
    } | null;
    /** Where play= is written, for what says it (a read head's is read= now). */
    playAt: number | null;
    /** Where map= is written, for what says it (map=lin is ramp now). */
    mapAt?: number;
}
/** Reads one attribute's value (the scanner is just past `key=`) into the body. */
type Reader = (s: LineScanner, b: Body, word: string, at: number) => void;
/** An attribute's reader, with how it's written and examples (its meaning is in attributes.ts). */
interface Key {
    readonly read: Reader;
    readonly form: string;
    readonly examples: readonly string[];
}
/** The core attributes, each with a syntax of its own: the parser reads a cell's line through this table. */
export declare const KEYS: Readonly<Record<keyof typeof CORE, Key>>;
/**
 * A line's words that may be written as a choice (decision 143, point 6): `word=1` the word, `word=0` its absence, each
 * as a choice's two names say (`gaps=free(1, 0..1, "latch gaps")`): what the line does without it, and with it.
 */
export declare const WORD_CHOICES: {
    readonly off: readonly ["on", "switched off"];
    readonly ramp: readonly ["steps", "ramps from each value to the next"];
    readonly hold: readonly ["notes", "holds its values, starting no notes"];
    readonly mirror: readonly ["once", "plays there and back"];
    readonly gaps: readonly ["latch", "rests where the harmony rests"];
    readonly edge: readonly ["round", "holds a ramp’s last value to the end of its lap"];
    readonly tie: readonly ["strike", "holds a tone two steps share"];
    readonly lead: readonly ["jump", "leads each tone to the octave nearest the chord before"];
    readonly each: readonly ["lowest", "builds a chord on every note held"];
};
/** The lines' own syntax: what a line is, comments, continuing, off. */
export declare const LINE_SYNTAX: readonly Syntax[];
/** A cell's body: attributes and braid, up to the end of the scanner's text. */
export declare function parseBody(s: LineScanner, head: Ref): CellDecl;
export declare function parseCell(s: LineScanner): CellDecl;
export {};
