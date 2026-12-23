# 127 · A set read as notes start moves numbers, found as the piece loads

**Date:** 2026-12-09 · **Status:** accepted (the owner, 2026-12-09, on #1081: "go ahead with 1081"), built · Issues: #1081, #1074, #1079

*Read with [122](122-controls-and-takes.md) (a played `free()` is a cell the host holds; its two horizons), [078](078-every-number-may-be-free.md) (every number may be a `free()`) and [081](081-swing-moved-at-the-bar-line.md) §3 (keepBar).*

## Context

Decision 122 moved the continuous horizon live: a filter or a send, in the renderer, from the next block. It named the other horizon, the numbers realize reads as a note starts, and left it to the player (#1079). Those numbers are almost every played `free()` in the examples: a tempo or a rate (in 67 of the 68 examples that have one), a swing's share, a gain in a mix, a gate's `level=`, a depth, a style's axis. Until now a set on one of them was a load of the text with the value written. That costs a compile (2.7 ms at the median, 20 ms for radio), and a compile isn't what a knob turned at audio rate should cost (#1081: 0 compiles for 1000 sets).

A value read as notes start lands in the compiled piece at many places: a clock's rate, the meter cell's frequency, a delay written as a note value under that clock, the share in a swing's table. Which places, and how each depends on the value, is the compiler's own knowledge. Writing it out by hand for each kind of place would make a second compiler, and it would drift from the first.

## Decision

1. **Found as the piece loads, by the compiler.** A load compiles the text once more at each of two other values of each played `free()` that the renderer doesn't move live (`movesOf`, `engine/moves.ts`), each value as its slider writes it. The three compiled pieces are walked side by side, with the parts that only say where things are written left out. Each number that differs is fitted on a line in the value (`a + b·v`: a share, a gain, a rate in bpm) or in its inverse (`a + b/v`: a length in seconds, a delay in note values). The fit holds to 1e-5 relative, as the compiler writes a delay rounded to 6 decimals.
2. **Or a load moves it.** A control whose value moves the piece's shape is *built*, and it says why: a kind, a size, a key or a string changes, or a number moves neither way. Two in the examples are built: a bend's depth in `advanced-meter` and `twelve` (its positions move on a curve). A swing written at 1/2 is kept as a swing that moves nothing, so `metronome`'s is patched as any other (#1103). Two controls that move one number can't both be patched, so the later of them is built too. A set on a built control returns false, and the host loads the text, as before.
3. **A set moves those numbers and swaps the piece in as a load is.** The compiled piece with its numbers moved (`patch`, copy-on-write along each path) is laid again (`plan`). It is swapped in at the first window at or after the set's second, its beat kept (keepBeat), or at the bar line where a swing's share or a depth moved (keepBar, decision 081 §3). It is heard on the first note that starts there: at most a window, 2048 frames, after `at`. (Amended by [130](130-a-tempo-moved-by-cells.md): a tempo moved is heard from the next 64n of the bar after that window.) There is no compile, and its renderer is built ahead beside the one playing: only the voices whose sound the set moves are built, and a reverb or an echo the takeover keeps is not made again (`createRenderer`'s `besides`). In the examples the median set takes 0.6 ms, and the slowest, radio's, 26 ms (its plan).
4. **A value held goes on.** Through a load, it goes on where its `free()`, at the same address (`controlsOf`), is written as it was, as a live set and a knob do (#1088). A set made before a piece still waiting is re-placed after it, and the later set holds. `held()` gives note-start values with the live ones, so Keep writes them both (`withHeld`).
5. **The cost is at the load, and it is counted.** Two compiles a control, three where a value it tries is the one written. `stats().compiles` counts them, and a set counts none.

## Why

- **The compiler says what moves.** Perturbing it finds every place a value lands, including places no one listed, and a change to the compiler moves this with it. The check that the numbers are on a line refuses anything the patch would get wrong, rather than guessing.
- **Affine, or affine in the inverse, covers the examples.** 80 of the 82 note-start controls are one or the other, and each patch is checked against the text compiled at three values (S1, `moves.test.ts`). What isn't is said, and loaded.
- **A swap at a window is the load's own path.** keepBeat and keepBar already decide where a tempo or a swing moves without a jump. A set that is a cheap load inherits them, and with them chunk invariance and the takeover's rule (what sounds the same goes on).

## Why not the others

- **A table of note-start places, each moved in realize by hand:** a second description of what the compiler does, for a dozen kinds of place (clocks, meters, swings, gates, envelopes' slots, style axes, a delay under a clock). It drifts, and every new place is a bug until someone lists it.
- **A compile at the set, in the worker:** 2.7 ms at the median and 20 ms at the worst (radio), a frame's budget at a knob's rate, and #1081 bounds it at 0.
- **A tempo moved in the time map alone:** it covers the tempo, but not a gain, a share or an axis, and not a delay written in note values under the tempo.

## Consequences

- No event or audio snapshot moves: a piece played with no set plays as before, and a set plays what a load of the text with the value written plays (S1 over every example with a played `free()`, three values each; to the bit against a load in `player.test.ts`).
- A load costs more: for two note-start controls, five compiles instead of one, about 15 ms at the median. That is at load time, never while playing.
- `Player.starts` lists the note-start controls a set moves, the twin of `live`. `createRenderer` takes `besides`, and a takeover now claims each voice and instrument by its own name before it claims a renamed one, so a voice that changed never takes the place of an unchanged one alike to it.
- Also fixed on the way: a renderer built ahead now builds the FM modulators of the voices it hears. `tines` had built one while playing after a load.
- L27 over a performance with note-start sets holds piecewise: each set is a load of the text with its value written. The check against #1078's take written, a note-start `free()` written as a range times a hold line, waits for both to be on `main`. Built: a tempo's and a swing's by decision 130 (#1102); a gain in a mix and a style's axis since #1145's pull request, the gain as a line of levels by reference (`[&x * &take]`, `map=amp`), each move held from the first note it moves, because a line read in a mix is read as the notes sound and one that stepped inside a note would cut it in two. *Amended (the owner, 2026-12-12, #1145, option A):* the three controls a set took that had no form in the text have one now, so every played note-start `free()` but a bend's depth (whose set is a load) has a take: a gate's `accents=` and `licence=` are a range moved by cells, read at each note's start by its performer (`widthsOf(result)(output, at)`), and a line's own rate and a body's tuning are decision 130's, as amended there. A `free()` is played only where a cell may move its number, as decision 122 defines it, and now that holds for every place the player sets.
