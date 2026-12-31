# 154 · A time is a time

**Date:** 2026-12-31 · **Status:** accepted for building (the owner, 2026-12-31: "A time is a time, all steps"), built · Issue: #1312

*Extends [040](040-pulse-beat-and-laps.md) (taps) to every place that asks for a time; amends [130](130-a-tempo-moved-by-cells.md) (a delay in note values held at the start); completes [151](151-a-value-is-a-value.md) for a cell with no values.*

## Context

A piece says how often (`step=`, `loop=`) or how long (a delay, a slide, an envelope's slots, a compressor's times, a ring, a tape and its heads) in several words: a tap (`8n`), a cell's step or its lap (`&bar*2`, `cycle(&bar)`), a rate (`120bpm`), seconds.
Each place took some of them.
Of one length written 16 ways in 13 places, 208 cases, 75 played as the plain number did at v0.42.0's `main` (8cbfb75d); 95 were errors and 38 played something else.
Where cells moved the tempo, a delay of `8n` stayed the eighth of the first bar.

## Decision

1. **Every number that is a time takes every way to write one.** Where a rate is asked, it is that often; where a length is asked, it is one turn of it. Law L35.
2. **A lap takes a tap:** `loop=1m` is the whole braid in a bar, its steps where `step=1m*k` puts them, swung alike.
3. **A length follows its tempo.** Where cells move the tempo, a length given as a tap or a clock is read at the tempo in force: at a note's start where the note reads it so (an envelope, a slide), as it sounds elsewhere (an echo gliding there, as a tape's head does). A run of slides is placed whole at the tempo its first note starts in, as #1118 has it.
4. **A lap's rate moves,** `loop=1..2 * &k`, read at each of the line's steps as `step=` is.
5. **A cell alone.** For `delaytime=`, `length=` and `at=` it is its clock, as before. For every other length it is its values (151); one that has none, a rate alone (`decay=&tempo`) or a meter, is its time.
6. **Errors that say what to write:** seconds where a rate is asked (`step=.5s`: `step=2`), a unit that is no length (`glide=500ms`: `glide=0.5`), a cell that keeps no time. A line's `step=` on the meter's own steps stays one (040), and in an envelope's four in order a cell alone is spliced, so a time there is a tap, a rate or a scaled clock, or is named (`decay=&tempo`).

## Why

- **One reader for all of them** (`parser/cell.ts` `readLength`, `compiler/clocks.ts`), where each parameter had its own, is less to learn and to keep.
- **No new word.** Every form was in the language; it reads in more places.
- **Nothing that played changes,** but for a length in note values under a tempo that cells move, which was the wrong length.

## Left out

- A tape's `length=` and its heads' `at=` stay as long as they are at the start, and say so in a warning: a tape can't be cut while it turns.
- `loop=1m` and `loop=cycle(&bar)` say the same of a straight bar. The library keeps `loop=cycle(&bar)`, the owner's on #27's F2, which any cell takes; whether Normalise writes one as the other is asked there.
- A take of a tempo is still refused where a delay or a compressor's time is in note values (#1120). The text now follows the tempo, but not at the moment a set does: a set changes the echo at once and lets the old one ring out, a text lets it glide. Slides and envelopes in note values are written, since a note reads them as it starts.
- A swing moves steps, not lengths: `8n` is an even eighth.
