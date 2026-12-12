import { PROCESSOR, PROCESSOR_NAME } from "./processor.js";
export const DEFAULT_CHUNK = 512;
export const DEFAULT_RING = 3072;
export const HANDS_RING = 1536;
export function processorUrl() {
    return URL.createObjectURL(new Blob([PROCESSOR], { type: 'text/javascript' }));
}
const FALLBACK_BUFFER = 1024;
function fallbackNode(context, chunk, ring) {
    let made = null;
    class AudioWorkletProcessor {
        port = { onmessage: null };
    }
    new Function('AudioWorkletProcessor', 'registerProcessor', 'currentFrame', PROCESSOR)(AudioWorkletProcessor, (_, c) => (made = c), 0);
    const Made = made;
    let frame = 0;
    const p = new (class extends Made {
        now() {
            return frame;
        }
    })({ processorOptions: { chunk, ring } });
    const node = context.createScriptProcessor(FALLBACK_BUFFER, 0, 2);
    node.onaudioprocess = (e) => {
        const left = e.outputBuffer.getChannelData(0);
        const right = e.outputBuffer.getChannelData(1);
        for (let at = 0; at < left.length; at += 128, frame += 128)
            p.process([], [[left.subarray(at, at + 128), right.subarray(at, at + 128)]]);
    };
    return { node, port: p.port };
}
export async function createLivePlayer(options) {
    const made = !options.context;
    const context = options.context ?? new AudioContext({ latencyHint: 'interactive' });
    const chunk = options.chunk ?? DEFAULT_CHUNK;
    const ring = Math.max(chunk, options.ring ?? DEFAULT_RING);
    let fallback = null;
    let node = null;
    let toProcessor = () => { };
    if (options.worklet === false)
        fallback = 'cells: the worklet was not asked for';
    else if (!context.audioWorklet)
        fallback = 'cells: this context has no audioWorklet (a page must be served over HTTPS, or from localhost)';
    else {
        const url = processorUrl();
        try {
            await context.audioWorklet.addModule(url);
            const worklet = new AudioWorkletNode(context, PROCESSOR_NAME, { numberOfInputs: 0, outputChannelCount: [2], processorOptions: { chunk, ring } });
            toProcessor = (m, transfer) => worklet.port.postMessage(m, transfer);
            node = worklet;
        }
        catch (e) {
            fallback = `cells: the worklet did not load (${e instanceof Error ? e.message : String(e)})`;
        }
        finally {
            URL.revokeObjectURL(url);
        }
    }
    if (!node) {
        const f = fallbackNode(context, chunk, ring);
        node = f.node;
        toProcessor = (m) => f.port.onmessage?.({ data: m });
    }
    node.connect(options.destination ?? context.destination);
    if (fallback)
        console.warn(`${fallback}: playing through a ScriptProcessorNode on the page's thread`);
    const worker = options.worker;
    const waiting = new Map();
    let next = 1;
    worker.addEventListener('message', (e) => {
        const m = e.data;
        const w = waiting.get(m.id);
        if (!w)
            return;
        waiting.delete(m.id);
        if (m.type === 'error')
            w.reject(new Error(m.message));
        else
            w.resolve((m.type === 'loaded' ? m.loaded : m.type === 'moved' ? m.moved : m.type === 'pressed' ? m.pressed : m.stats));
    });
    const ask = (m) => new Promise((resolve, reject) => {
        waiting.set(m.id, { resolve: resolve, reject });
        worker.postMessage(m);
    });
    const channel = new MessageChannel();
    const init = { type: 'init', sampleRate: context.sampleRate, chunk, port: channel.port1, ...(options.window ? { window: options.window } : {}) };
    worker.postMessage(init, [channel.port1]);
    toProcessor({ type: 'port', port: channel.port2 }, [channel.port2]);
    return {
        context,
        node,
        sampleRate: context.sampleRate,
        fallback,
        latency: ring / context.sampleRate,
        load: (code, at, options) => ask({ type: 'load', id: next++, code, ...(at === undefined ? {} : { at }), ...(options?.from === undefined ? {} : { from: options.from }) }),
        set: (free, value, at) => ask({ type: 'set', id: next++, free, value, ...(at === undefined ? {} : { at }) }),
        knob: (cell, value, at) => ask({ type: 'knob', id: next++, cell, value, ...(at === undefined ? {} : { at }) }),
        press: (voice, key, velocity, at) => ask({ type: 'press', id: next++, voice, ...(key === undefined ? {} : { key }), ...(velocity === undefined ? {} : { velocity }), ...(at === undefined ? {} : { at }) }),
        release: (voice, key, at) => ask({ type: 'release', id: next++, voice, ...(key === undefined ? {} : { key }), ...(at === undefined ? {} : { at }) }),
        stats: () => ask({ type: 'stats', id: next++ }),
        async close() {
            node.disconnect();
            worker.terminate();
            for (const w of waiting.values())
                w.reject(new Error('cells: the shell was closed'));
            waiting.clear();
            if (made && context instanceof AudioContext)
                await context.close();
        },
    };
}
