import type { ChannelTable } from './midi';
import type { Plan } from './realize';
/** One message beside the notes: where it goes and when (seconds), a program, or a controller's value (0 to 127). */
export type MidiControl = {
    readonly at: number;
    readonly channel: number;
    readonly port: number;
} & ({
    readonly kind: 'program';
    readonly program: number;
} | {
    readonly kind: 'control';
    readonly controller: number;
    readonly value: number;
});
/** The messages beside the notes in [from, to) seconds, by time (at one time: bank, program, then controllers by number). */
export declare function midiControls(p: Plan, table: ChannelTable, from: number, to: number): MidiControl[];
