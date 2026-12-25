// A note-start control's set with no compile (#1081, decision 127): over every example with a played free() the
// renderer doesn't move live, the piece with the numbers `movesOf` found moved sounds identical (S1) to the text
// compiled with the value written, at three values of its range, each control alone and all at once; those that move
// the piece's shape say so, and a load moves them.
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { EXAMPLES } from './examples';
import { freeList, withHeld } from './held';
import { movesOf, type Moves } from './moves';
import { codeShifts } from './program';
import { createRenderer } from './render';
import { resultsSoundIdentical } from './sameness';
import { resolveSeed } from '../repository/library';

const options = { resolve: resolveSeed };
/** How long each pair is heard: past every example's first bars, short of their whole (the player's own tests run whole performances). */
const SECONDS = 30;
const SHARES = [0.2, 0.55, 0.9];

const pieces = Object.entries(EXAMPLES as Record<string, { source: string }>).flatMap(([key, { source }]) => {
  const r = compileSource(source, undefined, options);
  const live = new Set(createRenderer(r, codeShifts(r)).live);
  const starts = freeList(r)
    .map((f, i) => ({ f, i }))
    .filter(({ f, i }) => f.played && !live.has(i) && f.labels === undefined);
  return starts.length ? [{ key, source, r, starts }] : [];
});

// law L27
describe('a note-start control moves numbers, not the piece (#1081)', () => {
  const found = pieces.map((p) => ({ ...p, moves: p.starts.map(({ f, i }) => movesOf(p.source, p.r, i, f, { compile: options })) }));
  const patched = found.flatMap((p) => p.moves.filter((m): m is Extract<Moves, { patch: unknown }> => 'patch' in m).map((m) => ({ ...p, m })));

  it('most of them, in most examples', () => {
    expect(found.length).toBeGreaterThanOrEqual(60);
    expect(patched.length).toBeGreaterThanOrEqual(75);
  });

  it('the piece with its numbers moved sounds identical to the text with the value written, at three values', () => {
    for (const { key, source, r, m } of patched) {
      const f = freeList(r)[m.free]!;
      for (const share of SHARES) {
        const w = compileSource(withHeld(source, r, new Map([[m.free, f.lo + (f.hi - f.lo) * share]])), undefined, options);
        // (as the slider writes it: rounded to its step)
        const value = freeList(w)[m.free]!.value;
        expect(resultsSoundIdentical(m.patch(value), w, SECONDS), `${key} #${m.free} at ${value}`).toBe(true);
      }
    }
  });

  it('several at once: each patched onto the others', () => {
    for (const p of found) {
      const ms = p.moves.filter((m): m is Extract<Moves, { patch: unknown }> => 'patch' in m);
      if (ms.length < 2) continue;
      const fs = freeList(p.r);
      const held = new Map(ms.map((m) => [m.free, fs[m.free]!.lo + (fs[m.free]!.hi - fs[m.free]!.lo) * 0.7]));
      const w = compileSource(withHeld(p.source, p.r, held), undefined, options);
      let out = p.r;
      for (const m of ms) out = m.patch(freeList(w)[m.free]!.value, out);
      expect(resultsSoundIdentical(out, w, SECONDS), p.key).toBe(true);
    }
  });

  it('those that move the piece’s shape say why, and a load moves them', () => {
    const built = found.flatMap((p) => p.moves.filter((m) => 'why' in m).map((m) => `${p.key} #${m.free}`));
    // (a bend's depth: its positions move on a curve, decision 127; in Pipes a processor's control: what it plays is worked out again, decision 148)
    expect([...new Set(built.map((b) => b.split(' ')[0]))].sort()).toEqual(['advanced-meter', 'pipes', 'twelve']);
    for (const p of found) for (const m of p.moves) if ('why' in m) expect(m.why).toMatch(/a load moves it|range/);
  });
});
