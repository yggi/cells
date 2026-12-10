# 126 · A take written: a control's moves kept as a held line on the piece's grid

**Date:** 2026-12-09 · **Status:** accepted (the owner, 2026-12-09: "go ahead as suggested", the package of #1078, #1092 and #1096), built · Issues: #1078, #1074, yggi/cell-universe#160 (its #159)

*Read with [122](122-controls-and-takes.md) (a played `free()` is a cell the host holds; law L27, a performance is its take written), [123](123-the-instrument-interface.md) (a knob turned live) and [018](018-free-braid.md) (a braid left free, its take).*

## Context

A host moves a control while a piece plays: a played `free()` (decision 122) or a knob (decision 123). Keep writes the value it holds last (`withHeld`, `withKnobs`). The sweep itself, the moves in time, was lost on Keep. A take recorded live (cell-universe's decision 116) keeps them only in that visit's memory. Law L27 already names the form a take has in the text: the control's range moved by a held line of the moves (`lpf=200..5000 * &take`, `&take hold step=… …`). What was missing is the grid, the writer, and the bounds.

## Decision

1. **A take is a hold line.** A control's moves are written as a cell of `hold`, one value a grid step: each step holds the move in force at its start (the value written before the first move).
   - A played `free()` becomes its range moved by the line, the values the moves' shares of the range: `lpf=free(800, 200..5000)` → `lpf=200..5000 * &vLpfTake` with `&vLpfTake hold step=64n 0.125@3 0.458333@14 …`.
   - A knob is given the line by reference, the values the knob's own numbers: `from synth(cutoff=.42)` → `from synth(cutoff=&bassCutoffTake)`. From then on it is the piece's own cell (decision 123 item 3), and the copy has no knob there.
   - A hold, not a ramp, as decision 122 chose for a set: a move held is exactly a step held, so L27 holds to the bit for moves on the grid.
2. **The grid is the piece's: `step=64n`, 64 steps to a whole note** (`TAKE_GRID`), so 64 to a bar of 4/4 and 48 to one of 3/4. A swing, a tempo moved or a motor place its steps as they place any `64n`; the writer reads where each one falls from a probe line on it. A piece with no meter takes `step=32`, 32 a second (`TAKE_GRID_RATE`, 64 to a bar of 4/4 at 120 bpm).
3. **Equal neighbours are merged** (`.42@12`): a take of a few moves is a short line, a sweep a long one.
4. **Its length** runs to the later of the performance's end (`seconds`) and the piece's end (where it ends), rounded up to whole notes, the last value held there. A loop comes round with it, as any line does.
5. **`withTake(source, result, takes, options)`** writes it (`@yggi/cells/edit`): the moves by `free()` place and by knob cell, each `{ at, value }` in the control's own units. The line goes under the line it serves. It returns the text, each line's grid and values, and what it couldn't write. Revert is the text before it, as with any Keep.
6. **Only a control a renderer moves live is written**: a filter's or a send's (decision 122's first horizon, 123's knobs). A `free()` read as a note starts (a tempo, a swing, a gain: #1081) says so and is left as it was. Its take is #1081's to write once those move without compiling. (Amended by [130](130-a-tempo-moved-by-cells.md): a meter's tempo and its swing's share are written too.)

## Measured

- Moves on the grid, written, are the performance within −100 dB: a `free()` at 120 bpm, and again at 96 bpm under `swing=8n:.67`; a knob by reference (`take.test.ts`).
- A 4-bar sweep made at 30 Hz (up the range over two bars, down over two, at 120 bpm): 64 values a bar; against the moves as they were held, every millisecond, at most 0.83 % of the range (the bound was 1 %). The error is at most what the control moves over one grid step, so a sweep twice as steep would be about 1.7 %.

## Consequences

- cell-universe's take (its decision 116) can keep its moves in the performance's text (its #159).
- A take is long: 240 values for that sweep. Shortening one that repeats over laps is left to Shorten; nothing here does it.
- `withFromArgs` (a `from` line with arguments replaced or added) is shared by `withKnobs` and `withTake`.
