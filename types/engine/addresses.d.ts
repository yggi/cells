/**
 * The controls a frontend binds (#1077): each free() of a piece with a stable address, its words, its range and how a
 * knob runs over it. A controller's binding (MIDI learn, webmidi's named controls, a panel) keeps the address; cells
 * hears no MIDI (decision 039). An address is the free()'s cell and what it sets (`bar/step`, `fx/param:lpf`, a second
 * of the same in one cell `mix/gain#1`): an edit elsewhere in the text moves none, where its place in reading order
 * (`Held`'s key) moves with every free() written above it.
 *
 * Lifted from yggi/cell-studio src/ui/learn.ts (`freePlace`) and src/ui/free.ts (`freeLabel`, `freeStep`, `freeScale`,
 * `freeSteps`, `freeAt`, `freePosition`) @ 49713f7, so Cell studio's bindings keep their addresses and a knob its feel.
 */
import type { FreeSpec } from './ast';
import type { CompileResult } from './program';
/** How a control runs from lo to hi: a keypad's named choices, a frequency or a rate (each turn multiplies), a text or a braid (no knob), or evenly. */
export type ControlScale = 'choice' | 'log' | 'linear' | 'text';
export interface Control {
    /** Where it is, stable under edits elsewhere: its cell and what it sets (`fx/param:lpf`, `bar/step`, `mix/gain#1`). */
    readonly address: string;
    /** Its place among the text's free()s in reading order: what `Held`, `withHeld` and a renderer's `set` take. */
    readonly index: number;
    /** The cell it is written in. */
    readonly cell: string;
    /** What it sets, exactly and short: `lpf`, `bpm`, `level`, a line's word (`gaps`), a voicing (`invert`), `figure`, `snap` (#1282). */
    readonly key: string;
    /** Its name over a large control: the text's own, `free(…, label="inversion")` (decision 147), else what it sets ("tempo" for a rate in bpm). */
    readonly label: string;
    readonly value: number;
    readonly lo: number;
    readonly hi: number;
    /** Its written unit (bpm, hz, k), or ''. */
    readonly unit: string;
    readonly scale: ControlScale;
    /** A slider's step (whole for counts, shifts and wide ranges), and how many it takes from lo to hi. */
    readonly step: number;
    readonly steps: number;
    /** A keypad's named choices, one per whole value lo…hi. */
    readonly choices?: readonly string[];
    /** Moved while the piece plays (decision 122: a set, no compile), or read as the piece is built (a load). */
    readonly played: boolean;
    /**
     * Written in the piece's own text, where Keep writes it in place (`withHeld`); false for one written in a template the
     * piece copies, whose span is the expanded text's: Keep writes it on the copy's `from` line, as a keyword (decision 143, #1264).
     */
    readonly written: boolean;
    /** The free() itself. */
    readonly spec: FreeSpec;
}
/**
 * Every free() of a compiled piece as a control, in reading order: its address, words, range, scale and whether it is
 * played. `source` is the text it was compiled from: a free() not written there (a fragment's) is `written: false`.
 */
export declare function controlsOf(result: CompileResult, source: string): Control[];
/** The control at an address, as the piece is now; undefined where it has none. */
export declare const controlAt: (controls: readonly Control[], address: string) => Control | undefined;
/** The value at a place along the control (0 its start, 1 its end): both ends exactly lo and hi, its steps between. A text's is its value. */
export declare function controlValue(c: Pick<Control, 'scale' | 'lo' | 'hi' | 'step' | 'value' | 'choices'>, t: number): number;
/** Where a value sits along the control (0 its start, 1 its end): `controlValue`'s inverse (a choice at the middle of its part). */
export declare function controlPosition(c: Pick<Control, 'scale' | 'lo' | 'hi' | 'choices'>, v: number): number;
