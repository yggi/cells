/**
 * A small seeded generator (mulberry32): numbers in [0, 1), the same sequence for the same seed, never `Math.random`. Shared
 * by the noise voices (`noise.ts`) and the noise tables (`white(n)`, `pink(n)`, `brown(n, step)`: decision 109).
 * Lifted from yggi/cell-studio src/audio/voice/noise.ts @ f18aa7a.
 */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A text as a seed for `seeded` (32-bit FNV-1a): `white|3`, a colour and a cell's seed= drawing apart from another's. */
export function seedOf(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}
