import type { Atom } from '../ast';
import { type LineScanner } from './scanner';
import { type Syntax } from './syntax';
/** A mix's syntax (what it means is the algebra: decision 006, mix.md). */
export declare const MIX_SYNTAX: readonly Syntax[];
/** A gate (decision 023: docs/language/mix.md, a gate): a product with a name, its notes, its level, what it plays. */
export declare const GATE_SYNTAX: readonly Syntax[];
/**
 * A bracket holding cells (`[&theme * &lead, …]`, `[&bd, &sd]`) is a mix of sounds, not steps — unless one of its
 * comma-separated parts is several steps side by side, which makes it a subsequence or a stack of them (decision 027):
 * `[&a &b]`, `[&bd [&hh &hh]]`, `[&bd, &hh &hh]`. A part is a mix's term when it is one item, or its items are joined by
 * operators (`&a * &b`, `(&x + 12) * &v`). A choice (`[&a|&b]`), and a part no mix holds, a step with a chance, a repeat or
 * a hold (`[0*&r?]`), an operation on a cell, a number or a rest beside the cells (`[&a?, &b]`, `[inverse(&a)]`, `[0, &a]`), are steps too;
 * and `inside` another bracket of steps, where no mix can be, every bracket but one of bare names (which may be a chord of
 * voices: `compiler/brackets.ts` says once the names are known, #1329).
 */
export declare function isMixChord(text: string, at: number, inside?: boolean): boolean;
export declare function parseMixChord(s: LineScanner): Atom;
