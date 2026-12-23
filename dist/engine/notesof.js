import { channelTable, midiNote, router, routesOf } from "./midi.js";
import { readerOf } from "./perform/feel.js";
import { windowAt } from "./schedule.js";
import { guideOf, holdGuides } from "../repository/guides.js";
export function notesOf(p, { from = 0, to, outputs, guides }) {
    const route = router(p.result, channelTable(p.result, outputs));
    const read = readerOf(p.result);
    const played = windowAt(p, from, to - from).events;
    return (guides ? holdGuides(p, played, guides) : played).flatMap((e) => routesOf(route(e)).flatMap((r) => {
        const note = midiNote(e, r);
        if (!note)
            return [];
        const cents = e.bends.map((b) => ({ ...b, at: b.at - e.at }));
        return [{ ...note, output: e.output, voice: e.voice, reading: read(e.output), ...(e.env ? { env: e.env } : {}), cents, ...(guides ? { guide: guideOf(e, guides) } : {}) }];
    }));
}
