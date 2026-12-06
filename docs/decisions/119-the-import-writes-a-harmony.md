# 119 · The import writes a harmony: every note sounding, a stack at each change, in the order struck

**Date:** 2026-12-06 · **Status:** proposed, built (#1066's rung 1; the owner's rule through cell-universe, 2026-12-06: "built in engines can retire if cells replacements are (at least) feature-equivalent").

## Context

cell-universe runs an arpeggiator or a step sequencer written in cells over a score of its library: the score imported by `cellsFromMidi`, a line reading it with `over=` (cell-universe decision 059).
The import writes the notes as lines: a chord where notes start and end together, a line beside for one that overlaps (#980's round trip).
So a strummed chord is a line a note, a bass under chords a line of its own, and `over=` reads one line: it hears a single note where the engine it would replace hears the chord.
The engine also plays the held notes in the order struck and at their velocity, which the lines don't keep.

## Decision

1. **`cellsFromMidi(smf, title, { harmony: true })` writes one more line, `&held`**: every note sounding, a stack at each change, beside the lines it writes as before.
   It plays nothing; a line reads it with `over=&held`, the stack in force (#95, #1052).
2. **A stack starts where a note starts, or where one ends and others sound on**; an end that leaves the same notes, none struck, holds the stack on.
   Every line and channel is in it; drums are not.
3. **A stack's notes are in the order struck**, ties low to high, as semitones from C4; a stack is read as written (`[7,0,4]` plays G C E), so `0 1 2` over it is the order played.
   A single note is a stack too (`[-12]`), so the line reads in force throughout.
4. **`levels: true` writes `&heldLevel map=amp`**: each stack's loudest velocity on the square law MIDI out reads a gain by, `(v/127)²`, rounded to two digits.
   A stack's notes share it: the engine keeps each note's own, so this is the nearest a level line comes, said here.
5. **At most 16 notes a stack** (`MAX_HELD`); past it, the lowest 16, and the comment above the line says how many stacks were cut.

## Why

- **A line beside the others** moves nothing: the lines, the round trip, the folder's ratchets and every event snapshot are as they were.
- **Opt-in**, since a piece played as it is needs no harmony, and a line that plays nothing is one more to read.
- **The order struck as written**, since a stack already keeps its order, and "up", low to high whatever the order, is a reading's (#1066's rung 2), not the import's.

## Why not the others

- **An `over=` of several lines** (`over=[&keys, &keys2]`): a language change for what the import already knows, and every reader would pay for the union at each step.
- **Writing the existing lines as stacks of what is held**: it moves the round trip and every import a frontend has kept.
