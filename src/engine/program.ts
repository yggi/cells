/**
 * A compiled program: its types (cells as helices over grids, clocks, outputs, tapes), its
 * constants, and the small readers of a cell (picks, envelopes, positional meters). compile()
 * makes one (compile.ts, compiler/); helix.ts reads it through the shifts. What the cells mean is
 * on the language pages (docs/language/overview.md).
 */
import { pickLabel } from './ast';
import type { Atom, Binding, Braid, Diagnostic, FreeSpec, Pick, PlusTerms, RateOp, Span, GateSpec, Move, CellDecl } from './ast';
import type { ShowPlugin } from './plugins';
import type { Meter } from './meter';
import type { Sort } from './algebra';
import type { ValueSum } from './valuesum';
import type { PluginFragment } from './fills';
import type { ReadingOption, ReadingVoices } from './reading';

export const ROOT = 'fifths12TET';
/**
 * The most notes a cell's braid may stand for, every &ref spliced in (`&b &a!4000` with `&a 0!4000` is 16 million):
 * more is a compile error. The largest in examples/ is 1,120 (bwv847's &tempo).
 */
export const MAX_EVENTS = 50_000;
/**
 * The most notes a second a played cell may start (`step=1000000` would plan millions for a few seconds): more is a
 * compile error. The busiest in examples/ is 84 a second (dtmf's &dial); audio-rate cells (voices, wave shapes)
 * start no notes and aren't counted.
 */
export const MAX_NOTES_PER_SECOND = 2_000;
/**
 * How deep cells may be spliced into each other (`&a &b`, `&b &c` …, a chain of &refs): deeper is a compile error
 * (5,000 deep overflowed the stack). The deepest in examples/ is 4 (the Lullaby's &roll).
 */
export const MAX_SPLICE_DEPTH = 256;
/**
 * The most laps a second a moving parameter's factor turns (#427): a CV, read as a note's points. Faster is a wave by
 * the sorts' own edge (20 Hz, decision 006), a warning, and the CV is read turning at this. Audio-rate modulation is
 * FM's (fm=, physics.md). The fastest in examples/ is baustelle's &edge, 2.7 a second (loop=.37).
 */
export const CV_LAPS = 20;
/** The fields a label= can hold, {tempo} or {&key:tonic} (filled in by layout/labels.ts); any other is a warning. */
export const LABEL_FIELDS = ['name', 'notes', 'tonic', 'mode', 'steps', 'tempo', 'shift', 'lap'] as const;
/** A voice without a rate loops at middle C. */
export const DEFAULT_FREQ = 261.63;

/** A step of a braid as written (before shifting). */
export interface Unit {
  readonly atom: Atom;
  readonly repeat: number;
  readonly subdivide: number;
  readonly elongate: number;
  /** x?p: the probability it is dropped; null: the cell's chance=. */
  readonly chance?: number | null;
  /** x?&p: the probability read from a stepped cell where the step begins (decision 143); `chance` is then 0. */
  readonly chanceFrom?: string;
  /** x*&r: the ratchet's count read from a stepped cell where the step begins (decision 143); `subdivide` is then 1. */
  readonly subdivideBy?: string;
  /** &x:0:g: a hit's own gain (.5 half). */
  readonly level?: number;
}

/**
 * A number moved by cells (decisions 079, 151): its range, scaled by the cells multiplied (a sum of them a share, 0 to 1),
 * or, with none, the cell's values as they are. The reader says when it reads (a note's start, a bar line, as it sounds).
 */
export interface MovedBy {
  readonly range: readonly [number, number] | null;
  readonly factors: readonly string[];
  /** A length given as a time (decision 154): no cells of its own, its seconds at the tempo written, read at the tempo in force. */
  readonly length?: Pace;
}

/** A length that follows its clock's tempo: `seconds` at the tempo written. */
export interface Pace {
  readonly clock: string;
  readonly seconds: number;
}

export interface ResolvedCell {
  readonly name: string;
  readonly span: Span;
  /** A bare grid (root). */
  readonly root: boolean;
  /** The default grid, added because the code didn't declare it. Not drawn. */
  readonly implicit: boolean;
  /** Table its numbers index. null: a root, or no over= (it reads through whoever splices it). */
  readonly over: string | null;
  /** Shift on the over= reference (`over=&scale[<<]`). */
  readonly overShift: number;
  /** Table used to show the cell on its own: over, else its first player's, else the default grid. */
  readonly context: string;
  /** Grid size (roots) / number of entries (tables). */
  readonly cycle: number;
  /**
   * How many laps a read past its end climbs before it comes round (0: its first entry; null: it climbs for ever, the
   * helix): set only on the bounded copy a reader's `over=&t%n` reads (decision 113).
   */
  readonly bound: number | null;
  /** Where its clock comes round, `%n` (decision 113): in its own steps, or on a tap in bars (`%4m`); null where none is written. */
  readonly restart: number | null;
  /** `%&c` (decision 121): it comes round wherever &c strikes, a lap as long as each of &c's steps; absent where it doesn't. */
  readonly restartOn?: string;
  /** An unnamed cell (`&( … )`): its body as written. */
  readonly lambda: string | null;
  /** Numbers left free for the performer (free(…)): sliders on the node. */
  readonly frees: readonly FreeSpec[];
  /** laps=n: it plays n laps, then nothing it drives sounds. */
  readonly laps: number | null;
  /** loop=: it turns its whole braid at its rate (an oscillation), rather than stepping. */
  readonly loops: boolean;
  /** hold: its steps start no notes, and a line read over it finds the step in force, as over one without the word. */
  readonly held?: true;
  /** What a bare x? means here: the probability it is dropped (½ unless chance= says). */
  readonly chance: number;
  /** chance=&p: a bare x?'s probability read from a stepped cell where the step begins, `chance` where it rests (decision 143). */
  readonly chanceFrom?: string;
  /** Its sequence of chance (seed=, else from its name). */
  readonly seed: number;
  /** Whether the cell writes a `seed=`: its draws are then keyed on it alone, not on what the cell carries (decision 098, #779). */
  readonly seeded: boolean;
  /** size=: how large it's drawn, against the others (1). */
  readonly size: number;
  /** tags= on a cell: its clusters in the graph (on the piece's card, tags= are the piece's). */
  readonly tags: readonly string[];
  /** On a note: the cells it explains (about=), drawn as links from the note. */
  readonly about: readonly string[];
  /** base=: the cell it is a copy of (decision 026; resolved when parsed), and the transposition written with it. */
  readonly base?: { readonly name: string; readonly transpose?: number; readonly degree?: number };
  /** Steps a beat, from its meter (its steps over its beats: beat=, or meter(…)): a meter's bpm counts beats, 1 = every step a beat. */
  readonly beat: number;
  /** A bar, meter(…) or scan(…), compiled: its groups by level (0 the bar, 1 a beat … 4 finest) and where its steps fall. */
  readonly meter: Meter | null;
  /**
   * A resonator's exciters (its braid): each a tuned element — a semitone shift from its fundamental,
   * with settings of its own (from a cell it refers to: hard=, ring=, body=). None written: the twelve
   * semitones, so every body plays chromatically.
   */
  readonly exciters?: readonly Exciter[];
  /** show= as written: how it's shown (the layout decides what fits). */
  readonly show: string | null;
  /** Where show= is written (a warning about it points there). */
  readonly showSpan?: Span;
  /** label= as written: a name to show, or (alone) a note in the graph. */
  readonly label: string | null;
  /** Only a label: an explanatory note, not a cell that does anything. */
  readonly note: boolean;
  /** A voice's own volume (env=) and pitch (pitch=): acting on every note it plays. */
  readonly env: string | null;
  readonly pitch: string | null;
  /** A sum of notes (decision 153): what it adds to each note of the line it is. */
  readonly plus?: PlusTerms;
  /** A sum of notes whose line is a named sum's it names (`&d [&c + 12]`, #1319): that sum, among its `valueReads`, which the graph draws in the line's place. */
  readonly lineOf?: string;
  /** `on=&in` (#1221): its degrees count from the table's degree nearest the lowest note `&in` holds in force. */
  readonly on?: string;
  /** `snap=n` (#1246): what its mix plays moved onto the table it reads (`over`): 0 nearest (a tie down), 1 down, 2 up, 3 off. */
  readonly snap?: number;
  /** `snap=&cell` (#1246): the choice read from a stepped cell where each note starts. */
  readonly snapFrom?: string;
  /** `tie` as written (#1244): true, false (`tie=0`), or absent (a line stepped by the keys held ties). */
  readonly tie?: boolean;
  /** `lead` as written (#1243): each tone at the octave nearest the step before's, within its range (semitones from C4). */
  readonly lead?: { readonly range?: readonly [number, number] };
  /** `each` as written (#1245): a chord on every note `on` holds. */
  readonly each?: boolean;
  readonly braid: Braid['kind'];
  readonly units: readonly Unit[];
  /**
   * A swing's share moved by cells (decision 081): its level, its range (null: a bare cell, its values the share) and its
   * cells. Read at each bar line by the plan's reader (`clocking.ts`); `meter`'s share for the level is the one held.
   */
  readonly swingMoves?: MovedBy & { readonly level: string };
  /**
   * A meter's rate moved by cells (#1102, `step=60..140bpm * &take`): its range in beats a second and its cells, read at
   * each 64n of the meter by the plan's reader (`clocking.ts`); the clock's `perSecond` is the first end's, the one held.
   */
  readonly tempoMoves?: MovedBy;
  /**
   * A body's tuning moved by cells (#1145), `loop=434..446hz * &k`: its range in hertz and its cells, read as it rings by
   * a host that rings resonators by it; `freq` is its value as built; cells' renderer retunes the body in place as it moves (`motionsOf`, decision 130).
   */
  readonly tuneMoves?: MovedBy;
  /** A scan(…): its intervals, and its lap (their sum) — the cell climbs by that lap. */
  readonly scan: { readonly lap: number; readonly steps: readonly number[] } | null;
  /**
   * A meter bent (decision 080, `bend=4n:&rubato`): where each of its steps starts over the bars its table spans (`bars`),
   * and their lap, in the table's lengths. Its clock places its steps there, as a scan's.
   */
  readonly bend?: {
    readonly positions: readonly number[];
    readonly lap: number;
    readonly bars: number;
    /** The cell whose numbers are the table (`&rubato` in `bend=4n:&rubato`): a read the graph draws as a wire into the meter. */
    readonly tableCell: string;
    /**
     * Its depth moved by cells (decision 081, `bend=4n:&rubato:&k`): the range (null: a bare cell, its values the depth) and
     * the cells, read at each line of the table's span (`bars` bars) by the plan's reader; and the table, its nodes' steps
     * (`per`) and how many nodes a bar holds, to lay each span out at its depth (`bentSteps`). `positions` are the held depth's.
     */
    readonly depth?: MovedBy & {
      readonly table: readonly number[];
      readonly per: number;
      readonly nodes: number;
    };
  };
  /** shift= as written. */
  readonly shift: number;
  /**
   * The key of a `scale(…, &tonic)` (#290): the cell its tonic is read from. Its `shift` is the tonic's first note; a
   * stepped tonic (`&tonic step=1m/8 D F`, #301) turns it, the note in force its shift (`shiftsAt`).
   */
  readonly tonic?: string;
  /** The cells its `style=` names (the ends of a range, a set's members, a curve): a read the graph draws as a wire into this cell. */
  readonly styleReads?: readonly string[];
  /** The cell a meter's swing is read from (`swing=&swing`, a swing alone: `&swing swing=8n:.6`): the graph draws it into the meter. */
  readonly swingFrom?: string;
  /** A cell made for a style's slot read (`lpf=… * &style[bite]`): the style it reads, and the slot's position. The graph draws the style into it. */
  readonly readsSlot?: { readonly cell: string; readonly slot: number; readonly named?: string };
  /** Cells whose one number the compile read into this cell's table, leaving no reference (`scale(&mode, …)`, `even(&k, &n, &mode)`): the graph draws each into it. */
  readonly valueReads?: readonly string[];
  /**
   * A scale whose phase steps (#531, decision 093 §5, `scale(even(7, 12, &mode), &tonic)` with `&mode step=1m dorian
   * major`): the cell its phase is read from, its necklace (`k` places in `n`) and the key it reads through. Its steps are
   * the first phase's mode; at each bar line of the main meter the phase in force turns it, and turns its key back, so the
   * tonic stays (`shiftsAt`).
   */
  readonly phase?: { readonly cell: string; readonly k: number; readonly n: number; readonly key: string };
  /** `off` as written. */
  readonly off: boolean;
  /** `edge` as written: a ramp's last value holds to the end of its lap, where a ramp comes round by default (#1030). */
  readonly rampEdge?: boolean;
  /** `gaps` as written: it rests where the table it reads rests (decision 120). */
  readonly gaps?: boolean;
  /** A figure over the chord in force, `up(2)` (decision 120): its step's entry worked out as it plays. */
  readonly figure?: import('./ast').Figure;
  /** `helix=span` as written: each lap of the line plays its values span higher than the last (decision 113). */
  readonly helix?: number;
  /** `oneshot` as written: a voice's note lasts its envelope's attack and decay, not its step. */
  readonly oneshot: boolean;
  /**
   * `note=` as written: a kit member's MIDI note on its kit's channel (decision 075).
   */
  readonly drumNote?: number;
  /** `glide=` as written, seconds (0 off): a run of tied notes is one note, its envelope once, each next sliding there (realize.ts). */
  readonly glide: number;
  /** Cells spliced in with &ref, with how many slots reference each. */
  readonly children: ReadonlyMap<string, number>;
  /** Length in steps (a &ref takes the referenced cell's steps). */
  readonly steps: number;
  /** Steps taken by each unit as written (for picks like &x[1:3]). */
  readonly unitSteps: readonly number[];
  /** Whether the braid has numbers of its own (vs. only &refs and rests). */
  readonly hasValues: boolean;
  /** How far each step moves it (stride=), 1 by default. */
  readonly stride: number;
  /**
   * step=/loop= driven by another cell: the driver, and its ratio as written (the edge's rate). A tap of a meter
   * (`step=16n`, decision 040) names the meter as its driver, and the tap as written (`tap`: `16n`, `pulse`, `beat`).
   */
  readonly step: { readonly driver: string; readonly cycle: boolean; readonly whole: boolean; readonly chain: readonly RateOp[]; readonly tap?: string } | null;
  /**
   * Lengths given as a time (`delaytime=&bar*4/3`, `glide=8n`, an envelope's `decay=4n`: attributes.ts TIME_PARAMS), by key: the clock
   * tapped and its ratio as written (as step=). Compiled to seconds in `params`; kept for the graph's wire (a tap of the clock).
   */
  readonly paramClocks: Readonly<Record<string, NonNullable<ResolvedCell['step']>>>;
  /** map= (how values become output): amp, sin or a table. */
  readonly map:
    | { readonly kind: 'amp' | 'lin' | 'sample' | 'adsr' | 'db' | 'role' | 'style' }
    | { readonly kind: 'edo'; readonly period: number }
    /** A grid of ratios: one period's tones, then the period (the last). */
    | { readonly kind: 'ratios'; readonly ratios: readonly number[] }
    | { readonly kind: 'table'; readonly table: string }
    /** A MIDI card (map=midi): its entries are channels in order, or all on `channel`; sent to output slot `port`. */
    | { readonly kind: 'midi'; readonly channel: number | null; readonly port: number }
    | null;
  /** A mix cell (`&mix [&theme * &lead, …]`): its voices, as written. */
  readonly mix: readonly Binding[] | null;
  /** A mix of cells with no voice: the sum of their values, each by its weight, and a constant (decision 079). */
  readonly sum?: ValueSum;
  /** The sound card (`map=sample`): its entries are channels. */
  readonly sink: boolean;
  /**
   * What the mix algebra reads it as (decision 006, `compiler/sorts.ts`): a sound (`signal`: a voice, a mix, a gate, a
   * pattern through a kit, a read head), a braid at audio rate (`wave`), a `pitch`, a `volume`, or `plain`. What a
   * frontend asks "does it sound?" of (decision 064).
   */
  readonly sort: Sort;
  /** A MIDI card's (map=midi) products written on it, typed, unit by unit (null: a unit that isn't a chord of them). */
  readonly chords?: readonly (readonly Binding[] | null)[];
  /** The clock this cell's stepping comes from, and its shifts per clock step. */
  readonly clock: string | null;
  readonly rate: number;
  /** dough sound parameters. */
  readonly params: Readonly<Record<string, number | string>>;
  /** Parameters that move: a range scaled by cells (or, no range, one cell's values as they are). */
  /** Its moving parameters: a range and the cells that move it; `to`, a blend's second wave (`s=tri..square * &x`, #411); on a map=adsr cell, its moving slots (`attack=.3..0.01 * &x`). */
  readonly paramCells: Readonly<Record<string, MovedBy & { readonly to?: string }>>;
  /** A fill a plugin-fragment's code writes (decision 085, #792): its fragment, its name there, the clock its call site gave. */
  readonly fill?: CellDecl['fill'];
  /** A text cell's text (decision 101): `&meter "3/4"`, read by a generator's argument; it plays nothing. */
  readonly text?: string;
  /** A tape's strip (decision 117): the recordings laid on it, end to end, as written (`sound(a)`). */
  readonly strip?: readonly string[];
  /** Used as the voice of an out(…), or has sound parameters. */
  readonly voice: boolean;
  /** Voice: turns of its braid per second at pitch 0 (loop=f, or step=r over its k steps). */
  readonly freq: number;
  /** A braid of voices only: indexed by number, like a drum kit. */
  readonly kit: boolean;
  /** A gate (#234): whose notes it plays, its levels and gain, its receivers (declare.ts). */
  readonly gate?: GateSpec;
}

/** A cell moved at a rate (step=84bpm, loop=2). */
/**
 * Resonators' bodies: their modes — ratio to the fundamental, share of the ring, level. A fork: its
 * tone and the clang (6.27×, gone at once); a bell: hum, prime, tierce, quint, nominal …; a free bar
 * (1 : 2.756 : 5.404 : 8.933); a plate (dense, inharmonic); a box (a few low, short modes).
 */
export const BODIES: Record<string, readonly (readonly [number, number, number])[]> = {
  fork: [
    [1, 1, 1],
    [6.27, 0.03, 0.35],
  ],
  bell: [
    [0.5, 1, 0.5],
    [1, 0.8, 1],
    [1.2, 0.6, 0.7],
    [1.5, 0.5, 0.45],
    [2, 0.45, 0.6],
    [2.5, 0.3, 0.35],
    [2.67, 0.28, 0.3],
    [3, 0.22, 0.25],
  ],
  bar: [
    [1, 1, 1],
    [2.756, 0.45, 0.5],
    [5.404, 0.22, 0.3],
    [8.933, 0.12, 0.18],
  ],
  plate: [
    [1, 1, 0.8],
    [1.58, 0.8, 0.7],
    [2.24, 0.7, 0.6],
    [2.92, 0.55, 0.55],
    [3.15, 0.5, 0.5],
    [3.88, 0.4, 0.4],
    [4.47, 0.35, 0.35],
    [5, 0.3, 0.3],
  ],
  box: [
    [1, 1, 1],
    [1.42, 0.7, 0.6],
    [1.91, 0.5, 0.45],
    [2.53, 0.35, 0.3],
  ],
  // a tine (a bar clamped at one end, a kalimba's): its tone, and overtones near 5.9× and 17.6× that die at once
  tine: [
    [1, 1, 1],
    [5.93, 0.12, 0.35],
    [17.6, 0.03, 0.12],
  ],
  // a pipe closed at one end: odd harmonics only, the higher dying sooner
  pipe: [1, 3, 5, 7, 9, 11, 13].map((n) => [n, 1 / Math.sqrt(n), 1 / n] as const),
  // a stiff wire: harmonics, stretched a little sharp (fₙ = n f √(1 + B n²), B .0006)
  wire: Array.from({ length: 12 }, (_, i) => i + 1).map((n) => [n * Math.sqrt(1 + 0.0006 * n * n), 1 / (0.6 + 0.4 * n), 1 / n] as const),
  // a spring: not modes — a chirp (high before low) round a loop; drawn with one ring
  spring: [[1, 1, 1]],
};

export interface Exciter {
  readonly shift: number;
  readonly params: Readonly<Record<string, number | string>>;
}

/**
 * pan= as channel gains: 0 left, .5 centre, 1 right, the far side fading while the near one stays full
 * (a balance: centre is [1, 1], as without pan=). Any pair of channel gains is one gain and one pan.
 */
export function balance(pan: unknown): [number, number] {
  if (typeof pan !== 'number') return [1, 1];
  const p = Math.min(1, Math.max(0, pan));
  return [Math.min(1, 2 * (1 - p)), Math.min(1, 2 * p)];
}

/** What isn't a voice's: the sound card's level, and a clock's physics. */

export interface Clock {
  readonly cell: string;
  /** Steps per second. */
  readonly perSecond: number;
  /** A positional meter (a scan, a grid): its entries place its steps within the bar. */
  readonly positional: boolean;
  /** A line with no step= that steps another (#1234): one step that lasts, its notes let go and struck again where a piece takes over. */
  readonly held?: true;
  /** A belt (belt= on a driven cell): it follows its driver at this ratio through a spring, not rigidly. */
  readonly belt?: { readonly driver: string; readonly rate: number };
  /**
   * A bare swing= on a line stepped by a tap or another line (decision 156): it follows its driver at this ratio, and of each
   * pair of its own steps the second starts `share` of the way through, whatever its meter swings.
   */
  readonly lean?: { readonly driver: string; readonly rate: number; readonly share: number };
  /** A bare swing= on a clock that is not a meter (a list at a rate): of each pair of its steps, the second starts this far through. */
  readonly swing?: number;
  /**
   * A meter's swing (#18) on its own steps: where each of a bar's steps is played, in its steps (`swungSteps`). A tap reads
   * the meter without it and swings its own positions (`swingAt`).
   */
  readonly swung?: readonly number[];
  /**
   * A tap of a meter (decision 040: `step=16n`, `step=beat`): its steps at these positions, in the meter's steps, in a lap
   * of `lap` of them (the bar, or a restart's bars, `%2m`), laid through the meter's time map. `cell` is the meter. `written`: the
   * positions as written, before a swung meter's swing (#287: where a level line is read for a note); absent when the same.
   */
  readonly tap?: {
    readonly meter: string;
    readonly positions: readonly number[];
    readonly lap: number;
    readonly written?: readonly number[];
    /** A meter whose swing moves (decision 081): each step's division, in pulses, so each bar places it through its own share. */
    readonly grids?: readonly number[];
  };
}

/** A pitch term of an out sum. */
interface PitchTerm {
  readonly cell: string;
  readonly pick: Pick | null;
  readonly shift: number;
  readonly sign: 1 | -1;
  /**
   * A kit read that doesn't start notes (decision 029): held under the term that does, its number picks the kit's
   * member; it adds no pitch.
   */
  readonly picks?: true;
  /** How many of its output's scale locks it is inside (`Output.locks`, #1246); absent: none. */
  readonly depth?: number;
}

/** A resolved out(&voice, &theme + &mod …). */
export interface Output {
  readonly id: string;
  /** Voice cell, or kit cell (numbers pick a voice). */
  readonly voice: string;
  readonly kit: boolean;
  /** The voice it is multiplied by, sample by sample (`&a * &b`, decision 156): its notes at that voice's pitch too. */
  readonly ring?: string;
  /**
   * The cells of one number its level multiplies (`&osc * &a`, decision 156), a renderer's knobs: those on its way to the
   * first place it is summed in, then those from each place on.
   */
  readonly dials?: readonly (readonly string[])[];
  /** Those a renderer can't turn: past a mix read by its name, or other on each way it goes. */
  readonly fixed?: readonly string[];
  /** For each instrument whose filters follow the note (`lpkey=`, decision 156): what a note's frequency over its voice's own is multiplied by to give that of the note the instrument is played at: its voice's own place in the mix taken off. */
  readonly keyed?: Readonly<Record<string, number>>;
  /** The term that triggers notes. */
  readonly cell: string;
  readonly pick: Pick | null;
  readonly shift: number;
  readonly sign: 1 | -1;
  /** Further terms: their pitch is added while notes sound. */
  readonly mods: readonly PitchTerm[];
  /** Volume streams (map=amp): their values multiply the level while notes sound; rests are silence. */
  readonly levels: readonly PitchTerm[];
  /** The term that starts notes is a volume stream, not a pitch: notes sound at pitch 0, at its level. */
  readonly gate: boolean;
  /**
   * A voice alone (decision 028): nothing in its product starts notes, so it plays one note at its own pitch, held from
   * where play starts until play stops or the piece ends. `cell` is the voice itself (it has no clock: nothing steps it).
   */
  readonly drone?: true;
  /** Constant semitones from numbers in pitch sums. */
  readonly offset: number;
  /** How many of its scale locks the term that starts notes is inside (#1246); absent: none. */
  readonly depth?: number;
  /**
   * The scale locks it plays through (`snap=`, #1246), the outermost first: each moves the pitch of what is inside it onto
   * its table, its constant semitones `offset` those inside it and not inside the next. Absent: none (and on a kit, whose
   * drums go past them).
   */
  readonly locks?: readonly { readonly table: string; readonly tableShift: number; readonly snap: number; readonly snapFrom?: string; readonly offset: number }[];
  /** Level per channel [left, right], from the gains in the mixes the sound card plays. */
  readonly gains: readonly [number, number];
  /** The mix cells and sound card it goes through (for drawing). */
  readonly via: readonly string[];
  /** Its level at each mix cell it goes through, per channel (a mix cell's tap sums them, #1165); absent: in none. */
  readonly mixes?: MixLevels;
  /** The places it comes through on its way (decision 149), the innermost first; absent: none, its notes at their gains reach the card. */
  readonly places?: readonly Place[];
  /** Instruments (mixes used like voices) it plays through. */
  readonly through: readonly string[];
  /** Per-note envelope from a map=adsr factor (seconds; sustain a level), or null for the voice's own. */
  readonly envelope: { readonly attack: number; readonly decay: number; readonly sustain: number; readonly release: number } | null;
  /** The map=adsr cell it comes from. */
  readonly envelopeCell: string | null;
  /** Where its level comes from: each mix and sound card it's in, and what that mix adds per channel. */
  readonly parts: readonly {
    readonly mix: string;
    readonly sink: string;
    readonly gains: readonly [number, number];
    /** Where it comes through a place (`places`): its gains from the last one's sum on. */
    readonly last?: readonly [number, number];
    /**
     * The sound card's entry it comes through (a term of the card's mix, or of a channel's: `&bassOut`, `&crackle * &vinyl
     * * .04`): its channel, its place, and the cells it names (`crackle*vinyl`). What a render's stem by entry is (decision 062).
     */
    readonly entry?: { readonly channel: number; readonly index: number; readonly label: string };
  }[];
  /**
   * Selectors it plays through (a cell reading a table of sections, the section that steps it: decision 016): it sounds while each picks its
   * entry, and starts again from its beginning each time it's picked — reading a table splices.
   */
  readonly select: readonly {
    readonly cell: string;
    readonly entry: number;
    readonly part: string;
    /** A band's selector (decision 061): `part` is the performer's entry, a gate or its role; its time runs on unless restart= says. */
    readonly performer?: true;
  }[];
  /** A cell whose laps end it, beside its own clock's (a processor on a voice that ends, decision 148). */
  readonly endsWith?: string;
  /** A send: played into what it feeds (a resonator, a tape), not heard from its voice itself. */
  readonly silent?: boolean;
  /** Where it goes out as MIDI (map=midi cards); absent: on no MIDI card. Only here, and on no sound card: sent, and heard at its entry's gain (decision 064). */
  readonly midi?: readonly MidiDest[];
  /** Played off a tape: its source's notes, through the tape (a read head at= after the write head). */
  readonly tape?: { readonly head: string; readonly tape: string; readonly at: number; readonly length: number; readonly erase: number };
  readonly span: Span;
}

/** One place an output goes out as MIDI: a MIDI card's entry, its channel and output slot, at the gain of its product there. */
export interface MidiDest {
  /** The MIDI card (map=midi). */
  readonly card: string;
  /** A mix named as the entry (`&synth map=midi &lead`), whose switching off takes it away; null: written on the card. */
  readonly mix: string | null;
  readonly channel: number;
  /** The output slot (the MIDI page's output of that number, 1 the first). */
  readonly port: number;
  /** The numbers in its product on the card (velocity reads them, as it reads a sound card's gains). */
  readonly gain: number;
}

/** A MIDI card: a cell with map=midi, whose entries are MIDI channels. */
export const isMidiCard = (c: { readonly map: ResolvedCell['map'] } | undefined): boolean => c?.map?.kind === 'midi';

/** A tape that records sound (write= a mix): its loop and colour, for the audio. */
export interface AudioTape {
  readonly name: string;
  readonly source: string;
  readonly length: number;
  readonly erase: number;
  /** The loss filter's corner (Hz), saturation drive, hiss level. */
  readonly tone: number;
  readonly drive: number;
  readonly hiss: number;
  /** Print-through: a faint pre-echo (its level), printgap= tape-seconds before each head. */
  readonly print: number;
  readonly printgap: number;
  /** Dropouts: brief gaps in the playback, about this many a second. */
  readonly dropout: number;
  /**
   * Its strip (decision 117): the recordings it holds when play begins, laid end to end just behind the write head, each
   * by its reference (`breakbeat`, as inside `sound(…)`); the host hands their bytes in (`sounds`). Absent: a blank tape.
   */
  readonly strip?: readonly string[];
  /** Each head: where it sits, and how far and fast it wanders (a flying head). */
  readonly heads: readonly {
    readonly head: string;
    readonly at: number;
    /** Where it starts instead of `at`: at the start of this recording on the strip (`at=sound(breakbeat)`, decision 117). */
    readonly start?: string;
    readonly wander: number;
    readonly wanderhz: number;
  }[];
}
/**
 * A sound's level at each mix cell's output it goes through, per channel: each way there once (#1165). Where it comes through
 * places on the way (`Output.places`), `after` counts those behind it (0 left out) and the level is the last one's sum's from
 * there; `read`: whoever reads the mix by its name (`write=`, `excite=`, `compressorkey=`) hears it, no pitch or level written
 * outside the mix acting on it.
 */
export type MixLevels = readonly { readonly mix: string; readonly gains: readonly [number, number]; readonly after?: number; readonly read?: true }[];

/**
 * A mix whose line does to its sum what it doesn't do to each sound alone (grit, a ladder, a compressor: `isPlace`), on a
 * sound's way, and the level the sound reaches it at: from its voice, or from the place before it.
 */
export interface Place {
  readonly mix: string;
  readonly gains: readonly [number, number];
}

/**
 * Sound in a mix that is no note: a sound tape's read head (`tape`), or a resonator not struck there, ringing. It goes on
 * its way as an output does.
 */
export interface Ring {
  readonly cell: string;
  readonly tape?: string;
  /** What moves its level while it sounds (`&back * &lfo`): each multiplies it. */
  readonly levels: Output['levels'];
  readonly gains: readonly [number, number];
  /** Its gains by the mix and sound card they go through (as an output's): muting either takes its share away. */
  readonly parts: Output['parts'];
  /** The mixes it plays through on the way (as an output's): one switched off silences it. */
  readonly through: Output['through'];
  readonly mixes?: MixLevels;
  readonly places?: readonly Place[];
}

/** A cell a text uses and declares nowhere (`&harm`): its name, without the `&`, and each place it is used. */
export interface UnknownCell {
  readonly name: string;
  readonly at: readonly Span[];
}

/** A processor of notes on a voice's line (`through`, decision 148), and what it plays: its notes are `stageNotes`'s (`stages.ts`). */
export interface Stage {
  /** The voice whose line it is on, and its place among that line's `through`s, from 0. */
  readonly voice: string;
  readonly index: number;
  /** The processor's id, as written. */
  readonly id: string;
  /** The compile's own cell for it. */
  readonly cell: string;
  readonly outputs: readonly Output[];
  /** Hz: the A4 its keys are read against. */
  readonly a4: number;
}

export interface CompileResult {
  readonly ok: boolean;
  /** The trim it was compiled with (`CompileOptions.trim`), where one other than 1 was given: the renderer multiplies its master by it. */
  readonly trim?: number;
  readonly tapes: readonly AudioTape[];
  /** What sounds in a mix without notes: read heads, resonators ringing. */
  readonly rings: readonly Ring[];
  /** What each processor of notes on a voice's line gives out, voice by voice, in the order the notes go through them (#1291); absent: none. */
  readonly stages?: readonly Stage[];
  readonly cells: ReadonlyMap<string, ResolvedCell>;
  readonly clocks: ReadonlyMap<string, Clock>;
  readonly outputs: readonly Output[];
  /** Node ids of cells written `off`. */
  readonly off: ReadonlySet<string>;
  readonly diagnostics: readonly Diagnostic[];
  /** The cells the text uses and declares nowhere (the `Unknown cell &name` errors, as data), each with where it is used; in the order first reported. */
  readonly unknown: readonly UnknownCell[];
  /** The `show=` plugins the piece carries, by name (plugins.ts). */
  readonly plugins: ReadonlyMap<string, ShowPlugin>;
  /** Sections of an arrangement (decisions 016 and 044), each to its table: what a selector reading the table switches. */
  readonly sections?: ReadonlyMap<string, string>;
  /**
   * The piece's root meter (decision 095): the one meter with a tempo of its own, which a tap that names none reads
   * (decision 040) and a host that shows a tempo shows. With no such meter, the first clock of the wall (`loop=1d`).
   */
  readonly mainMeter?: string;
  /** The voices the reading's lines sound on, where it was compiled with them (`CompileOptions.reading`, #917). */
  readonly reading?: ReadingVoices;
  /**
   * The clocks of the wall, in the text's order, where a piece has several and no root: a tap there names its own
   * (decision 091). Read the old way (Migrate), a piece's several meters with a tempo of their own, the first its root.
   */
  readonly meters?: readonly string[];
  /** The key a bare `over=key` reads, the old way (#124; #301, decision 060): the first cell in the text whose braid is `scale(…)`. */
  readonly mainKey?: string;
  /**
   * The built-in card's name, when the piece writes no card (decision 028): a sound card (`map=sample`) compile added,
   * which every sound nothing reads goes to. It is in `cells` (implicit: not drawn, in no line, never edited).
   */
  readonly builtinCard?: string;
  /** What each of the piece's `from` lines resolved to and gave it (decision 065), in the order written; absent for none. */
  readonly takes?: readonly Take[];
  /** Where each cell its `from` lines gave came from, by its name as compiled (`hh`, a copy's `bar_meter`); absent for none. */
  readonly origins?: ReadonlyMap<string, readonly Origin[]>;
  /** The text as compiled, its `from` lines written out (decision 065), where it has any: where a copy's free()s are written (#1264). */
  readonly expanded?: string;
  /** Each cell's line of code, where the text has fills (decision 085, #792): what realize compiles a stream's laps from. */
  readonly codes?: ReadonlyMap<string, string>;
  /**
   * The host's plugin-fragments it was compiled with (`CompileOptions.plugins`), by fragment id, where it has fills:
   * what realize plays a stream's laps with, and what `lawIn` and `lawAt` find, before the built-ins (085 §6, #792 6e).
   * (`plugins` is the show plugins', decision 011.)
   */
  readonly pluginFragments?: ReadonlyMap<string, PluginFragment>;
  /** Its gates, the performers (decision 058), in the order written: who plays which part, on what. */
  readonly performers: readonly Performer[];
}

/** A gate, as a performer (decision 058), any name, and its role a role cell's (decision 061): `&bassOut play=&bassline^$-12 level=.8 &bassV`. */
export interface Performer {
  /** The gate's name (`bassOut`). */
  readonly name: string;
  /** The role cell's name that lists it (decision 061: `&comp map=role &violin2`), or none: a performer with no role, which plays as written. */
  readonly role?: string;
  /** The part it plays: the cell its play= names (`bassline`). */
  readonly part: string;
  /** What it moves the part by (`play=&bassline^$-12`: `{ transpose: -12 }`), or none. */
  readonly move?: Move;
  /** The voices it plays the part on, as its braid writes them (a voice, a kit, a chord of voices). */
  readonly voices: readonly string[];
}

/**
 * Where a piece's `from` lines are read from (decision 054): a fragment's text by its id, and the hash its lockfile
 * recorded for it where it has one, or null where the library has none of that id. A library that no longer has the
 * version hashed gives its current one: the compile warns.
 */
export type Resolve = (id: string, hash?: string) => string | null;

/** A lockfile's entry (decision 054): the hash a piece's `use` of an id resolved to when it was saved. */
export interface Locked {
  readonly id: string;
  readonly hash: string;
}

/**
 * A braid fill's answer as a lockfile records it (decision 085 §8.2), beside its `uses`: the plugin-fragment's id, the
 * fill's name in it, the hash of its arguments' core (`argsHash`), and the text it was answered with. A piece opens
 * playing it; a host verifies it when it can.
 */
export interface LockedAnswer {
  readonly id: string;
  readonly fill: string;
  readonly args: string;
  readonly text: string;
}

/** What a compile reads besides the text: the resolver of its `from` lines, and the hashes its lockfile recorded. */
export interface CompileOptions {
  readonly resolve?: Resolve;
  readonly locked?: readonly Locked[];
  /** The braid fills' answers its lockfile recorded (`answers:`, decision 085 §8.2): each plays without its plugin's code. */
  readonly answers?: readonly LockedAnswer[];
  /**
   * The host's plugin-fragments (decision 085 §6, #792): code a `from` line's copy runs for its fills, by its fragment's id,
   * beside the built-ins (a host's of the same id stands in for one). Cells runs no foreign code: a host hands it here,
   * behind the same interface as the built-ins (`PluginFragment`). Since 6b, a braid fill's.
   *
   * The host's side of 085 §8: a braid fill runs in a worker for at most **10 s** of wall clock; past it, the host answers
   * a refusal (`{ refused: 'took longer than 10 s' }`) and drops the instance, never a partial answer. While a fill is
   * filling, nothing plays (cells' default); a host may keep playing the previous answer, marked stale, and never writes
   * the core from it. A refusal is said as a warning on the piece's `from` line, and the fill plays nothing.
   */
  readonly plugins?: readonly PluginFragment[];
  /**
   * The reading's lines (#917, `reading.ts`): compiled after the text, a bar tap and the chord cell named (if any), each a
   * sound output no card sends, so `readOf` reads the plan's bar starts and chords. The text's own notes are as they were.
   */
  readonly reading?: ReadingOption;
  /**
   * Its trim (#1215): the loudness check's gain for the piece, linear, after its card's master (the frontmatter's `trim:`,
   * `pieceMeta(file).trim`), as a player normalises a track to a library's loudness. 1 where left out. It changes how loud
   * the piece is rendered and nothing else: no note, no event, no MIDI.
   */
  readonly trim?: number;
}

/**
 * One step of where a given cell came from (#639): a fragment's id and a line of it (1-based), or the piece's own line
 * (`id` null). A cell's origin lists them outermost first: the piece's `from` line, each fragment's line that took it on,
 * and last the line of the fragment that defines it (Electroswing's `&hh`: its line 1, `drums_performer`'s take of the
 * kit, `gm_kit`'s line 8).
 */
export interface Origin {
  readonly id: string | null;
  readonly line: number;
}

/** A `from` line that takes from a fragment, as compiled (decisions 054, 065). */
export interface Take {
  /** The fragment's id, as written. */
  readonly id: string;
  /** The names it asks for (`&bd, &sd from …`: `['&bd', '&sd']`), or null for every name (`* from …`). */
  readonly names: readonly string[] | null;
  /** The line it is on. */
  readonly span: Span;
  /** The hash of the text it resolved to (`e2:…`: the fragment as a piece receives it, decision 089 §8), or null where it didn't resolve. */
  readonly hash: string | null;
  /**
   * The names it gave the piece (`&bd`), in the order the expansion writes them: its own lines, then those it took. For a
   * named take, the names it asks for and the fragment's lines they read (its helpers), less what the piece defines.
   */
  readonly gave: readonly string[];
  /** The names it asks for (or, for `*`, defines) that the piece's own lines define instead. */
  readonly overrode: readonly string[];
  /**
   * A `from` line's arguments (decision 065), as written: each named one (`swing=8n:.64`), and the main one under the
   * name of the parameter it binds (`tempo: '&tempo'`). Absent for a collection.
   */
  readonly args?: Readonly<Record<string, string>>;
  /**
   * A template's knobs (decision 123): each optional parameter whose value is a number (as the line gives it, or its
   * default), by the copy's own cell that holds it (`cutoff: 'bass_cutoff'`). A host moves the cell (a renderer's `knob`),
   * Keep writes the parameter into the line's arguments (`withKnobs`). Absent for none.
   */
  readonly knobs?: Readonly<Record<string, string>>;
  /** The braid fills' answers its copy was filled with (decision 085 §8.2), for the lockfile's `answers:`. */
  readonly answers?: readonly LockedAnswer[];
  /** The head of the document's part it took (decision 082: `&twinkle from kinderlied` takes `twinkle`); absent for a file of one fragment. Its hash is the part's. */
  readonly part?: string;
  /** A processor a voice goes through (decision 148): its place among the line's, from 0, and its own name for the cell it plays out through. Absent for a from line's own take. */
  readonly through?: { readonly index: number; readonly head: string };
}

/** Shift of every cell; missing names use the code's shift=. */
export type Shifts = (name: string) => number;
export const codeShifts =
  (result: CompileResult): Shifts =>
  (name) =>
    result.cells.get(name)?.shift ?? 0;

/** Values the environment provides to the code (loop=SAMPLE_RATE, loop=A4). */
export interface Env {
  readonly SAMPLE_RATE: number;
  /** Concert pitch: every note name (C4, C#3, Bb2 …) is tuned from it, equal-tempered. */
  readonly A4: number;
  readonly [name: string]: number;
}
export const DEFAULT_ENV: Env = { SAMPLE_RATE: 48000, A4: 440 };

const LETTERS: Record<string, number> = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 };
/** Frequency of a note name (`A4`, `C#3`, `Bb2`, `E-1`) tuned from A4, or null if it isn't one. */
export function noteFrequency(name: string, a4 = 440): number | null {
  const m = /^([A-G])([#b]?)(-?\d+)$/.exec(name);
  if (!m) return null;
  const semis = LETTERS[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12 * (parseInt(m[3], 10) - 4);
  return a4 * Math.pow(2, semis / 12);
}

/** Unit indices a pick selects from n units, Python-style; null if it selects nothing (or is out of range). */
export function pickIndices(n: number, pick: Pick | null): number[] | null {
  if (!pick) return Array.from({ length: n }, (_, i) => i);
  if (pick.kind === 'at') {
    const i = pick.i < 0 ? n + pick.i : pick.i;
    return i >= 0 && i < n ? [i] : null;
  }
  // Python's slices, step included: [::-1] runs backwards from the end
  const step = pick.step ?? 1;
  const norm = (x: number) => (x < 0 ? n + x : x);
  const out: number[] = [];
  if (step > 0) {
    const from = pick.from === null ? 0 : Math.max(0, Math.min(n, norm(pick.from)));
    const to = pick.to === null ? n : Math.max(0, Math.min(n, norm(pick.to)));
    for (let i = from; i < to; i += step) out.push(i);
  } else {
    const from = pick.from === null ? n - 1 : Math.max(-1, Math.min(n - 1, norm(pick.from)));
    const to = pick.to === null ? -1 : Math.max(-1, Math.min(n - 1, norm(pick.to)));
    for (let i = from; i > to; i += step) out.push(i);
  }
  return out.length ? out : null;
}

/**
 * The units a pick takes, as indices into the braid as written: a relative pick counts from the braid turned by
 * `shift` (its entry i is the written unit i + shift, round the braid), an absolute one (`$`) as written.
 */
export function pickedUnits(n: number, pick: Pick | null, shift: number): number[] | null {
  const idx = pickIndices(n, pick);
  return !idx || !pick || pick.abs || !n ? idx : idx.map((i) => (((i + shift) % n) + n) % n);
}

/** Steps taken by a pick from a cell (the whole cell when there's no pick), turned as the code has it. */
export function pickSteps(c: ResolvedCell, pick: Pick | null): number | null {
  if (!pick) return c.steps;
  // (a sum of notes has its lines' steps, not its own, decision 153)
  if (c.plus) return null;
  const idx = pickedUnits(c.units.length, pick, c.shift);
  return idx ? idx.reduce((a, i) => a + c.unitSteps[i], 0) : null;
}

/** Why a pick takes nothing, in words: an index past the end, a slice that starts past it, a slice that ends before it starts. */
export function pickProblem({ name, plus, units }: ResolvedCell, pick: Pick | null): string {
  const at = `&${name}${pickLabel(pick)}`;
  if (plus) return `${at}: &${name} is a sum of notes, with no steps of its own to pick: pick from a line it adds`;
  const steps = units.length;
  const has = `&${name} has ${steps} step${steps === 1 ? '' : 's'}`;
  if (!pick || pick.kind === 'at') return `${at} picks nothing: ${pick && pick.i < 0 ? 'before the start' : 'past the end'}, ${has}`;
  const step = pick.step ?? 1;
  const norm = (x: number) => (x < 0 ? steps + x : x);
  if (step > 0 && pick.from !== null && norm(pick.from) >= steps) return `${at} picks nothing: it starts past the end, ${has}`;
  return `${at} picks nothing: ${step > 0 ? 'it ends before it starts (a slice runs forwards unless its step is negative: [::-1])' : 'it ends after it starts (a negative step runs backwards)'}, ${has}`;
}

/** The envelope a map=adsr cell writes (its four values), or null if it isn't one. */
export function adsrOf(c: ResolvedCell): { attack: number; decay: number; sustain: number; release: number } | null {
  if (c.map?.kind !== 'adsr') return null;
  const v = c.units.map((u) => (u.atom.kind === 'note' ? u.atom.value : NaN));
  if (v.length !== 4 || v.some((x) => !(x >= 0))) return null;
  return { attack: v[0], decay: v[1], sustain: Math.min(1, v[2]), release: v[3] };
}

/** Scans (meters) and grids place their steps within the bar; a plain list steps evenly. */
export function isPositional(c: ResolvedCell): boolean {
  return c.root || c.scan !== null || !!c.bend;
}

/**
 * Does this cell keep time as a meter (#123)? Its compiled bar (`ResolvedCell.meter`, written `meter(…)` or `scan(…)`, one
 * `Meter` since #16) drives a clock of its own, not a tap of another's. What the graph draws as a meter, with its net.
 */
export function keepsTime(result: CompileResult, name: string): boolean {
  const clock = result.clocks.get(name);
  return !!clock && clock.cell === name && !clock.tap && !!result.cells.get(name)?.meter;
}
