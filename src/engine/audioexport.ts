/**
 * A piece as audio (decision 062), the twin of `pieceMidi`: its notes as the renderer sounds them, over the span every
 * render takes (`span.ts`: a piece that ends whole, a loop one cycle, an hour at most, or what the caller gives), and
 * the tail after it. The piece is compiled by the caller: one rendered at another rate than its `Env`'s `SAMPLE_RATE`
 * is compiled at that rate, so a cell reading it (`loop=SAMPLE_RATE`) agrees with what it is rendered at.
 */
import { eventsBetween, plan } from './realize';
import { REACH_BACK } from './player';
import { createRenderer, loudness, struckAt, type RenderDiagnostic, type RenderOptions, type Tracks } from './render';
import { retime, bodyTunings, tapeSpeeds, windowAt } from './schedule';
import { spanOf, type Span, type SpanOptions } from './span';
import type { CompileResult, Shifts } from './program';

export interface AudioOptions extends SpanOptions {
  /** Hz: 48000 where left out. */
  readonly sampleRate?: number;
  readonly tracks?: Tracks;
  /** What is switched off (graph ids): the piece's `off` cells where left out. */
  readonly muted?: ReadonlySet<string>;
  /** The recordings its `s=sound(…)` voices play (decision 115), as the renderer takes them. */
  readonly sounds?: RenderOptions['sounds'];
}

export interface PieceAudio {
  readonly sampleRate: number;
  readonly span: Span;
  /** The mix: left and right. */
  readonly mix: readonly [Float32Array, Float32Array];
  /** The stems, by name: a voice each (`tracks: 'voices'`) or an entry of the card each (`'entries'`); they sum to the mix. */
  readonly stems: readonly { readonly name: string; readonly channels: readonly [Float32Array, Float32Array] }[];
  readonly diagnostics: readonly RenderDiagnostic[];
  /** The mix's loudness: RMS and peak in dB below full scale, and the samples that reached it. */
  readonly loudness: { readonly rms: number; readonly peak: number; readonly clipped: number };
}

/** A compiled piece, rendered (see the module's comment). */
export function pieceAudio(result: CompileResult, shifts: Shifts, options: AudioOptions = {}): PieceAudio {
  const muted = options.muted ?? result.off;
  const p = plan(result, shifts, muted);
  const span = spanOf(result, p, options);
  const seconds = span.to - span.from;
  const r = createRenderer(result, shifts, { sampleRate: options.sampleRate, tracks: options.tracks, muted, sounds: options.sounds });
  // (a drone's note held to the span's end; begun later, the notes from then on, moved to the render's start)
  // (and the notes under way at its start, struck there for the rest of their length, as the live player's seek strikes
  // them: #1141)
  if (span.from > 0) {
    const under = struckAt(eventsBetween(p, Math.max(0, span.from - REACH_BACK), span.from, true, { begins: span.from }), span.from);
    r.add(retime({ from: span.from, to: span.from, events: under, tapes: [], clock: null }, 0, 1).events);
    const w = retime(windowAt(p, span.from, seconds, { begins: span.from, until: span.to }), 0, 1);
    r.add(w.events);
    r.speed(w.tapes);
    if (w.tunings) r.tune(w.tunings);
  } else {
    r.add(eventsBetween(p, 0, seconds, true, { until: seconds }));
    // (sound tapes on a moving clock: their speed over the whole render)
    r.speed(tapeSpeeds(p, 0, seconds));
    // (resonators tuned by cells: their tuning over the whole render)
    r.tune(bodyTunings(p, 0, seconds));
  }
  const out = r.render(Math.round((seconds + span.tail) * r.sampleRate));
  return {
    sampleRate: r.sampleRate,
    span,
    mix: out.mix,
    stems: r.stems.map((name) => ({ name, channels: out.stems.get(name)! })),
    diagnostics: r.diagnostics,
    loudness: loudness(out.mix),
  };
}
