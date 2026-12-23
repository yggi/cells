import { planOf } from "./host.js";
import { noteOf } from "./midi.js";
import { eventsBetween } from "./realize.js";
export function readOf(plan, { to }) {
    const voices = plan.result.reading;
    if (!voices)
        throw new Error('readOf: this plan was compiled without its reading; compile it with the option reading (CompileOptions.reading: { chord })');
    const { bars, chords } = voices;
    const own = ({ output }) => output.voice === bars || output.voice === chords;
    const events = eventsBetween({ ...plan, tracks: plan.tracks.filter(own), drones: plan.drones.filter(own) }, 0, to);
    const barStarts = [...new Set(events.filter((e) => e.voice === bars).map((e) => e.at))].sort((a, b) => a - b);
    const byAt = new Map();
    for (const e of events)
        if (e.voice === chords)
            byAt.set(e.at, [...(byAt.get(e.at) ?? []), noteOf(e.freq).note]);
    return { barStarts, chords: [...byAt].sort(([a], [b]) => a - b).map(([at, notes]) => ({ at, notes: notes.sort((a, b) => a - b) })) };
}
export function readBack(text, { to, chord, resolve }) {
    const plan = planOf(text, undefined, { ...(resolve ? { resolve } : {}), reading: chord === undefined ? {} : { chord } });
    return { plan, ...readOf(plan, { to }) };
}
