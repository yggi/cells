/**
 * Helix arithmetic: pure functions of a compiled program and the shifts — a cell's entries as
 * turned, a number resolved through its tables down to a grid, positions as pitches and colours.
 */
import type { Pick } from './ast';
import type { CompileResult, Shifts, Unit } from './program';
export interface Entry {
    readonly value: number;
    readonly alter: number;
}
/** One lap of `name`'s helix, measured in the grid it sits on. */
export declare function period(result: CompileResult, name: string, ctx?: string): number;
/**
 * The braid shifted by `shift`: list braids rotate (entries that wrap climb a
 * lap of the grid below); generated braids are read from index `shift` on.
 * Either way, entry i of the result is entry i + shift of the original helix. Read as values (a term of a sum of
 * values, `[&x[>>1] * .5]`, #1257), `climbs` is false: values have no lap to climb, and wrap as they are.
 */
export declare function shiftedUnits(result: CompileResult, name: string, shift: number, ctx?: string, climbs?: boolean): Unit[];
/**
 * The entries a table turns through, in order: its steps, and a subsequence's each one (`[a b] c` turns a, b, c), since
 * a table turns by its braid's own steps (#122). Without a subsequence, its units as written. Shared: don't change it.
 */
export declare function tableUnits(result: CompileResult, name: string): readonly Unit[];
/**
 * A braid every step of which is a stack (`[0,2,4] [5,7,9]`), or a rest between stacks (`[0,2,4] ~ [5,7,9]`, #1052):
 * read through, it is the chord in force (#95). A cell spliced that is such a braid is stacks as well (#1308).
 */
export declare const isStacks: (result: CompileResult, name: string) => boolean;
/**
 * Is a line of chords more than the numbers written in it (#1308): its stacks spliced (`&I &IV`, `invert(&b, 1)`), or
 * placed by a word (`lead`, `each`, `on=`), or struck as often as a cell says (`[[0,4,7] [5,9,12]]*&r`, #1341)? What reads it reads what it plays (`chordline.ts`); any other table is read here.
 */
export declare const isPlayed: (result: CompileResult, name: string) => boolean;
/**
 * The turn whose chord is in force at `shift` (decision 120): through a braid of stacks, the last struck at or before it
 * (#1052); any other table, `shift` itself. Two shifts in the same chord's time give the same turn; a chord struck again
 * is a new one.
 */
export declare function struckTurn(result: CompileResult, name: string, shift: number): number;
/** Whether a table's step at `shift` is a rest (decision 120's `gaps`: a reader rests where its harmony does). */
export declare function restsAt(result: CompileResult, name: string, shift: number): boolean;
/**
 * The cell as a lookup table: its numbers in order (chords contribute each member, subsequences theirs in order), turned
 * by `shift` entries (a subsequence's steps each one). With `inForce`, a braid of stacks is the stack the turn has
 * brought round, its tones the entries (#95); any other table, all its numbers. Shared: don't change it.
 */
export declare function entries(result: CompileResult, name: string, shift: number, inForce?: boolean): readonly Entry[];
/**
 * Entry x of a table (its own shift plus `extra`), climbing the helix outside [0, k). Through a braid of stacks, entry
 * x of the chord in force (#95): past its last tone the same chord a lap up, below its first a lap down.
 */
export declare function lookup(result: CompileResult, name: string, x: number, shifts: Shifts, extra?: number): Entry;
export interface Resolved {
    readonly root: string;
    readonly position: number;
    /** Each table touched, with the entry used (for display). */
    readonly path: {
        cell: string;
        index: number;
    }[];
}
/** Entry x of the chord a line plays, `turns` chords on from the one in force, moved by `alter` degrees of the table below (#1308). */
export type ChordEntry = (line: string, x: number, turns: number, alter: number) => {
    readonly root: string;
    readonly position: number;
};
/**
 * Resolve a number that indexes `table` (used with `tableShift`), down to a
 * root. An accidental moves one step on the grid below the table indexed
 * (so `6#` over a scale is the 7th degree raised a semitone).
 */
export declare function resolveIn(result: CompileResult, table: string, tableShift: number, value: number, alter: number, shifts: Shifts, chord?: ChordEntry): Resolved;
/** Resolve a number written in `cell`, shown on its own (through its over= or display context). */
export declare function resolvePitch(result: CompileResult, cell: string, value: number, alter: number, shifts: Shifts): Resolved;
/** Semitones above the root's zero for a resolved position (12 per root cycle). */
export declare function semitones(result: CompileResult, root: string, position: number): number;
/** The colour of a position on a grid: a rainbow per period, by position (on 12 to the octave: C red, D yellow, G light blue …). */
export declare function positionHue(result: CompileResult, root: string, position: number): number;
/**
 * A position's octave on its grid, for colour: 0 the natural range — 0 … 12 inclusive, C4 to C5 on the
 * usual grid — then −1, 1 … below and above (muted, darker or lighter).
 */
export declare function positionOctave(result: CompileResult, root: string, position: number): number;
/** Where a pitch (semitones from position 0) falls on a grid — the inverse of semitones(). */
export declare function positionOf(result: CompileResult, root: string, semis: number): number;
/** The grid a voice's notes are read through (its melodies' root), or the default grid. */
export declare function voiceGrid(result: CompileResult, voice: string): string;
/** The colour of a frequency a voice sounds, on the voice's own grid (position 0 at its pitch 0). */
export declare function freqHue(result: CompileResult, voice: string, freq: number): number | null;
/**
 * A voice's note named on its own grid — for grids other than 12 to the octave:
 * the grid, the position, and the nearest 12-tone note with its distance in cents
 * (null on the 12-tone grid, where the note's name says it all).
 */
export declare function gridName(result: CompileResult, voice: string, freq: number): {
    grid: string;
    position: number;
    nearest: string;
    cents: number;
} | null;
/** A table and every table below it, down to its root. */
export declare function tableChain(result: CompileResult, table: string): string[];
/**
 * A relative pick of plain numbers (a table, a motif) is a fixed reader: what it plays is entry i of the cell as it
 * stands when the note sounds, so it follows the cell while it turns (a stepped or free key).
 */
export declare const isRelativePick: (result: CompileResult, name: string, pick: Pick | null) => boolean;
/** A pick of plain numbers, relative or absolute ($): read from the cell, not played; the cell is a table. */
export declare const isPicked: (result: CompileResult, name: string, pick: Pick | null) => boolean;
/** The grid at the root of a table's chain (over=, else the context it is read in): where a pitch by name is placed. */
export declare function rootOf(result: CompileResult, table: string): string;
