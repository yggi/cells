import { PROCESSORS, VOICE_PARAMS } from "../attributes.js";
export const instrumentsOf = (outputs, cells) => new Set(outputs.flatMap((o) => o.through).filter((n) => !!cells.get(n)?.mix));
function soundKeys(d) {
    const out = new Map();
    for (const k of Object.keys(d.params))
        if (VOICE_PARAMS.has(k))
            out.set(k, d.paramSpans[k] ?? d.span);
    for (const [k, pc] of Object.entries(d.paramCells ?? {}))
        if (VOICE_PARAMS.has(k))
            out.set(k, pc.span);
    for (const [k, st] of Object.entries(d.paramClocks ?? {}))
        if (VOICE_PARAMS.has(k))
            out.set(k, st.span);
    return out;
}
export function checkInstruments(ctx, decls, instruments) {
    for (const name of instruments) {
        const d = decls.get(name);
        for (const [k, span] of d ? soundKeys(d) : [])
            if (!PROCESSORS.has(k) && k !== 'compressorkey')
                ctx.error(`${k}= is a voice's: an instrument (&${name}) processes what its voices play, with lpf= hpf= distort= compressor= …; put ${k}= on a voice`, span);
    }
}
