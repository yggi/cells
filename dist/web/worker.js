import { createPlayer } from "../engine/player.js";
export function serve(scope, options = {}) {
    let player = null;
    let chunk = 0;
    let late = 0;
    let clock = null;
    let worst = 0;
    let total = 0;
    let blocks = 0;
    let owed = 0;
    let loaded = false;
    let port = null;
    const reply = (m) => scope.postMessage(m);
    const fill = (count) => {
        if (!loaded)
            return void (owed += count);
        for (let i = 0; i < count && player && port; i++) {
            const at = player.position;
            const t0 = performance.now();
            const got = player.render(chunk);
            const ms = performance.now() - t0;
            worst = Math.max(worst, ms);
            total += ms;
            blocks++;
            const block = { type: 'block', at, left: got.mix[0], right: got.mix[1] };
            port.postMessage(block, [block.left.buffer, block.right.buffer]);
        }
    };
    scope.addEventListener('message', ({ data }) => {
        const m = data;
        try {
            switch (m.type) {
                case 'init': {
                    chunk = m.chunk;
                    player = createPlayer({
                        sampleRate: m.sampleRate,
                        ...(m.window ? { window: m.window } : {}),
                        ...(options.sounds ? { sounds: options.sounds } : {}),
                        compile: options.resolve ? { resolve: options.resolve } : {},
                    });
                    port = m.port;
                    port.onmessage = (e) => {
                        const w = e.data;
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
                    const l = player.load(m.code, m.at, m.from === undefined ? {} : { from: m.from });
                    reply({
                        type: 'loaded',
                        id: m.id,
                        loaded: {
                            ok: l.ok,
                            at: l.at,
                            ...(l.from === undefined ? {} : { from: l.from }),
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
                case 'release': {
                    const frame = m.at === undefined ? player.position : Math.round(m.at * player.sampleRate);
                    const ok = player.release(m.voice, m.key, m.at);
                    return reply({ type: 'moved', id: m.id, moved: { ok, frame: Math.max(frame, player.position) } });
                }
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
