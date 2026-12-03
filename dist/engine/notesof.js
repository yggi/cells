import { channelTable, midiNote, router, routesOf } from "./midi.js";
import { readerOf } from "./perform/feel.js";
import { windowAt } from "./schedule.js";
export function notesOf(p, { from = 0, to, outputs }) {
    const route = router(p.result, channelTable(p.result, outputs));
    const read = readerOf(p.result);
    return windowAt(p, from, to - from).events.flatMap((e) => routesOf(route(e)).flatMap((r) => {
        const note = midiNote(e, r);
        if (!note)
            return [];
        const cents = e.bends.map((b) => ({ ...b, at: b.at - e.at }));
        return [{ ...note, output: e.output, voice: e.voice, reading: read(e.output), ...(e.env ? { env: e.env } : {}), cents }];
    }));
}
