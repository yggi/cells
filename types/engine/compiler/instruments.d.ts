/**
 * Phase 7½: an instrument's sound parameters (decision 067). A mix used like a voice is a module after its voices: its sound
 * parameters process what plays into it. What isn't a processor (a wave, FM, a glide) belongs on a voice: an error here.
 */
import type { CellDecl } from '../ast';
import type { Output } from '../program';
import type { Cells, Ctx } from './context';
/** The mixes sounds play through as instruments. */
export declare const instrumentsOf: (outputs: readonly Pick<Output, "through">[], cells: Cells) => ReadonlySet<string>;
/** Each instrument's line writes processors alone. */
export declare function checkInstruments(ctx: Ctx, decls: ReadonlyMap<string, CellDecl>, instruments: ReadonlySet<string>): void;
