import { eventsBetween, plan } from "./realize.js";
import { REACH_BACK } from "./player.js";
import { cardsOf, createRenderer, loudness, struckAt } from "./render.js";
import { retime, motionsOf, tapeSpeeds, windowAt } from "./schedule.js";
import { spanOf } from "./span.js";
export function pieceAudio(result, shifts, options = {}) {
    const muted = options.muted ?? result.off;
    const p = plan(result, shifts, muted);
    const span = spanOf(result, p, options);
    const seconds = span.to - span.from;
    const cards = options.cards ? cardsOf(result) : [];
    const r = createRenderer(result, shifts, {
        ...(cards.length ? { cards: cards.length } : {}),
        sampleRate: options.sampleRate,
        tracks: options.tracks,
        muted,
        sounds: options.sounds,
    });
    if (span.from > 0) {
        const under = struckAt(eventsBetween(p, Math.max(0, span.from - REACH_BACK), span.from, true, { begins: span.from }), span.from);
        r.add(retime({ from: span.from, to: span.from, events: under, tapes: [], clock: null }, 0, 1).events);
        const w = retime(windowAt(p, span.from, seconds, { begins: span.from, until: span.to }), 0, 1);
        r.add(w.events);
        r.speed(w.tapes);
        if (w.motions)
            r.move(w.motions);
    }
    else {
        r.add(eventsBetween(p, 0, seconds, true, { until: seconds }));
        r.speed(tapeSpeeds(p, 0, seconds));
        r.move(motionsOf(p, 0, seconds));
    }
    const out = r.render(Math.round((seconds + span.tail) * r.sampleRate));
    return {
        sampleRate: r.sampleRate,
        span,
        mix: out.mix,
        stems: r.stems.map((name) => ({ name, channels: out.stems.get(name) })),
        ...(options.cards ? { cards: cards.map((name, i) => ({ name, channels: out.cards[i] })) } : {}),
        diagnostics: r.diagnostics,
        loudness: loudness(out.mix),
    };
}
