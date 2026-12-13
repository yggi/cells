# 132 · An area by its ends: `lo..hi` is a style's breadth, `c ± r` its sugar, and a query reads a fragment's area

**Date:** 2026-12-13 · **Status:** accepted (the owner, 2026-12-13, on #1136: "dropping the existing ± spelling and going for the proposed foo=a..b or foo=a..b * &bar spelling. one operator less and a more powerful form to express it. optionally we can keep c±d as sugar, for a 'the center with a range' spelling, while a..b is the 'within a and b' spelling"; and on #644 after the proposal to build it as #1136's first rung) · Issues: #644, #1136, #1145

*Amends [089](089-the-association-in-the-text.md) §6 (a point's reach, and what `..` means inside `map=style`) and [108](108-a-style-is-a-point-and-a-breadth.md) item 1 (how a breadth is written). Read with [079](079-a-sum-of-cells-and-a-window.md) (centre ± reach, a window's sugar) and [127](127-a-set-read-as-notes-start.md) (a take written as `lo..hi * &take`).*

## Context

Three things in the language write an interval on a style's axis, in two spellings.

- **A window moved by cells** is `bite=.2..9 * &drift`, or its sugar `bite=.55 ± .35 * &drift` (079: the sugar's desugaring writes the ends).
- **A take** of a set on a style's axis writes `sync=0..1 * &take` (127, #1146): the range the slider reaches, moved by the line of what was played.
- **A breadth**, how far a genre spreads around its centre, was `sync=.3 ± .15` alone (089 §6, 108). 089 §6 kept `..` for how a style moves and `±` for how sure it is.

So `± r` with a cell was sugar for `..`, and without one was a different thing, which no other form had. And no query read the breadth: a fragment placed with a reach was found at its centre alone (#644), so #1136's regions had a spelling and no reading.

## Decision

1. **A breadth is written by its ends:** `sync=0.15..0.45`, with no cell after it, on a style's axis, in a style cell (`map=style`) and in a fragment's association (`style=&(map=style bite=0.45..0.65)`).
   - Its centre, `(lo + hi) / 2`, is the point: what `style=`, a pick and a query at the style read, as before.
   - Half its width, `(hi − lo) / 2`, is its reach, as `STYLES` and a fragment's point carry it (`reach`), rounded to 1e-9.
   - Its ends lie within the axis, low before high; a parse error says so and writes the area held to the axis.
2. **`c ± r` is its sugar:** the centre with a reach, as with a cell (079). The core's desugaring writes its ends where they lie within the axis (`sync=.3 ± .15` is `sync=0.15..0.45`); one that reaches past the axis stays as written. A window with a slider in it (`free(.55, 0..1) ± free(.35, 0..0.5) * &drift`) stays as written, as before.
3. **`..` on an axis is one form:** alone, the area; times a cell, the area moved through by that cell (`sync=0.15..0.45 * &walk`). A take writes the second, so what a set played is a path inside the area its slider reaches.
4. **A query reads a fragment's area (#644's window):** on each axis a point has a reach on, the difference is measured from the area's edge, 0 inside it (`pointDistance(a, b, weights, reach)`). The distance is still continuous, so a query between two areas finds the nearer edge, with no cliff.
5. **At one score, the narrower area ranks first:** a tie between two points is broken by their breadth where the query measures them (the weighted mean of their reach over the axes both name), then as before (a layer's filed fragment, then the id). A point has breadth 0, so it is the narrowest of all.
6. **A learned filing raises the place nearest by the same measure.**
7. **Pop and Synth-pop are respelt** by their ends. Their points and reaches stay the same.

## Why

- **One operator less (the owner).** `..` already meant "between these ends" in every range, a slider's `free(v, lo..hi)`, a window, a take. A breadth is the same interval with nothing moving it, and `± r` alone was the one place where an interval was a different thing.
- **The more powerful form.** An area by its ends needn't be symmetric around a point anyone wrote. Its centre is derived, and so is the `± r` sugar for a reader who thinks of a centre.
- **What a set may reach and what it played now share a spelling.** The take is the area times a line, so #1136's found (the area), chosen (the slider's default) and read (the take) are one geometry, as #1136 asks.
- **The window as #644 filed it**, not the hinge (`tools/coverage.ts`): inside an area every place is as good. The tie-break by breadth is #1136's specificity: a narrow idiomatic fragment beats a wide general one inside both. A point near the edge of a wide area still beats it from outside only by distance, so the tie-break never overrides a nearer point.
- **No seed point has a reach,** so every query of the library returns what it did (item 4 changes nothing until a fragment writes an area), and lock-in and the miss distance need no re-measuring (#644's against).

**Why not** a new spelling for a fragment's region (#1136's draft, a box per axis written beside the point). The style cell already has the area, and a fragment's inline style is a style cell. **Why not** drop `c ± r`: a window with sliders for its centre and reach (the Radio's `bite=free(.55, 0..1) ± free(.35, 0..0.5) * &drift`) moves both ends with one hand, which two sliders of the ends wouldn't (079).

## Consequences

- No event moves: a style's area sounds nothing, and its point is the centre it was.
- The normal form of a style written `c ± r` is its ends; a hash over the normal form of Pop's or Synth-pop's cell changes with the respelling, and a text that wrote `± r` normalises to the same text as one that writes the ends.
- A frontend that writes a fragment's association with a reach (yggi/cell-studio#621's fragment map) may write `lo..hi`; `± r` still reads.
- Open (#1136): whether a style's name in `style=` carries its breadth (`style=&pop` found anywhere in Pop's area: it would change the rankings of every fragment placed at Pop or Synth-pop, so it is its own ruling); a query whose own point has a breadth; whether `lo..hi * &k` on an axis carries its area into the association; Gaussians, multiscale narrowing and logit offsets.
