# 142 · A piece's loudness is the loudness check's trim, in its file: postgain= is a choice

**Date:** 2026-12-19 · **Status:** accepted (the owner, 2026-12-19, on #1215: "go ahead with 3, postgain only once in tutorial, and in examples where it fits") · Issues: #1215, #359

*Read with [062](062-cells-renders-audio.md) (the renderer, its level scale and the card's scale).*

## Context

Every example's card wrote a `postgain=` that a loudness check had found (about −24 dB RMS, a peak under −1 dB) and someone wrote into the text by hand.
The numbers looked arbitrary (`postgain=5.62` over gains of `* .05`), they hid the one gain that is a choice (the master), and nothing kept them true: measured again over 30 s, 70 of the 106 examples were more than 0.5 dB off the convention, the quietest by 18 dB.
A music library solves the same problem without touching the music: a player measures each track and stores the gain that brings it to the library's loudness beside it (ReplayGain), and applies it at playback.
The gain is stored, not measured live, because a live piece can't be measured ahead of its own time.

## Decision

1. **The trim:** a piece file's frontmatter may give `trim:`, a linear gain above 0, the loudness check's for the piece. `pieceMeta(file).trim` reads it (1 where none). It is the file's, like its title: a text with no file has none.
2. **A host hands it on:** `CompileOptions.trim` (and the player's `load(code, at, { trim })`, the shell's `load` alike). The renderer multiplies the card's master by it (`postgain=` × the card's scale × the trim), after everything; no note, event, velocity or MIDI changes.
3. **The check writes it:** `npm run loudness -- --write` measures each example's first 30 s at its own level and writes the trim to the convention where the written one is more than 0.5 dB off (`tools/loudness.ts`); `tools/loudness.slow.test.ts` fails when one is.
4. **`postgain=` is a choice:** the card's master, 1 by default, written where the piece means it. In the examples that is the tutorial's first card (`tone`), where the master is taught; `examples.test.ts` names it (`POSTGAIN_CHOSEN`), and fails on another example that writes one or on a named one that doesn't.

## Why not

- **The check's gain in the text** (a `postgain=` the check writes, as before): the number then reads as the piece's choice, and an edit to the master is indistinguishable from a stale measurement.
- **Normalising live** (a gain that follows the loudness while it plays): it is a compressor, and changes how a piece sounds; a stored gain changes only how loud.
- **Measuring at load:** a render of 30 s costs about 2 s of CPU, too much for every edit, and the level would jump with each.

## Consequences

- A frontend that plays an example hands its trim on; one that doesn't hears it at its own level, as written.
- How loud a piece is in the library and how loud it is as written are two numbers: an edit to `postgain=` is heard at once, and the check sets the trim again when the piece is next measured.
- What the check measures (RMS, −24 dB) and what a level of 1 means are still conventions; #1215 keeps the options to state them (a reference level, LUFS), and re-running the check rewrites every trim.
