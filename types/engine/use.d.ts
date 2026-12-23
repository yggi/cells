import { type FromForm } from './parser/use';
import type { Diagnostic, Span } from './ast';
import type { CompileOptions, Origin, Resolve, Take } from './program';
/** The key a braid fill's arguments are recorded by in a lockfile: a hash of their core, each name with its text (085 §8.2). */
export declare const argsHash: (args: Readonly<Record<string, string>>) => string;
/** How deep `from` lines nest: a kit in a groove in a section in a piece is 3. */
export declare const FROM_DEPTH = 8;
/**
 * A part of a document (decision 082): the signature that names `head` (bare), then every line its heads and optional
 * parameters read, wherever it sits, taken through the closure as a collection's names are; never its main parameter's
 * line (the document's own, what it plays with as a piece), nor another signature's. A text of one signature is its
 * own part. Null where no signature names the head.
 */
export declare function partOf(text: string, head: string): string | null;
/**
 * What a document gives a part to play with (#703): the document's own lines for the part's main parameter, with the
 * lines they read, taken through the closure as `partOf` takes a part's (`&key from diatonic(mode=ionian) C`). The
 * lines `partOf` leaves out, since they are the document's, what it plays with as a piece. Empty where the document
 * is one part, or the part has no main parameter, or the document doesn't define it; null where no signature names the head.
 */
export declare function givenOf(text: string, head: string): string | null;
/** A line that takes a fragment over a name (#692): the id it takes and its named arguments, as written (`ternary`, `{ answer: '&wonder' }`). */
export interface UseOver {
    readonly id: string;
    readonly args: Readonly<Record<string, string>>;
}
/**
 * Each line of a text that takes a fragment with `&head` as its main argument (attributes on it aside), in the order written (#692): how a
 * document plays its part, such as Kinderlieder's `&twinkleSong from ternary(answer=&wonder) &twinkle`, which takes
 * `ternary` over `&twinkle`, `&wonder` its answer.
 */
export declare const usesIn: (text: string, head: string) => UseOver[];
/** The heads of each signature a text holds, in the order written: one entry a part (decision 082). */
export declare const partsOf: (text: string) => string[][];
/** Does this text have a `from` line? (Cheap: a text without one compiles as it always has.) */
export declare const hasFrom: (text: string) => boolean;
/** A fragment's signature (decision 065): what its `from` line with no id declares; null for a collection, which has none. */
/** The heads every signature line of a text names (`&cycle from &day` gives `&cycle`): the cells a template defines. */
export declare const signatureHeads: (text: string) => string[];
export declare function signatureOf(text: string): Extract<FromForm, {
    kind: 'signature';
}> | null;
/** A fragment's text without its signature: its lines, as a host that puts them on a workbench by hand reads them. */
export declare const bodyOf: (text: string) => string;
/** A fragment's `e1:` hash: its text up to layout (its lines' code, one to a line; decision 050's E1). What lockfiles recorded before decision 089. */
export declare const fragmentHashE1: (text: string) => string;
/**
 * A fragment as a piece receives it (decision 089 §8; the note 405's "E2 corrected"): its lines' code (comments aside,
 * whitespace collapsed), each declaration's association left out (`withoutAssociation`) and a declaration written twice
 * once; a template's own names numbered in the order it declares them (`&#1`, `&#2`), but those its signature declares
 * (its heads and parameters, what a piece names); a collection's cells by their names, since a piece takes them by name
 * (`&bd from gm_kit`); and each run counted as the core counts it (`x x` as `x!2`, decision 077 §3). What `e2:` hashes.
 * Normalise's respellings (E3) are a later rung: they need the fragment compiled, and a hash is read while one compiles.
 */
export declare function identityText(text: string): string;
/** What a fragment is, cell by cell (#945, decision 106). */
export interface Identity {
    /** `e3:` and the hash of its cells' identities, sorted. */
    readonly hash: string;
    /** Each name it defines that is no part of its interface, bare, with its cell's identity. */
    readonly cells: ReadonlyMap<string, string>;
}
/**
 * A fragment as the identity reads it (decision 106, E4's reading of #49): each declaration's code as a piece receives it
 * (`identityText`: association out, runs counted), without what no listener hears (`withoutMetadata`), and each cell of its
 * own (a template's private names; a collection's and a signature's stay by name, as a piece takes them) as the hash of its
 * code with every name it reads of its own replaced by that cell's identity, in turn: no name, no order, no label. The
 * fragment's hash is its lines' codes, so read, sorted. A cycle reads as `↺`. With `names: 'free'` a collection's cells are
 * no one's interface either (the learned layer files a kit renamed as the kit: `sameText`).
 */
export declare function identityOf(text: string, names?: 'interface' | 'free'): Identity;
/** A fragment's `e2:` hash (decision 089 §8): what a lockfile recorded until `e3:`, still checked as it was, and what the fit's ids are named from. */
export declare const fragmentHashE2: (text: string) => string;
/** A fragment's hash, `e3:` (decision 106): the hash of its cells' identities (`identityOf`). */
export declare const fragmentHash: (text: string) => string;
/** Whether a recorded hash is a text's: an `e1:` read as `e1:` (what a lockfile wrote before decision 089), an `e2:` as `e2:` (before decision 106), any other as `e3:`. */
export declare const hashIs: (recorded: string, text: string) => boolean;
/**
 * Does a line read this name as a value, not as a sound: in an attribute (`over=&key`, `step=&tempo`), a generator's or
 * an operation's arguments (`scale(dorian, &tonic)`), or through an operator (`&call^-2`, `&g[0:3]`)? A step of a braid
 * or a term of a mix (`&bd`, `&cp:0:.6`, `[&kick * &level]`) is a sound: the kit's vocabulary, read by name (decision 065 §3).
 */
export declare function readsAsValue(code: string, name: string): boolean;
/**
 * A fragment's text as its id resolves under a lockfile, and its hash: the one recorded where the text is still it (at an
 * earlier rung too, decision 106), else its own; `changed` where the lockfile's was another. Null where the id resolves to nothing.
 */
export declare function resolvedHash(id: string, { resolve, locked }: CompileOptions): {
    readonly text: string;
    readonly hash: string;
    readonly changed: boolean;
} | null;
/** The expansion of a text, as the compiler reads it. */
export interface Expansion {
    /** The piece's own text as written, then the used lines (so the piece's lines keep their numbers). */
    readonly text: string;
    /** Its `from` lines, compiled: what each resolved to, gave and was overridden in. */
    readonly takes: readonly Take[];
    /** Every name a `from` line gave (bare). */
    readonly given: ReadonlySet<string>;
    /** What the expansion says: an unresolved id, a cycle, a depth past `FROM_DEPTH`, a collision, a changed version. */
    readonly diagnostics: readonly Diagnostic[];
    /** For each line of `text` past the piece's own, the `from` line it came through. */
    readonly through: (line: number) => Span | null;
    /** Where each line it added came from, by the name it declares (`Origin`, #639). */
    readonly origins: ReadonlyMap<string, readonly Origin[]>;
}
/** The expansion of a text (see the module's comment), its `use` and `from` lines resolved by `options`. */
export declare function expansion(text: string, { resolve, locked, plugins: theirs, answers: lockedAnswers }?: CompileOptions): Expansion;
/**
 * A piece's expansion written out (decision 054; #177's `inline`, Cell studio's "write out"): its own lines, its `use`
 * lines gone, then the used lines it doesn't define. A `use` that doesn't resolve stays, so nothing is lost.
 */
export declare function expand(text: string, resolve: Resolve, locked?: CompileOptions['locked'], plugins?: CompileOptions['plugins']): string;
/**
 * Whether a fragment writes levels alone: no main, and every head a voiceless mix (decision 079), as `metric_accent`'s
 * `&accent [&floor * (&weight >= &cut) + …]` (#1248). Its lines are a groove's levels, not a part to leave out.
 */
export declare function writesLevels(id: string, resolve: Resolve): boolean;
