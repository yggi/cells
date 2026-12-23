/**
 * Live inputs (decision 118, #1060, rung 4 of #1074): what a host's audio inputs played, frame by frame on the player's
 * frames, for a voice that plays one (`s=input(EP-133)`) to read as it renders. Pure: the host captures the input and
 * writes its frames here, each at the player's frame it is to be heard from (the shell: where the worklet stood as it
 * captured them, plus its floor, a ring and a block); the renderer reads them a frame at a time, so a scripted input
 * renders the same in chunks of any size as whole.
 *
 * - **A frame not yet written is silence, counted** (`late`): nothing is invented (decision 085 §8's rule). Before an
 *   input's first frame it is silence that isn't late: the input hasn't begun.
 * - **A gap is silence, counted** (`lost`): frames skipped between two writes (a worklet that played a late quantum
 *   captured an input the player had no frame for) are written as zeros.
 * - **An input is two channels** (#1285): frames written on one are the same on both sides, so a source plays as it came
 *   whether it is mono, stereo, or mono until its sound starts (a silent Web Audio node hands over one channel).
 * - **A take is the frames as written, bit for bit** (`take`), the last `reach` seconds at most: what Keep writes into
 *   the host's sound store, and its hash into the text (`withInputKept`).
 */
import { stripComment } from './parser/scanner';
import { readSoundRef, type Sound } from './sounds';

/** How long an input is kept for a take, by default (s): 60 s, 23 MB at 48 kHz. */
export const INPUT_REACH = 60;

/** One input: its frames on the player's frames, the last `reach` seconds of them kept. */
export class LiveInput {
  /** Frames kept: a ring a side, left and right. */
  private chans: readonly [Float32Array, Float32Array] | null = null;
  private readonly size: number;
  /** The first frame written (−1: none yet), and the frame after the last written. */
  private first = -1;
  private next = 0;
  /** The last frame read before it was written, so a frame read by several voices counts once. */
  private lateAt = -1;
  /** Frames read before they were written: heard as silence. */
  late = 0;
  /** Frames skipped between two writes: written as silence. */
  lost = 0;

  constructor(
    readonly rate: number,
    readonly reach = INPUT_REACH,
  ) {
    if (!(reach > 0)) throw new RangeError(`an input keeps more than 0 s, not ${reach}`);
    this.size = Math.ceil(reach * rate);
  }

  /** The frames written so far: from the first to the one after the last; null before any. */
  get span(): { readonly from: number; readonly to: number } | null {
    return this.first < 0 ? null : { from: this.first, to: this.next };
  }

  /**
   * Write frames from the player's frame `at` on: one channel (the same on both sides) or two, of one length. A frame already written stays as it
   * was (a write that overlaps one before it gives only what follows); frames skipped since the last write are silence,
   * counted (`lost`).
   */
  write(at: number, channels: readonly Float32Array[]): void {
    if (!Number.isInteger(at) || at < 0) throw new RangeError(`an input is written at a whole frame, 0 or more, not ${at}`);
    const n = channels[0]?.length ?? 0;
    if (!n) return;
    if (!this.chans) {
      this.chans = [new Float32Array(this.size), new Float32Array(this.size)];
      this.first = at;
      this.next = at;
    }
    if (at + n <= this.next) return;
    if (at > this.next) {
      this.lost += at - this.next;
      for (let f = this.next; f < at; f++) for (const c of this.chans) c[f % this.size] = 0;
    }
    const from = Math.max(at, this.next);
    this.chans.forEach((c, k) => {
      const src = channels[Math.min(k, channels.length - 1)]!;
      for (let f = from; f < at + n; f++) c[f % this.size] = src[f - at]!;
    });
    this.next = at + n;
  }

  /** Its frame `frame` on channel `ch` (0 left, 1 right): silence where none is kept. */
  read(frame: number, ch: 0 | 1): number {
    if (!this.chans || frame < this.first || frame < this.next - this.size) return 0;
    if (frame >= this.next) {
      if (frame > this.lateAt) ((this.lateAt = frame), this.late++);
      return 0;
    }
    return this.chans[ch][frame % this.size]!;
  }

  /**
   * A take: frames [from, to) as they were written, bit for bit, two channels, silence where none was (before the input began, after
   * the last written). At most `reach` seconds back from the last written; further back is a RangeError.
   */
  take(from: number, to: number): Sound {
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < from) throw new RangeError(`a take is frames from ≤ to, whole, not ${from} to ${to}`);
    if (this.chans && from < this.next - this.size)
      throw new RangeError(`a take reaches back ${((this.next - from) / this.rate).toFixed(2)} s: an input keeps ${this.reach} s (reach)`);
    const chans = this.chans ?? [new Float32Array(0), new Float32Array(0)];
    return {
      rate: this.rate,
      channels: chans.map((c) => {
        const out = new Float32Array(to - from);
        if (this.first >= 0) for (let f = Math.max(from, this.first); f < Math.min(to, this.next); f++) out[f - from] = c[f % this.size]!;
        return out;
      }),
    };
  }
}

/** A host's inputs, by name (as `input(…)` names one): each made at its first write. */
export class Inputs {
  private readonly byName = new Map<string, LiveInput>();
  constructor(
    readonly rate: number,
    readonly reach = INPUT_REACH,
  ) {}

  get(name: string): LiveInput | undefined {
    return this.byName.get(name);
  }

  /** Write an input's frames from the player's frame `at` (`LiveInput.write`). */
  write(name: string, at: number, channels: readonly Float32Array[]): void {
    const got = this.byName.get(name) ?? this.byName.set(name, new LiveInput(this.rate, this.reach)).get(name)!;
    got.write(at, channels);
  }

  /** The inputs written so far, by name. */
  names(): string[] {
    return [...this.byName.keys()];
  }

  /** Frames read before they were written, and skipped between writes, over every input. */
  stats(): { readonly late: number; readonly lost: number } {
    let late = 0;
    let lost = 0;
    for (const x of this.byName.values()) ((late += x.late), (lost += x.lost));
    return { late, lost };
  }
}

/**
 * A take kept (decision 118): every `s=input(<input>)` of a text written `s=sound(<ref>)`, the take's reference in the
 * host's sound store (its hash, `sha256:…`, as decision 115 names one). Nothing else moves, comments and labels
 * included, so the text plays the take where it played the input, and a render offline hears it. A reference that isn't
 * one is a RangeError.
 */
export function withInputKept(source: string, input: string, ref: string): string {
  if (!readSoundRef(ref)) throw new RangeError(`a take is kept as a recording: sound(sha256:…), a name or a URI, not ${ref}`);
  const pattern = new RegExp(`(^|\\s)s=input\\(${input.replace(/[.\\-]/g, '\\$&')}\\)(?=\\s|$)`, 'g');
  return source
    .split('\n')
    .map((line) => {
      const code = stripComment(line);
      return code.replace(pattern, `$1s=sound(${ref})`) + line.slice(code.length);
    })
    .join('\n');
}
