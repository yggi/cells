import { type StepEvent } from './flatten';
import { type Resolved } from './helix';
import type { Plan } from './realize';
/** A note of a chord: the step that plays it, on which of the notes `on=` holds or a sum adds, and where it sounds (semitones). */
interface Tone {
    readonly e: StepEvent;
    readonly nth: number;
    readonly semis: number;
}
/** A line's step struck: which it is, counted from the line's start, when, and its notes in the order written. */
export interface Struck {
    readonly turn: number;
    readonly at: number;
    readonly tones: readonly Tone[];
}
/** The tones of a strike whose chord a voicing places as it is struck (`StepEvent.voiced`): which they are, and where they go. */
export declare function placedLate(tones: readonly {
    readonly e: StepEvent;
    readonly semis: number;
}[]): {
    at: number[];
    to: number[];
};
/** The chord a line holds at `at`, `turns` chords on: the last struck where it rests (#1052), and whether it does. */
export declare function chordAt(p: Plan, line: string, at: number, turns?: number, shift?: number): Struck & {
    readonly rests: boolean;
};
/** When a line's chords change over (from, to): each strike's second. */
export declare function strikesIn(p: Plan, line: string, from: number, to: number, shift?: number): number[];
/** Entry x of the chord a line holds at `at` (`ChordEntry`): past its last tone the chord a lap up, below its first a lap down. */
export declare function chordEntry(p: Plan, line: string, at: number, x: number, turns: number, alter: number): Pick<Resolved, 'root' | 'position'>;
export {};
