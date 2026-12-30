# 153 · A named sum with a line of notes in it is a line of notes

**Date:** 2026-12-30 · **Status:** accepted for building (the owner, 2026-12-30: "Yes, build step 4"), built · Issue: #1308, step 4

*Amends [079](079-a-sum-of-cells-and-a-window.md) (what a mix with no voice is) and [087](087-a-named-product-is-its-parentheses.md) (naming a group); completes [152](152-a-line-is-its-notes.md).*

## Context

`(&shape + &roots) * &lead` plays a chord on each root, and `&c [&shape + &roots]` then `&c * &lead` was an error.
So a harmony built by adding couldn't be named, nor read by `over=`, `on=`, a figure or a processor: 30 of the 150 cases of decision 152.

## Decision

1. **A cell whose one mix is a sum with no sound and no level in it, and a line of notes among its terms, is a line of notes.** A line of notes is one with a stack in it, a note by name or a table it reads (`over=`).
2. **In a mix, named whole, it is its parentheses** (law L17).
3. **Anywhere else it is the line of its finest term**, as in a mix the finest starts the notes: its steps, rests and turn are that line's. The other terms are added to each note as they stand when it starts, a chord among them making a chord of it.
4. **A voicing around it** (`invert(&c, 1)`, `voicing`) places the chord it makes.
5. **Errors that say what to write:** two lines that would both start the notes at one rate, and a pick (`&c[0]`), since its steps are its lines'.
6. **A sum of values stays a value** (079). `[&b + 12]` with `&b step=1m 0 5`, plain numbers, is one, since the same text moves a filter; `over=&key` or a stack makes the line notes.

## Why

- **A name is only a name** (075): adding by name now does what adding in place does.
- **Nothing that played changes.** Each text this reads was an error, and no example's notes, events or values move.
- **The line is read by what reads lines.** Compile writes the cell as its finest line with the rest of the sum beside it (`compiler/sumlines.ts`), so every reader of decision 152 takes it as it is.

## Left out

- A term with a weight (`&a * .5`), a pick or a move (`^2`) in a sum of notes stays an error: write the cell it means.
- The finest line is chosen at the tempo written, as in a mix. Where the first one tried isn't the finest, the piece is compiled a second time.
