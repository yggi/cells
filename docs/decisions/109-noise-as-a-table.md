# 109 · A noise is a table: `white(n)`, `pink(n)`, `brown(n, step)`, drawn from the cell's seed, the walk bridged

**Date:** 2026-12-02 · **Status:** accepted (the owner on #929, 2026-12-02: the family together; the seed the cell's; a bridge at the seam; a step uniform in ±step; and, after #970, points 5 to 7) · Issues: #929, #576, #571, #51 · Read with [031](031-chance-keyed-on-time.md) (chance keyed on time), [067](067-a-module-after-its-voices.md) §5 (a wave is written in the range it is read in), [068](068-the-core-grammar.md) (the core grammar), [098](098-a-seed-the-cell-writes.md) and [106](106-one-identity-the-cells.md) (a seed the cell writes; one identity)

## Context

The radio measured on #921: a sum of sample-and-holds is a bounded jitter around a home, while Jambot's radio walk is a random walk with memory. cells had random draws (a seeded stream, chance keyed on time) and running totals (`scan`), and no way to write a walk.
At audio rate it had the three noises as voices, `s=white`, `s=pink`, `s=brown` (`noise.ts`), and nothing at control rate.
The owner (2026-11-24, on #929): "walk() will be a worthwhile addition to the language … it could be used for other things too. Consider it under multiscale and minimal core."

## Decision

1. **Three generators, one family:** `white(n)`, `pink(n)` and `brown(n, step)` write n values of a noise, the control-rate twins of `s=white|pink|brown`.
   - white: each value its own uniform draw.
   - pink: the mean of ⌈log2 n⌉ rows, row j a draw held for 2^j values (Voss and McCartney), so each octave of rates carries alike; its values gather near the middle as the rows average.
   - brown: a walk from the middle of its range, each step uniform in ±step, folded back at its ends; or from a start written after the range, `brown(n, step, lo..hi, start)`, in the range's units *(amended on #929, the owner 2026-12-02: "let brown take a starting value"; a station then starts at its preset and folds at the axis's ends, as Jambot's walk does)*.
2. **Generator sugar, not a primitive** (068 §1): the braid is its n values, as `sin(n)`'s is, so S1 holds by construction and the core keeps it as written; the structure measure counts it as one leaf. Chance stays a source; what plays is a table.
3. **The seed is the cell's `seed=`** (098), 0 where it writes none. The draws are the seed's and the colour's (`white|3`), so a white and a brown on one seed don't draw alike; two cells that write the same noise and the same seed are the same table, as two `sin(12)` are.
4. **The walk is bridged:** the line from its start to where its n-th step would land is taken out before the fold, so the lap's end meets its start and a looping walk doesn't jump. Its last value is within a step and the lap's drift over n of its first (at most two steps; over 200 seeds at n = 586, 1.03 at worst).
5. **Written in the range it is read in** (067 §5): from −1 to 1, or laid within a range after the arguments, `brown(4096, .06, 0..1)`; each value to six places.
6. **A step is a share of the range,** more than 0 and at most 1, so a walk is as rough in any range it is laid in.
7. **n is whole, 2 to 50,000**, the most a cell holds (`MAX_EVENTS`); n may be a slider (078), as a wave's is; the step a number for now. *(Amended on #929: it said 65,536, past what a cell holds, so a table that long parsed and then failed to compile.)*

## Why

- **Why a family, not `walk` alone:** the owner's ruling. One vocabulary at audio and control rate, and white and pink are what a sum of sample-and-holds and the six-octave radio of #921 already were.
- **Why a table:** a walk is a pure function of its step index and its seed, so it needs no state a host carries, and every reader of a cell reads it (a factor, an axis, a level, a sum of values, 079).
- **Why a bridge:** a jump at every lap is heard in a filter and seen on an axis; a longer lap only makes it rarer.
- **Why not an accumulating series** (a walk with no lap, read by a memoized prefix): a new core kind in `series.ts` and every tool (#929's option 4), for what a long lap says.
- **Why not chance-drawn steps in `scan` first** (#929's option 2): more general and more to teach; it can come later, with `brown` as its sugar.

## Consequences

- `white`, `pink` and `brown` are generators (`GENERATORS`), a braid kind `noise` beside `wave`, one reference entry and one form on tier 6 ("Sound and tuning"), taught by the example `noises`.
- `seeded.ts` holds the seeded generator the noise voices and the noise tables share.
- No example moves.
- Left for #929's follow-ups: the station written with `brown` and measured against Jambot's walk by `npm run radio`; an index by step in `series.ts`, so a table of 4,096 values is read in 0.1 ms; a step that may be a cell or a slider *(done on #929: n and the step may each be a cell that is one number, filled as the piece is built, 101; the step a slider, `free(.06, .01..0.3)`, its place `noiseStep`)*.
