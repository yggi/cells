import { PROCESSOR, PROCESSOR_NAME } from "./processor.js";
export const DEFAULT_CHUNK = 512;
export const DEFAULT_RING = 3072;
export const HANDS_RING = 1536;
export const MOST_CARDS = 8;
export function processorUrl() {
    return URL.createObjectURL(new Blob([PROCESSOR], { type: 'text/javascript' }));
}
const FALLBACK_BUFFER = 1024;
function fallbackNode(context, chunk, ring, inputs, delay, cards) {
    let made = null;
    class AudioWorkletProcessor {
        port = { onmessage: null };
    }
    new Function('AudioWorkletProcessor', 'registerProcessor', 'currentFrame', PROCESSOR)(AudioWorkletProcessor, (_, c) => (made = c), 0);
    const Made = made;
    let frame = 0;
    const rate = context.sampleRate;
    const p = new (class extends Made {
        now() {
            return frame;
        }
    })({ processorOptions: { chunk, ring, inputs, delay } });
    const node = context.createScriptProcessor(FALLBACK_BUFFER, inputs.length, 2 * (1 + cards));
    const into = inputs.length ? context.createChannelMerger(inputs.length) : null;
    into?.connect(node);
    node.onaudioprocess = (e) => {
        const out = Array.from({ length: 1 + cards }, (_, k) => [e.outputBuffer.getChannelData(2 * k), e.outputBuffer.getChannelData(2 * k + 1)]);
        const heard = inputs.map((_, j) => [e.inputBuffer.getChannelData(j)]);
        frame = Math.round(e.playbackTime * rate);
        for (let at = 0; at < e.outputBuffer.length; at += 128, frame += 128)
            p.process(heard.map((cs) => cs.map((c) => c.subarray(at, at + 128))), out.map((cs) => cs.map((c) => c.subarray(at, at + 128))));
    };
    return { node, port: p.port, into };
}
export async function createLivePlayer(options) {
    const made = !options.context;
    const context = options.context ?? new AudioContext({ latencyHint: 'interactive' });
    const chunk = options.chunk ?? DEFAULT_CHUNK;
    const ring = Math.max(chunk, options.ring ?? DEFAULT_RING);
    const inputs = options.inputs ?? [];
    const delay = Math.max(1, Math.ceil(ring / chunk)) * chunk;
    const cards = options.cards ?? 0;
    if (!Number.isInteger(cards) || cards < 0 || cards > MOST_CARDS)
        throw new RangeError(`cells: a shell gives 0 to ${MOST_CARDS} sound cards a node each, not ${cards}`);
    let outputs = [];
    const own = (source, output) => {
        const gain = context.createGain();
        source.connect(gain, output);
        return gain;
    };
    let connectInput = () => { };
    let fallback = null;
    let node = null;
    let whole = null;
    let toProcessor = () => { };
    if (options.worklet === false)
        fallback = 'cells: the worklet was not asked for';
    else if (!context.audioWorklet)
        fallback = 'cells: this context has no audioWorklet (a page must be served over HTTPS, or from localhost)';
    else {
        const url = processorUrl();
        try {
            await context.audioWorklet.addModule(url);
            const worklet = new AudioWorkletNode(context, PROCESSOR_NAME, {
                numberOfInputs: inputs.length,
                numberOfOutputs: 1 + cards,
                outputChannelCount: Array.from({ length: 1 + cards }, () => 2),
                processorOptions: { chunk, ring, inputs, delay },
            });
            toProcessor = (m, transfer) => worklet.port.postMessage(m, transfer);
            connectInput = (j, source) => source.connect(worklet, 0, j);
            node = worklet;
            outputs = Array.from({ length: cards }, (_, k) => own(worklet, k + 1));
        }
        catch (e) {
            fallback = `cells: the worklet did not load (${e instanceof Error ? e.message : String(e)})`;
        }
        finally {
            URL.revokeObjectURL(url);
        }
    }
    if (!node) {
        const f = fallbackNode(context, chunk, ring, inputs, delay, cards);
        node = f.node;
        if (cards) {
            const split = context.createChannelSplitter(2 * (1 + cards));
            f.node.connect(split);
            whole = f.node;
            const pairs = Array.from({ length: 1 + cards }, (_, k) => {
                const pair = context.createChannelMerger(2);
                for (const c of [0, 1])
                    split.connect(pair, 2 * k + c, c);
                return pair;
            });
            [node, ...outputs] = pairs;
        }
        connectInput = (j, source) => source.connect(f.into, 0, j);
        toProcessor = (m) => f.port.onmessage?.({ data: m });
    }
    if (options.destination !== null)
        node.connect(options.destination ?? context.destination);
    if (fallback)
        console.warn(`${fallback}: playing through a ScriptProcessorNode on the page's thread`);
    const worker = options.worker;
    const waiting = new Map();
    let next = 1;
    let tapped = [];
    let clock = null;
    const KEPT = 64;
    let laid = [];
    let played = [];
    worker.addEventListener('message', (e) => {
        const m = e.data;
        if (m.type === 'onsets') {
            laid.push(...m.onsets);
            const c = m.clock;
            if (c && laid.some((o) => o.frame <= c.frame)) {
                for (const o of laid)
                    if (o.frame <= c.frame)
                        played.push({ ...o, time: (c.context - (c.frame - o.frame)) / context.sampleRate });
                laid = laid.filter((o) => o.frame > c.frame);
            }
            return;
        }
        if (m.type === 'taps') {
            if (m.clock)
                clock = m.clock;
            tapped.push(m.taps);
            if (tapped.length > KEPT)
                tapped = tapped.slice(-KEPT);
            return;
        }
        const w = waiting.get(m.id);
        if (!w)
            return;
        waiting.delete(m.id);
        if (m.type === 'error')
            w.reject(new Error(m.message));
        else if (m.type === 'probed')
            w.resolve(undefined);
        else if (m.type === 'took')
            w.resolve(m.take);
        else
            w.resolve((m.type === 'loaded' ? m.loaded : m.type === 'moved' ? m.moved : m.type === 'pressed' ? m.pressed : m.type === 'tapped' ? m.tapped : m.stats));
    });
    const ask = (m) => new Promise((resolve, reject) => {
        waiting.set(m.id, { resolve: resolve, reject });
        worker.postMessage(m);
    });
    const channel = new MessageChannel();
    const init = {
        type: 'init',
        sampleRate: context.sampleRate,
        chunk,
        port: channel.port1,
        ...(options.window ? { window: options.window } : {}),
        ...(options.voices ? { voices: true } : {}),
        ...(cards ? { cards } : {}),
        ...(options.hz ? { hz: options.hz } : {}),
        ...(options.probe ? { probe: options.probe } : {}),
    };
    worker.postMessage(init, [channel.port1]);
    toProcessor({ type: 'port', port: channel.port2 }, [channel.port2]);
    return {
        context,
        node,
        sampleRate: context.sampleRate,
        fallback,
        latency: delay / context.sampleRate,
        cards: outputs,
        connect(input, source) {
            const j = inputs.indexOf(input);
            if (j < 0)
                throw new RangeError(`cells: no input ${input} (the shell's inputs: ${inputs.join(', ') || 'none'})`);
            connectInput(j, source);
        },
        take: (input, from, to) => ask({ type: 'take', id: next++, name: input, from, ...(to === undefined ? {} : { to }) }),
        load: (code, at, options) => ask({
            type: 'load',
            id: next++,
            code,
            ...(at === undefined ? {} : { at }),
            ...(options?.from === undefined ? {} : { from: options.from }),
            ...(options?.paused ? { paused: true } : {}),
            ...(options?.trim === undefined ? {} : { trim: options.trim }),
            ...(options?.fed ? { fed: true } : {}),
        }),
        lay: (window, at, scale) => ask({ type: 'lay', id: next++, window, ...(at === undefined ? {} : { at }), ...(scale === undefined ? {} : { scale }) }),
        pause: (at) => ask({ type: 'pause', id: next++, on: true, ...(at === undefined ? {} : { at }) }),
        play: (at) => ask({ type: 'pause', id: next++, on: false, ...(at === undefined ? {} : { at }) }),
        set: (free, value, at) => ask({ type: 'set', id: next++, free, value, ...(at === undefined ? {} : { at }) }),
        knob: (cell, value, at) => ask({ type: 'knob', id: next++, cell, value, ...(at === undefined ? {} : { at }) }),
        press: (voice, key, velocity, at) => ask({ type: 'press', id: next++, voice, ...(key === undefined ? {} : { key }), ...(velocity === undefined ? {} : { velocity }), ...(at === undefined ? {} : { at }) }),
        release: (voice, key, at) => ask({ type: 'release', id: next++, voice, ...(key === undefined ? {} : { key }), ...(at === undefined ? {} : { at }) }),
        strike: (resonator, x, exciter, at) => ask({
            type: 'hand',
            id: next++,
            cell: resonator,
            hand: { kind: 'strike', ...(x === undefined ? {} : { x }), ...(exciter === undefined ? {} : { exciter }) },
            ...(at === undefined ? {} : { at }),
        }),
        damp: (resonator, on, at) => ask({ type: 'hand', id: next++, cell: resonator, hand: { kind: 'damp', on }, ...(at === undefined ? {} : { at }) }),
        bow: (resonator, amount, at) => ask({ type: 'hand', id: next++, cell: resonator, hand: { kind: 'bow', amount }, ...(at === undefined ? {} : { at }) }),
        scrub: (tape, u, at) => ask({ type: 'hand', id: next++, cell: tape, hand: { kind: 'scrub', u }, ...(at === undefined ? {} : { at }) }),
        grab: (cell, speed, at) => ask({ type: 'hand', id: next++, cell, hand: { kind: 'grab', speed }, ...(at === undefined ? {} : { at }) }),
        tap: (source, ask_) => ask({ type: 'tap', id: next++, source, ...(ask_ ? { ask: ask_ } : {}) }),
        untap: (source) => ask({ type: 'untap', id: next++, source }),
        heard() {
            if (!clock)
                return null;
            const late = 'outputLatency' in context && typeof context.outputLatency === 'number' ? context.outputLatency : 0;
            const now = clock.frame + (context.currentTime - late) * context.sampleRate - clock.context;
            let i = -1;
            while (i + 1 < tapped.length && tapped[i + 1].frame <= now)
                i++;
            if (i < 0)
                return null;
            tapped = tapped.slice(i);
            return tapped[0];
        },
        async probe(on) {
            await ask({ type: 'probe', id: next++, on });
            if (!on)
                ((laid = []), (played = []));
        },
        onsets() {
            const got = played;
            played = [];
            return got;
        },
        stats: () => ask({ type: 'stats', id: next++ }),
        async close() {
            for (const x of [whole, node, ...outputs])
                x?.disconnect();
            worker.terminate();
            for (const w of waiting.values())
                w.reject(new Error('cells: the shell was closed'));
            waiting.clear();
            if (made && context instanceof AudioContext)
                await context.close();
        },
    };
}
