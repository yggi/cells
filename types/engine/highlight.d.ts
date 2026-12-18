/**
 * The code's tokens, for colouring an editor: a small scanner that follows the language's own rules (a # starts a comment
 * at a line's start or after a space; quoted text is one piece), not the parser, so it colours code that doesn't parse
 * too. One highlighter for every frontend: Cell studio's editor and the docs site's blocks (decision 137) read it as
 * `@yggi/cells/engine/highlight`. Lifted from yggi/cell-studio src/ui/highlight.ts @ 797c578.
 */
export type Kind = 'comment' | 'string' | 'ref' | 'attr' | 'func' | 'note' | 'num' | 'rest' | 'mod' | 'word' | 'punct' | 'space';
export interface Token {
    readonly text: string;
    readonly kind: Kind;
}
/** One line's tokens (adjacent pieces of the same kind merged). */
export declare function tokenize(line: string): Token[];
/** A painted piece of a line: a token, or the part of one a link covers (`link` its fragment's id, #624). */
export interface Painted extends Token {
    readonly link?: string;
}
/** A line's tokens cut where links begin and end (`from`/`to` 0-based within the line), each piece inside one marked. */
export declare function withLinks(tokens: readonly Token[], links: readonly {
    readonly from: number;
    readonly to: number;
    readonly id: string;
}[]): Painted[];
