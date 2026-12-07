import type { Clock } from '../program';
import type { CellDecl } from '../ast';
import type { Cells, Ctx } from './context';
/**
 * `%&c` (decision 121): a line comes round where &c strikes, so &c is a line with steps, on a clock the line's steps can
 * be counted on (one clock, or two taps of one meter), and not the line itself; a line read through comes round on its
 * own clock's restart, so a table read through gets no lap by this.
 */
export declare function checkStrikes(ctx: Ctx, decls: ReadonlyMap<string, CellDecl>, cells: Cells, clocks: ReadonlyMap<string, Clock>): void;
/**
 * A spliced cell that steps otherwise than the line that splices it (#973, the owner 2026-12-02): it would play at the
 * line's step, its own step= unread, so it is an error, which keeps honouring its own step open as an additive change.
 * Steps are compared by what they are, steps a second through their clocks, so `beat/2` in 4/4 and `8n` are one step;
 * a cell with no step= of its own splices anywhere.
 */
export declare function checkSplices(ctx: Ctx, decls: ReadonlyMap<string, CellDecl>, cells: Cells, clocks: ReadonlyMap<string, Clock>): void;
export declare function checkCells(ctx: Ctx, decls: ReadonlyMap<string, CellDecl>, cells: Cells, sections?: ReadonlyMap<string, string>, bands?: ReadonlyMap<string, readonly string[]>): void;
/** A grid's period as written: a whole number, or the simplest fraction within a millionth (3/2, 5/4). */
export declare function ratioText(r: number): string;
