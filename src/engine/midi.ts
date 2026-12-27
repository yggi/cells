/**
 * MIDI out, the pure part (#205): a played note (`Played`, realize.ts) as MIDI — its note and the cents it is off a
 * key, its velocity, its pitch bends — and which channel each voice of a piece goes to, with a kit's members on
 * channel 10 under General MIDI drum notes picked by their names (a kit read beside a pitch term is transposed, decision
 * 029: its members go out at their pitch, as voices). Sending it, at the right moment and with the
 * note-offs worked out, is the browser's business (`src/midi/out.ts`).
 *
 * Two ways a piece's notes find their channels (decision 019): a piece with MIDI cards (map=midi) says it — each note
 * goes where its cards' entries say (`Played.midi`), on their channels and output slots, and nothing else is sent; a
 * piece with none goes out on the app's outputs, by default every voice heard on the first, on a channel of its own in
 * the order the piece declares them; the MIDI page's matrix puts each on any output and channel, and this browser keeps
 * it (docs/ui/midi.md).
 */
import type { Played } from './realize';
import { isMidiCard, type CompileResult, type Output } from './program';
import { refsOf } from './readers';

/** The channel a kit's members play on (General MIDI drums), 1–16. */
const DRUM_CHANNEL = 10;
/** The bend range most synths start with, in semitones each way; an MPE synth takes 48. */
export const DEFAULT_BEND_RANGE = 2;
/** A pitch bend's centre: no bend. */
export const BEND_CENTRE = 8192;
/** How finely a glide (a ramped bend) is sampled into bend messages, in seconds. */
const BEND_STEP = 0.02;
/** Cents off a key that count as on it (a frequency's rounding): no bend is sent for less. */
const IN_TUNE = 0.5;

/** A frequency as the MIDI note nearest it, tuned from A4 (note 69), and the cents it is above that note (−50 … 50). */
export function noteOf(freq: number, a4 = 440): { note: number; cents: number } {
  const n = 69 + 12 * Math.log2(freq / a4);
  const note = Math.round(n);
  return { note, cents: (n - note) * 100 };
}

/** Cents of bend as a 14-bit pitch-bend value (0 … 16383, 8192 the centre) on a synth bending `range` semitones each way. */
export function bendValue(cents: number, range = DEFAULT_BEND_RANGE): number {
  if (!Number.isFinite(cents)) return BEND_CENTRE;
  const v = Math.round(BEND_CENTRE + (cents / (100 * range)) * BEND_CENTRE);
  return Math.max(0, Math.min(16383, v));
}

/** A pitch-bend message on a channel (1–16). */
export const bendMessage = (channel: number, value: number): number[] => [0xe0 | ((channel - 1) & 15), value & 0x7f, (value >> 7) & 0x7f];

/**
 * How hard a note is struck, 1 … 127: its level at its start times the louder of its two channels' gains (on a MIDI
 * card, the gain of its product there), the size of that gain: MIDI has no phase. Synths
 * mostly turn velocity into amplitude on a square law, so the velocity is the square root of that amplitude.
 */
export function velocityOf(e: Pick<Played, 'gains' | 'levels'>, gain = Math.max(Math.abs(e.gains[0]), Math.abs(e.gains[1]))): number {
  const level = e.levels[0]?.level ?? 1;
  // (the size of the gain: MIDI has no phase, so an inverted voice is struck as hard as the same voice upright)
  const amp = Math.max(0, level * Math.abs(gain));
  const v = Math.round(127 * Math.sqrt(Math.min(1, amp)));
  return Math.max(1, Math.min(127, Number.isFinite(v) ? v : 1));
}

/**
 * General MIDI's 47 percussion notes, 35–81, each under its kit name and its aliases (decision 054, ruling 3; #225):
 * Strudel's short name where Strudel has one (`bd`, `sd`, `hh`, `oh`, `cp`, `rim`, `lt`, `mt`, `ht`, `cr`, `rd`, `cb`,
 * `tb`, `sh`; decision 027, a spelling shared with Strudel keeps its meaning) and General MIDI's name as an alias, else
 * General MIDI's name itself. A General MIDI name is spelled as one word: lower case, its words and hyphens run
 * together (*Low-Mid Tom*, `lowmidtom`), a closing 1 dropped and a closing 2 spelled `two` (*Crash Cymbal 2*,
 * `crashcymbaltwo`), since a trailing number is a copy's (`bd2` is a kick). The clave is General MIDI's `claves`, 75,
 * Strudel's sample bank's `clave` its alias (Strudel has no short name for it): a sound of its own, not the side stick
 * (`rim`, `rs`, 37) a drummer plays it with on a kit. `sh` is the maracas, 70 (#178: Strudel's shakers).
 * The seed library's General MIDI kit defines a voice under each kit name (`fragments/instruments/gm-kit.md`).
 */
export const GM_KIT: readonly { readonly note: number; readonly name: string; readonly aliases: readonly string[] }[] = [
  { note: 35, name: 'acousticbassdrum', aliases: [] },
  { note: 36, name: 'bd', aliases: ['kick', 'kd', 'bassdrum'] },
  { note: 37, name: 'rim', aliases: ['rs', 'sidestick'] },
  { note: 38, name: 'sd', aliases: ['snare', 'acousticsnare'] },
  { note: 39, name: 'cp', aliases: ['clap', 'handclap'] },
  { note: 40, name: 'electricsnare', aliases: [] },
  { note: 41, name: 'lt', aliases: ['lo', 'lowfloortom'] },
  { note: 42, name: 'hh', aliases: ['ch', 'closedhihat'] },
  { note: 43, name: 'highfloortom', aliases: [] },
  { note: 44, name: 'ph', aliases: ['pedalhihat'] },
  { note: 45, name: 'mt', aliases: ['tom', 'mid', 'lowtom'] },
  { note: 46, name: 'oh', aliases: ['openhihat'] },
  { note: 47, name: 'lowmidtom', aliases: [] },
  { note: 48, name: 'ht', aliases: ['hi', 'himidtom'] },
  { note: 49, name: 'cr', aliases: ['crash', 'crashcymbal'] },
  { note: 50, name: 'hightom', aliases: [] },
  { note: 51, name: 'rd', aliases: ['ride', 'ridecymbal'] },
  { note: 52, name: 'chinesecymbal', aliases: [] },
  { note: 53, name: 'ridebell', aliases: [] },
  { note: 54, name: 'tb', aliases: ['tambourine'] },
  { note: 55, name: 'splashcymbal', aliases: [] },
  { note: 56, name: 'cb', aliases: ['cowbell'] },
  { note: 57, name: 'crashcymbaltwo', aliases: [] },
  { note: 58, name: 'vibraslap', aliases: [] },
  { note: 59, name: 'ridecymbaltwo', aliases: [] },
  { note: 60, name: 'hibongo', aliases: [] },
  { note: 61, name: 'lowbongo', aliases: [] },
  { note: 62, name: 'mutehiconga', aliases: [] },
  { note: 63, name: 'openhiconga', aliases: [] },
  { note: 64, name: 'lowconga', aliases: [] },
  { note: 65, name: 'hightimbale', aliases: [] },
  { note: 66, name: 'lowtimbale', aliases: [] },
  { note: 67, name: 'highagogo', aliases: [] },
  { note: 68, name: 'lowagogo', aliases: [] },
  { note: 69, name: 'cabasa', aliases: [] },
  { note: 70, name: 'sh', aliases: ['maracas'] },
  { note: 71, name: 'shortwhistle', aliases: [] },
  { note: 72, name: 'longwhistle', aliases: [] },
  { note: 73, name: 'shortguiro', aliases: [] },
  { note: 74, name: 'longguiro', aliases: [] },
  { note: 75, name: 'claves', aliases: ['clave'] },
  { note: 76, name: 'hiwoodblock', aliases: [] },
  { note: 77, name: 'lowwoodblock', aliases: [] },
  { note: 78, name: 'mutecuica', aliases: [] },
  { note: 79, name: 'opencuica', aliases: [] },
  { note: 80, name: 'mutetriangle', aliases: [] },
  { note: 81, name: 'opentriangle', aliases: [] },
];
const GM_DRUMS: ReadonlyMap<string, number> = new Map(GM_KIT.flatMap(({ note, name, aliases }) => [name, ...aliases].map((n) => [n, note] as const)));
const KIT_VOICES: ReadonlyMap<number, string> = new Map(GM_KIT.map(({ note, name }) => [note, name]));
/** The kit member's name for a General MIDI drum note (`GM_KIT`: 36 is `bd`, 38 `sd`, 75 `claves`), or null for a note that is none: `gmDrumNote`'s inverse, for a name's canonical form. */
export function kitVoiceOf(note: number): string | null {
  return KIT_VOICES.get(note) ?? null;
}
/** The General MIDI drum note for a kit member's name or alias (`GM_KIT`; lower case, a trailing number ignored: `bd2` is a kick), or null for a name it doesn't know. */
export function gmDrumNote(name: string): number | null {
  return GM_DRUMS.get(name.toLowerCase().replace(/\d+$/, '')) ?? null;
}

/**
 * Each kit member's drum note: the one it writes (`noteOf`: its `note=`, decision 075), else the next note from 36 that no
 * other member has, up to 127 (a member past that has none, and isn't sent). A member's name gives none: `gm_kit` writes
 * each General MIDI drum's note on its line. A host reading a list of names it saved itself (`midiimport.ts`) passes
 * `gmDrumNote`.
 */
export function kitNotes(members: readonly string[], noteOf: (member: string) => number | null | undefined): Map<string, number> {
  const out = new Map<string, number>();
  for (const m of members) {
    const n = noteOf(m);
    if (n !== null && n !== undefined) out.set(m, n);
  }
  const taken = new Set(out.values());
  let next = 36;
  for (const m of members) {
    if (out.has(m)) continue;
    while (next <= 127 && taken.has(next)) next++;
    if (next > 127) break;
    out.set(m, next);
    taken.add(next);
  }
  return out;
}

/**
 * Where a piece's notes go: each gate (all its receivers) and each voice it plays directly on a channel of an output, each
 * kit member with a note on the kit's channel of each output it goes to.
 */
export interface ChannelTable {
  /**
   * The gates and the voices played directly, in the order the piece declares them, each on a channel (1–16) of an
   * output (`port`: 1 the first); a voice sent to several outputs, or set by the piece's MIDI cards on several channels,
   * has an entry for each.
   */
  readonly voices: readonly { readonly voice: string; readonly channel: number; readonly port: number }[];
  /** The kits' members, in the order the piece declares them, each with its General MIDI drum note. */
  readonly kit: readonly { readonly member: string; readonly note: number }[];
  /** The outputs the kits' members go to, each on a channel (10, General MIDI's, on the first unless chosen). */
  readonly kits: readonly { readonly port: number; readonly channel: number }[];
  /** Set by the piece: its MIDI cards say where each note goes (the channels above can't be chosen by hand). */
  readonly byPiece?: true;
  /** The output slots its MIDI cards name, in order (none: the first output alone). */
  readonly ports?: readonly number[];
}

/**
 * What a person chose on one output (the MIDI page's matrix): a channel for some gates and voices, and for the kit; 0
 * is not sent there. Left out: on the first output, the channel in order (the kit on 10); on any other, not sent.
 */
export interface OutputChoice {
  readonly voices?: Readonly<Record<string, number>>;
  readonly kit?: number;
}

/** Does the piece name its MIDI channels itself (a MIDI card, map=midi)? */
const hasMidiCards = (result: CompileResult): boolean => [...result.cells.values()].some((c) => isMidiCard(c));

const byPlace = (result: CompileResult) => (a: string, b: string) => {
  const sa = result.cells.get(a)?.span;
  const sb = result.cells.get(b)?.span;
  return (sa?.line ?? Infinity) - (sb?.line ?? Infinity) || (sa?.col ?? 0) - (sb?.col ?? 0);
};

/** The melodic channels in the order voices take them: 1, 2, 3 … skipping the kit's (10), round again past 16. */
export const melodicChannel = (i: number, kit: number = DRUM_CHANNEL): number => {
  const k = i % 15;
  return k < kit - 1 ? k + 1 : k + 2;
};

/** A kit's members, as the voices its braid names. */
const membersOf = (result: CompileResult, o: Output): string[] => refsOf(result.cells.get(o.voice));

/** The gate an output plays through (docs/language/mix.md: a gate), if any: its notes go out as the gate's. */
const gateOf = (result: CompileResult, o: Output): string | undefined => [...o.through, ...o.via].find((n) => !!result.cells.get(n)?.gate);

/** What an output's channel is kept under: its gate, else its voice. */
const channelKey = (result: CompileResult, o: Output): string => gateOf(result, o) ?? o.voice;

/**
 * A kit read beside a pitch term (decision 029: a melody it is held under, another pitch term, a number in the sum):
 * the member it picks is transposed, so its notes go out at their pitch, as the member's own, not as its drum note.
 * A kit read alone (plain drums) is a drum part.
 */
const pitchedKit = (o: Output): boolean => o.kit && (o.mods.length > 0 || o.offset !== 0);

/** Does an output send drum notes (a kit read, not transposed)? */
const drumKit = (o: Output): boolean => o.kit && !pitchedKit(o);

/**
 * The gates and voices of a piece without MIDI cards that can be routed, in the order it declares them (a gate's
 * receivers go out on its channel, as one part: a doubling is the synth's to layer), and its kits' members. A send (a
 * voice played only into a resonator or a tape) is not heard from itself and is left out.
 */
export function routable(result: CompileResult): { voices: string[]; members: string[] } {
  const voices = new Set<string>();
  const members = new Set<string>();
  // (the reading's lines, #917: read from the plan, never sent)
  const reading = new Set([result.reading?.bars, result.reading?.chords]);
  for (const o of result.outputs) {
    if (o.silent || reading.has(o.voice)) continue;
    if (drumKit(o)) for (const m of membersOf(result, o)) members.add(m);
    // (a transposed kit's members are voices: each on its own row, or its gate's)
    else if (o.kit) for (const m of membersOf(result, o)) voices.add(gateOf(result, o) ?? m);
    else voices.add(channelKey(result, o));
  }
  const order = byPlace(result);
  return { voices: [...voices].sort(order), members: [...members].sort(order) };
}

/**
 * The rows of the routing a voice played directly goes out as (its gates, or itself; on a piece's MIDI cards, itself
 * where a card names it): where a key played on it live is echoed (thru). None: it isn't sent.
 */
export function rowsOf(result: CompileResult, voice: string): string[] {
  const cards = hasMidiCards(result);
  const rows = result.outputs.filter((o) => o.voice === voice && !o.kit && (cards ? !!o.midi?.length : !o.silent)).map((o) => (cards ? o.voice : channelKey(result, o)));
  return [...new Set(rows)];
}

/**
 * The channel table of a piece: on each output (`outputs`, the MIDI page's matrix; none chosen: one), each gate and
 * voice on the channel chosen there. Not chosen: on the first output they are numbered 1, 2, 3 … in the order the piece
 * declares them, skipping the kit's channel (10, or the one chosen), which its kits' members share; on the others,
 * nothing is sent until chosen.
 */
export function channelTable(result: CompileResult, outputs: readonly OutputChoice[] = [{}]): ChannelTable {
  if (hasMidiCards(result)) return cardTable(result);
  const { voices, members } = routable(result);
  const notes = kitNotes(members, (m) => result.cells.get(m)?.drumNote);
  const table: { voice: string; channel: number; port: number }[] = [];
  const kits: { port: number; channel: number }[] = [];
  (outputs.length ? outputs : [{}]).forEach((o, i) => {
    const first = i === 0;
    const kit = onOff(o.kit) ?? (first ? DRUM_CHANNEL : 0);
    if (kit && notes.size) kits.push({ port: i + 1, channel: kit });
    voices.forEach((voice, k) => {
      const channel = onOff(o.voices?.[voice]) ?? (first ? melodicChannel(k, kit || DRUM_CHANNEL) : 0);
      if (channel) table.push({ voice, channel, port: i + 1 });
    });
  });
  const order = byPlace(result);
  return {
    voices: table.sort((a, b) => order(a.voice, b.voice) || a.port - b.port),
    kit: [...notes].map(([member, note]) => ({ member, note })),
    kits,
  };
}

/**
 * The channel table a piece's MIDI cards set: every voice they name on each of its channels and output slots, a kit's
 * members with their drum notes (on the channel its card gives the kit, 10 or another). What no card names isn't sent.
 */
function cardTable(result: CompileResult): ChannelTable {
  const order = byPlace(result);
  const voices = new Map<string, { voice: string; channel: number; port: number }>();
  const members = new Set<string>();
  const kits = new Map<string, { port: number; channel: number }>();
  const ports = new Set<number>();
  for (const o of result.outputs)
    for (const m of o.midi ?? []) {
      ports.add(m.port);
      if (drumKit(o)) {
        for (const k of membersOf(result, o)) members.add(k);
        kits.set(`${m.port}|${m.channel}`, { port: m.port, channel: m.channel });
      } else for (const v of o.kit ? membersOf(result, o) : [o.voice]) voices.set(`${v}|${m.channel}|${m.port}`, { voice: v, channel: m.channel, port: m.port });
    }
  for (const c of result.cells.values()) if (c.map?.kind === 'midi') ports.add(c.map.port);
  const notes = kitNotes([...members].sort(order), (m) => result.cells.get(m)?.drumNote);
  return {
    voices: [...voices.values()].sort((a, b) => order(a.voice, b.voice) || a.port - b.port || a.channel - b.channel),
    kit: [...notes].map(([member, note]) => ({ member, note })),
    kits: notes.size ? [...kits.values()].sort((a, b) => a.port - b.port || a.channel - b.channel) : [],
    byPiece: true,
    ports: [...ports].sort((a, b) => a - b),
  };
}

/** A channel chosen (1–16), or 0: not sent; anything else: not chosen. */
const onOff = (c: number | undefined) => (c === 0 ? 0 : validChannel(c));
const validChannel = (c: number | undefined) => (typeof c === 'number' && Number.isInteger(c) && c >= 1 && c <= 16 ? c : null);

/**
 * Where one note goes: a channel (1–16), and for a kit's member its drum note; on a MIDI card, its output slot and the
 * gain of its product there (velocity reads it instead of the sound card's gains). Null: it isn't sent.
 */
export type Route = { readonly channel: number; readonly drum: number | null; readonly port?: number; readonly gain?: number } | null;

/** Where a note goes: one place, none (null), or, on MIDI cards, every entry it is on. */
export type Routes = Route | readonly NonNullable<Route>[];

/** Where a note goes, as a list: every place, none for a note that isn't sent. */
export const routesOf = (r: Routes): readonly NonNullable<Route>[] => (r === null ? [] : Array.isArray(r) ? r : [r as NonNullable<Route>]);

/**
 * A piece's routing: where each played note goes, from its channel table: every output and channel it is on there.
 * Set by the piece (MIDI cards): each entry the note is on (`Played.midi`, those switched on), a kit's member as its
 * drum note, and nothing for a note on none.
 */
export function router(result: CompileResult, table: ChannelTable): (e: Played) => Routes {
  const outputs = new Map(result.outputs.map((o) => [o.id, o]));
  const channels = new Map<string, { channel: number; port: number }[]>();
  for (const v of table.voices) channels.set(v.voice, [...(channels.get(v.voice) ?? []), { channel: v.channel, port: v.port }]);
  const drums = new Map(table.kit.map((k) => [k.member, k.note]));
  if (table.byPiece)
    return (e) => {
      if (!e.midi?.length) return null;
      const o = e.output === undefined ? undefined : outputs.get(e.output);
      const drum = o && drumKit(o) ? drums.get(e.voice) : null;
      if (drum === undefined) return null;
      return e.midi.map((m) => ({ channel: m.channel, drum, port: m.port, gain: m.gain }));
    };
  return (e) => {
    const o = e.output === undefined ? undefined : outputs.get(e.output);
    if (o?.silent) return null;
    if (o && drumKit(o)) {
      const note = drums.get(e.voice);
      return note === undefined ? null : table.kits.map((k) => ({ channel: k.channel, drum: note, port: k.port }));
    }
    // (a transposed kit's member: on its own row, or its gate's)
    const key = !o ? e.voice : o.kit ? (gateOf(result, o) ?? e.voice) : channelKey(result, o);
    return (channels.get(key) ?? []).map((c) => ({ channel: c.channel, drum: null, port: c.port }));
  };
}

/** One note as MIDI: what to strike, when, how hard, and the bends over it (14-bit values at moments). */
export interface MidiNote {
  readonly channel: number;
  readonly note: number;
  readonly velocity: number;
  readonly at: number;
  readonly end: number;
  /** The bend it starts on (the cents its frequency is off its key): the centre for a note on a key. */
  readonly bend: number;
  /** Bends while it sounds (its `bends`, ramps sampled every BEND_STEP), each a change from the one before. */
  readonly bends: readonly { readonly at: number; readonly value: number }[];
}

/**
 * A played note as the notes MIDI sends: itself, or a glide's run (`Played.legato`, #334) as the notes it is made of,
 * each held into the next by the slide (at most the next one's length; into one on the same key, up to it): the
 * overlap a synth glides on (legato), and Convert to cells reads back as `glide=`.
 */
export function legatoNotes(e: Played): Played[] {
  if (!e.legato) return [e];
  const { legato, ...one } = e;
  const ns = legato.notes;
  return ns.map((n, k) => {
    const next = ns[k + 1];
    // (a note into the next on the same key only meets it: a key can't overlap itself, its note-on would end the first)
    const into = next && noteOf(next.freq).note !== noteOf(n.freq).note ? Math.min(next.glide ?? legato.glide, next.dur) : 0;
    return { ...one, at: n.at, dur: next ? next.at - n.at + into : n.dur, freq: n.freq, bends: n.bends };
  });
}

/**
 * A played note as MIDI, on the route given: its key and the bend for the cents it is off it, then its bends as
 * bend messages (a ramp glides there from the point before, sampled). A drum is its drum note, unbent. Null for a
 * note no MIDI key can play (below note 0 or above 127, or no frequency).
 */
export function midiNote(e: Played, route: NonNullable<Route>, bendRange = DEFAULT_BEND_RANGE, a4 = 440): MidiNote | null {
  const velocity = velocityOf(e, route.gain);
  const end = e.at + Math.max(0, e.dur);
  if (route.drum !== null) return { channel: route.channel, note: route.drum, velocity, at: e.at, end, bend: BEND_CENTRE, bends: [] };
  if (!(e.freq > 0) || !Number.isFinite(e.freq)) return null;
  const { note, cents } = noteOf(e.freq, a4);
  if (note < 0 || note > 127) return null;
  const off = Math.abs(cents) < IN_TUNE ? 0 : cents;
  const value = (c: number) => (Math.abs(off + c) < IN_TUNE ? BEND_CENTRE : bendValue(off + c, bendRange));
  const bends: { at: number; value: number }[] = [];
  let last = { at: e.at, cents: 0 };
  const push = (at: number, v: number) => {
    if (v !== (bends.at(-1)?.value ?? value(0))) bends.push({ at, value: v });
  };
  for (const b of e.bends) {
    if (b.at >= end) break;
    if (b.ramp && b.at > last.at) {
      for (let t = last.at + BEND_STEP; t < b.at - 1e-9; t += BEND_STEP) push(t, value(last.cents + ((b.cents - last.cents) * (t - last.at)) / (b.at - last.at)));
    }
    const at = Math.max(e.at, b.at);
    push(at, value(b.cents));
    last = { at, cents: b.cents };
  }
  return { channel: route.channel, note, velocity, at: e.at, end, bend: value(0), bends };
}

/**
 * MPE-style channels for microtonal pieces: a note takes, from `channels`, one that nothing still sounds on (the one
 * free longest), so notes with different bends never share a channel; when all are busy, the one that frees first.
 */
export class Rotation {
  #busy = new Map<number, number>();
  constructor(readonly channels: readonly number[]) {}

  take(end: number): number {
    // (the channel whose last note ends earliest: free longest if any is free, else the first to free)
    let best = this.channels[0];
    for (const c of this.channels) if ((this.#busy.get(c) ?? -Infinity) < (this.#busy.get(best) ?? -Infinity)) best = c;
    this.#busy.set(best, Math.max(end, this.#busy.get(best) ?? -Infinity));
    return best;
  }

  forget(): void {
    this.#busy.clear();
  }
}

/** The channels a rotation runs over: `from` … `to` (1–16), without the kit's (10 unless chosen) where the piece has a kit. */
export function rotationChannels(from: number, to: number, kit: boolean, kitChannel: number = DRUM_CHANNEL): number[] {
  const out: number[] = [];
  for (let c = Math.max(1, Math.min(from, to)); c <= Math.min(16, Math.max(from, to)); c++) if (!(kit && c === kitChannel)) out.push(c);
  return out.length ? out : [1];
}
