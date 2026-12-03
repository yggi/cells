import { anchorSteps, pluginIn } from "./fills.js";
export const BUFFER = {
    ahead: 4,
    chunk: 8,
    hung: 250,
    kept: 1024,
};
export class LapBuffer {
    plugin;
    fragment;
    answers = new Map();
    asked = new Map();
    missed = new Map();
    at = 0;
    constructor(plugin) {
        this.plugin = plugin;
        this.fragment = {
            ...plugin,
            fill: (name, lap, args, fuel) => {
                if (plugin.fills[name]?.lap === undefined)
                    return plugin.fill(name, lap, args, fuel);
                const answer = this.answers.get(keyOf(name, lap));
                if (answer !== undefined)
                    return answer;
                this.missed.set(keyOf(name, lap), { fill: name, lap });
                return { refused: `${name}'s lap ${lap} isn't filled yet`, late: true };
            },
        };
    }
    ask(at, now) {
        this.at = at;
        const out = [];
        for (const [name, lapSeconds, laps] of this.streams()) {
            const from = Math.floor(at / lapSeconds + 1e-9);
            let i = from;
            while (i - from < laps && this.has(name, mod(i, laps)))
                i++;
            if (i - from >= laps)
                continue;
            const filled = i * lapSeconds;
            if (filled - at >= BUFFER.ahead - 1e-9)
                continue;
            for (; i * lapSeconds < filled + BUFFER.chunk - 1e-9 && i - from < laps; i++) {
                const lap = mod(i, laps);
                if (this.has(name, lap))
                    continue;
                this.asked.set(keyOf(name, lap), now);
                out.push({ fill: name, lap });
            }
        }
        return out;
    }
    put(fill, lap, answer) {
        const key = keyOf(fill, lap);
        this.asked.delete(key);
        this.missed.delete(key);
        this.answers.set(key, answer);
        if (this.answers.size > BUFFER.kept)
            this.trim();
    }
    hung(now) {
        for (const t of this.asked.values())
            if (now - t >= BUFFER.hung)
                return true;
        return false;
    }
    drop() {
        this.asked.clear();
    }
    get late() {
        return [...this.missed.values()];
    }
    get size() {
        return this.answers.size;
    }
    streams() {
        const p = this.plugin;
        return Object.entries(p.fills).flatMap(([name, f]) => f.lap === undefined ? [] : [[name, f.lap * p.stepSeconds, Math.max(1, Math.round(p.cycle / f.lap))]]);
    }
    has(fill, lap) {
        const key = keyOf(fill, lap);
        return this.answers.has(key) || this.asked.has(key);
    }
    trim() {
        const streams = new Map(this.streams().map(([name, s, laps]) => [name, { s, laps }]));
        const cycle = this.plugin.cycle * this.plugin.stepSeconds;
        for (const key of [...this.answers.keys()]) {
            if (this.answers.size <= BUFFER.kept)
                return;
            const [name, n] = splitKey(key);
            const st = streams.get(name);
            if (!st)
                continue;
            const start = n * st.s;
            const past = cycle > 0 ? mod(start - this.at, cycle) : start - this.at;
            const holds = past > cycle - st.s;
            if (!holds && past >= BUFFER.ahead + BUFFER.chunk)
                this.answers.delete(key);
        }
    }
}
export function clockSeconds(result, fragment, seconds) {
    const plugin = pluginIn(result, fragment);
    const site = [...result.cells.values()].find((c) => c.fill?.fragment === fragment && c.fill.clock);
    const clock = site?.fill?.clock;
    if (!plugin || !clock)
        return seconds;
    return seconds + anchorSteps(plugin, result.cells.get(clock)?.params.anchor) * plugin.stepSeconds;
}
const keyOf = (fill, lap) => `${fill}\n${lap}`;
const splitKey = (key) => {
    const at = key.lastIndexOf('\n');
    return [key.slice(0, at), Number(key.slice(at + 1))];
};
const mod = (a, n) => ((a % n) + n) % n;
