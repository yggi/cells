/** A meter's grades at `steps` steps (0: a sixteenth a step), from a signature, sizes or a meter cell's levels; null where it is none. */
export declare function meterGrades(meter: string, steps?: number): string | null;
/** Each step's weight, 1 at the downbeat down to .2 at a sixteenth: a meter's grades (`meterGrades`) weighed. */
export declare function metricWeights(meter: string, steps?: number): number[] | null;
