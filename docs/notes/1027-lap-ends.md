# Lap ends: a cell is a table read at a phase

Date: 2026-12-04 · Status: open (a proposal for the owner; (a), (c) and mirror decided, the shape below proposed) · Issue: [#1027](https://github.com/yggi/cells/issues/1027) (#26, #1021, #27's F2)

**The question.** `loop=`, `step=`, `ramp`, `wrap`, `shift=`, `stride=`, `cycle=` and the noises arrived one at a time, and
each welded together choices that are independent. Is there a shape under them where each choice is made once, every
combination means something, and a wrong one can't be written? **The proposal:** three slots a cell declares (its clock, its
reading, its ends), one a reader sets (how it looks a table up), and a word or a value in each.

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

## Decided (the owner, 2026-12-03)

- **(a) `loop=` is a unit only.** `loop=r` is `step=r·k`, and both take taps. The role moves to a reading word. This is
  option C of decision 068 §4, which waited for the ramp to have a spelling of its own; #782 gave it one.
- **(c) The true walk, now:** a walk that draws each lap and carries. It completes the grid below.
- **Mirror joins the ends** (the owner, 2026-12-04), from the owner's list of what a braid does outside its range: error
  (you can't go there), 0 (a constant everywhere: `rest`), edge, circle, palindrome (`mirror`), helix.

## The shape: what a cell declares, what a reader sets

**A cell owns its time; a reader owns its lookup.** A cell's clock, how it moves between its values and what its lap does
when it runs out are the same for every reader, so the cell declares them. Whether a lookup past a table's end climbs is
a question one reader asks and another may not, so the reader sets it.

| slot | who | choices (exclusive) | spelled | default |
|---|---|---|---|---|
| **clock** | the cell | a rate in steps, or in laps | `step=…` / `loop=…`: a rate, a tap or a driving cell; in the chain `*n` `/n`, `%d` (restart every d), `>>d` (start d later) | none: a cell with no clock is a table |
| **reading** (between) | the cell | events · held · ramped · smoothed | bare · `hold` · `ramp` · `smooth` | events |
| **ends** (in time) | the cell | circle · mirror · helix · edge · rest | bare · `mirror` · `helix=span` (or `helix` on a walk) · `edge` · `rest` | circle |
| **turn** (an index motion) | the cell | where the table starts, how far a step turns it | `shift=n`, `stride=n` | 0, 0 |
| **lookup** (ends by index) | the reader | climb a lap · come round after n | `over=&t` · `over=&t%n` | climb (the helix) |
| **pick, offset, transpose** | the reader | as today | `&t[i]`, `&t[$i]`, `&t[<<n]` (time, no climb), `^n`, `^$n` | |

**The ends, defined** on a table `0 .5 1`, three steps a lap, read with `ramp`:

| ends | lap 1 | lap 2 | past the end is |
|---|---|---|---|
| **circle** | 0 ↗ .5 ↗ 1 ↘ | 0 ↗ .5 ↗ 1 ↘ | the start again; under `ramp` the last step ramps to the first (today's `wrap`); held, it is a plain repeat |
| **helix=1** | 0 ↗ .5 ↗ 1 ↗ | 1 ↗ 1.5 ↗ 2 ↗ | the start moved by the span; a negative span descends; a walk's span is its own drift |
| **mirror** | 0 ↗ .5 ↗ 1 ↘ | .5 ↘ 0 ↗ .5 ↗ 1 … | the braid reflected: out and back, each end once |
| **edge** | 0 ↗ .5 ↗ 1 — | — 1 — 1 … | the last value, until a restart: the next note of a driver (`loop=&tune`), a `%` in the clock, or never |

**What each word takes.** Bare: `hold`, `ramp`, `smooth`, `mirror`, `edge`, `rest`, and `helix` on a walk (`brown`, whose span is its own).
A value: `helix=span` on anything else (no span, no helix: the bare word doesn't parse there), `step=`/`loop=` (with
`%d` and `>>d` inside), `shift=n`, `stride=n`, `seed=n`, and `%n` on a lookup.

**Every combination means something** (mirror reads as circle here, its shape turned back at each end):

| reading \ ends | circle | mirror | helix | edge | rest |
|---|---|---|---|---|---|
| **events** | a melody, a groove | a melody there and back | a sequence: `helix=2`, up a third each lap | a phrase whose last note sustains | a phrase once (an intro), then silence |
| **hold** | chord changes, a sample-and-hold | a stepped arc | a stepped key walking up | a stepped riser that stays | a stepped riser, then the neutral value |
| **ramp** | an LFO: a triangle from `0 1` | an arc out and back | an endless glissando; the true walk | a fade; an envelope (per note with `loop=&tune`) | a swell, then silence |
| **smooth** | a sine | a sine from a half shape | an eased glissando | an eased fade | an eased swell, then silence |

| | circle | mirror | helix | edge | rest |
|---|---|---|---|---|---|
| **with a restart `%`** | realigned on it (an LFO restarted each bar) | the same, out and back | climbs, then back to the start (today's `cycle=n` on a turn) | retriggered (a swell every 8 bars) | retriggered, silent between |
| **a fill by chance** | new draws each lap (dice, a sample-and-hold) | new draws each way | the walk goes on (c) | one draw, held | one draw, then nothing |

**What can't be written any more:** a ramp that starts notes (one reading); a carry with no span (`helix` needs one);
edge with helix, circle with edge (one ends); `cycle=` without a carry, `wrap` without a ramp, `redraw` on a written
braid (gone). **What retires:** `wrap` (circle and `ramp`), `cycle=` (the reader's `%n`, or `%` in a turning table's
clock), the tie trick with `loop=` (`hold`), and the earlier draft's `once`, `carry`, `redraw`, round and repeat.

## The seams, measured on the examples at `12e3d0b`

1. **Who owns "past the end" of an index: the reader.** Of the 99 tables the examples read through `over=` (8 more refuse a
   `cycle=1`, 2 come from fragments, 3 write `cycle=` already), **46 climb audibly**: making each a circle changes the
   piece under S1. 32 are keys and scales (`scale()`, `scan()`), 14 are tables of values: harmonies read past a chord's
   top (an arpeggio `0 1 2 3` over `[0,2,4]`: swing, song, radio, ending, and the `from` harmonies of twelve, spooky and
   funk) and roots turned by `stride=` (royal, ricercar, fifths, coltrane, cellscape, transpose, circle's `&degrees`).
   A default by the fill (keys a helix, values a circle) would change those 14; a default by the reader (every lookup
   climbs unless it says `%n`) changes none. So the lookup is the reader's, as the table above has it.
2. **Time needn't climb: `shift=` and `[<<n]` on a line cost nothing.** `shift=` is written 3 times, all on tables (coltrane's
   and transpose's keys, transpose's mode), which turn and climb as before. `[<<n]` is read 13 times in 4 pieces
   (canon, pachelbel, pertonos, cellscape); each rewritten as a rotation that doesn't climb, `&x[-n:] &x[:-n]`, sounds
   the same under S1, because every one reads a braid of cells, where `[<<n]` doesn't climb today either.
3. **Chance keyed on the lap moves one piece.** The noises are written 3 times, all in *noises* (`white(16)`,
   `brown(64)`, `pink(8)` at 2, 8 and 8 bars a lap); drawn again each lap, they change unless restarted every lap
   (`step=8n%2m`), which gives today's table back.

## `%n` or `$` for a lookup that comes round

The owner's idea: `over=$&t` reads `&t` as a circle, `over=&t` as a helix.

- **`$`, for:** one character; `$` already means "the absolute frame" (`&t[$i]` as written, whatever the turn; `^$n` on the
  grid, after the tables), and a pitch class is the absolute, register-free reading.
- **`$`, against:** a third meaning for `$` (as written, on the grid, and now modulo the lap); "as written" in `[$i]`
  ignores the turn, and here the turn must stay (a mode read as a circle is still the mode), so `over=$&t` and
  `&t[$i]` would disagree on a turned table; and it says one lap only: `cycle=2` (two octaves, then round: cycle and
  pertonos) has no spelling.
- **`%n`, for:** the same sign as the clock's restart, with the same meaning, "comes round after": `%1m` in time, `%2` laps
  on a lookup; `over=&key%1` is `cycle=1`, `over=&key%2` `cycle=2`; `$` keeps its two meanings.
- **`%n`, against:** three characters for the common case, and a reader of a key that is a circle everywhere writes it at
  every lookup (`cycle=1` on the key today says it once).

Recommended: `%n`. Where a turning table bounds its own turn (cycle's `&keyA step=cycle(&theme) stride=2 cycle=1`), the
bound is the table's own time and goes in its clock, `step=cycle(&theme)%6`.

## The wrong ends, heard

What the slot's other choices would do, so the defaults can be judged:

| material | circle | helix | edge |
|---|---|---|---|
| vibrato `ramp loop=5 0 .1 0 -.1` | ✓ | a siren, a span higher each lap, out of hearing in about 20 laps | wobbles once, then stays bent: out of tune |
| filter LFO `.1 .9 .2` | ✓ (today it jumps at each lap) | creeps up until the range clamps it | sweeps once, sits at .2 |
| a shape per note `loop=&tune 1 .4 0` | ✗ glides 0→1 at each note's end, a swell into the next onset | no use | ✓ |
| a fade `0 .33 .67 1` | ✗ a triangle (a saw is `saw(n)`, or `edge` restarted each lap) | louder each lap: dangerous on a gain | ✓ |
| a melody `0 2 4` | ✓ | with `helix=2`, `0 2 4 \| 2 4 6 \| 4 6 8`: a sequence | once, then silence |
| a key read by `over=` | the reader's `%1`: one octave | ✓ the reader's default | — (no lookup spelling: past the top is not the top note) |
| a walk `brown(64, .08)` | a new walk each lap | ✓ the walk goes on | walks once, then stops |

## (c) The true walk: its one cost

A walk drawn each lap and carried has no seam, so decision 109's bridge goes. Each lap's draws are a function of the seed
and the lap, so no host holds state; but where lap L starts depends on every lap before it, and since the walk folds at its
range's ends the laps can't simply be added: reading lap L costs n·L draws (about 350,000 in a day at four steps a second,
cheap with a memo). This is 109's "accumulating series", which it set aside as a new core kind; (c) takes it.

## The piece: every combination, proposed

The basis for the discussion: each line says what it shows and how it is written today. The proposed syntax doesn't
compile; the words (`hold`, `smooth`, `mirror`, `edge`, `rest`, `helix`, `%`, `>>`) are placeholders until the owner names them.

```text
# Lap ends in three slots: one piece, each combination (proposed, #1027)
&bar meter("4/4") step=&tempo
&tempo step=96bpm
&key scale(minor, &tonic)
&tonic A
&m 0 2 4 2 7 4 2 0

## the cell's clock: step= or loop=; a rate, a tap or a driver; *n /n; %d restarts; >>d starts later
&tune    over=&key step=8n &m                         # events, circle: the defaults        today: the same
&echo    over=&key step=8n>>8n &m                     # an eighth later; time never climbs  today: &m[-1:] &m[:-1]
&turn    ramp loop=8m 0 .25 .5 .75 1 .75 .5 .25       # a turn of eight bars                today: ramp step=1m
&wob     ramp loop=3%1m 0 1                           # 3 Hz, restarted every bar           today: none

## the cell's reading: bare = events, hold = a held signal, ramp = a ramped one
&changes hold step=1m 0 0 -5 0 5 0 -5 0               # bends what sounds, a bar each       today: loop=&bar/32
&dice    hold step=1m [.4|.6|.8|1]                    # a level a bar, under the chords     today: loop=&bar/4
&vib     ramp loop=5 0 .1 0 -.1                       # circle: the last step ramps home    today: ramp loop=5 0 .1 0 -.1 0

## the cell's ends: circle (the default), mirror, helix=span, edge, rest; and smooth between
&pluck   ramp edge loop=&tune 1 .4 0               # a shape per note, its end held      today: ramp loop=&tune 1 .4 0
&fade    ramp edge loop=8m 0 1                     # in over four bars, then 1 for good  today: none
&swell   ramp edge loop=2m%8m .2 1                 # up over a bar, held, again every 8  today: none
&seq     over=&key helix=2 step=8n%12 0 2 4           # up a third a lap, back after four   today: &c &c^2 &c^4 &c^6
&intro   over=&key rest step=8n 7 4 2 0               # a phrase once, then nothing         today: none
&arc     ramp mirror loop=1m .2 .5 1                  # out and back: .2 .5 1 .5 .2 …       today: ramp wrap step=1m*3 .2 .5 1 .5
&sine    smooth loop=5 -.1 .1                         # a sine vibrato: the smoothest between  today: none

## the reader's lookup: over=&t climbs (the helix), over=&t%n comes round after n laps
&high    over=&key step=8n 7 9 11                     # the octave above                    today: the same
&folded  over=&key%1 step=8n 7 9 11                   # one lap: the octave of 0 2 4        today: a key with cycle=1
&two     over=&key%2 step=8n 7 9 11 14 16 18          # two laps, then round                today: a key with cycle=2

## the fill: written, or by chance, drawn each lap as dice are
&drift   hold step=1m seed=2 white(8, .4..1)          # new draws every eight bars          today: none
&steady  hold step=1m%8m seed=2 white(8, .4..1)       # restarted each lap: the same eight  today: loop=&bar/32 white(8, …)
&wander  ramp step=8n seed=3 brown(64, .08, 0..1)     # a new walk each lap, ramping home   today: none
&walk    ramp helix step=8n seed=3 brown(64, .08, 0..1)   # (c) it goes on, folding at 0 and 1   today: none

&lead   s=saw loop=C4 lpf=400..3000 * &walk env=&(map=adsr .01 .2 .6 .2)
&bass   s=tri loop=C2 env=&(map=adsr .01 .3 .7 .2)
&pad    s=saw loop=C3 lpf=300..1800 * &turn * &wob env=&(map=adsr 1 .5 .8 2)
&root   over=&key step=2n 0 -3
&chords over=&key step=1m [0,2,4]
&out [(&tune + &vib) * &lead * &pluck * &fade * .3, (&intro + &sine) * &lead * .2, &echo * &lead * .15,
      &seq * &lead * .1, &high * &lead * .05, &folded * &lead * .05, &two * &lead * .05,
      (&chords + &changes) * &pad * &dice * &swell * &arc * .1, (&root + &changes) * &bass * &drift * &steady * .4]
```

### The same piece today

What today's language can say of it, compiled by the docs' check. `&fade`, `&swell`, `&wob`, `&drift` and `&walk` have no
spelling, `&wander` here is today's fixed walk, and two lines need `loop=` only to break a tie (`&changes`, `&dice`).

```cells
&bar meter("4/4") step=&tempo
&tempo step=96bpm
&key scale(minor, &tonic)
&key1 scale(minor, &tonic) cycle=1
&key2 scale(minor, &tonic) cycle=2
&tonic A
&m 0 2 4 2 7 4 2 0
&c 0 2 4
&tune over=&key step=8n &m
&echo over=&key step=8n &m[-1:] &m[:-1]
&turn ramp step=1m 0 .25 .5 .75 1 .75 .5 .25
&changes loop=&bar/32 0 0 -5 0 5 0 -5 0
&dice loop=&bar/4 [.4|.6|.8|1]
&vib ramp loop=5 0 .1 0 -.1 0
&pluck ramp loop=&tune 1 .4 0
&seq over=&key step=8n &c &c^2 &c^4 &c^6
&high over=&key step=8n 7 9 11
&folded over=&key1 step=8n 7 9 11
&two over=&key2 step=8n 7 9 11 14 16 18
&steady loop=&bar/32 seed=2 white(8, .4..1)
&wander ramp step=8n seed=3 brown(64, .08, 0..1)
&lead s=saw loop=C4 lpf=400..3000 * &wander env=&(map=adsr .01 .2 .6 .2)
&bass s=tri loop=C2 env=&(map=adsr .01 .3 .7 .2)
&pad s=saw loop=C3 lpf=300..1800 * &turn env=&(map=adsr 1 .5 .8 2)
&root over=&key step=2n 0 -3
&chords over=&key step=1m [0,2,4]
&out [(&tune + &vib) * &lead * &pluck * .3, &echo * &lead * .15, &seq * &lead * .1, &high * &lead * .05, &folded * &lead * .05, &two * &lead * .05, (&chords + &changes) * &pad * &dice * .1, (&root + &changes) * &bass * &steady * .4]
```

## What it moves

Each re-counted when its rung is built:
- **(a):** every `loop=` line that isn't a voice and has no `ramp` gains `hold` (about 5: korobeiniki's two, band-pass,
  effects, patchbay, and any in fragments); a voice's `loop=A4` is a lap rate already, its waveform's, and stays.
- **Ends:** the 2 shapes per note gain `edge` (the same sound); the 2 jumping LFOs and style's `&turn` glide where
  they jump (a sound change); the 3 one-way ramps in the docs gain `edge`; `wrap`'s 3 lines lose the word.
- **Lookup:** nothing by default (seam 1). The 3 `cycle=` uses on turning keys become a restart in their clock.
- **Time offsets:** nothing (seam 2).
- **`%` on taps:** the 29 `cycle=` lines on taps, all in the fragments (the claves, the charleston stabs, the build and the
  outro, Pachelbel's harmony).
- **Chance:** *noises*' 3 lines, unless restarted every lap (seam 3).

## Open (the owner's)

- **The words:** `hold`, `ramp`, `smooth`; `circle`, `mirror`, `helix`, `edge`, `rest`; `>>` for a time offset. Events after
  their lap: `rest` is silence, `edge` the last note sustained, so the earlier open question has a word each.
- **`%n` or `$`** for a lookup that comes round (above), and what `%` counts in a clock (a tap, or the driver's ticks).
- **`[<<n]` on a braid of numbers:** today it climbs, under the shape it doesn't (no example reads one).
- **Mirror's ends:** each end once (`0 1 2 1 0`, no flat step under `ramp`, proposed) or twice (`0 1 2 2 1 0`, Strudel's
  `palindrome`, a lap forward and a lap back).
- **`error` beyond:** for a lookup with no outside (a kit's fifth drum), checked where the index is written; never on time.
- **The between rules besides these:** `next` (b), `mid`, `min`, a rest; none has a use in the library yet.
- **S1 and a modulator:** reading a signal by what it plays, not by its spelling, before F2 can be a Normalise rule.
