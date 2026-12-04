import { type CellDecl } from '../ast';
import { type Meter } from '../meter';
import type { Cells, Ctx } from './context';
import type { Declared } from './declare';
import { type Typed } from './sorts';
import type { Sort } from '../algebra';
/**
 * The Meter a braid is written as: meter(…) (a list of levels, with perBeat) or scan(…); none otherwise. swing= leans its
 * levels (#18), a bare one the level of its own steps.
 */
export declare function meterOf(d: Pick<CellDecl, 'braid' | 'params' | 'swing' | 'legato' | 'swingMoves'>): Meter | null;
/** A meter's steps a beat: what its bpm is read through (1 when it has no meter). */
export declare const stepsPerBeat: (m: Meter | null) => number;
export declare function resolveCells(ctx: Ctx, { decls, implicit, implicitRoot, overOk, stacks }: Declared, typed: Typed, sortOf: (name: string) => Sort): Cells;
