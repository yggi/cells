const HASH = /^sha256:[0-9a-f]{64}$/;
const NAME = /^[A-Za-z_][\w.-]*$/;
const URI = /^[a-z][a-z0-9+.-]*:\/\/[^\s()]+$/;
export function readSoundRef(text) {
    if (HASH.test(text))
        return { kind: 'hash', ref: text };
    if (URI.test(text))
        return { kind: 'uri', ref: text };
    if (NAME.test(text) && !text.startsWith('sha256'))
        return { kind: 'name', ref: text };
    return null;
}
export function soundOf(s) {
    return typeof s === 'string' && s.startsWith('sound(') && s.endsWith(')') ? s.slice(6, -1) : null;
}
export function inputOf(s) {
    if (typeof s !== 'string' || !s.startsWith('input(') || !s.endsWith(')'))
        return null;
    const name = s.slice(6, -1);
    return NAME.test(name) ? name : null;
}
export const INLINE_LIMIT = 1_000_000;
export function inlineSounds(text) {
    const sounds = [];
    const problems = [];
    const lines = text.split('\n');
    let total = 0;
    for (let i = 0; i < lines.length; i++) {
        const head = lines[i].match(/^```sound(?:\s+(\S+))?(?:\s+(\S+))?\s*$/);
        if (!head)
            continue;
        const start = i;
        let body = '';
        for (i++; i < lines.length && !/^```\s*$/.test(lines[i]); i++)
            body += lines[i].trim();
        const line = start + 1;
        if (i >= lines.length)
            problems.push({ line, message: 'a ```sound fence with no end' });
        const ref = head[1];
        if (!ref || !HASH.test(ref)) {
            problems.push({ line, message: 'an inline sound is named by its hash: ```sound sha256:<64 hex digits> name.wav' });
            continue;
        }
        const bytes = fromBase64(body);
        if (!bytes) {
            problems.push({ line, message: `${ref} isn't base64` });
            continue;
        }
        total += bytes.length;
        if (total > INLINE_LIMIT) {
            problems.push({ line, message: `more than ${INLINE_LIMIT} bytes of inline sound in one file: keep ${ref} beside it, by its hash or a name` });
            continue;
        }
        sounds.push({ ref, name: head[2] ?? null, bytes, line });
    }
    return { sounds, problems };
}
export function inlineSoundFence(ref, bytes, name) {
    const b = toBase64(bytes);
    const rows = [];
    for (let i = 0; i < b.length; i += 76)
        rows.push(b.slice(i, i + 76));
    return ['```sound ' + ref + (name ? ` ${name}` : ''), ...rows, '```'].join('\n');
}
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const INDEX = new Map([...ALPHABET].map((c, i) => [c, i]));
export function fromBase64(text) {
    const s = text.replace(/=+$/, '');
    if (s.length % 4 === 1)
        return null;
    const out = new Uint8Array(Math.floor((s.length * 3) / 4));
    let o = 0;
    for (let i = 0; i < s.length; i += 4) {
        let n = 0;
        const k = Math.min(4, s.length - i);
        for (let j = 0; j < 4; j++) {
            const v = j < k ? INDEX.get(s[i + j]) : 0;
            if (v === undefined)
                return null;
            n = (n << 6) | v;
        }
        out[o++] = (n >> 16) & 255;
        if (k > 2)
            out[o++] = (n >> 8) & 255;
        if (k > 3)
            out[o++] = n & 255;
    }
    return out;
}
export function toBase64(bytes) {
    let out = '';
    for (let i = 0; i < bytes.length; i += 3) {
        const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
        const k = Math.min(3, bytes.length - i);
        out += ALPHABET[(n >> 18) & 63] + ALPHABET[(n >> 12) & 63] + (k > 1 ? ALPHABET[(n >> 6) & 63] : '=') + (k > 2 ? ALPHABET[n & 63] : '=');
    }
    return out;
}
export function readWav(bytes) {
    const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const tag = (at) => String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);
    if (bytes.length < 12 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE')
        throw new Error('not a WAV file (no RIFF/WAVE header)');
    let fmt = null;
    for (let at = 12; at + 8 <= bytes.length;) {
        const id = tag(at);
        const size = d.getUint32(at + 4, true);
        const body = at + 8;
        if (id === 'fmt ') {
            let format = d.getUint16(body, true);
            if (format === 0xfffe && size >= 26)
                format = d.getUint16(body + 24, true);
            fmt = { format, channels: d.getUint16(body + 2, true), rate: d.getUint32(body + 4, true), bits: d.getUint16(body + 14, true) };
        }
        else if (id === 'data') {
            if (!fmt)
                throw new Error('a WAV file whose data comes before its format');
            const { format, channels, rate, bits } = fmt;
            const width = bits / 8;
            const float = format === 3 && bits === 32;
            if (!(float || (format === 1 && [8, 16, 24, 32].includes(bits))))
                throw new Error(`a WAV of format ${format} at ${bits} bits: PCM of 8 to 32 bits, or 32-bit float`);
            if (channels < 1 || !(rate > 0))
                throw new Error('a WAV with no channels or no rate');
            const frames = Math.floor(Math.min(size, bytes.length - body) / (width * channels));
            const kept = Math.min(channels, 2);
            const out = Array.from({ length: kept }, () => new Float32Array(frames));
            for (let f = 0; f < frames; f++)
                for (let c = 0; c < kept; c++) {
                    const p = body + (f * channels + c) * width;
                    out[c][f] = float
                        ? d.getFloat32(p, true)
                        : bits === 8
                            ? (bytes[p] - 128) / 128
                            : bits === 16
                                ? d.getInt16(p, true) / 32768
                                : bits === 24
                                    ? ((bytes[p] | (bytes[p + 1] << 8) | (bytes[p + 2] << 16)) << 8) / 2147483648
                                    : d.getInt32(p, true) / 2147483648;
                }
            return { rate, channels: out };
        }
        at = body + size + (size & 1);
    }
    throw new Error('a WAV file with no data');
}
