# 146 · A style may be written as a sum: a sub-genre as its genre plus an offset, with its own area

**Date:** 2026-12-22 · **Status:** proposed, built (the owner, 2026-12-22, on #1276: "can also add some related open feature work on style areas"; the spelling chosen here, as #954 asks) · Issues: #954, #1136, #947

*Amends [108](108-a-style-is-a-point-and-a-breadth.md) (its "why not", a sub-genre as an offset) and [132](132-an-area-by-its-ends.md) (one more place a breadth is written). Read with [100](100-an-offset-from-a-style-is-a-sum.md) (a sum in `style=`).*

## Context

Decision 108 gave a style a breadth and put Synth-pop within Pop, but wrote Synth-pop's point as numbers of its own, so nothing tied it to Pop: move Pop, and Synth-pop stays behind, perhaps outside it.
Decision 100's sum says "a style moved by an offset" in a fragment's `style=`, and a style cell had no such form.

## Decision

1. **A `map=style` cell may be a sum in place of its axes:** `&synthPop map=style label="Synth-pop" step=108bpm [&pop + &(map=style harm=.05 bite=.05 mood=-.2)] ± .1`.
   - Its terms, two or more, are style cells by name and offsets inline; an offset names the axes it moves, each a signed number.
   - Each axis is the sum of the terms that name it, held to the axis and rounded to 1e-9, as in 100. A style names every axis, so a sum has a style cell among its terms.
   - A term may be a sum itself. One that comes round to itself is an error.
2. **`± r` after the sum is its area**, one reach on every axis. With none the style is a point: a genre's area isn't its sub-genre's.
3. **The sum is sugar for its numbers.** It is worked out as the text is parsed, so whatever reads a style cell (a pick, `style=`, `STYLES`, a query) reads four numbers and a reach. The core writes them, so a native reader meets no new form.
4. **A `from` line takes the numbers:** `&synthPop from styles` brings no `&pop` into the piece, so a piece with a `&pop` of its own reads as before.
5. **A term that moves** (a slider or a moving axis) is refused, with the chain that does it named (`bite=&bite`, `&bite [&pop[bite] + .1]`).
6. **Synth-pop is written so.**

## Why

- **The relation is in the text.** Synth-pop follows Pop wherever Pop moves, and its offset says what makes it Synth-pop: a little more harmony and bite, darker.
- **One spelling with 100**, and `±` as 132 has it, on a whole sum: 100 §3 has no reach on a term.
- **Worked out in the parse,** not in each reader: the library's styles are read by `parse` alone, by `STYLES` and by `styleAreasIn`.

**Why not** a reach per axis on a sum: no style needs one, and a style whose axes spread differently is written by its ends.
**Why not** carry the genre along with `from`: a piece's own `&pop` would collide with the library's, an error in a piece that compiled before.

## Consequences

- The 24 styles' points and areas, and every fragment's association, are the same to the bit, so no query and no event moves.
- The `styles` collection's text changes, so its hash does: a piece's lockfile that recorded it plays the current version, with the usual warning.
- Tests: `parser/stylesum.test.ts`, `styles.test.ts`.
