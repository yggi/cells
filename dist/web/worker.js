import { createPlayer } from "../engine/player.js";
import { createTaps, MIX } from "../engine/taps.js";
export const LOAD_COVER = 1.5;
export const LOAD_AHEAD = 1;
export function serve(scope, options = {}) {
    const loadAhead = Math.max(0, options.loadAhead ?? LOAD_AHEAD);
    let player = null;
    let taps = null;
    let voices = false;
    let probing = false;
    const mixes = new Set();
    let chunk = 0;
    let late = 0;
    let clock = null;
    let worst = 0;
    let total = 0;
    let blocks = 0;
    let owed = 0;
    let loaded = false;
    let ahead = 0;
    let longest = 0;
    let port = null;
    const reply = (m) => scope.postMessage(m);
    const fill = (asked) => {
        if (!loaded)
            return void (owed += asked);
        const count = Math.max(0, asked - ahead);
        ahead -= asked - count;
        send(count);
    };
    const send = (count) => {
        const onsets = [];
        for (let i = 0; i < count && player && port; i++) {
            const at = player.position;
            const t0 = performance.now();
            const got = player.render(chunk);
            const ms = performance.now() - t0;
            worst = Math.max(worst, ms);
            total += ms;
            blocks++;
            for (const f of taps?.feed(got, at) ?? []) {
                if (!f.readings.length)
                    continue;
                const transfer = f.readings.flatMap((r) => [r.wave?.buffer, r.spectrum?.buffer]).filter((b) => b !== undefined);
                scope.postMessage({ type: 'taps', taps: f, clock }, transfer);
            }
            if (probing)
                onsets.push(...player.onsets());
            const block = { type: 'block', at, left: got.mix[0], right: got.mix[1], ...(got.cards ? { cards: got.cards } : {}) };
            port.postMessage(block, [got.mix, ...(got.cards ?? [])].flatMap((x) => x.map((c) => c.buffer)));
        }
        if (probing)
            reply({ type: 'onsets', onsets, clock });
    };
    scope.addEventListener('message', ({ data }) => {
        const m = data;
        try {
            switch (m.type) {
                case 'init': {
                    chunk = m.chunk;
                    voices = !!m.voices;
                    probing = m.probe ?? false;
                    taps = createTaps({ sampleRate: m.sampleRate, ...(m.hz ? { hz: m.hz } : {}) });
                    player = createPlayer({
                        sampleRate: m.sampleRate,
                        ...(voices ? { tracks: 'voices' } : {}),
                        ...(m.cards ? { cards: m.cards } : {}),
                        ...(m.window ? { window: m.window } : {}),
                        ...(probing ? { probe: probing } : {}),
                        ...(options.sounds ? { sounds: options.sounds } : {}),
                        compile: options.resolve ? { resolve: options.resolve } : {},
                    });
                    port = m.port;
                    port.onmessage = (e) => {
                        const w = e.data;
                        if (w.type === 'input')
                            return void player?.input(w.name, w.at, w.channels);
                        if (w.type !== 'need')
                            return;
                        late = w.late;
                        if (w.frame > 0)
                            clock = { frame: w.frame, context: w.context };
                        fill(w.count);
                    };
                    return;
                }
                case 'load': {
                    if (loaded && port && longest > 0) {
                        const cover = Math.ceil((Math.min(loadAhead * 1000, longest * LOAD_COVER) * player.sampleRate) / 1000 / chunk);
                        if (cover > 0) {
                            send(cover);
                            ahead += cover;
                        }
                    }
                    const t0 = performance.now();
                    const l = player.load(m.code, m.at, {
                        ...(m.from === undefined ? {} : { from: m.from }),
                        ...(m.paused ? { paused: true } : {}),
                        ...(m.fed ? { fed: true } : {}),
                        ...(m.trim === undefined ? {} : { trim: m.trim }),
                    });
                    if (l.ok)
                        longest = Math.max(longest, performance.now() - t0);
                    reply({
                        type: 'loaded',
                        id: m.id,
                        loaded: {
                            ok: l.ok,
                            at: l.at,
                            ...(l.from === undefined ? {} : { from: l.from }),
                            ...(l.cards ? { cards: l.cards } : {}),
                            diagnostics: l.diagnostics.map((d) => ({ severity: d.severity, message: d.message, line: d.span.line })),
                        },
                    });
                    if (l.ok && !loaded)
                        ((loaded = true), fill(owed), (owed = 0));
                    return;
                }
                case 'set':
                case 'knob': {
                    const frame = m.at === undefined ? player.position : Math.round(m.at * player.sampleRate);
                    const ok = m.type === 'set' ? player.set(m.free, m.value, m.at) : player.knob(m.cell, m.value, m.at);
                    return reply({ type: 'moved', id: m.id, moved: { ok, frame: Math.max(frame, player.position) } });
                }
                case 'press': {
                    const p = player.press(m.voice, m.key, m.velocity ?? 1, m.at);
                    const pressed = {
                        ok: p.ok,
                        frame: p.at === null ? null : Math.round(p.at * player.sampleRate),
                        ...(p.why ? { why: p.why } : {}),
                        ...(p.stole !== undefined ? { stole: p.stole } : {}),
                    };
                    return reply({ type: 'pressed', id: m.id, pressed });
                }
                case 'hand': {
                    const h = m.hand;
                    const p = h.kind === 'strike'
                        ? player.strike(m.cell, h.x, h.exciter, m.at)
                        : h.kind === 'damp'
                            ? player.damp(m.cell, h.on, m.at)
                            : h.kind === 'bow'
                                ? player.bow(m.cell, h.amount, m.at)
                                : h.kind === 'scrub'
                                    ? player.scrub(m.cell, h.u, m.at)
                                    : player.grab(m.cell, h.speed, m.at);
                    const pressed = { ok: p.ok, frame: p.at === null ? null : Math.round(p.at * player.sampleRate), ...(p.why ? { why: p.why } : {}) };
                    return reply({ type: 'pressed', id: m.id, pressed });
                }
                case 'lay': {
                    const l = player.lay(m.window, m.at, m.scale ?? 1);
                    const pressed = { ok: l.ok, frame: l.at === null ? null : Math.round(l.at * player.sampleRate), ...(l.why ? { why: l.why } : {}) };
                    return reply({ type: 'pressed', id: m.id, pressed });
                }
                case 'pause': {
                    const frame = m.at === undefined ? player.position : Math.round(m.at * player.sampleRate);
                    const ok = m.on ? player.pause(m.at) : player.play(m.at);
                    return reply({ type: 'moved', id: m.id, moved: { ok, frame: Math.max(frame, player.position) } });
                }
                case 'release': {
                    const frame = m.at === undefined ? player.position : Math.round(m.at * player.sampleRate);
                    const ok = player.release(m.voice, m.key, m.at);
                    return reply({ type: 'moved', id: m.id, moved: { ok, frame: Math.max(frame, player.position) } });
                }
                case 'tap': {
                    if (m.source !== MIX && !voices)
                        return reply({ type: 'tapped', id: m.id, tapped: { ok: false, why: "the shell renders the mix alone: a voice is tapped where it renders voices ('voices: true')" } });
                    try {
                        taps.open(m.source, m.ask ?? {});
                    }
                    catch (e) {
                        if (!(e instanceof RangeError))
                            throw e;
                        return reply({ type: 'tapped', id: m.id, tapped: { ok: false, why: e.message } });
                    }
                    if (m.source.startsWith('mix:'))
                        player.tapMixes([...mixes.add(m.source.slice('mix:'.length))]);
                    return reply({ type: 'tapped', id: m.id, tapped: { ok: true } });
                }
                case 'untap': {
                    const ok = taps.close(m.source);
                    if (m.source.startsWith('mix:') && mixes.delete(m.source.slice('mix:'.length)))
                        player.tapMixes([...mixes]);
                    return reply({ type: 'tapped', id: m.id, tapped: { ok } });
                }
                case 'take': {
                    const t = player.take(m.name, m.from, m.to);
                    return scope.postMessage({ type: 'took', id: m.id, take: t }, t.channels.map((c) => c.buffer));
                }
                case 'probe':
                    probing = m.on;
                    player.probe(m.on);
                    return reply({ type: 'probed', id: m.id, on: m.on });
                case 'stats': {
                    const s = player.stats();
                    return reply({
                        type: 'stats',
                        id: m.id,
                        stats: {
                            rendered: player.position,
                            played: clock?.frame ?? 0,
                            late,
                            clock,
                            worstMs: worst,
                            meanMs: blocks ? total / blocks : 0,
                            compiles: s.compiles,
                            builtWhilePlaying: s.builtWhilePlaying,
                            inputLate: s.inputLate,
                            laidLate: s.laidLate,
                        },
                    });
                }
            }
        }
        catch (e) {
            reply({ type: 'error', id: 'id' in m ? m.id : -1, message: e instanceof Error ? e.message : String(e) });
        }
    });
}
