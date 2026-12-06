# 120 · Reading a harmony: figures over the chord in force, and gaps

**Date:** 2026-12-06 · **Status:** accepted (the owner, 2026-12-06, through cell-universe: "go ahead", on the forms proposed on #1066), `%&in` left for later (below), and since built as [decision 121](121-coming-round-on-strikes.md).

## Context

cell-universe's built-in arpeggiator and step sequencer retire once cells' replacements are at least feature-equivalent (the owner).
A line over a harmony reads the chord in force (#95, #1052), but its steps are written indices, so an order is fixed to a chord's size (`0 1 2 3 4 5` is two octaves of a triad, one and a half of a seventh), it goes on counting across a new chord, and it never rests where the harmony does.
Decision 119 has the import write a harmony, `&held`, every note sounding in the order struck.

## Decision

1. **Figures are a line's braid**: `up(n)`, `down(n)`, `updown(n)`, `played(n)` and `pick(n)`, one step read anew at each step of the line, over n laps (1 where left out, 1 to 8) of however many tones the chord in force has.
2. **A figure counts from where the chord in force was struck**, on the line's own clock, so a new chord starts it again; a chord struck again is a new one, and a rest that keeps a chord in force (#1052) goes on counting.
3. **`up` is low to high, whatever order the stack is written in**, a tie by where it is written; `down` high to low; `updown` there and back without repeating its ends (a triad's is 0 1 2 1); `played` as the stack is written, which for `&held` is the order struck; `pick` one of the n laps' tones drawn at each step from the line's `seed=`, the same every time.
4. **`gaps` on a reader**, a word as `hold`, `ramp` and `edge` are: it rests where the harmony it reads rests, where without it the chord before stays in force (#1052); a note held into a rest keeps its pitch.
5. **Both need `over=`**, and say so where it is missing.
6. **Worked out as the line plays** (`series.ts`, `pitchOf`): a figure's entry, and a gap's silence, are read at each note's onset from the tables as they stand, the one place a line's step becomes a pitch.

## Why

- **Figures by the chord's size** are what an arpeggiator's modes are: a written order can't know how many tones the next chord has.
- **Counting from where the chord was struck** is the engine's "a new chord starts the order again", without a clock that comes round on another cell's steps.
- **`played`** is the order a person played, which only a harmony written in that order keeps: decision 119's `&held` is.
- **At the onset**, since the chord in force and its rests are already read there; nothing in the compiled program or the laps changes.

## Why not the others

- **`step=16n%&in`, a lap that ends on another cell's steps** (proposed on #1066): every loop that walks a line's laps (notes, modulation, levels, a selector's windows) assumes a lap of fixed length, so it would change them all. Figures restart by themselves, and `played` covers the order struck, so the engines' behaviours need it no longer; a written order that restarts on a new chord is left as a form for later, still the error it was.
- **A figure as an operation on a written braid** (`up(0 1 2)`): its length would still be fixed to a chord's size.
