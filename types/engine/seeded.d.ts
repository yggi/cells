/**
 * A small seeded generator (mulberry32): numbers in [0, 1), the same sequence for the same seed, never `Math.random`. Shared
 * by the noise voices (`noise.ts`) and the noise tables (`white(n)`, `pink(n)`, `brown(n, step)`: decision 109).
 * Lifted from yggi/cell-studio src/audio/voice/noise.ts @ f18aa7a.
 */
export declare function seeded(seed: number): () => number;
/** A text as a seed for `seeded` (32-bit FNV-1a): `white|3`, a colour and a cell's seed= drawing apart from another's. */
export declare function seedOf(text: string): number;
