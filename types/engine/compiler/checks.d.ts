import type { Clock } from '../program';
import type { CellDecl } from '../ast';
import type { Cells, Ctx } from './context';
/**
 * A spliced cell that steps otherwise than the line that splices it (#973, the owner 2026-12-02): it would play at the
 * line's step, its own step= unread, so it is an error, which keeps honouring its own step open as an additive change.
 * Steps are compared by what they are, steps a second through their clocks, so `beat/2` in 4/4 and `8n` are one step;
 * a cell with no step= of its own splices anywhere.
 */
export declare function checkSplices(ctx: Ctx, decls: ReadonlyMap<string, CellDecl>, cells: Cells, clocks: ReadonlyMap<string, Clock>): void;
export declare function checkCells(ctx: Ctx, decls: ReadonlyMap<string, CellDecl>, cells: Cells, sections?: ReadonlyMap<string, string>, bands?: ReadonlyMap<string, readonly string[]>): void;
/** A grid's period as written: a whole number, or the simplest fraction within a millionth (3/2, 5/4). */
/** The start of the warning on a ramp that names no end (#1030): Migrate writes `edge` where it is said. */
export declare const OPEN_RAMP = "a ramp's ends";
export declare function ratioText(r: number): string;
