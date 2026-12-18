# 134 · A tap read against its piece's meter is core: a fragment's `step=16n` stays a tap

**Date:** 2026-12-18 · **Status:** accepted (the owner on the project thread, 2026-12-18: "Rule them core"), built · Issues: #1173, yggi/microcell#61

*Amends [069](069-compile-writes-the-core.md) (the taps row of the core) and reads with [077](077-the-core-is-sound-up-to-an-interface.md) §2 (a fragment cored up to its signature) and [040](040-pulse-beat-and-laps.md) (pulse, beat, laps).*

## Context

The core is to be the fixed input of a bytecode a microcontroller runs (yggi/microcell#61), so `toCore` finishes first: no row of `Core.left` still written (#1173). Its taps family writes a tap of a note value as the meter's pulse with its chain: `16n` in 4/4 is `pulse*4`, in 7/8 `pulse*2`. The chain is a function of the meter.

A fragment mostly has no meter of its own: `synth_pop_drums` writes `step=16n` and plays in whatever meter its piece has. Cored up to its signature it keeps the tap as written (`coreFragment` skips the family), and 158 of the library's 278 fragments were reported for it. No rewrite can help: the pulse a `16n` is depends on a meter only the piece gives.

## Decision

1. **A tap of a note value whose meter isn't the text's own is core**: `16n`, `8t`, `4n.`, `1m`, with a chain or `%nm` after it, read against the meter of the piece the text plays in. The bytecode encodes it as a form (a note value against the meter in force), as it does `pulse`.
2. **Where the text writes its meter, the tap is still sugar**: a `meter(…)` or a meter scan in the text, and `toCore` writes the tap on its pulse (069's row, unchanged). So a piece's core is the same as before; only a text with no meter of its own, a fragment's, keeps its taps.
3. `Core.left` reports the taps row only for a text that writes a meter of its own (`stillWritten`'s test).

## Consequences

- The fragments' taps leave #1173's table (158 of 278); a fragment's core is still its text up to its signature.
- A native interpreter needs the note values as a form beside `pulse` (yggi/cells#1174's spec): one table of note lengths, read through the meter in force.
- A piece the bytecode carries is wholly cored first, so its taps are on the pulse; a fragment sent alone would carry its note values.
