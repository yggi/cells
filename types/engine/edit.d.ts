/** Split a line into code and its trailing comment (`//`, or `#` at start / after a space; neither inside quotes). */
export declare function splitComment(line: string): [string, string];
/** A line's code at its first `through` (decision 148): what the voice is, and the processors its notes go through ('' for none). */
export declare function splitThrough(code: string): [string, string];
/** 0-based index of the line declaring &name, or -1. */
export declare function declLine(source: string, name: string): number;
/** One word of code from `i`, brackets, parentheses and quotes kept whole, and where it ends. */
export declare function wordAt(code: string, i: number): {
    text: string;
    end: number;
};
/** An attribute's value as written: its first word (`70..4800`, `800`, `&lfo`), the cells it is multiplied by, and where it lies. */
export interface AttrValue {
    readonly base: string;
    readonly factors: readonly string[];
    readonly start: number;
    readonly end: number;
}
/**
 * `key=`'s value on a line of code, whole: its first word and every ` * term` after it, as the parser reads a moving
 * parameter (`lpf=70..4800 * &eg * &lfo`: sound.md, *Parameters as cells*); null where it isn't written (#470). A
 * frontend that sets a moving parameter's range and keeps its cells writes `[base, ...factors].join(' * ')` back.
 */
export declare function attrValue(code: string, key: string): AttrValue | null;
/**
 * Set (or with null, remove) a `key=value` attribute on &name. New attributes go right after the name; on a template's copy,
 * its head's, before `from` (`&gypsy show=braid from gypsy &key`).
 */
export declare function setAttr(source: string, name: string, key: string, value: string | null): string;
/** Respell a `key=` on &name as `to=`, its value and place kept (an alias as ours: cutoff=800 → lpf=800); on a template's copy, its head's. */
export declare function renameAttr(source: string, name: string, from: string, to: string): string;
/**
 * shift=n on &name (0 removes it). A circle of fifths turned by its own argument (`fifths(1)`, `fifths(G)`, no `shift=`)
 * is turned there: by name if it was written by name, `fifths()` at 0.
 */
export declare function setShift(source: string, name: string, shift: number): string;
/** `off` on &name. */
export declare const setOff: (source: string, name: string, off: boolean) => string;
/**
 * Why `setOff` can't switch &name off or on, or null where it can (#686): a collection's cell has no line of its own to
 * carry it until `takeIn` writes one. A template's head, alone on its line or among several, carries it after its name
 * (#684: `&drums, &drumsOut off from …`). A frontend asks before it toggles, so a toggle that can't is said, not silently dropped.
 */
export declare function offProblem(source: string, name: string): string | null;
/** Split code into words at whitespace outside brackets, parentheses, alternations and quotes (`[0, 4, 7]`, `<0 2>`, `label="a b"` stay one word). */
export declare function splitWords(code: string): string[];
/** Does &name's declaration continue onto further lines (a mix written over several)? */
export declare function spansLines(source: string, name: string): boolean;
/** The words of &name's declaration: head (`&name`), attributes (`key=value`, `off`), braid. */
export declare function declWords(source: string, name: string): {
    head: string[];
    attrs: string[];
    braid: string[];
} | null;
/**
 * The attributes of &name as written: key → value text (`off` → ''). On a template's copy, its head's, written before
 * `from` (`&bar swing=8n:2/3 from bar &tempo`): the read side of what `setAttr`, `setOff` and `setFlag` write (#1019).
 */
export declare function attrsOf(source: string, name: string): Map<string, string>;
/**
 * Replace &name's braid with these tokens (attributes and comment stay). An empty list leaves it blank. A braid left
 * free stays free: `free(0 2 4)` becomes `free(<tokens>)`, its default rewritten.
 */
export declare function setBraid(source: string, name: string, braid: readonly string[]): string;
/**
 * How &name reads its values (#1027's (a)): null, its steps are events (notes, in a product with a voice); `hold`, a held
 * signal; `ramp`, a ramped one, coming round to the lap's first step; `ramp edge`, a ramp that holds its last (#1180). One
 * slot of four, so setting one clears the others (and a `map=lin` with them).
 * Its clock is `setTiming`'s: `loop=` no longer holds by itself.
 */
export declare function setReading(source: string, name: string, reading: 'hold' | 'ramp' | 'ramp edge' | null): string;
/** step= and loop= are one setting written two ways: setting one clears the other. */
export declare function setTiming(source: string, name: string, key: 'step' | 'loop', value: string | null): string;
/** Remove &name's declaration (with any continuation lines). */
export declare function deleteCell(source: string, name: string): string;
/** Cells that mention &name somewhere in their declaration (they'd break if it went). */
export declare function usersOf(source: string, name: string): string[];
/** A fresh name: cell1, cell2, … (the first not taken). */
export declare function freshName(source: string, stem?: string): string;
/** Append a new, blank cell — the chromatic default — and return its name. */
export declare function addCell(source: string): {
    source: string;
    name: string;
};
/** A valid, free name for a cell? Returns why not, or null if fine. */
export declare function nameProblem(source: string, name: string, current?: string): string | null;
/** Rename &from to &to: its declaration and every reference to it (comments are left as written). */
export declare function renameCell(source: string, from: string, to: string): string;
/**
 * Split a token in two: `x@n` shares its length between two (`x@2` → `x x`),
 * anything else is doubled (`x` → `x x`, one step longer).
 */
export declare function splitToken(token: string): [string, string];
/** Replace the text at a span (1-based line and column) of the source. */
export declare function replaceSpan(source: string, span: {
    line: number;
    col: number;
    len: number;
}, text: string): string;
/** A free(…) with a new value, written back where it stands (a marking becomes explicit). */
export declare function setFree(source: string, spec: {
    value: number;
    unit: string;
    lo: number;
    hi: number;
    span: {
        line: number;
        col: number;
        len: number;
    };
    labels?: readonly string[];
    label?: string;
    text?: string;
    byName?: true;
    braid?: string;
}, value: number | string): string;
/** A `from` line taking `id` with arguments given (`name=value`, as written): each replaced where the line gives it, else added. */
export declare function withFromArgs(line: string, id: string, args: readonly (readonly [string, string])[]): string;
/** A line whose `n`th processor (`through arpeggiator`, from 0, decision 148) is given arguments, as `withFromArgs` gives a from line's. */
export declare function withThroughArgs(line: string, n: number, args: readonly (readonly [string, string])[]): string;
