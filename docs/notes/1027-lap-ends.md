# Lap ends: a cell is a table read at a phase

Date: 2026-12-04 · Status: open (a proposal for the owner; (a) and (c) decided, the shape below proposed) · Issue: [#1027](https://github.com/yggi/cells/issues/1027) (#26, #1021, #27's F2)

**The question.** `loop=`, `step=`, `ramp`, `wrap`, `shift=`, `stride=`, `cycle=` and the noises arrived one at a time, and
each welded together choices that are independent. Is there a shape under them where each choice is made once, every
combination means something, and a wrong one can't be written? **The proposal:** three slots a cell declares (its clock, its
reading, its ends), one a reader sets (how it looks a table up), and a word or a value in each.

## One formula

```text
value(t) = read( table, phase(t) )
phase(t) = offset + increment · ticks(t)      ticks from a clock, in steps or in laps
read     = between steps (held | ramped) + past the end (circle | helix | segment) + map= (another lookup)
```

`over=` and `map=&curve` are the same operation again: a table looked up through another. Two phases reach "past the end":
**time**, when a cell's own lap runs out, and **an index**, when a reader asks a table for an entry beyond its last. They
are the same question, and the language answers them in different places today.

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

## The shape: what a cell declares, what a reader sets

**A cell owns its time; a reader owns its lookup.** A cell's clock, how it moves between its values and what its lap does
when it runs out are the same for every reader, so the cell declares them. Whether a lookup past a table's end climbs is
a question one reader asks and another may not, so the reader sets it.

| slot | who | choices (exclusive) | spelled | default |
|---|---|---|---|---|
| **clock** | the cell | a rate in steps, or in laps | `step=…` / `loop=…`: a rate, a tap or a driving cell; in the chain `*n` `/n`, `%d` (restart every d), `>>d` (start d later) | none: a cell with no clock is a table |
| **reading** | the cell | events · a held signal · a ramped signal | bare · `hold` · `ramp` | events |
| **ends** (in time) | the cell | circle · helix · segment | bare · `helix=span` (or `helix` on a walk) · `segment` | circle |
| **turn** (an index motion) | the cell | where the table starts, how far a step turns it | `shift=n`, `stride=n` | 0, 0 |
| **lookup** (ends by index) | the reader | climb a lap · come round after n | `over=&t` · `over=&t%n` | climb (the helix) |
| **pick, offset, transpose** | the reader | as today | `&t[i]`, `&t[$i]`, `&t[<<n]` (time, no climb), `^n`, `^$n` | |

**The ends, defined** on a table `0 .5 1`, three steps a lap, read with `ramp`:

| ends | lap 1 | lap 2 | past the end is |
|---|---|---|---|
| **circle** | 0 ↗ .5 ↗ 1 ↘ | 0 ↗ .5 ↗ 1 ↘ | the start again; under `ramp` the last step ramps to the first (today's `wrap`); held, it is a plain repeat |
| **helix=1** | 0 ↗ .5 ↗ 1 ↗ | 1 ↗ 1.5 ↗ 2 ↗ | the start moved by the span; a negative span descends; a walk's span is its own drift |
| **segment** | 0 ↗ .5 ↗ 1 — | — 1 — 1 … | the last value, until a restart: the next note of a driver (`loop=&tune`), a `%` in the clock, or never |

**What each word takes.** Bare: `hold`, `ramp`, `segment`, and `helix` on a walk (`brown`, whose span is its own).
A value: `helix=span` on anything else (no span, no helix: the bare word doesn't parse there), `step=`/`loop=` (with
`%d` and `>>d` inside), `shift=n`, `stride=n`, `seed=n`, and `%n` on a lookup.

**Every combination means something:**

| reading \ ends | circle | helix | segment |
|---|---|---|---|
| **events** | a melody, a groove | a sequence: `helix=2`, up a third each lap | a phrase once (an intro), then silence |
| **hold** | chord changes, a sample-and-hold | a stepped key walking up | a stepped riser that stays |
| **ramp** | an LFO, a vibrato | an endless glissando; the true walk | a fade; an envelope (per note with `loop=&tune`) |

| | circle | helix | segment |
|---|---|---|---|
| **with a restart `%`** | realigned on it (an LFO restarted each bar) | climbs, then back to the start (today's `cycle=n` on a turn) | retriggered (a swell every 8 bars) |
| **a fill by chance** | new draws each lap (dice, a sample-and-hold) | the walk goes on (c) | one draw, held |

**What can't be written any more:** a ramp that starts notes (one reading); a carry with no span (`helix` needs one);
once with carry, round with once (one ends); `cycle=` without a carry, `wrap` without a ramp, `redraw` on a written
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

| material | circle | helix | segment |
|---|---|---|---|
| vibrato `ramp loop=5 0 .1 0 -.1` | ✓ | a siren, a span higher each lap, out of hearing in about 20 laps | wobbles once, then stays bent: out of tune |
| filter LFO `.1 .9 .2` | ✓ (today it jumps at each lap) | creeps up until the range clamps it | sweeps once, sits at .2 |
| a shape per note `loop=&tune 1 .4 0` | ✗ glides 0→1 at each note's end, a swell into the next onset | no use | ✓ |
| a fade `0 .33 .67 1` | ✗ a triangle (a saw is `saw(n)`, or `segment` restarted each lap) | louder each lap: dangerous on a gain | ✓ |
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
compile; the words (`hold`, `segment`, `helix`, `%`, `>>`) are placeholders until the owner names them.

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

## the cell's ends: circle (the default), helix=span, segment
&pluck   ramp segment loop=&tune 1 .4 0               # a shape per note, its end held      today: ramp loop=&tune 1 .4 0
&fade    ramp segment loop=8m 0 1                     # in over four bars, then 1 for good  today: none
&swell   ramp segment loop=2m%8m .2 1                 # up over a bar, held, again every 8  today: none
&seq     over=&key helix=2 step=8n%12 0 2 4           # up a third a lap, back after four   today: &c &c^2 &c^4 &c^6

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
&out [(&tune + &vib) * &lead * &pluck * &fade * .3, &echo * &lead * .15,
      &seq * &lead * .1, &high * &lead * .05, &folded * &lead * .05, &two * &lead * .05,
      (&chords + &changes) * &pad * &dice * &swell * .1, (&root + &changes) * &bass * &drift * &steady * .4]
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
- **Ends:** the 2 shapes per note gain `segment` (the same sound); the 2 jumping LFOs and style's `&turn` glide where
  they jump (a sound change); the 3 one-way ramps in the docs gain `segment`; `wrap`'s 3 lines lose the word.
- **Lookup:** nothing by default (seam 1). The 3 `cycle=` uses on turning keys become a restart in their clock.
- **Time offsets:** nothing (seam 2).
- **`%` on taps:** the 29 `cycle=` lines on taps, all in the fragments (the claves, the charleston stabs, the build and the
  outro, Pachelbel's harmony).
- **Chance:** *noises*' 3 lines, unless restarted every lap (seam 3).

## Open (the owner's)

- **The words:** `hold` and `ramp`; `circle`, `helix`, `segment`; `>>` for a time offset.
- **`%n` or `$`** for a lookup that comes round (above), and what `%` counts in a clock (a tap, or the driver's ticks).
- **`[<<n]` on a braid of numbers:** today it climbs, under the shape it doesn't (no example reads one).
- **A segment of events:** silence after its lap (proposed), or its last note sustained.
- **S1 and a modulator:** reading a signal by what it plays, not by its spelling, before F2 can be a Normalise rule.
