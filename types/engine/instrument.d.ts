import { type CompileOptions, type CompileResult } from './program';
/** The note a voice plays for 0: in Hz, and as the MIDI note nearest it with the cents it is above it, and its name. */
export interface InstrumentReference {
    readonly voice: string;
    readonly hz: number;
    readonly midi: number;
    readonly cents: number;
    readonly note: string;
}
/** A knob: a parameter of one number, its value, and whether a renderer moves it live (and if not, why not). */
export interface Knob {
    readonly name: string;
    readonly value: number;
    readonly live: boolean;
    readonly why?: string;
}
export interface Instrument {
    /** Its heads (a template's signature), or the voices it defines (a collection). */
    readonly heads: readonly string[];
    /** The note its 0 plays, voice by voice: a head's own, or each voice a head mixes. */
    readonly references: readonly InstrumentReference[];
    /** Where it sounds good (`range=` on a head), as MIDI notes, low and high; null where it says nothing. */
    readonly range: {
        readonly lo: number;
        readonly hi: number;
    } | null;
    /** Its knobs, in its signature's order. */
    readonly panel: readonly Knob[];
    /** What it says wrong: a `range=` that isn't two notes, low to high. */
    readonly problems: readonly string[];
    /**
     * The engine a patch takes (decision 131): the fragment its first head is a copy of (`&bass s=square from synth_bass(…)`
     * gives `synth_bass`), so a frontend can list patches by engine; null for an engine, whose head it writes itself.
     */
    readonly engine: string | null;
}
/** Whether a renderer moves a knob's cell live (decision 123), and if not, why not. */
export declare function knobLive(result: CompileResult, cell: string): {
    live: boolean;
    why?: string;
};
/** An instrument fragment's reference, range and panel (decision 123), read from its text. */
export declare function instrumentOf(text: string, options?: CompileOptions): Instrument;
/** A knob of a piece: a copy's parameter, its address `copy.param`, the cell that holds it, and the take it is on. */
export interface PieceKnob extends Knob {
    readonly address: string;
    readonly cell: string;
    /** The take's place among the piece's `takes`. */
    readonly take: number;
}
/** Every knob of a compiled piece's copies (decision 123), take by take, in each one's order. */
export declare function knobsOf(result: CompileResult): PieceKnob[];
/**
 * The text with the knobs a host holds written in (Keep): each into its `from` line's arguments, `from bass(cutoff=.42)`,
 * the argument replaced where the line gives it, else added. `held` is by the knob's cell (a renderer's `turned()`).
 */
export declare function withKnobs(source: string, result: CompileResult, held: ReadonlyMap<string, number>): string;
/** A `from` line taking `id` with arguments given (`name=value`, as written): each replaced where the line gives it, else added. */
export declare function withFromArgs(line: string, id: string, args: readonly (readonly [string, string])[]): string;
