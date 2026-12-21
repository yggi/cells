/**
 * What a MIDI card sends of a voice beside its notes (decision 125, #1042): its bank and program, before its channel's
 * first note, and its controllers (`cc74=`), each a share from 0 to 1 sent as 0 to 127. A controller that moves
 * (`cc74=&sweep`, `cc74=0..1 * &k`, a `free()` played) follows its cells as `lpf=` does, read on the sixteenths at the
 * tempo (the main meter's, swing included; 120 bpm where there is none) and sent on one where its value as sent
 * differs from the sixteenth's before: at most once a sixteenth (yggi/webmidi decision 014's interval), a step on a
 * sixteenth at its time, one between (a triplet's) on the next. Each sixteenth is read against the one before alone,
 * so a lane laid a window at a time is the lane laid whole, as notes are.
 *
 * A voice sends them on every channel its notes go out on (`ChannelTable.voices`): on a piece's MIDI cards, each entry
 * it is on; with none, the channel it is routed to. A kit's members and a gate's receivers send none (their channel is
 * the kit's or the gate's).
 */
import { clocking } from './clocking';
import { mainMeter } from './midiclock';
import type { ChannelTable } from './midi';
import type { Plan } from './realize';
import { paramTracks, type ParamTrack } from './series';

/** One message beside the notes: where it goes and when (seconds), a program, or a controller's value (0 to 127). */
export type MidiControl = { readonly at: number; readonly channel: number; readonly port: number } & (
  { readonly kind: 'program'; readonly program: number } | { readonly kind: 'control'; readonly controller: number; readonly value: number }
);

/** A controller's share as sent: 0 to 127. */
const sent = (share: number) => Math.round(127 * Math.min(1, Math.max(0, share)));

/** A track's value at a time: its last point at or before it, or the ramp to the next point. */
function valueAt(track: ParamTrack, t: number): number {
  if (track.kind === 'env') return track.from;
  const pts = track.points;
  let i = -1;
  for (let k = 0; k < pts.length && pts[k]!.at <= t + 1e-9; k++) i = k;
  if (i < 0) return pts[0]?.value ?? 0;
  const p = pts[i]!;
  const next = pts[i + 1];
  if (next?.ramp && next.at > p.at && !Number.isNaN(p.value) && !Number.isNaN(next.value)) return p.value + ((next.value - p.value) * (t - p.at)) / (next.at - p.at);
  return p.value;
}

/** The sixteenths at the tempo: each one's start, by its index (the main meter's time map; none, 120 bpm). */
function sixteenths(p: Plan): { at(j: number): number; index(t: number): number } {
  const meter = mainMeter(p.result);
  if (!meter) return { at: (j) => j * 0.125, index: (t) => Math.floor(t / 0.125 + 1e-9) };
  const map = clocking(p.result, p.statics).played(meter.cell);
  // (a meter's step is its beat's share: `beat` steps a quarter note, so a sixteenth is a quarter of them)
  const per = meter.beat / 4;
  return { at: (j) => map.q(j * per), index: (t) => Math.floor(map.stepAt(Math.max(0, t)) / per + 1e-9) };
}

/** The messages beside the notes in [from, to) seconds, by time (at one time: bank, program, then controllers by number). */
export function midiControls(p: Plan, table: ChannelTable, from: number, to: number): MidiControl[] {
  const out: MidiControl[] = [];
  if (!(to > from)) return out;
  const grid = sixteenths(p);
  const lanes = new Map<string, Record<string, ParamTrack> | undefined>();
  for (const { voice, channel, port } of table.voices) {
    const c = p.result.cells.get(voice);
    if (!c?.voice) continue;
    const where = { channel, port };
    // (at the start: its bank, its program, and each controller's first value)
    if (from <= 0 && to > 0) {
      const bank = c.params.bank;
      if (typeof bank === 'number') {
        out.push({ at: 0, ...where, kind: 'control', controller: 0, value: (bank >> 7) & 0x7f });
        out.push({ at: 0, ...where, kind: 'control', controller: 32, value: bank & 0x7f });
      }
      if (typeof c.params.program === 'number') out.push({ at: 0, ...where, kind: 'program', program: c.params.program });
    }
    const controllers = [...new Set([...Object.keys(c.params), ...Object.keys(c.paramCells ?? {})].filter((k) => /^cc\d+$/.test(k)))].sort((a, b) => +a.slice(2) - +b.slice(2));
    if (!controllers.length) continue;
    if (!lanes.has(voice)) {
      // (its moving controllers over the window, the sixteenth before it included: each is read against the one before)
      const a = Math.max(0, grid.at(Math.max(0, grid.index(from) - 1)));
      lanes.set(voice, paramTracks(p, voice, a, Math.max(0, to - a) + 1, true));
    }
    const tracks = lanes.get(voice);
    for (const key of controllers) {
      const controller = +key.slice(2);
      const fixed = c.params[key];
      const track = tracks?.[key];
      if (!track) {
        if (typeof fixed === 'number' && from <= 0 && to > 0) out.push({ at: 0, ...where, kind: 'control', controller, value: sent(fixed) });
        continue;
      }
      // (a value not set, NaN: a rest in a line it reads, decision 143, #1252: the lock is off, nothing is sent)
      if (from <= 0 && to > 0 && !Number.isNaN(valueAt(track, 0))) out.push({ at: 0, ...where, kind: 'control', controller, value: sent(valueAt(track, 0)) });
      // (each sixteenth in the window: its value, where it differs, as sent, from the sixteenth's before; the first's,
      // at the start, sent above)
      for (let j = Math.max(1, grid.index(from)); ; j++) {
        const at = grid.at(j);
        if (!(at > grid.at(j - 1)) || at >= to - 1e-9) break;
        if (at < from - 1e-9) continue;
        const v = valueAt(track, at);
        if (Number.isNaN(v)) continue;
        const value = sent(v);
        if (value !== sent(valueAt(track, grid.at(j - 1)))) out.push({ at, ...where, kind: 'control', controller, value });
      }
    }
  }
  const rank = (m: MidiControl) => (m.kind === 'program' ? 1 : m.controller === 0 || m.controller === 32 ? 0 : 2);
  return out.sort(
    (x, y) => x.at - y.at || x.port - y.port || x.channel - y.channel || rank(x) - rank(y) || (x.kind === 'control' && y.kind === 'control' ? x.controller - y.controller : 0),
  );
}
