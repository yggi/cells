# 132 · An area by its ends: `lo..hi` is a style's breadth, `c ± r` its sugar, and a query reads a fragment's area

**Date:** 2026-12-13 · **Status:** accepted (item 9: the owner, 2026-12-13, picking "a query at a genre's area"; the owner, 2026-12-13, on #1136: "dropping the existing ± spelling and going for the proposed foo=a..b or foo=a..b * &bar spelling. one operator less and a more powerful form to express it. optionally we can keep c±d as sugar, for a 'the center with a range' spelling, while a..b is the 'within a and b' spelling"; and on #644 after the proposal to build it as #1136's first rung; amended the same day on the impact measured: "pop should match anywhere in its area", reading an area as inside 0, outside as now) · Issues: #644, #1136, #1145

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
4. **A query reads an area as a box (#644, amended 2026-12-13; outside it, amended by [145](145-an-areas-edge-blended.md): blended in over one reach past its edge):** a query inside a point's area, on every axis both name, is at 0; outside it, it is as far as from the point, its centre, as before (`pointDistance(a, b, weights, reach)`). An axis with no reach is inside only at the point. #1150 first measured from the area's edge; the owner chose the box on the impact below.
5. **At one score, the narrower area ranks first:** a tie between two points is broken by their breadth where the query measures them (the weighted mean of their reach over the axes both name), then as before (a layer's filed fragment, then the id). A point has breadth 0, so it is the narrowest of all.
6. **A learned filing raises the place nearest by the same measure.**
8. **A style's name carries its area** (the owner, 2026-12-13: "pop should match anywhere in its area"): `style=&pop` gives the point Pop's reach, on the axes its facet speaks to (099), so what is placed at Pop is found anywhere in Pop's area. A sum leaves it behind: it moves the point. `styleAreasIn(files)` reads the areas beside `styleNamesIn`, and a reader's options take them as `areas`.
9. **A query may have an area of its own** (the owner, 2026-12-13, #1136's next rung: "a query at a genre's area"): `query(point, k, weights, { area })`, the reach on each axis around the point, a genre's `STYLES[i].reach`. A fragment whose point or area overlaps it, on every axis both name (their centres within the sum of their reaches), is at 0; of those, the one whose point is nearest the query's comes first, then the narrower; one that doesn't overlap is as far as from its point. With `reach: 0` a query returns only what lies in the genre. With no `area` a query is a point, as before.
7. **Pop and Synth-pop are respelt** by their ends. Their points and reaches stay the same.

## Why

- **One operator less (the owner).** `..` already meant "between these ends" in every range, a slider's `free(v, lo..hi)`, a window, a take. A breadth is the same interval with nothing moving it, and `± r` alone was the one place where an interval was a different thing.
- **The more powerful form.** An area by its ends needn't be symmetric around a point anyone wrote. Its centre is derived, and so is the `± r` sugar for a reader who thinks of a centre.
- **What a set may reach and what it played now share a spelling.** The take is the area times a line, so #1136's found (the area), chosen (the slider's default) and read (the take) are one geometry, as #1136 asks.
- **The box, not the window or the hinge** (measured on 400 uniform points × 18 facets with Pop's and Synth-pop's areas carried by their names, 22 fragments): measured from the area's edge, 23% of the first picks change and the authentic cadence is harmony's first at 78% of style space (4.5% today), since an edge is nearer than a centre from everywhere; the hinge (`tools/coverage.ts`), 15% and 64%; the box, 1.1% and 7%. Only 4% of style space lies inside Pop's area, and the box changes only what lies there. Its cost is a step at the area's edge, which #644's window avoided. The tie-break by breadth is #1136's specificity: a narrow idiomatic fragment beats a wide general one inside both.
- **At the 24 presets, no first moves:** a preset's own fragment, a point, is narrower than Pop's area where both are at 0, so it stays first. What moves there is the second: inside Pop's area (Synth-pop, Deep house, Pop itself on a meter's axes) a fragment placed at Pop ties at 0, ranked after. Halfway between Techno and Swing jazz, inside Synth-pop's area on a meter's axes, the plain 4/4 is now first. The tests that held a preset's first alone at 0 hold it so but for an area.

**Why not** a new spelling for a fragment's region (#1136's draft, a box per axis written beside the point). The style cell already has the area, and a fragment's inline style is a style cell. **Why not** drop `c ± r`: a window with sliders for its centre and reach (the Radio's `bite=free(.55, 0..1) ± free(.35, 0..0.5) * &drift`) moves both ends with one hand, which two sliders of the ends wouldn't (079).

## Consequences

- No event moves: a style's area sounds nothing, and its point is the centre it was. What moves is what a query finds inside Pop's and Synth-pop's areas: a frontend that composes by query (Jambot's composer, its radio) picks what is placed at Pop there, 1.1% of first picks over style space.
- The normal form of a style written `c ± r` is its ends; a hash over the normal form of Pop's or Synth-pop's cell changes with the respelling, and a text that wrote `± r` normalises to the same text as one that writes the ends.
- A frontend that writes a fragment's association with a reach (yggi/cell-studio#621's fragment map) may write `lo..hi`; `± r` still reads.
- Open (#1136): whether `lo..hi * &k` on an axis carries its area into the association; Gaussians, multiscale narrowing and logit offsets.
