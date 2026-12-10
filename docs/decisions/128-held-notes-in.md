# 128 · Held notes in: the keys held now written as `&held`, loaded at the next window

**Date:** 2026-12-09 · **Status:** accepted, built (#1053, part of #1074; named on the issue).

## Context

cell-universe plays an arpeggiator over the keys a player holds, live (#1053): the engine it would retire takes note-ons and note-offs and plays the notes held.
Cells has the reading already: decision 119 writes every note sounding as `&held`, a stack at each change in the order struck, and decision 120's figures read the stack in force (`over=&held step=16n up(1)`).
What it lacks is the way in: notes held now, not notes in a file.
The player (#1079) swaps a text in at the next window, its beat kept, and decision 127 made a set's text cheap to lay again.

## Decision

1. **The keys held now are a line of the text, `&held`**, decision 119's: a stack in the order struck, as semitones from C4 (MIDI key − 60), or `~` where none is held.
   `heldLine(keys)` writes it; a key struck again while held counts where it was first struck; past 16 (`MAX_HELD`, 119's), the lowest.
2. **`withHeldNotes(source, keys)` (`@yggi/cells/edit`) writes it into a text**: the line that starts `&held` replaced, an imported one included, or one added at the end. Every other line is as it was, so a load of it moves nothing else (L1).
   With the keys' velocities (`withHeldNotes(source, keys, velocities)`, #1116) it writes `&heldLevel map=amp` beside it, 119's line too: the loudest velocity squared, to two digits, 0 where none is held (`heldLevelLine`). A line multiplied by it plays at the level the keys were struck at.
3. **The host loads it at each key struck or let go**: the player swaps it in at the first window at or after the load (2048 frames, 43 ms at 48 kHz), its beat kept, so the line reading it follows the hands within a window.
4. **The library's arpeggiator is a guide over it, `held_arp`**: `&guide from &held`, `&guide over=&held gaps step=16n up(1)`: the keys held up, low to high, a sixteenth each, resting where none is held (`gaps`). A frontend plays it as any guide (decision 112): `withGuides(score, [{ name: 'arp', id: 'held_arp', over: 'held' }])`, on a MIDI card of its own, its voice at C4 placing a held 0 at 60, the key struck.

## Why

- **A line, not an input**: the text stays the one source of truth. What plays is what is written; Keep writes what was held, and a test reads the same text the player plays.
- **Decision 119's line** so a live hold and an imported one are read by the same figures, and a piece written over a MIDI file plays from the keyboard unchanged.
- **A load, not a new path into the player**: decision 127 already lays a changed text and swaps it at the next window; a key is a text change like any other, at the latency a set has.
- **A guide**: a frontend already plays guides beside the score on its own cards, and an arpeggiator over the hands is one more line beside it, never sent.

## Why not the others

- **Note-ons and note-offs into the renderer, played as they come** (note for note, with no window): the form #1074's rung 4 names, for a played part; an arpeggiator steps on the grid, so a window's latency is under its step and the text form serves it.
- **A `held` input the compiler reads** (an argument to `compileSource`): a second source of truth, which the text would not show and Keep could not write.
- **The figure restarting at the key struck**: decision 120's figures restart where the stack changes in the text, and a live stack starts with the piece; writing the press's time into the line (a step, a rest before it) is a follow-up, so a chord struck mid-count starts where the count stands.
