import { type CompileOptions, type CompileResult, type Env } from './program';
import type { Diagnostic } from './ast';
import { type Window } from './schedule';
import { type NoteOnset, type RenderDiagnostic, type Rendered } from './render';
import type { Sound } from './sounds';
/** A window's length when none is given (frames): 2048, 43 ms at 48 kHz, the longest a set at a note's start waits (#1081). */
export declare const DEFAULT_WINDOW = 2048;
/**
 * How far before a seek's `from` it looks for notes under way there (s): a note begun longer ago than this isn't struck.
 * A minute, the longest step a piece is likely to hold; a drone is struck from `from` whatever this is.
 */
export declare const REACH_BACK = 60;
/** The keys one voice holds at once (decision 129): a key pressed past them takes the oldest one's place. */
export declare const KEYS = 16;
/** What a press did: whether it sounds, why not, the player's second it sounds from, and the key it let go to make room. */
export interface Pressed {
    readonly ok: boolean;
    readonly why?: string;
    readonly at: number | null;
    /** The key let go for it, the oldest its voice held, where it already held `KEYS` (its key; null: the voice's 0). */
    readonly stole?: number | null;
}
/** What a hand on a resonator did (decision 138): whether it took, why not, and the player's second it falls on. */
export interface Handed {
    readonly ok: boolean;
    readonly why?: string;
    readonly at: number | null;
}
export interface PlayerOptions {
    /** Hz: `DEFAULT_RATE` where left out. */
    readonly sampleRate?: number;
    /** The mix alone, or a stem a voice too (`'voices'`). */
    readonly tracks?: 'mix' | 'voices';
    /** How many of a piece's sound cards are rendered apart as well, in the order it writes them (`RenderOptions.cards`). */
    readonly cards?: number;
    /** The recordings its `s=sound(…)` voices play (decision 115). */
    readonly sounds?: ReadonlyMap<string, Sound>;
    /** How many seconds of each live input it keeps for a take (decision 118): `INPUT_REACH` (60) where left out. */
    readonly inputReach?: number;
    /** How many frames of notes it lays at once: a whole number of 32-frame blocks, 32 to 16384. */
    readonly window?: number;
    /** What a piece's `from` lines read through, and its lockfile (`compileSource`'s). */
    readonly env?: Env;
    readonly compile?: CompileOptions;
    /** Probe from the start (`probe`). */
    readonly probe?: boolean | 'stages';
}
/** How a load places its piece. */
export interface LoadOptions {
    /**
     * A seek (#1140): the piece's second it is heard from, in its own time as written (within its length where it ends,
     * `laps=`; one that loops comes round by itself). Its notes under way there are struck for the rest of their length,
     * and it doesn't keep the beat of the piece heard before it, whose notes are let go where it takes over. Left out, a
     * load keeps the beat (or waits for the bar line), and the first piece starts at its own 0.
     */
    readonly from?: number;
    /** Loaded paused (decision 138): it stands at its start until `play`. */
    readonly paused?: boolean;
    /**
     * Fed (decision 141): its voices, mixes and effects sound only the notes laid from outside (`lay`), none of its own: a
     * followed session's text, whose notes another clock lays. It takes over at the frame asked, keeping no beat and waiting
     * for no bar line.
     */
    readonly fed?: boolean;
    /** Its trim (#1215, `CompileOptions.trim`): the loudness check's gain from its file (`pieceMeta(file).trim`); 1 left out. */
    readonly trim?: number;
}
/** What a load did: compiled or not (a piece that doesn't compile changes nothing), and where it takes over (seconds). */
export interface Loaded {
    readonly ok: boolean;
    readonly diagnostics: readonly Diagnostic[];
    /** The second it is heard from: a window's start, or the bar line where it waits for one; null if it didn't compile. */
    readonly at: number | null;
    /** A seek's: the piece's second it is heard from there (`from`, within the piece where it ends). */
    readonly from?: number;
    /** Its sound cards by name, in the order `Rendered.cards` gives them, where the player renders them apart. */
    readonly cards?: readonly string[];
}
/**
 * What it has done so far, for a host's checks: compiles (a load's, and two more for each free() it reads as notes start,
 * to find what that moves; a set compiles nothing), and voices or instruments built while playing.
 */
export interface PlayerStats {
    readonly compiles: number;
    readonly builtWhilePlaying: number;
    /** A live input's frames heard before they were written (silence, decision 118), and skipped between two writes. */
    readonly inputLate: number;
    readonly inputLost: number;
    /** Notes laid (`lay`) to start before the frame playing when they were laid: each heard from there on (decision 141). */
    readonly laidLate: number;
}
/** What a lay did: taken or not (and why not), and the player's second its window starts at. */
export interface Laid {
    readonly ok: boolean;
    readonly why?: string;
    readonly at: number | null;
}
export interface Player {
    readonly sampleRate: number;
    readonly window: number;
    /** Frames rendered so far: the next `render` starts here. */
    readonly position: number;
    /** The piece playing now (the last loaded once it has taken over), or null before the first load. */
    readonly result: CompileResult | null;
    /** The played free()s of the piece playing now that a set moves live (decision 122), by their place among its free()s. */
    readonly live: readonly number[];
    /** Its renderer's diagnostics: what it couldn't sound as written. */
    readonly diagnostics: readonly RenderDiagnostic[];
    /**
     * Compile a piece and swap it in at the first window at or after `at` seconds (now where left out), or at the bar line;
     * with `from`, heard from that second of it there (a seek).
     */
    load(code: string, at?: number, options?: LoadOptions): Loaded;
    /**
     * The played free()s of the piece playing now read as notes start that a set moves with no compile (decision 127):
     * from the first window at or after the set, its beat kept, or from the bar line for a swing's share or a depth.
     */
    readonly starts: readonly number[];
    /**
     * A played free() of the piece playing at `at` seconds (now where left out) holds `value` from then on: false where
     * neither the renderer moves it (`live`) nor its numbers do (`starts`), and a load of the text moves it.
     */
    set(free: number, value: number, at?: number): boolean;
    /** The values set on the piece playing now, the last of each: what Keep writes (`withHeld`). */
    held(): ReadonlyMap<number, number>;
    /** The knobs of the piece playing now that a turn moves live (decision 123), by the cell that holds each (`knobsOf`). */
    readonly knobs: readonly string[];
    /**
     * A knob of the piece playing at `at` seconds (now where left out) holds `value` from then on (decision 123): false where
     * it isn't live. It goes on through a load while its number is written as it was (#1088).
     */
    knob(cell: string, value: number, at?: number): boolean;
    /** The value each knob turned holds last: what Keep writes into the `from` lines (`withKnobs`). */
    turned(): ReadonlyMap<string, number>;
    /**
     * A key pressed into a voice of the piece playing (decision 129), from `at` seconds (now where left out): `key` in
     * semitones from C4 in concert pitch (left out: the voice's own 0, as written), `velocity` 0 to 1 (its level its
     * square). It sounds as the voice does on the first line that plays it, held until `release`, with no load and no
     * compile; a voice already holding `KEYS` keys lets the oldest go for it. It goes on through a load where its voice
     * sounds as it did, and is let go there where it doesn't.
     */
    press(voice: string, key?: number, velocity?: number, at?: number): Pressed;
    /**
     * A key let go at `at` seconds (now where left out); false where the voice holds no such key then. A key whose release
     * was sent ahead is held until its frame: a release before it takes its place (the later one dropped, #1190), one at
     * or after it lets go of nothing more.
     */
    release(voice: string, key?: number, at?: number): boolean;
    /** The keys held now, voice by voice, in the order pressed (null: the voice's 0): one let go ahead until its frame. */
    pressed(): ReadonlyMap<string, readonly (number | null)[]>;
    /**
     * A resonator of the piece playing struck at `at` seconds (decision 138; now where left out), at `x` (0 its rim, .5
     * its middle, where a note strikes; .5 where left out), on its `exciter`th exciter (the first where left out). It falls
     * on its frame, as a key does. Refused, with why, where `resonator` isn't one of the piece's or the exciter isn't one of
     * its.
     */
    strike(resonator: string, x?: number, exciter?: number, at?: number): Handed;
    /** A damping hand down (`on`) or lifted on a resonator at `at` seconds (decision 138): each mode's Q to 2 at most. */
    damp(resonator: string, on: boolean, at?: number): Handed;
    /** A resonator bowed at `at` seconds (decision 138), `amount` 0 to .6; null lifts the bow. */
    bow(resonator: string, amount: number | null, at?: number): Handed;
    /**
     * A hand on a sound tape's reel at `at` seconds (decision 138): the tape held at `u` tape-seconds, each head reading
     * what was written when the tape stood at `u` less its distance (a still hand is silence; back faster than time runs
     * reads backwards); null lets go, each head playing on until fresh tape reaches it. Refused, with why, where `tape`
     * isn't a sound tape of the piece playing.
     */
    scrub(tape: string, u: number | null, at?: number): Handed;
    /**
     * A hand on a physical clock (a meter with a motor, a belted cell) at `at` seconds (decision 138): pulled hard toward
     * `speed` (1 on tempo, 0 held still, −1 backwards) for 0.35 s unless renewed; null lets go. The notes and tapes it
     * drives follow from its frame. Refused, with why, where `cell` isn't a physical clock of the piece playing.
     */
    grab(cell: string, speed: number | null, at?: number): Handed;
    /**
     * Paused at `at` seconds (decision 138; now where left out): the piece's root clock, and every clock it drives, stands
     * still there. No note is laid while it stands; the notes sounding are let go there and ring out; resonators ring and
     * take hands, and keys sound, for the player renders on. False where it is paused already.
     */
    /**
     * Notes laid from outside (decision 141): a window of a plan (its notes, its moving tapes' speeds, its bodies'
     * tunings), its start heard at `at` seconds of the player (now where left out) and its times and lengths stretched by
     * `scale`, as `retime` puts it. Sounded by the piece in force there, whether it is fed or plays its own notes, and
     * while paused too (a turntable turned by hand); a voice that piece doesn't sound is silent. A note that starts before
     * the frame playing is heard from there on, and counted (`laidLate`).
     */
    lay(window: Window, at?: number, scale?: number): Laid;
    pause(at?: number): boolean;
    /** Playing again from `at` seconds: the piece goes on from where it stood. False where it isn't paused. */
    play(at?: number): boolean;
    /** Whether it is paused (or will be, by a pause given and not yet fallen), as the last `pause` or `play` left it. */
    readonly paused: boolean;
    /**
     * A live input's frames (decision 118), one channel or two, heard from the player's frame `at` on: a voice that plays it
     * (`s=input(name)`) reads them as it renders. Written ahead of the frames rendered: one rendered before its frames came
     * is silence there, counted (`stats().inputLate`).
     */
    input(name: string, at: number, channels: readonly Float32Array[]): void;
    /**
     * A take of a live input (decision 118): its frames from the player's second `from` to `to` (now where left out) as they
     * were written, bit for bit, at the player's rate, silence where none was. What Keep writes into the host's sound
     * store, its hash then written into the text in place of the input (`withInputKept`). At most `inputReach` seconds back.
     */
    take(name: string, from: number, to?: number): Sound;
    /** The next `frames` frames. */
    render(frames: number): Rendered;
    /**
     * The mix cells to tap (#1165), where the player renders voices: each a stem `mix:<name>`, its sum, from the next window
     * laid on, and on each piece loaded that has it. The list replaces the one before; returns those the piece playing has.
     */
    tapMixes(names: readonly string[]): string[];
    /**
     * Probe or stop (#1161): while on, each note laid is kept for `onsets`. Off drops those not yet taken. `'stages'`: with
     * them, each note a processor on a voice's `through` gives out (#1291, `NoteOnset.stage`), a window's after its own.
     */
    probe(on: boolean | 'stages'): void;
    /**
     * The onsets laid since the last call, in the order laid (a window's notes by their start, a key where it is pressed):
     * each note's frame on the player's frames, a window ahead of `position` at most.
     */
    onsets(): NoteOnset[];
    /**
     * The lasting notes let go at a takeover since the last call, while probing (#1244): a lasting note's onset ends where
     * the piece it was struck in is taken over by one that doesn't tie it, at that frame.
     */
    released(): {
        readonly frame: number;
        readonly voice: string;
        readonly freq: number;
    }[];
    stats(): PlayerStats;
}
export declare function createPlayer(options?: PlayerOptions): Player;
