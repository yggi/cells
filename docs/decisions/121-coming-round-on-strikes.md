# 121 · Coming round on strikes: `%&c`

**Date:** 2026-12-06 · **Status:** accepted (the owner, 2026-12-06, through cell-universe: "go ahead with %&in too. it fits into the pattern that every literal number can also be a &ref"), after decision 120 left it for later.

## Context

Decision 120's figures start again on a new chord, but a written order (`0 2 1 2`) still runs on across it, as decision 113's `%n` brings a line round only after a fixed count.
Wherever a number is read from a cell as the piece is built, a cell of one number stands for it (decision 105); a stepped cell there was "not yet a form".
cell-universe's step sequencer restarts its pattern on each chord, and retires once cells does the same (decision 120's context).

## Decision

1. **`%&c` with a stepped line &c comes round wherever &c strikes**: `&arp over=&chords step=16n%&chords 0 2 1 2`. A lap lasts as long as the step that strikes it; `%n` is the case where every lap is n long. A cell of one number is still its count (decision 105).
2. **At each strike the braid begins again**, is cut at the next strike (a note that crosses it cut there), and repeats up to it where it is shorter, as `%nm` cuts and repeats at a bar line (#116).
3. **A strike is a step where &c writes a note**, one however many tones it stacks, so a chord struck again is a new one. A rest strikes nothing, and the line goes on over it.
4. **The lap is &c's lap**, counted in the line's steps. Before &c's first strike, the line plays what its last strike started, wrapped round the lap's end, as a latched chord stays in force (#1052).
5. **The two lines are on one clock, or tap one meter** (`step=2n` and `step=16n`), so a strike falls on a count of the line's steps. Otherwise, and for `%&c` on the line itself, on a line that comes round on another's strikes, on a table read through (`over=&key%&c`) or after `loop=`, it is an error that says why.
6. **Laid where a lap is laid** (`realize.ts`, `strikeRound` beside `comeRound`), so a line's notes, its modulation and its levels all read the same events; the parser reads `%&c` after compile finds &c stepped (`compiler/built.ts`), as it fills a one-number cell.

## Why

- **Every literal number can also be a cell** (the owner): `%` already read a one-number cell, so a stepped cell is what the place was missing, and it reads as a lap per step.
- **At the strikes, not on a turn of a table**: what restarts a pattern is a chord being played, the same thing decision 120's figures count from.
- **Laid once, where a lap is**: decision 120 left this out because every lap loop assumed a fixed lap. Laying the events of &c's whole lap, cut at each strike, gives those loops a fixed lap again, &c's own, so none of them changes.

## Why not the others

- **Reading a stepped cell's values as counts** (`&lens 4 4 8`, a lap of 4, then 4, then 8): its steps already say how long each lap is (`&lens step=4n@4 …`), so their lengths are the counts.
- **Two clocks that keep different times** (two meters, `cycle(…)`): a strike would fall between the line's steps; an error until a piece needs it.
