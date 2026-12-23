/** What a signature's parameter stands for, read from its default's own line (decision 143; I4, never its name: I10). */
export type ParameterKind = 'meter' | 'level' | 'notes' | 'harmony' | 'value';
/** A parameter of the piece's signature: a stand-in a host replaces (`&in`, `&bar`), or a panel's knob (`&cutoff`). */
export interface ParameterEntry {
    readonly name: string;
    readonly kind: ParameterKind;
}
/** The signature's parameters, optional then main, each with what its default's line stands for. */
export declare function parametersOf(text: string): ParameterEntry[];
