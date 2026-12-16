import { fft } from "./time/fft.js";
export const TAP_HZ = 30;
export const MIX = 'mix';
export const voiceTap = (name) => `voice:${name}`;
export const mixTap = (name) => `mix:${name}`;
export const WAVE = { fewest: 32, most: 8192 };
export const SPECTRUM = { fewest: 32, most: 32768 };
function blackman(n) {
    const w = new Float64Array(n);
    for (let i = 0; i < n; i++)
        w[i] = 0.42 - 0.5 * Math.cos((2 * Math.PI * i) / n) + 0.08 * Math.cos((4 * Math.PI * i) / n);
    return w;
}
const isPow2 = (n) => Number.isInteger(n) && n > 0 && (n & (n - 1)) === 0;
export function createTaps(options) {
    const rate = options.sampleRate;
    const hz = options.hz ?? TAP_HZ;
    if (!(hz > 0 && hz <= TAP_HZ))
        throw new RangeError(`taps read more than 0 and at most ${TAP_HZ} times a second, not ${hz}`);
    if (!(rate > 0))
        throw new RangeError(`a tap's sample rate is more than 0 Hz, not ${rate}`);
    const period = Math.ceil(rate / hz);
    const sources = [];
    let position = 0;
    const open = (name, ask = {}) => {
        if (name !== MIX && !name.startsWith('voice:') && !name.startsWith('mix:'))
            throw new RangeError(`a tap's source is '${MIX}', 'voice:<name>' or 'mix:<name>', not '${name}'`);
        const wave = ask.wave ?? 0;
        const spectrum = ask.spectrum ?? 0;
        const smoothing = ask.smoothing ?? 0;
        if (wave && !(Number.isInteger(wave) && wave >= WAVE.fewest && wave <= WAVE.most))
            throw new RangeError(`a waveform is ${WAVE.fewest} to ${WAVE.most} frames, not ${wave}`);
        if (spectrum && !(isPow2(spectrum) && spectrum >= SPECTRUM.fewest && spectrum <= SPECTRUM.most))
            throw new RangeError(`a spectrum is a power of two from ${SPECTRUM.fewest} to ${SPECTRUM.most} frames, not ${spectrum}`);
        if (!(smoothing >= 0 && smoothing <= 1))
            throw new RangeError(`a spectrum's smoothing is 0 to 1, not ${smoothing}`);
        const was = sources.findIndex((s) => s.name === name);
        const size = Math.max(wave, spectrum);
        const s = {
            name,
            wave,
            spectrum,
            smoothing,
            history: new Float32Array(size),
            head: 0,
            peak: was >= 0 ? sources[was].peak : [0, 0],
            sum: was >= 0 ? sources[was].sum : [0, 0],
            count: was >= 0 ? sources[was].count : 0,
            ...(spectrum ? { window: blackman(spectrum), re: new Float64Array(spectrum), im: new Float64Array(spectrum), last: new Float64Array(spectrum / 2) } : {}),
        };
        if (was >= 0)
            sources[was] = s;
        else
            sources.push(s);
    };
    const take = (s, ch, from, to) => {
        s.count += to - from;
        if (!ch) {
            for (let i = from; i < to && s.history.length; i++)
                ((s.history[s.head] = 0), (s.head = (s.head + 1) % s.history.length));
            return;
        }
        const [l, r] = ch;
        for (let i = from; i < to; i++) {
            const a = l[i];
            const b = r[i];
            if (Math.abs(a) > s.peak[0])
                s.peak[0] = Math.abs(a);
            if (Math.abs(b) > s.peak[1])
                s.peak[1] = Math.abs(b);
            s.sum[0] += a * a;
            s.sum[1] += b * b;
            if (s.history.length) {
                s.history[s.head] = (a + b) / 2;
                s.head = (s.head + 1) % s.history.length;
            }
        }
    };
    const read = (s) => {
        const n = Math.max(1, s.count);
        const H = s.history.length;
        const last = (k, into) => {
            for (let i = 0; i < k; i++)
                into(i, s.history[(s.head - k + i + H) % H]);
        };
        let wave;
        if (s.wave) {
            const w = new Float32Array(s.wave);
            last(s.wave, (i, v) => (w[i] = v));
            wave = w;
        }
        let spectrum;
        if (s.spectrum) {
            const N = s.spectrum;
            const re = s.re;
            const im = s.im;
            const win = s.window;
            last(N, (i, v) => ((re[i] = v * win[i]), (im[i] = 0)));
            fft(re, im);
            spectrum = new Float32Array(N / 2);
            const prev = s.last;
            for (let k = 0; k < N / 2; k++) {
                const m = s.smoothing * prev[k] + (1 - s.smoothing) * (Math.hypot(re[k], im[k]) / N);
                prev[k] = m;
                spectrum[k] = 20 * Math.log10(m);
            }
        }
        const reading = {
            source: s.name,
            peak: [s.peak[0], s.peak[1]],
            rms: [Math.sqrt(s.sum[0] / n), Math.sqrt(s.sum[1] / n)],
            ...(wave ? { wave } : {}),
            ...(spectrum ? { spectrum } : {}),
        };
        s.peak = [0, 0];
        s.sum = [0, 0];
        s.count = 0;
        return reading;
    };
    const feed = (rendered, at) => {
        if (at !== position)
            throw new RangeError(`taps are fed what follows what they were fed: frame ${position}, not ${at}`);
        const n = rendered.mix[0].length;
        const frames = [];
        let i = 0;
        while (i < n) {
            const end = (Math.floor(position / period) + 1) * period;
            const to = Math.min(n, i + (end - position));
            for (const s of sources)
                take(s, s.name === MIX ? rendered.mix : rendered.stems.get(s.name.startsWith('mix:') ? s.name : s.name.slice('voice:'.length)), i, to);
            position += to - i;
            i = to;
            if (position === end)
                frames.push({ frame: end, readings: sources.map(read) });
        }
        return frames;
    };
    return {
        period,
        get sources() {
            return sources.map((s) => s.name);
        },
        open,
        close: (name) => {
            const i = sources.findIndex((s) => s.name === name);
            if (i < 0)
                return false;
            sources.splice(i, 1);
            return true;
        },
        feed,
    };
}
