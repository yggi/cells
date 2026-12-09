# 122 · Controls and takes: a played `free()` is a cell the host holds

**Date:** 2026-12-08 · **Status:** accepted (the owner, 2026-12-08, on #1074: "changing values live without recompiling is the essence here, the crux"; on the model proposed there, "accepted. also the proposed law"), built in part (the continuous horizon) · Issues: #1075, #1074, #1077, #1078

*Read with [078](078-every-number-may-be-free.md) (every number may be a `free()`; a cell moves only a number read while the piece plays), [018](018-free-braid.md) (a braid left free, its take) and [066](066-a-wave-and-an-envelope-move.md) (what is read at a note's start).*

## Context

A `free()` is a literal in the text: a slider rewrites it, and the piece compiles again (decision 078 §1). Decision 078 §2 already splits the places a number is written into two: a number read while the piece plays, where a cell may move it (`moves` in `NUMBER_PLACES`), and a number read as the piece is built, which shapes the program. Both kinds of `free()` recompile when moved. The renderer (decision 062) builds a voice with its fixed parameters baked in, so a filter swept from a slider is a compile per value, and a new renderer cuts what rings.

cell-universe plays performances whose knobs move while the piece plays (yggi/cell-universe#160), and every frontend has its own way of moving one (#1074's survey). The text has to stay the single source of truth while they move.

## Decision

1. **A played `free()` is a cell the host holds.** A `free()` at a place whose cell moves the number (`moves`, decision 078 §2) is *played*: it compiles to a **control**, an anonymous one-value cell whose value the host sets, `set(free, value, at)`, with no compile. Its `FreeSpec` says so (`played: true`). A `free()` at any other place is *built*: moving it compiles the piece again and swaps it at `keepBeat` or `keepBar`, as now. No new spelling and no new table: the split is decision 078's.
2. **A set is a hold line's step.** It holds its value (in the `free()`'s own units, kept within its range) from `at` on, until the next set in time. Sets are ordered by their time, not by when they arrive, so a render in chunks is the render whole, and one at a time already rendered is taken from the render's position.
3. **Two horizons.**
   - **Continuous:** what the renderer reads over a note (a filter's cutoff and Q, a send). A set reaches the voice's or the instrument's automation and is heard from the next 32-frame block after `at`, notes that ring included.
   - **At a note's start:** what realize reads when it lays a note (the tempo and the rates, a swing's share, a gain in a mix, a gate's `level=`, an envelope's slot, a style's axis, a tonic; decision 066's rule). A set holds for notes starting after `at`. The player lays events a chunk at a time, just before rendering them (#1079), so this horizon is late by at most a chunk.
4. **Law L27: a performance is its take written.** A text played with a list of sets sounds, under S1, as the text with each control's take written: the `free()` replaced by its range moved by a held line of the sets' shares, `lpf=200..5000 * &take` with `&take hold step=… …`. Decision 078 §2 already accepts this form. It is the number twin of decision 018's take of a braid, and #1078 writes it.
5. **Keep writes the value; a take writes the line.** The value a control holds last (`held()`) is written into the `free()` by `withHeld`, as a slider's is. Keeping the sweep itself is #1078's take, item 4's line, written by `withTake` (decision 126). Until kept, what plays is not what's written, as with every held value.
6. **An instrument's knobs are controls with no `free()` written** (the owner, 2026-12-08: "let's try them live, without explicit free(). we can fall back to it if we run into problems"): decision 123, #1076.

## Built here

- `FreeSpec.played`, from the place's `moves` (`LineScanner.free`).
- The continuous horizon on `createRenderer`:
  - `live`: the played `free()`s it moves now, by their place among the code's `free()`s, as `Held` counts them;
  - `set(free, value, at)`: false, with nothing set, where the `free()` isn't live;
  - `held()`.
- Live today: a voice's or an instrument's filters (`lpf=` `lpq=` `hpf=` `hpq=` `bpf=` `bpq=`) and sends (`delay=` `room=`), each written as a number the cell plays itself.

  A played `free()` not live is moved by compiling again, as before. That includes a parameter baked when the voice is built (`crush=`, `postgain=`, an FM index) and everything at a note's start.
- L27, checked over texts written for it (`src/engine/controls.test.ts`): a set at each note, and sets inside a note that rings.

## Why

- **The split exists already.** Decision 078 drew the line between the playing's numbers and the piece's shape. A control is what "the playing's" means once the playing is live.
- **A cell, not a new kind of thing.** "Everything is a cell": the host holding one value of an anonymous cell is the smallest change to the model, and its take is that cell written out. The law and #1078 come from that, with nothing new to teach.
- **A hold, not a glide.** A set holds as a hold line's step, so L27 holds exactly. A frontend that wants a knob to glide sends a set per block, which is a take with more steps.
- **Ordered by time.** A scripted performance is then a value, the same however it is chunked or delivered, which is decision 062's chunk invariance extended to sets.

## Why not the others

- **Texts with the values swapped in at the sets' times** (#1075's first statement of the law): a swap compiles a new piece, which isn't defined for a note that rings across the set. The take written is one text, and the law compares two renders of it.
- **Every played `free()` live in the renderer now:** the examples' played `free()`s are a tempo or a rate (in 67 of the 68 examples that have one), swings, gains, depths and style axes, which realize reads at a note's start. Moving them without compiling needs the player's chunked realize (#1079), so this decision builds the continuous horizon first and names the other.
- **A glide built into a set:** L27 would then need a ramp per set in the take, and a host that sends a set per block gets the same sound.

## Consequences

- No event or audio snapshot moves. A text with no played `free()` renders as before, and `FreeSpec` gains an optional field.
- A frontend moves a live control by `set` and keeps it by `withHeld(…, renderer.held())`. It moves the rest as it does now.
- The note-start horizon, and L27 over every example with a played `free()`, are the next rung, #1081, with the player (#1079): built by [decision 127](127-a-set-read-as-notes-start.md), a set moving the numbers a compile at two more values finds. `controlsOf` and stable addresses are #1077; the take written is #1078.
