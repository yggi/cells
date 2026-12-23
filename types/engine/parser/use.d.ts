/**
 * The `from` line's forms (decision 065): read by the parser, the expansion (`../use.ts`) and a piece file's lockfile.
 * A `use` line (decisions 054, 059) is retired: Migrate stopped reading it (#588), and the parser says so.
 */
/** An id that can be written bare: a word. */
export declare const isWordId: (id: string) => boolean;
/** Does the line start with `use`, the retired form? */
export declare const isUse: (code: string) => boolean;
/**
 * A `from` line (decision 065): `&key from harmonic_minor D`, `&bar from swung_4_4(swing=8n:.64) &tempo`, `&bd, &sd from
 * gm_kit`, `* from gm_kit`; or, with no id, a fragment's signature: `&bar from (&swing) &tempo`.
 */
export type FromForm = {
    readonly kind: 'use';
    /** The fragment's id: a word as written (`gm_kit`), or what the double quotes hold (`"my riff"`). */
    readonly id: string;
    /** The names the line binds (`&key`, `&kick` of `&kick=bd`), each once; null for `*`. */
    readonly names: readonly string[] | null;
    /**
     * What each of `names` takes from the fragment, in the same order (`&bd` of `&kick=bd`; the name itself where the line
     * writes no `=`, decision 075 §3a); null for `*`. The fragment's name is a word of the line, as a keyword is.
     */
    readonly takes: readonly string[] | null;
    /**
     * The attributes written before `from` (`label="my key"`), each a `key=value` as written, or the flag `off` (#686):
     * the head's, where the line takes one; where it takes several, the last one's (`&drums, &drumsOut show=mix from …`).
     */
    readonly head: readonly string[];
    /**
     * Each name's attributes, in the order of `names`, written after it and before its comma or `from` (#684, decision
     * 065 §4): `&drums label="kit", &drumsOut show=mix from …`. Only where the line takes several names and some carry
     * attributes; the last one's are `head`.
     */
    readonly each?: readonly (readonly string[])[];
    /** The named arguments, in parentheses (`swing=8n:.64`), as written; null where there are none. */
    readonly args: readonly {
        readonly name: string;
        readonly value: string;
    }[] | null;
    /** The rest of the line, the main argument as written (a cell's body), or null where there is none. */
    readonly main: string | null;
    /** The processors its voice's notes go through, in order (`through arpeggiator`, decision 148); absent for none. */
    readonly through?: readonly ThroughForm[];
} | {
    readonly kind: 'signature';
    /** The heads (`&bar`). */
    readonly names: readonly string[];
    /** The optional parameters (`&swing`), in the order written. */
    readonly optional: readonly string[];
    /** The main parameter (`&tempo`), or null where there is none. */
    readonly main: string | null;
    /** Its declaration's attributes after it, as written (`style=(&funk | &techno)`, `facet=mode`, `mode=dorian`; decision 089): the repository reads them, the compile none. */
    readonly attributes?: readonly string[];
} | {
    /** A collection's declaration, `* from` with no id (decision 089): its attributes, as written; it compiles to nothing. */
    readonly kind: 'declaration';
    readonly attributes: readonly string[];
};
/** A line's top-level tokens: split at spaces outside quotes and brackets, each with where it starts. */
export declare function topTokens(text: string): {
    readonly text: string;
    readonly at: number;
}[];
/** A text split at its top-level commas (outside quotes and brackets), each part trimmed. */
export declare function commaSplit(inner: string): string[];
/** A token that is an attribute, `key=value`. */
export declare const isAttribute: (token: string) => boolean;
/** The flags a head may carry before `from`, as a cell's line does: `off` (#686: `&bar off from bar &tempo`). */
export declare const HEAD_FLAGS: ReadonlySet<string>;
/** A processor a voice's notes go through (decision 148): its id, and the cells of it the line sets, by keyword. */
export interface ThroughForm {
    readonly id: string;
    readonly args: readonly {
        readonly name: string;
        readonly value: string;
    }[] | null;
}
/** Where a line's `through` starts (its first top-level one, after the line's name), or −1. */
export declare function throughAt(code: string): number;
/** The processors after a line's `through`, each written with its own (`through a through b(x=1)`), read; null where they are malformed. */
export declare function readThrough(clause: string): readonly ThroughForm[] | null;
/** What a malformed `through` is told. */
export declare const THROUGH_FORM = "through names the processor a voice\u2019s notes go through, one after each: &lead loop=C4 from synth through chords through arpeggiator, a cell of the processor\u2019s, or one attribute of it, set in parentheses (through arpeggiator(arp.legato=.3))";
/** Processors written as a line writes them: ` through chords through "my arp"(rate=2)`. */
export declare const throughText: (through?: readonly ThroughForm[]) => string;
/**
 * A `from` line (decision 065), read: a use of a fragment or a signature; null where the line has a top-level `from`
 * after its names and isn't one; undefined where it isn't a `from` line at all (a cell, a `from` line).
 */
export declare function readFrom(code: string): FromForm | null | undefined;
/** A `from` line's left side, written: `&kick=bd, &sd`, or `*` for every name. */
export declare const leftOf: (names: readonly string[] | null, takes?: readonly string[] | null, each?: readonly (readonly string[])[]) => string;
/** What a malformed `from` line is told. */
export declare const FROM_FORM = "A from line says where its cells come from: &key from harmonic_minor D, &bar from swung_4_4(swing=8n:.64) &tempo, &bd, &sd from gm_kit, &kick=bd from gm_kit (the piece\u2019s &kick, the kit\u2019s bd), * from gm_kit; the head\u2019s attributes go before from (&key label=\"\u2026\" from \u2026), each head\u2019s after its name where a line takes several (&drums, &drumsOut show=mix from \u2026), the named arguments in parentheses; with no id, a fragment\u2019s signature: &bar from (&swing) &tempo";
/**
 * What a `use` line is told (decision 065, #588): it is retired, and the line says where its cells come from. It names no
 * `from` line of its own, since only the fragment says whether that is a collection's (`&bd, &sd from gm_kit`) or a
 * template's, with its arguments (`&key from diatonic D`): #406.
 */
export declare const USE_RETIRED = "use is retired (decision 065): a line says where its cells come from, &bd, &sd from gm_kit (a collection, by name) or &key from diatonic(mode=dorian) D (a template, with its arguments)";
