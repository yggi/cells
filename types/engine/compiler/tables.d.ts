/** Reading declarations as tables: which table a cell reads, how many entries it has, its braid as units. */
import type { CellDecl, Span } from '../ast';
import { type Unit } from '../program';
/** Where compile's own messages point when nothing was written (the default grid). */
export declare const IMPLICIT: Span;
export declare const isRootDecl: (d: CellDecl) => boolean;
/** Static table for lengths and defaults (no over= → the default grid). */
export declare const tableOf: (d: CellDecl) => string | null;
/** A grid's steps per period: its map's size (edo(19), ed(7, 3/2); 12 where it says none), or — a ratios grid — its tones before the period. */
export declare const gridSteps: (d: CellDecl) => number;
export declare const lengthOf: (decls: ReadonlyMap<string, CellDecl>, name: string, guard?: number) => number;
/** A braid as units: what each step is, with its modifiers. */
export declare const unitsOf: (decls: ReadonlyMap<string, CellDecl>, d: CellDecl) => Unit[];
/**
 * A braid's steps, a splice as long as what it takes of its cell (`&phrase` of 16 steps is 16, `&phrase[0:4]` 4) and a
 * weight or a repeat counted: what its cell resolves to (`ResolvedCell.steps`), read before the cells are resolved. A
 * name not found, a pick of nothing and a splice too deep count one: the resolver says what is wrong with them.
 */
export declare const stepsIn: (decls: ReadonlyMap<string, CellDecl>, d: CellDecl, guard?: number) => number;
