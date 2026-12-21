# 144 · Generators found by style: every facet's miss through cells, a default generator per facet

**Date:** 2026-12-21 · **Status:** accepted (the owner, 2026-12-21: "we start with A but want to go full B eventually, everywhere possible"; the four questions of #1217 as recommended) · Issues: #1217, #1248, #946 (rung 4), yggi/jambot#760 (rung 6)

*Read with [090](090-found-by-style-or-taken-by-name.md) (a fragment found by its style or taken by its name) and [085](085-plugin-fragments.md) (plugin-fragments).*

## Context

Where a query for a part misses (nothing within its reach, Jambot's 0.3), a frontend plays code of its own: Jambot's themes walk the prototype's transition tables, its bass blends five patterns, its drums draw step probabilities.
Those tables are a second language beside cells, and a frontend that has none plays nothing on a miss.
The owner's direction (#1217): everything through cells, with a catch-all default generator where no specific fragment fits, and generators placed in style space for endless variation in a region without one seed per variant.

## Decision

1. **Three tiers on one ask.** A fragment found by style, as today; a *generator found by style*, a fragment whose fill writes a part from its arguments, placed in style space like any fragment; and the facet's *default generator*, which plays wherever the other two miss.
2. **A generator is a built-in plugin-fragment** (085, as `metric_accent`): a fragment file with `runtime: builtin`, its fill written by cells' own pure code, answered once when a `from` line takes it, so the piece's copy holds what it wrote as text. Its arguments are numbers and names a `from` line writes: the style axes it reads (`harmony=.6`), its reach (`entropy`), what the workbench holds that it needs (a mode), and a `seed` and position that key its draws.
3. **The default is found by rule, not by distance.** It carries no style (090): it is no nearer one region than another. A frontend whose query misses takes the facet's default by its name; the harmony's is `progression`.
4. **Held and tired as a found fragment is**, keyed by its id and its arguments: the same arguments write the same text, so a frontend holds a lap by holding its call, and varies it by drawing another seed.
5. **Generators sit in `fragments/generators/`** (the facet `generator`, a hint no query asks for), apart from the written fragments of the facet they write, which a library reads as text.
6. **Plain cells text is the aim (B), the built-in the start (A).** Every built-in fill is to be rewritten as a cells text where the language can say it, `metric_accent` and `five_to_twelve` included (#1248); a form a text needs is decided first, and a new generator is asked first whether it can be a text from the start.
7. **The first slice is harmony:** `progression` (`src/engine/themes.ts`, `fragments/generators/01-progression.md`) is Jambot's `buildTheme` lifted draw for draw, its transition tables, cadences and vamps with it, so a frontend that switches its miss to it plays the same laps (672 cases, `themes.test.ts`).

## Why not

- **A generator as a plain cells text, now** (093's one-number cells): it keeps generators inside the language, but a weighted walk through a transition table needs a choice keyed by a running state, which no form writes yet. It is the aim (point 6, #1248), held to this one's laps.
- **The default carrying a style point far from everything:** a query would rank it by a distance that means nothing, and a frontend's reach would have to know how far.

## Consequences

- Jambot can retire its harmony tables at its next pin: a miss takes `&harm from progression(…) &key` with the arguments it draws today, and plays what it played.
- Bass, drums, lead and the song form get their defaults the same way, each its own slice; the radio's steps (#1225) after them.
- Energy is not on the style point (076); a generator that wants it takes it as an argument beside the axes, as it takes a mode.
- A generator found by style (tier 2) is a generator fragment with a `style=`; none is written yet.
