/**
 * What a template's parameters stand for (decision 143, #1237): a meter, a level, a mix of notes, one number, a sound or a harmony,
 * read from each default's own line (I4), never from its name (I10). The bytecode's header lists them, and a processor
 * written on a voice (`through`, decision 148) is bound by them. Pure.
 */
import type { CellDecl } from './ast';
/** What a signature's parameter stands for, read from its default's own line (decision 143; I4, never its name: I10). */
export type ParameterKind = 'meter' | 'level' | 'notes' | 'harmony' | 'value' | 'sound';
/** A parameter of the piece's signature: a stand-in a host replaces (`&in`, `&bar`), or a panel's knob (`&cutoff`). */
export interface ParameterEntry {
    readonly name: string;
    readonly kind: ParameterKind;
}
/** Does a line play a live input, `&in s=input(mic)`: the stand-in for a sound? */
export declare const playsInput: (d: CellDecl) => boolean;
/** The signature's parameters, optional then main, each with what its default's line stands for. */
export declare function parametersOf(text: string): ParameterEntry[];
