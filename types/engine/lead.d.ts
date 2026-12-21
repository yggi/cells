/**
 * Voice leading (#1243): a chord's tones each placed at an octave so the voices move least from the chord before, within a
 * range. Pure: semitones in, semitones out (MIDI's numbers, or any one origin).
 */
/**
 * The chord `tones` (semitones, as written) led from `before`: each tone moved by whole octaves, kept within `range`
 * (each end in it), so the total distance the voices move is least. A voice of the chord before goes to one tone at
 * most, and a tone to one voice: past as many tones as voices, a tone goes nearest any voice; past as many voices as
 * tones, a voice ends. Ties go to the lower octave, then to the order written. With no chord before, as written.
 */
export declare function leadTones(tones: readonly number[], before: readonly number[], range: readonly [number, number]): number[];
/**
 * The least-cost assignment of n rows to n columns (Kuhn and Munkres, with potentials, O(n³)): the column of each row.
 * Ties go to the lower column.
 */
export declare function assign(n: number, cost: (row: number, col: number) => number): number[];
