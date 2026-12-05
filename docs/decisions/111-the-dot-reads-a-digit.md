# 111 · The dot reads a digit: a position is a mixed-radix number, `&cell.level` one of its digits, counted from 0

**Date:** 2026-12-04 · **Status:** accepted (the owner on #1033, 2026-12-04: the capstone's six points; digits from 0; no reference implied; overload the dot; a song's tower by structural digits, named levels later) · Issues: #1033, #51, #1027, #1029, #1030 · Read with [040](040-pulse-beat-and-laps.md) (pulse, beat and laps), [063](063-the-score-and-the-band.md) (a value read by name, as a map names its slots), [068](068-the-core-grammar.md) (the core grammar), [072](072-even-is-the-foundation.md) (a meter is two applications of `even`)

## Context

The lap-ends work (#1027) found one function, `value(i)`, under every place the language answers what lies between two
values and what lies beyond a braid (`src/engine/lap.ts`, #1028). Read the other way, the same function turns a
position into digits: the lap, the child taken at each level, and a fraction. A position in a piece, in time or in pitch,
is a mixed-radix number: bar.beat.pulse, hour.minute.second, octave.degree and an alteration. The owner asked how
to use that to write where an event is, in several units and in other nested systems, and named the result a dot accessor
(`docs/notes/1033-tower.md`).

## Decision

1. **A tower is a nested braid of widths under a lap map,** and `digits` reads a position's digits through it, the
   inverse of `position` (`lap.ts`). A meter's levels, a clock's units, a scale's degrees and a form's braid are towers.
   This frames the multiscale epic (#51).
2. **`&cell.level` is a cell: the digit at that level of where `&cell` is now.** It holds until the digit changes;
   `.phase` is the fraction, ramped. Brackets read a braid down (an index to a value); the dot reads a position up (a
   time or a pitch to its digits).
3. **Digits count from 0,** as an index or an interval does: how many steps from the start. `&bar.beat` is 0 on the
   downbeat, as `&x[0]` is the first entry. A display may print 1-based; the language doesn't.
4. **No reference is implied.** A tap keeps its implied main meter (`step=beat`, 040), and is not an alias of
   `step=&bar.beat`; the accessor names its cell. A level's name is a label of its cell, never a reference, so renaming
   a cell carries its levels with it (alpha-invariance).
5. **The dot is overloaded, `:` is not moved.**
   - After a reference, a dot and a name read a digit (`&bar.beat`). Today that is an error, and a name can't be a number.
   - Where an attribute takes a position, a dotted literal is that position's digits, read through the attribute's
     clock (`anchor=37.2.2`), as `anchor=11.55` already is.
   - Everywhere else a dot is what it was: a decimal point, a dotted note (`4n.`), half of a range (`..`).
6. **A cell's own digits are structural:** `.lap` (times through its braid), `.step` (which entry), `.sub` (whole clock
   steps into the entry) and `.phase` (how far into it). A nested braid goes one `.step` deeper. A meter adds its levels'
   names (`.bar`, `.beat`, `.pulse`, 040). `%` reads one more digit off a number: `&song.sub%4` is the bar within a
   four-bar phrase.
7. **Named levels come later,** when a piece asks: `levels=(part phrase bar)` on a cell, as `map=adsr` names slots
   (063), labels on the structural digits that change nothing already written.

## Why

- **Why a mixed-radix number:** it is how musicians and machines already write positions (a DAW's bars, beats and ticks,
  SMPTE's timecode, a note's octave and letter), and the radix may depend on the digit above it (7/8 grouped 3+2+2, a
  major scale's tones and semitones), which a tree says and a list of radices doesn't.
- **Why 0-based:** a digit answers "how many steps do I have to go", the question the language asks of an index and an
  interval. Picks are 0-based already, so one counting runs through the language.
- **Why no alias for `step=beat`:** a reference that a reader can't see in the text is one that renaming can't follow.
- **Why the dot, not `:`:** `:` holds a hit's fields (`&hh:0:.4`, Strudel's `s("hh:0:.4")`, 398 uses in 56 files of the
  examples and fragments, and every frontend's pieces) and a slice's bounds. Moving the hit fields breaks those texts and
  Strudel's spelling, and `:` would still mean a slice, so it would not even be freed. The dot's new places, after a
  reference and in a position-typed attribute, are free today.
- **Why structural digits first:** they need nothing named, every cell has them, and they read every digit of a song's
  tower (`docs/notes/1033-tower.md`, "a song's own tower, three ways"). A chain of one cell per level (option B) needs
  uniform levels; named levels (option C) are A with labels, so they can follow without changing A.

## Consequences

- #51's steps carry the work: the accessor one form at a time (`&bar.beat` first), the pitch tower's digits, towers whose
  widths are cells, readers going up through `digits`, written positions, named levels, variation at a digit.
- A written position's last digit can't carry a decimal fraction (`11.55.30` is a second, not 30.5 of one): the next
  level's digit says it instead.
- The reference (`docs/language/reference.md`) gains each form as it is built, not before.
