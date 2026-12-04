# Lap ends, part 1: one engine for `value(i)`

Date: 2026-12-04 · Status: open (the engine's half of #1027; its first rung, the inventory, next) · Issue: [#1029](https://github.com/yggi/cells/issues/1029) (epic [#1027](https://github.com/yggi/cells/issues/1027); the syntax is [#1030](https://github.com/yggi/cells/issues/1030), [1030-lap-sugar.md](1030-lap-sugar.md))

**The question.** The language answers "what lies between two braid values?" (the inner phase) and "what lies outside
them?" (the outer phase, which is also what lies between the last value and the first) in several places of the code, each
with its own rules. **The proposal:** one pure function, `value(cell, i)`, with the inner and the outer rule as data, and each
of today's paths a configuration of it, with no sound and no syntax changed. The spelling is part 2's.

## The core: `value(i)`

Everything here is one question: **given an index i, what value does a cell with a braid of n elements return?** The braid
defines n points, `v[0] … v[n−1]`, at the integers. Every other index is absent, as a key is absent from a Lua table, and the
cell's two meta-methods answer it, as a table's `__index` does:

```text
value(i):  k = floor(i), f = i − k                       which step, and how far into it
  between (0 < f < 1), inward:   hold → at(k)    ramp → at(k) ⟶ at(k+1)    smooth → the same, eased (a cosine)
  beyond (k outside 0 … n−1), outward:
    error   you can't go there                           (a lookup only: time always goes on)
    rest    nothing: a rest, the neutral value            (0 in a sum, 1 in a product, no note)
    edge    the edge values hold: v[0] before, v[n−1] after
    circle  v[k mod n]: it repeats
    mirror  reflected at each end and repeated: 0 1 2 1 0 1 2 …
    helix   v[k mod n] + floor(k/n) · span: it repeats a span higher (a span may be a cell: one offset per lap)
  the turn:   k → shift + stride · k, before the lookup
  the fill:   v itself: written, generated, or drawn from (seed, floor(k/n)), so chance is keyed on the lap
```

- **Two scales, one choice each.** `hold` and `edge` are the same rule, keep the last value, at two scales: `hold` between
  two steps, `edge` beyond the braid. `ramp` between steps is linear interpolation; `helix` beyond is the linear term
  outward (periodic plus a drift).
- **Where `i` comes from.** A played cell gets it from its clock (`step=` counts steps, `loop=` laps × n, `%` resets it,
  `>>` offsets it). A reader gets it from its own values: `over=&key` is `key.value(melody.value(t))`, a lookup through
  another table, as Lua's `__index` pointing at a table.
- **`wrap` falls out.** `ramp` at the last step asks for `at(n)`, and the rule beyond answers: a circle ramps home, a mirror
  turns back, an edge stays flat, a helix ramps on to the next lap's first value, a span higher.
- **Events have no between.** A note takes its value at k and keeps it, so events × `ramp` is the one empty corner: the
  reading slot's three values (events, `hold`, `ramp`) are role × between with that corner gone.
- **`$` is `rawget`.** `&t[$i]` reads the braid as written, without the turn; `over=$&t` read so would drop the turn and the
  climb together. `%n` keeps the meta-methods and bounds the laps: `over=&t%n` reads a helix as a circle of n laps.
- **A cross-check: a cell is a one-dimensional texture.** A sampler makes the same two choices: a filter (nearest is
  `hold`, linear is `ramp`) and an address mode (clamp to edge is `edge`, repeat is `circle`, mirrored repeat is `mirror`).
  `helix` is the one graphics has no use for: it is music's octave.

### Between, beyond, and both: the recursive rules

The lists above have a last entry each, which the language already uses without naming it:

- **A braid between:** the value between k and k+1 is another braid, read across the step. This is subdivision: the
  mini-notation's `[a b]`, a meter's levels (a beat is its pulses), and swing (a pair of eighths read through `2/3 1/3`).
- **A braid beyond:** the offset of each lap is read from another cell, `helix=&changes`: a bass line moved by the
  progression, lap by lap; the bars of a form.
- **Itself, at both:** a braid that is its own between and beyond rule is self-similar, the same shape at every scale. Pink
  noise is one already (`pink(n)`: the same draw held at every octave of rates); a melody that is its own ornament is
  another (#179's multiscale).

### Waveforms from `0 1`

Read as steps, as a meter's beats are (n points per lap, the last one's step running to the lap's end):

| | circle | mirror | edge | helix=1 |
|---|---|---|---|---|
| **hold** | a square | a square | 0, then 1 for good (a step) | a staircase |
| **ramp** | a triangle (0 ↗ 1 ↘ 0) | a triangle | a ramp that stays (a fade) | a line rising for ever |
| **smooth** | a sine (0 ⌒ 1, eased each way: ½ − ½cos) | a sine | an eased fade | an eased staircase |

- **The saw is the phase itself:** `value(i) = i / n` read as a circle of its values, `ramp helix` taken modulo its span. It
  is the one waveform that needs a jump, which no rule between `0` and `1` makes; it is `saw(n)`, or the clock's own phase.
- **The sine is the smoothest between rule** on a circle: through `0 1`, cosine easing gives a sinusoid exactly, and through
  any braid, band-limited (trigonometric) interpolation gives the smoothest periodic curve through its points. It is the
  function whose slope is itself a quarter of a turn later, `sin′(t) = sin(t + ¼ turn)`: its derivative is its own lookup
  shifted, `>>` by a quarter. (A function as steep as its value everywhere is the exponential, `f′ = f`; the sine's is
  `f″ = −f`, its curve always bending home.)
- **Posts or steps.** 42 of the library's 46 `ramp loop=` lines end on their first value (`0 .1 0 -.1 0`): their authors
  wrote fence posts, n + 1 values for n edges, a closed lap, while the language reads n steps. As posts, `0 1` read with
  `ramp` is a saw (one edge, then a jump); as steps it is a triangle. Steps are the language's reading (a bar of four
  beats is four steps, not five posts), so posts stay out, and a closed shape is written once with `mirror`, or as steps.

### The meter is the same machinery, on time

"Where am I in the bar after 2.5 beats?" is `value(2.5)` of the bar's table of positions, read with `ramp` and a helix whose
span is the bar (each bar adds one). The engine's own answers, checked:

| meter | its beats (share of the bar) | after 2.5 beats |
|---|---|---|
| `meter("4/4")` | 0 ¼ ½ ¾, the helix `scan(1 1 1 1)` | ½ + ½ · ¼ = 62.5 % |
| `meter("7/8")` | groups 3 + 2 + 2: eighths 0, 3, 5 of 7 (1.29 s and 2.14 s in a 3 s bar) | between 5 and 7: eighth 6, 6/7 = 85.7 % |
| `scan(27 23 26 24)`, a bent bar | 0, 27, 50, 76 of 100 | 50 + ½ · 26 = 63 % |
| `meter("4/4") swing=8n:2/3` | 0 ¼ ½ ¾, each pair of eighths read through `2/3 1/3` (between: a braid) | beat 2 and 2/3 of a beat: 66.7 % |

- **A signature is a braid between** (the bar into beats, each beat into pulses: a meter's levels are the recursive rule
  inward). **A grouping is a helix of intervals**: `scan(3 2 2)` is running totals, a helix of span 7. **Swing is a between
  rule on time** (a step read through a braid). **A bend is a table read with `ramp`** (`bend=4n:&(27 23 26 24)`).
- **A tap is the inverse:** `step=8n` asks where in the bar the time is, `i` from `t`. A helix of positive intervals rises
  everywhere, so it has an inverse, and a time map must be one.
- **`%` is reading the time helix as a circle:** `%1m` is "where am I in the bar", `%4m` in the phrase. On a lookup,
  `over=&t%n` reads a table's helix as a circle the same way. One sign, one meaning.

## The debt, measured

At `d9f90d5` and `12e3d0b`, by compiling small texts and the examples:

1. **`loop=` welds three choices:** the unit (per lap), the role (a signal, never notes) and, as `loop=&tune`, a restart
   on every note. Korobeiniki's `&changes loop=&bar/32 … # a bar each` uses it only to break a tie: as `step=1m` the
   compile refuses two lines starting notes on one voice at one rate. A line of levels under chords meets the same tie.
2. **`ramp` is ignored, silently, on a line that starts notes:** `&vib ramp step=4 0 1` added to a melody plays 16 notes
   with no glide.
3. **`wrap` patches a missing choice, and the library works round it:** of 46 `ramp loop=` lines, 42 repeat their first
   value at the end (`ramp loop=5 0 .1 0 -.1 0`), a wrap by hand that holds the last fifth of every vibrato flat. None
   writes `ramp wrap loop=`. Of the other 4, two are a shape per note and two are LFOs that jump at each lap (cellscape
   `.1 .9 .2`, baustelle `.2 1 .4`).
4. **Past the end has six spellings and three answers that disagree:** a melody's lap repeats; the same melody under
   `shift=1` climbs (`0 2 4` plays D E C′; its slice rotation D E C); `[<<n]` climbs when the braid's steps are numbers
   (`0 2 4` gives E₂ C D) and not when they are cells (`&a &b &d` gives E C D); a table of values read at index 3
   climbs to the grid's octave (`&t 0 3 7` gives 12). `cycle=` has three jobs (a table's laps, a tap's bars, a unit in
   `cycle(&x)`).
5. **Two rules for chance:** the noises are fixed tables that repeat each lap; `[a|b]` draws again each lap.
6. **S1 reads a modulator by its spelling,** so a respelled clock is refused where its events agree to 1e-9 s (#27's F2).

## Where the code answers it today

Found by reading, before the inventory (#1029's first rung) lists each path with the forms that reach it:

- **`helix.ts`:** a lookup past a table's end climbs a lap (`period`: a root's cycle, a scan's lap, the grid's); a rotation
  (`shift=`, `[<<n]`, `shiftedUnits`) climbs only "a subsequence with every number in it", which is why `[<<n]` climbs
  on a braid of numbers and not on a braid of cells.
- **The time path** (`flatten.ts`, `series.ts`, `realize.ts`): a lap repeats; a ramp holds its last value, or ramps to the
  next lap's first under `wrap`.
- **`clocking.ts`:** meters, scans, swing, bends, and taps, the inverse lookup.
- **The noises** (`white`, `pink`, `brown`): a fixed table per lap, a walk bridged at the seam (decision 109).

## What the engine does

- **Rung 1, the inventory:** every place the code answers between or beyond, what it answers, which forms reach it, and its
  configuration (inner rule, outer rule, span, fill). Every inconsistency is a configuration difference, listed for #1030.
- **Rung 2, the core:** `value(cell, i)` and, for a time map, its inverse; laws beside it: the inner rule meets the outer at
  the seam; a helix of positive intervals is invertible; `%` reads a helix as a circle.
- **Rung 3, the paths moved onto it,** one pull request each (lookups and rotations; lines in time and ramps; meters and
  taps; noises), each keeping `src/engine/snapshot.txt` and the fold ratchets.
- **Rung 4, the true walk:** decided ((c), the owner, 2026-12-03) as a configuration, a helix whose draws are keyed on the lap.

## The true walk: its one cost

A walk drawn each lap and carried has no seam, so decision 109's bridge goes. Each lap's draws are a function of the seed
and the lap, so no host holds state; but where lap L starts depends on every lap before it, and since the walk folds at its
range's ends the laps can't simply be added: reading lap L costs n·L draws (about 350,000 in a day at four steps a second,
cheap with a memo). This is 109's "accumulating series", which it set aside as a new core kind; (c) takes it.

