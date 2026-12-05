# Lap ends, part 1: one engine for `value(i)`

Date: 2026-12-04 · Status: open (the engine's half of #1027; rungs 1 and 2 done, rung 3 begun with the meter; the tower, its digits, in [1033-tower.md](1033-tower.md)) · Issue: [#1029](https://github.com/yggi/cells/issues/1029) (epic [#1027](https://github.com/yggi/cells/issues/1027); the syntax is [#1030](https://github.com/yggi/cells/issues/1030), [1030-lap-sugar.md](1030-lap-sugar.md))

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

## The algebra: beyond is a lap map

Written as code (`src/engine/lap.ts`, rung 2), the list of rules beyond the braid turns out to be one rule with two halves.
**Each lap moves the braid by a lap map**, a pair: a move of the index and a move of the value. Lap q applies it q times.

| half | the move | spelled today or proposed | what it gives |
|---|---|---|---|
| **the index** | an offset where lap 0 starts; a turn per lap; every other lap backwards | `shift=`, `stride=`, `mirror` | the braid's own symmetries: the rotations and reflections of an n-gon (the dihedral group) |
| **the value** | `x ↦ scale·x + span` | none, `helix=span`, an inversion, a decay | 1, 0: circle · 1, s: helix · −1, 2c: inverted about c every lap · ½, 0: an echo that halves · 0, c: a pad |

- **Circle and helix are one rule:** a circle is a helix of span 0. Drawn on paper (time across, value up), both are a
  translation, the helix's slanted by its span.
- **The pads are the lap maps that forget:** `x ↦ c` (scale 0) sends every value to one, so the index half no longer
  matters: `rest` is c = the neutral value, `edge` c = the end value, and `error` is no map at all. Only a pad loses the
  braid, so only a pad has no inverse: a tap through it is undefined, and the engine says where.
- **The seam is never written:** `value` asks the beyond rule for the far neighbour, so `wrap` is the circle's, a mirror's
  turn is the mirror's, an edge stays flat (tested: `lap.test.ts`).
- **`%` is one operation everywhere:** the lap count taken modulo d, a quotient of the integers (ℤ → ℤ/d). In a clock
  (`step=16n%1m`), on a reader (`over=&t%2`) and on a tile (`every`) it is the same line of code; a saw is the phase,
  `0` ramped under span 1 with a restart every lap.
- **Mirror's ends, settled by the extent:** a mirror reflects time at the end of the braid's extent. Steps (held) end at n,
  so `0 1 2` mirrors to `0 1 2 2 1 0`: one reflection of time, the last step held across it; posts (ramped) end at the
  last post, so `0 1 2 1 0`. Strudel's `palindrome` and the earlier "once or twice" are the two readings of one mirror,
  and the reading decides; no word is needed.

### Group theory: the friezes are the serial forms

With values in a line (numbers, pitches), the tiles are frieze patterns: a strip, repeated along time. The index half
{forward, mirror} and the value half's sign {+1, −1} give four tilings, which are four of the seven frieze groups and
music's four forms of a row:

| index \ value | +1 (span s) | −1 (about c) |
|---|---|---|
| **forward** | translation (p1): **P**, the prime, repeated (a helix if s ≠ 0) | glide reflection (p11g): **I**, each lap inverted |
| **mirror** | vertical mirrors (p1m1): **R**, the retrograde, out and back | half-turns (p2): **RI**, out and back inverted |

The remaining three groups (p11m, p2mg, p2mm) are a braid that is already its own inversion: a property of what is
written, not a rule beyond it. So the tile slot is complete by a classification theorem, not by a list someone wrote:
**every way a braid can repeat in a line is one of these four, with its span.** P, R, I, RI are the Klein four-group, and
Vary's slot operators (decision 052) are the same group acting on a level's slots instead of its laps.

### Type theory: what the values are decides what can be written

A wrong combination is a type error on the values, not a syntax to forbid. What each rule asks of the values:

| the values are | what they allow | examples |
|---|---|---|
| a set (any values) | `hold`; the index half (shift, stride, mirror); `edge`; `error` | a kit's drums, cells, words |
| pointed (a neutral element) | + `rest` | numbers (0 in a sum, 1 in a product), a voice (no note) |
| affine (a difference, a midpoint) | + `ramp`, `smooth`; a helix (its span is a difference) | numbers, pitches, times |
| a line with a centre | + an inversion | pitches about an axis, a pan about 0 |
| a vector space | + a decay (`scale`) | levels, gains |

So `helix=2` on a kit, or `ramp` between drums, is a type error that the checker reports where it is written, and the
span's type is the values' difference: degrees on a scale table, semitones on a pitch, beats on a meter. This is also
why `[<<n]` climbs today on a braid of numbers and not of cells (`helix.ts` `rotated()`): the code asks the type, by
looking at the values. Under the shape it climbs where a span is given, and a braid of cells can't be given one.

### Category theory: cells compose, and the composition is a tile again

A cell is a map from its time to its values that commutes with the lap map (an equivariant map). A cell read through
another (`over=&key`, a cell driving a clock) is the composition of two such maps, and composing them gives a lap map
again, under one condition: **the driver's span is a whole number of the driven cell's laps**. Then the composition is
a tile with the driver's lap; otherwise the two come round together after their least common multiple (a polymeter).
That condition is the multiscale epic's isometry condition (#51), stated as a law a lint can check: the period of a
composition is short exactly when the levels nest.

The between rules have a law of their own: **sampling an interpolation gives the braid back** (an interpolation is a
section of sampling). `hold`, `ramp` and `smooth` all keep it, and it is what lets the folder and the conversion read a
ramped line at its posts. A subdivision (a braid between) is the other kind: nested braids flatten (a monad's join,
`[[a b] c]`), and a meter, two applications of `even` (decision 072), is that flattening twice.

### What the multiscale epic adds

- **The tower is the modulus chain.** Beat, bar, phrase, section: each level is a `%` of the one below, so a position in
  the piece is a mixed-radix number, and `%1m` reads one digit. A form above the bar (#51's step) is more digits.
- **Itself, at both** (the recursive rule) is scale symmetry: the lap map acting on scale instead of on laps. Pink noise
  is the tower's sum (Voss–McCartney: a white draw per octave of rates); brown, a helix whose span is drawn. The noises
  are operators on the tower, which is where #929's family lives.
- **Variation at every scale is the index half at every scale:** R and the rotations on a line's steps, a progression's
  chords, a form's sections (decision 052), the same group as a tile's laps.
- **What it asks of the engine:** `value` takes its span, scale and offsets as numbers now; a span read from a cell
  (`helix=&changes`) and a between rule that is a braid are where the two epics meet, and the engine should take them
  as values of the same shape, not as cases.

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

## Where the code answers it today: the inventory (rung 1)

Every place in `src/engine` that answers between or beyond, read at `3cf814b` and each written as a configuration of
`value` (`src/engine/lap.ts`). A row's "as `value`" is what it computes, not yet what it calls.

| where | answers | forms that reach it | as `value` |
|---|---|---|---|
| `helix.ts` `lookup` | an index through a table | any number read through a table, `cycle=` | between: floor (a fraction is dropped); beyond: helix, span = `period()`, laps `% cycle=` |
| `helix.ts` `rotated`, `shiftedUnits` | a turned table | `shift=`, `[<<n]`, `stride=` | index offset; the value climbs one span past the end, **only for note, choice and chord atoms** |
| `helix.ts` `semitones`, `positionOf` | a position on a grid, and back | `map=ratios`, `map=edo` | helix by the octave (scale = the period ratio on ratios); between: log on ratios, linear on edo; and its inverse |
| `program.ts` `pickIndices`, `pickedUnits` | a pick | `&x[i]`, slices, `$` | beyond: **error**; a turned pick: circle, **no climb** |
| `series.ts` `entryOf` | a chord's member in a pitch sum | `&chords[i]` in a sum | circle, **no climb** |
| `series.ts` `modulation`, `heldAt` | a pitch term over time | pitch sums | hold; circle; a rest holds the value before it |
| `series.ts` `levelSeries` | a level over time | levels, `map=db` | hold; circle; a rest is **silence** |
| `series.ts` `rampedSeries` | a ramp over time | `ramp`, `ramp wrap` | ramp; beyond: circle **with no seam** (the last value holds, then jumps), `wrap` adds the seam; a written `~` is skipped, a dropped `x?` ramps to 0 |
| `compiler/outputs.ts` | the line that starts notes | `ramp` on a melody | its value at each onset: **`ramp` is dropped**, with no warning |
| `wave.ts` `waveform` | a voice's wave, one lap a cycle | `loop=C4 ramp 0 1`, `loop=C2` | ramp; beyond: **circle with its seam** (the last step ramps to the first), where a control-rate ramp holds and jumps |
| `realize.ts` `comeRound`, `laps=` | a played line's laps | `step=1m cycle=n`, `laps=n` | a restart every n bars (cut at the edge); `laps=`: rest after n laps |
| `realize.ts` `thrownIn` | chance in a braid | `?`, `[a\|b]`, `<a b>`, `seed=` | the fill drawn from (seed, lap, step): new each lap |
| `parser/generators.ts` `noiseValues`, `waveValues` | noises and waves | `white`, `pink`, `brown`, `sin`, `saw` | the fill drawn once: **the same each lap**; brown bridged at the seam; waves sampled at i/n |
| `clocking.ts` `shiftsAt`, `turnLap`; `duration.ts` | a table turning in time | `step=`, `stride=`, `cycle=` | index turn per lap; `cycle=` restarts it; **`loop=` cells, meters and selectors never turn**; a tonic `mod 12`, the 12 written in |
| `clocking.ts` `plainMap` | a meter: a step to a time | `meter(…)`, `scan(…)` | **exactly `value(positions, s, 'ramp', helix span = the bar)`** (`ticks`, l. 124), and `stepAt` its inverse |
| `clocking.ts` `swungMap`, `tapMap`; `meter.ts` `swingIn`, `bentSteps`, `tapPositions` | swing, bends, taps | `swing=`, `bend=`, `step=8n` | a braid between (the swing tree), ramp, helix by the bar; taps the inverse; a bend table circles |
| `subseq.ts` | the mini-notation inside a step | `[a b]`, `@`, `<…>`, `*n`, `(k,n,r)` | a braid between; `<…>` a lap-indexed pick (`/len`) |
| `generators.ts` `fifths`, Euclid; `declare.ts` | rotations of hits, fifths, modes | `euclid`, `fifths(n)`, `scale(&mode[<<n])` | circle (Euclid, modes: no climb); helix by 12 (fifths) |

**What the inventory finds, each a configuration that differs where nothing says it should:**

1. **Past the end, four answers:** a table read climbs, a pick is an error, a turned pick and a chord member in a sum
   come round without climbing. The engine gives each its tile; the syntax decides which is written and which is a default.
2. **`cycle=` means four things:** the laps an index climbs, the laps a turn climbs, bars for a tapped line (where an
   index read through it then walks for ever), and a grid's size. All but the last are one `%`; the last is gone already.
3. **The seam is opt-in, at control rate only:** a ramp's lap jumps unless `wrap` is written, while an audio-rate wave
   (`wave.ts`) always comes round, where the model reads the far neighbour
   (the 42 duplicated starts work round the jump by hand, at the price of a flat last step).
4. **A rest, three ways:** a pitch term holds, a level goes silent, a ramp skips a written `~` but ramps to 0 through a
   dropped one. In the model a rest is a pad's value (the neutral), and a hold through it is `hold` over the steps that sound.
5. **Chance, three ways:** dice redraw each lap, the noise generators repeat one draw, `s=` noise loops a 4 s buffer. The
   fill is one slot, keyed on (seed, lap): (c)'s walk and a redrawn noise are its two missing cells.
6. **Climbing is decided by the values:** `rotated` climbs note, choice and chord atoms and not references; a tonic is
   taken `mod 12` with 12 written in, `fifths(n)` climbs by 12. In the model the span is given, and its type is the values'.
7. **A fraction through a table is floored,** while a root grid interpolates (linear, or log on ratios): a ramp over a
   scale glides through semitones, not degrees. Between belongs to the cell being read; a scale read `ramp` is a question
   for #1030 (a glide in degrees, or in pitch).
8. **Some cells never turn** (`loop=`, meters, selectors, played cells nothing reads), and `stride=` without `step=` only
   warns. Under (a) `loop=` is a clock like `step=`, so the exception goes.
9. **The meter is already the model** (`plainMap`'s `ticks` is `value` with ramp and a helix by the bar, and `stepAt` is
   `inverse`), and so are swing and taps, piecewise. The time path is the first to move (rung 3), being the closest.

## The inventory under the shape: what each inconsistency becomes, and its fallout

Measured on the 99 examples at `088aa06` (the fragments where they say so), with today's rules modelled in `lap.ts`
where the comparison is by value: S1 compares a modulator by its spelling, so a respelled ramp reads as a change even
when its values agree (#27's F2), and its verdict was not used for ramps.

| # | today | under the shape | fallout |
|---|---|---|---|
| 1 | past the end: a table climbs, a pick errs, a turned pick and a chord member come round | a reader reads the table's own beyond; a pick is a lookup whose table pads with `error` unless it says otherwise | none measured: a pick past the end is an error today, so no example has one; turned picks and chord members to count in rung 3 |
| 2 | `cycle=`, four meanings | one `%`: the lap count modulo d, in the clock (bars for a tap, laps for a turn) or on a lookup | 9 lines in the examples (all turning tables) and 29 in the fragments (21 chord progressions `step=1m cycle=n`, 5 claves `step=16n cycle=2`, 3 others): respelled by Migrate, no sound moves |
| 3 | the seam is opt-in (`wrap`) | the seam is the beyond rule's: a circle ramps home, an edge stays flat | today's `ramp loop=` is exactly `ramp` under an edge that restarts every lap (`lap.test.ts`). Of the 32 ramp lines without `wrap`, 22 end on their first value, and for those the circle gives the same values. The other 10 keep their sound written with `edge`; which of them should be circles is in [1030-lap-sugar.md](1030-lap-sugar.md#the-ten-ramps-that-dont-close) (a first count said 20 and 12: two lines with comments were missed) |
| 4 | a rest: a pitch holds, a level goes silent, a ramp skips it | a rest is the values' neutral (a pointed type); holding through it is `hold` over the steps that sound | no example ramps over a rest or a chance; pitch terms with rests are to count in rung 3 |
| 5 | chance: dice redraw, noises repeat, `s=` loops | one fill slot: written, drawn once, or drawn per (seed, lap) | 3 noise lines; none moves if a generator's fill stays drawn once (today's), and the per-lap draw and the walk are new |
| 6 | climbing decided by the values (`rotated`; a tonic `mod 12`) | the span is given; its type is the values' | the 13 `[<<n]` reads sound the same without the climb (measured earlier); the tonic's 12 becomes the grid's period, the same on every 12-grid |
| 7 | a fraction through a table is floored | the cell read decides between; a scale ramped glides by degree or by pitch, as #1030 decides | the glides written today are in semitones (`0 12 0`, `0 7 12 9 -2 0`), and their tables are grids: none moves |
| 8 | `loop=` cells, meters, selectors never turn | `loop=` is a clock like `step=` (a)'s), so a turn applies to it | no example writes `stride=` or `shift=` on a `loop=` line |
| 9 | the meter: its own interpolation, its own inverse | `value` and `inverse` (rung 3, done) | none: every event snapshot unchanged |

**What it adds up to:**
- Eight of the nine inconsistencies close with **no sound moving**: Migrate respells 38 `cycle=` lines and writes `edge`
  on the 10 ramps that need it.
- The one real choice is the owner's, and it is musical, not technical: which of the 10 ramps that don't close were meant
  as circles (recommended in part 2: six of them).
- Three counts are left to rung 3, each in the pull request that moves its path: turned picks, chord members past their
  chord, and pitch terms over rests.

## Rung 3, begun: the meter on the engine

`clocking.ts` now computes three maps with `value` and `inverse`:
- a meter's steps to times, and back;
- a swing's steps within the bar (`swungMap`);
- a tap's steps within its lap (`tapMap`).

Each was its own interpolation and its own linear search. Every one of the 11 243 quick tests passes, the event
snapshots included. The expressions are the same as before, so the floats are too (`x + lap·span`, then
`near + (far − near)·f`). `inverse` now takes a braid that never falls, rather than one that strictly rises: a step of
no width lands on the last of its kind, as the search it replaces did.

Then (`492d669`) two more, again with no snapshot moved:
- **a bend whose depth moves** reads each bar's own braid (`valueAcross`: a braid that changes from lap to lap, the
  first case of a tower whose widths are cells);
- **a place swung, and back** (`meter.ts` `throughKnots`) is `retime`: up through one braid of knots and down through
  the other, `value ∘ inverse`. Re-timing is a composition of the two directions.

Left in this rung:
- **`meter.ts`'s swing tree** (`swungIn`): a descent through the beat's nodes, each leaning by its share, which stops
  where a tap's grid stops dividing. It is `digits` on a tower whose widths are shares, plus that stopping rule. It moves
  once `digits` takes widths read from cells, the same need as the tower note's.
- The lookups, the lines in time and the noises, each its own pull request.

## What the engine does

- [x] **Rung 1, the inventory:** every place the code answers between or beyond, what it answers, which forms reach it, and its
  configuration (inner rule, outer rule, span, fill). Every inconsistency is a configuration difference, listed for #1030. Above.
- [x] **Rung 2, the core:** `src/engine/lap.ts`: `value`, `at`, `place`, `inverse`, on numbers, nothing reading it yet; its
  laws in `lap.test.ts` over random braids: sampling an interpolation gives the braid back; a tile without a mirror is
  equivariant (one lap on, the value moved once); a restart is periodic and a mirror symmetric; a rising helix, ramped,
  is inverted by the tap.
- [ ] **Rung 3, the paths moved onto it** (begun: the meter, swing and taps, above), one pull request each (the meter first, which is already the model; then lookups and
  rotations; lines in time and ramps; noises), each keeping `src/engine/snapshot.txt` and the fold ratchets.
- [ ] **Rung 4, the true walk:** decided ((c), the owner, 2026-12-03) as a configuration, a helix whose draws are keyed on the lap.

## The true walk: its one cost

A walk drawn each lap and carried has no seam, so decision 109's bridge goes. Each lap's draws are a function of the seed
and the lap, so no host holds state; but where lap L starts depends on every lap before it, and since the walk folds at its
range's ends the laps can't simply be added: reading lap L costs n·L draws (about 350,000 in a day at four steps a second,
cheap with a memo). This is 109's "accumulating series", which it set aside as a new core kind; (c) takes it.

