import { type StepEvent } from './flatten';
import type { Plan } from './realize';
import type { CompileResult, Output, ResolvedCell, Shifts } from './program';
import type { Series } from './series';
/** A selector as it is read: its steps laid out, and the entry of its table asked about. */
export interface Selecting {
    readonly series: Pick<Series, 'clock' | 'rate' | 'period' | 'events'>;
    readonly entry: number;
    readonly entries: number;
}
/**
 * What switching a part on does to its time (decision 032): the policy its section's line states, else its selector's; with
 * several selectors on one track, the first that names one other than restart. A performer a band's selector switches runs
 * on unless one says (`free`: decision 061), as a player who sits out comes back in time; a section's own default
 * (restart) wins over a band's.
 */
export declare function restartOf(result: CompileResult, select: Output['select']): 'restart' | 'resume' | 'free';
/**
 * When a selector picks an entry, in [from, to): its windows, in seconds. Switching a
 * section restarts: each window is where the picked part starts again.
 */
export declare function windowsOf(p: Pick<Plan, 'result' | 'statics'>, sel: Selecting, from: number, to: number): {
    a: number;
    b: number;
}[];
/**
 * The same windows where a part named again by the next step stays on (`resume`, `free`): each joined to the one it
 * meets, and the last followed past `to` to where the part is switched off, so a note that starts before `to` is as long
 * however little is asked for (#1349); one on all through the plan is never switched off, and its window has no end.
 */
export declare function windowsOn(p: Pick<Plan, 'result' | 'statics'>, sel: Selecting, from: number, to: number): {
    a: number;
    b: number;
}[];
/**
 * A line's events laid on a lap of `lap` steps, which it comes round at (#116, decision 040: a restart, `%nm`, on a tapped line
 * runs it n bars before it comes round): its braid begins again at each lap, a step past the lap is dropped (a note
 * that crosses it cut there), and a braid shorter than the lap repeats up to its end. Without one a tapped line walks
 * its own braid across the bar line, as a melody does.
 */
export declare function comeRound(events: readonly StepEvent[], period: number, lap: number): {
    period: number;
    events: StepEvent[];
};
/**
 * A line's events where it comes round on another's strikes (`step=16n%&chords`, decision 121): its braid begins again at
 * each strike and lasts until the next, cut there (a note that crosses it cut too), repeating up to it where it is
 * shorter; the lap is the other's, in the line's steps. A strike after the lap's first is wrapped round its end, so
 * what plays before the first strike is the last one's.
 */
export declare function strikeRound(events: readonly StepEvent[], period: number, strikes: readonly number[], lap: number): {
    period: number;
    events: StepEvent[];
};
/** A line's events on the lap it comes round at: its own braid's, its clock's restart, or another line's strikes. */
export declare function laidRound(result: CompileResult, statics: Shifts, m: ResolvedCell, events: readonly StepEvent[], period: number, muted?: ReadonlySet<string>): {
    period: number;
    events: readonly StepEvent[];
};
/** Is it stepped through a section that starts or stops its time? */
export declare const inSection: (result: CompileResult, name: string) => boolean;
/** Where every one of several lists of windows is on. */
export declare const both: (lists: readonly (readonly {
    a: number;
    b: number;
}[])[]) => {
    a: number;
    b: number;
}[];
/** Windows that meet, one window: a part named again by the next step stays on. */
export declare const joinedUp: (ws: readonly {
    a: number;
    b: number;
}[]) => {
    a: number;
    b: number;
}[];
/**
 * Where a moment is in the time of the section that steps a cell; null where none does, or its time runs on (`restart=free`).
 * While the section is off its lines stand still, where they stopped, or at their top before it first comes on.
 */
export interface SectionTime {
    /** The step of the cell's clock its own steps count from. */
    readonly base: number;
    /** The second its line is read at: the moment itself, or, switched off, where it stands. */
    readonly at: number;
    /** Is the section on? */
    readonly on: boolean;
    /** How long this holds, in seconds: to where the section is switched next. */
    readonly until: number;
    /** When it last started from its top; −∞ where it doesn't (`restart=resume`). */
    readonly since: number;
}
export declare function sectionTime(result: CompileResult, statics: Shifts, name: string, seconds: number): SectionTime | null;
