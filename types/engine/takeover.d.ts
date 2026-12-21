import { type Plan, type Played } from './realize';
/** The notes of the lines a stepless line steps (`Clock.held`, #1234) under way at `at`, struck there (`struckAt`). */
export declare function lastingAt(p: Plan, at: number): Played[];
/** What a piece taking over from the one heard does with the lasting notes of both (`takeover`). */
export interface Takeover {
    /** The new piece, its lines under `lead` led from the chord the heard one sounds (`Plan.led`): the plan to lay. */
    readonly plan: Plan;
    /** Its lasting notes under way where it takes over that the heard piece doesn't sound: struck there, on its seconds. */
    readonly strike: readonly Played[];
    /** The heard piece's lasting notes it ties: held on, not struck again and not let go. */
    readonly keep: readonly Played[];
    /** The heard piece's lasting notes it doesn't: let go there. */
    readonly release: readonly Played[];
}
/**
 * `next` taking over from `heard` (#1273): at `at`, `heard`'s second, which is `from` in `next`'s own (the same second
 * unless the host keeps a beat). A tone `next` ties (a line stepped by the keys held does by default, #1235) is kept where
 * `heard` sounds it on the same voice within a cent.
 */
export declare function takeover(heard: Plan, next: Plan, at: number, from?: number): Takeover;
