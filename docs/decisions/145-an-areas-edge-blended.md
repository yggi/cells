# 145 · An area's edge blended: past it, the centre distance scaled by an ease-out over one reach

**Date:** 2026-12-21 · **Status:** accepted (the owner, 2026-12-21, on #1155: "blend past the edge, in cells … 0 at the edge, and the full centre distance from one reach out. Past that reach, an area pulls nothing"; and on the lock-in bound measured below, choosing "ease-out, spread bound to 21 %") · Issues: #1155, #644

*Amends [132](132-an-area-by-its-ends.md) item 4 (how a query reads an area outside it).*

## Context

Decision 132 reads an area as a box: a query inside it on every axis is at 0, and outside it is as far as from the centre. At the edge the distance steps from 0 to the full centre distance. Jambot's E34 (its radio walking 40 runs, 120 hours) measured the cost: the walk steps across Synth-pop's area edge and back, and the meter goes back at the next section 10 times unlearned and 7 times learned, where it went back once before the areas. #1150's reading from the edge removed the step, but let an area pull from everywhere, which 132 refused.

## Decision

1. **Inside an area, a query is at 0**, as in 132.
2. **Outside it, the distance is the centre distance times `edgeBlend(past)`** (`pointDistance(a, b, weights, reach)`), where `past` is how far past the edge the query lies, in reaches, on the axis it lies farthest past: `(off − r) / r`. An axis with no reach is a point's, and any way off it is past one reach.
3. **The blend is an ease-out over one reach:** `1 − (1 − t)²`, `t` the `past` held to 0..1. So the distance is 0 at the edge, the whole centre distance from one reach out, and continuous at both; it never passes the centre distance, and never falls as the query moves away. Past one reach an area pulls nothing, as 132 says.
4. **Lock-in's draw spread is bounded at 21 %**, not 20 % (`lockin.slow.test.ts`): see below.

5. **A learned use keeps the area's reach** (added 2026-12-22, the owner on #1276: "learned use should carry the reach. reach 0 for stored layers by default"). A use raises the place that found it, by a point of the layer's with that place's reach, so learning scales the blended distance too. `useFragments` wrote the reach since 132; the merge dropped it, so just past an edge, where the blend is under 1/1.2, the seed's area was nearer than the point learned and no border moved. A stored point with no reach stays a point.

A query with an area of its own (132 item 9) blends over the sum of the two reaches, as it reads their overlap by that sum.

## Why

- **The ruling fixed the ends, the shape was chosen by measure** (#1155), each shape tried on the 15 tests the edge distance broke, lock-in, and Jambot's E34 run against this branch (unlearned back / learned back; the meter's draw spread):

| shape | cells quick tests | E34 back | lock-in meter spread |
|---|---|---|---|
| box (132) | hold | 10 / 7 | 19.64 % |
| linear `t` | 3 fail (meters, endings, layers) | 1 / 2 | 20.30 % |
| smoothstep | 4 fail (endings, layers, melodic) | 2 / 0 | 20.27 % |
| sine `sin(πt/2)` | not run | not run | 20.18 % |
| **ease-out `1 − (1 − t)²`** | **hold** | **1 / 0** | **20.16 %** |
| ease-out cubed `1 − (1 − t)³` | hold | 3 / 2 | 20.07 % |

  A shape slow off the edge (linear, smoothstep) leaves the second choice within 0.05 of the first where Pop's area is near (Kinderlied, Happy hardcore, Sea shanty: Pop's reach is .15 to .3, so a style a fifth of a reach past it is near); one too fast off it (cubed) is near the box, and E34's walk flips at Synth-pop's edge again. The ease-out is the one that holds both.
- **Lock-in's meter spread passes 20 % with every blend** (20.06 to 20.30 % over six shapes and two ways of measuring `past`), where the box sat at 19.64 %. The spread is the standard deviation of 32 draws' values, a bound on noise (about 15 % when it was set, #533); the draw that sets it (its least, −67.78 points) moves with no shape. The owner raised it to 21 %.

## Consequences

- No event moves: an area sounds nothing.
- What a query finds moves just past Pop's and Synth-pop's areas. At the 24 styles of `styles` no first changes; at the 276 points halfway between two of them (`npm run coverage -- --between`), 378 of 5,100 firsts change (7.4 %), every one to what is placed at Pop or Synth-pop (`bar`, `synth_pop_drums`, `authentic_cadence`, `diatonic(mode=ionian)`, `hook`, `verse_chorus`, …), and 206 seconds.
- Jambot's composer and radio (E34) go back at the next section once unlearned and never learned; its tests that count E34's changes move with its pin.
- `edgeBlend` is the shape, beside `pointDistance` in `repository/fragments.ts`; a frontend that draws an area's pull (yggi/cell-studio#779's fragment map) reads `pointDistance` with the reach.
