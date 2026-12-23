/**
 * Phase 7½: an instrument's sound parameters (decision 067). A mix used like a voice is a module after its voices: its sound
 * parameters process what plays into it. What isn't a processor (a wave, FM, a glide) belongs on a voice: an error here.
 */
import type { CellDecl, Span } from '../ast';
import { PROCESSORS, VOICE_PARAMS } from '../attributes';
import type { Output } from '../program';
import type { Cells, Ctx } from './context';

/** The mixes sounds play through as instruments. */
export const instrumentsOf = (outputs: readonly Pick<Output, 'through'>[], cells: Cells): ReadonlySet<string> =>
  new Set(outputs.flatMap((o) => o.through).filter((n) => !!cells.get(n)?.mix));

/** The sound parameters a cell's line writes, fixed, moving or a clock, each with where it is written. */
function soundKeys(d: CellDecl): Map<string, Span> {
  const out = new Map<string, Span>();
  for (const k of Object.keys(d.params)) if (VOICE_PARAMS.has(k)) out.set(k, d.paramSpans[k] ?? d.span);
  for (const [k, pc] of Object.entries(d.paramCells ?? {})) if (VOICE_PARAMS.has(k)) out.set(k, pc.span);
  for (const [k, st] of Object.entries(d.paramClocks ?? {})) if (VOICE_PARAMS.has(k)) out.set(k, st.span);
  return out;
}

/** Each instrument's line writes processors alone. */
export function checkInstruments(ctx: Ctx, decls: ReadonlyMap<string, CellDecl>, instruments: ReadonlySet<string>): void {
  for (const name of instruments) {
    const d = decls.get(name);
    for (const [k, span] of d ? soundKeys(d) : [])
      if (!PROCESSORS.has(k) && k !== 'compressorkey')
        ctx.error(`${k}= is a voice's: an instrument (&${name}) processes what its voices play, with lpf= hpf= distort= compressor= …; put ${k}= on a voice`, span);
  }
}
