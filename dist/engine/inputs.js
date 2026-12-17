import { stripComment } from "./parser/scanner.js";
import { readSoundRef } from "./sounds.js";
export const INPUT_REACH = 60;
export class LiveInput {
    rate;
    reach;
    chans = null;
    size;
    first = -1;
    next = 0;
    lateAt = -1;
    late = 0;
    lost = 0;
    constructor(rate, reach = INPUT_REACH) {
        this.rate = rate;
        this.reach = reach;
        if (!(reach > 0))
            throw new RangeError(`an input keeps more than 0 s, not ${reach}`);
        this.size = Math.ceil(reach * rate);
    }
    get span() {
        return this.first < 0 ? null : { from: this.first, to: this.next };
    }
    write(at, channels) {
        if (!Number.isInteger(at) || at < 0)
            throw new RangeError(`an input is written at a whole frame, 0 or more, not ${at}`);
        const n = channels[0]?.length ?? 0;
        if (!n)
            return;
        if (!this.chans) {
            this.chans = Array.from({ length: Math.min(2, channels.length) }, () => new Float32Array(this.size));
            this.first = at;
            this.next = at;
        }
        if (at + n <= this.next)
            return;
        if (at > this.next) {
            this.lost += at - this.next;
            for (let f = this.next; f < at; f++)
                for (const c of this.chans)
                    c[f % this.size] = 0;
        }
        const from = Math.max(at, this.next);
        this.chans.forEach((c, k) => {
            const src = channels[Math.min(k, channels.length - 1)];
            for (let f = from; f < at + n; f++)
                c[f % this.size] = src[f - at];
        });
        this.next = at + n;
    }
    read(frame, ch) {
        if (!this.chans || frame < this.first || frame < this.next - this.size)
            return 0;
        if (frame >= this.next) {
            if (frame > this.lateAt)
                ((this.lateAt = frame), this.late++);
            return 0;
        }
        return this.chans[Math.min(ch, this.chans.length - 1)][frame % this.size];
    }
    get channels() {
        return this.chans?.length ?? 0;
    }
    take(from, to) {
        if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < from)
            throw new RangeError(`a take is frames from ≤ to, whole, not ${from} to ${to}`);
        if (this.chans && from < this.next - this.size)
            throw new RangeError(`a take reaches back ${((this.next - from) / this.rate).toFixed(2)} s: an input keeps ${this.reach} s (reach)`);
        const chans = this.chans ?? [new Float32Array(this.size)];
        return {
            rate: this.rate,
            channels: chans.map((c) => {
                const out = new Float32Array(to - from);
                if (this.first >= 0)
                    for (let f = Math.max(from, this.first); f < Math.min(to, this.next); f++)
                        out[f - from] = c[f % this.size];
                return out;
            }),
        };
    }
}
export class Inputs {
    rate;
    reach;
    byName = new Map();
    constructor(rate, reach = INPUT_REACH) {
        this.rate = rate;
        this.reach = reach;
    }
    get(name) {
        return this.byName.get(name);
    }
    write(name, at, channels) {
        const got = this.byName.get(name) ?? this.byName.set(name, new LiveInput(this.rate, this.reach)).get(name);
        got.write(at, channels);
    }
    names() {
        return [...this.byName.keys()];
    }
    stats() {
        let late = 0;
        let lost = 0;
        for (const x of this.byName.values())
            ((late += x.late), (lost += x.lost));
        return { late, lost };
    }
}
export function withInputKept(source, input, ref) {
    if (!readSoundRef(ref))
        throw new RangeError(`a take is kept as a recording: sound(sha256:…), a name or a URI, not ${ref}`);
    const pattern = new RegExp(`(^|\\s)s=input\\(${input.replace(/[.\\-]/g, '\\$&')}\\)(?=\\s|$)`, 'g');
    return source
        .split('\n')
        .map((line) => {
        const code = stripComment(line);
        return code.replace(pattern, `$1s=sound(${ref})`) + line.slice(code.length);
    })
        .join('\n');
}
