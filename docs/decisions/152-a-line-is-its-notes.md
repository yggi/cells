# 152 · A line is its notes: whatever reads a line reads what it plays

**Date:** 2026-12-30 · **Status:** accepted for building (the owner, 2026-12-30: "A line is its notes, steps 1 to 3"), built · Issue: #1308 (takes in #1301 and #1298)

*Follows [149](149-a-mix-is-a-place.md) and [151](151-a-value-is-a-value.md); extends the chord in force ([120](120-reading-a-harmony.md), #95) and the words of [143](143-processors-as-templates-of-lanes.md).*

## Context

A line was read in two ways.
Played, it was its events: names spliced in, turned, voiced, led.
Read, by `over=`, `on=`, a figure or a processor's main argument, it was the numbers written in its braid.
One harmony of four chords, written 10 ways and given to 15 readers, is 150 cases: 66 played right, 22 played other notes with a warning, 31 did so silently and 31 were errors.
`&c from harmonizer &r` over single roots stayed on the key's first chord, `from` chained no two processors of a harmony, and a chord placed by `lead` lost its voicing as soon as a finer line struck it.

## Decision

1. **A line of chords is what it plays, whoever reads it.** Where every step is a stack, a rest, or a name or call that is such a line (`&I &IV`, `invert(&b, 1)`), `over=` reads the chord in force as it sounds.
   Its first note is the first one written, whatever octave `lead` put it at, and past its last it climbs a lap.
2. **`on=` hears the line at that moment**: a melody's one note, a chord as voiced. A cell with no steps of its own is all its numbers, held.
3. **A line's words go with it**: `lead`, `each` and `tie` hold where the line is spliced, and `lead` and `each` where a finer line strikes its chords. `tie` doesn't there: the finer line is what strikes. A line's own word wins over one it splices.
4. **A turn goes with it** in `play=&c[>>1]` and as a processor's main argument (`from arpeggiator &c[>>1]`). `on=&c[>>1]` is an error that says to turn it on a line of its own.
5. **What stays a table:** single numbers (a scale, `[0] [5]` written `0 5`), and stacks mixed with single numbers. `over=` a melody still reads its numbers as entries, since a scale that turns is written the same way.
6. **A named number is a gain in a product** (decision 088 stands): a whole number past 2 either way now warns, and says to add it, `(&line + &k)`.

Law L34 holds it over the 150 cases: each plays as the chords written out in one line do, or is an error that says what to write.

## Why

- **One reader for four.** `chordline.ts` answers which chord a line holds at a moment; `over=`, `on=`, figures and held chords ask it, each through the event and pitch reading that plays the line.
- **Plain stacks keep their short reading.** They hold the same notes by either way, a test says so, and nothing in the library slows.

## Left out

- **A named sum of notes** (`&c [&b + 12]`) is no line yet: that amends [079](079-a-sum-of-cells-and-a-window.md) and [087](087-a-named-product-is-its-parentheses.md), and got its own ruling: [153](153-a-named-sum-of-notes-is-a-line.md).
- The core writes these lines as they are, with no new word, so a native interpreter needs this reading itself before it plays one.
