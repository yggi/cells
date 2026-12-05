# Lap ends, part 2: the syntax, one spelling per configuration

Date: 2026-12-04 · Status: open (a proposal for the owner; (a), mirror, the ramp's ends and refinements 3 and 4 decided; `edge`, `mirror` and a ramp that comes round built, 2026-12-05) · Issue: [#1030](https://github.com/yggi/cells/issues/1030) (epic [#1027](https://github.com/yggi/cells/issues/1027); the engine is [#1029](https://github.com/yggi/cells/issues/1029), [1029-lap-engine.md](1029-lap-engine.md))

**The question.** Over part 1's engine, a cell's inner and outer phase, its clock and a reader's lookup are each a choice. How
are they written so that each choice is made once, every combination means something, and a wrong combination can't be
written at all? The core they spell, `value(i)` with its inner and outer rules, is [part 1's](1029-lap-engine.md#the-core-valuei).

## Decided (the owner, 2026-12-03)

- **(a) `loop=` is a unit only.** `loop=r` is `step=r·k`, and both take taps. The role moves to a reading word. This is
  option C of decision 068 §4, which waited for the ramp to have a spelling of its own; #782 gave it one.
- **(c) The true walk, now:** a walk that draws each lap and carries. It completes the grid below.
- **Mirror joins the ends** (the owner, 2026-12-04), from the owner's list of what a braid does outside its range: error
  (you can't go there), 0 (a constant everywhere: `rest`), edge, circle, palindrome (`mirror`), helix.

## Decided and built (the owner, 2026-12-04 and 12-05)

- **A ramp comes round by default**, as an audio-rate wave always did; **`edge`** holds its last value to the lap's end
  instead; **`wrap` is gone**, an error that says so. No release stages it with a warning: breaking changes are accepted
  before 1.0 ([#1039](https://github.com/yggi/cells/pull/1039), `changes/ramp-edge.md`). The four circles of
  [#1036](https://github.com/yggi/cells/pull/1036) are `ramp` alone now; the three edges (baustelle, the two per-note
  envelopes) and every fragment or doc whose last value isn't its first write `edge`; none sounds different.
- **Mirror's ends are the reading's** (refinement 3): held steps reflect at the end (`0 1 2 2 1 0`), ramped posts at the
  last one, coming round (`0 1 2 1`). With `edge`, or on a generator, an error for now; on `loop=`,
  there and back in one lap (`changes/helix.md`) ([#1040](https://github.com/yggi/cells/pull/1040), the tutorial's *Mirrors*).
- **The onsets stay the cell's** (refinement 4, as recommended below): `ramp` on a line that starts notes warns where it
  is written, pointing to `glide=` (#1039).
- **The dot reads a digit** (decision 111): `&bar.beat`, `&bar.pulse`, `&line.step`, 0-based, never implied
  ([#1038](https://github.com/yggi/cells/pull/1038), the tutorial's *Digits*). `.bar` and `.lap` grow, so they wait on
  the helix.
- **`%` says where a thing comes round; `cycle=` retires** ([decision 113](../decisions/113-lap-ends.md),
  `changes/percent.md`): `%n` after a clock restarts it, its own steps (`step=cycle(&theme)%12`) or a tap's bars
  (`step=16n%2m`, `step=1m%4`); `%n` after a table read through bounds the lookup, the reader's own (`over=&key%2`, `%0`
  the first entry). B3 and D3 as recommended; rest is `laps=`. The corpus's 34 lines are migrated and sound the same.
- **`helix=span`** (`changes/helix.md`, the tutorial's *Helix*): each lap span higher, held or ramped, starting again
  under a restart; `ramp helix=12` is the saw; `.bar` and `.lap` are held 0s on a helix of 1. The true walk (bare
  `helix` on `brown`) waits on draws per lap.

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
&changes hold loop=&bar/32 0 0 -5 0 5 0 -5 0
&dice hold loop=&bar/4 [.4|.6|.8|1]
&vib ramp loop=5 0 .1 0 -.1 0
&pluck ramp loop=&tune 1 .4 0
&seq over=&key step=8n &c &c^2 &c^4 &c^6
&high over=&key step=8n 7 9 11
&folded over=&key1 step=8n 7 9 11
&two over=&key2 step=8n 7 9 11 14 16 18
&steady hold loop=&bar/32 seed=2 white(8, .4..1)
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
  **Built 2026-12-05:** nine lines gained `hold` (korobeiniki's two changes, band-pass, effects' pitch, two vibratos
  in the docs, three in this note); a wave's `loop=` (20 Hz and up) is its frequency, as a voice's, and takes none.
  None sounds different (`changes/loop-rate.md`).
- **Ends:** the 2 shapes per note gain `edge` (the same sound); the 2 jumping LFOs and style's `&turn` glide where
  they jump (a sound change); the 3 one-way ramps in the docs gain `edge`; `wrap`'s 3 lines lose the word.
- **Lookup:** nothing by default (seam 1). The 3 `cycle=` uses on turning keys become a restart in their clock.
- **Time offsets:** nothing (seam 2).
- **`%` on taps:** the 29 `cycle=` lines on taps, all in the fragments (the claves, the charleston stabs, the build and the
  outro, Pachelbel's harmony).
- **Chance:** *noises*' 3 lines, unless restarted every lap (seam 3).

## Refined by the engine (2026-12-04, proposed)

Part 1's core and inventory ([the algebra](1029-lap-engine.md#the-algebra-beyond-is-a-lap-map)) suggest four changes to
the shape above. None changes a sound by itself; the fourth revisits half of (a), so it is the owner's.

1. **Ends and turn are one slot, the lap map, in two halves.** The index half (`shift=`, `stride=`, `mirror`) and the
   value half (`helix=span`; an inversion; a decay) are independent, so every pair is a tiling (mirror with helix: out
   and back, a span higher each time; stride with an inversion). Circle is the empty lap map, `helix=0`. The pads
   (`edge`, `rest`, and `error` on a lookup) are the lap maps that forget, so they exclude the rest of the slot: the one
   exclusion left, and it is a fact about maps, not a rule to remember.
2. **What can be written is decided by the values' type,** not by a list: `ramp`, `smooth` and a helix need values with
   a difference (numbers, pitches, times); a rest needs a neutral; an inversion a centre. `helix=2` on a kit or `ramp`
   between drums is a diagnostic where it is written. The open question on `[<<n]` goes with it: it climbs where a span
   is given (a table read through `over=`), never because its values happen to be numbers.
3. **Mirror's ends are the reading's:** held steps reflect at n (`0 1 2 2 1 0`), ramped posts at the last post
   (`0 1 2 1 0`), one mirror of time. The open question closes with no word added.
4. **Onsets are the reader's, not a reading** (revisits (a)'s "bare for events"). For a cell, events and `hold` are the
   same `value(t)`; what differs is whether a voice takes its steps as notes. If that is the reader's, as the lookup is,
   the reading slot is between alone (`hold`, `ramp`, `smooth`), events × `ramp` stops being an empty corner and becomes a
   glide (notes started at each post, the pitch ramped between: portamento), and today's silent drop of `ramp` on a
   melody (the inventory's `outputs.ts` row) gets a meaning. It would change how the lines that write it sound, so they
   are to be counted before the owner decides. `loop=` a unit only, (a)'s main point, stands either way.

The shape with all four:

| slot | who | spelled | default |
|---|---|---|---|
| **clock** | the cell | `step=` / `loop=`, with `*n` `/n` `%d` `>>d` | none: a table |
| **between** | the cell | `hold` · `ramp` · `smooth` (a braid inside a step is the mini-notation's) | `hold` |
| **beyond: a tile** | the cell | index: `shift=`, `stride=`, `mirror`; value: `helix=span` (an inversion, a decay: if wanted) | circle |
| **beyond: a pad** | the cell | `edge` · `rest` (· `error`, a lookup's) | |
| **fill** | the cell | written · generated · drawn from (seed, lap) | written |
| **onsets** | the reader (4) | a voice takes a cell's steps as notes; a parameter takes its value | |
| **lookup** | the reader | `over=&t` (the table's own beyond), `%n` its laps bounded | the table's |

## The ten ramps that don't close

Today a `ramp` line ramps through its values, holds the last one for a step, and starts again: in part 1's terms, `edge`
restarted every lap. Of the 32 ramp lines in the examples, 22 end on their first value, and those read the same as a
circle. The other ten, read one by one:

| line | what it is | today, each lap | recommended |
|---|---|---|---|
| waveforms `&tri loop=C4 ramp 0 1` | the tutorial's "triangle" (unplayed: "try `&tri`") | **already a triangle:** an audio-rate wave is built by `wave.ts`, which ramps round the cycle (`points[(i + 1) % n]`); the first reading of this table was wrong | nothing to change |
| ricercar `&organ loop=C4 ramp 0 1` | the organ's wave | already a triangle, as `&tri` | nothing to change |
| style `&turn ramp step=1m 0 .25 .5 .75 1 .75 .5 .25` | the turn between two styles, bar by bar | rises and falls, holds .25 for a bar, jumps to 0 | **circle**: written as a triangle without its last 0 |
| noises `&space ramp step=1m pink(8, …)` | a pan, drifting | a bar flat, then a jump | **circle**: a pan that drifts doesn't jump |
| noises `&wander ramp step=8n brown(64, …)` | a filter, wandering | the walk is bridged at the seam already (decision 109) | **circle**: the bridge was the hand-written seam |
| cellscape `&sweep ramp loop=&bar/16 .1 .9 .2` | a filter sweep over 16 bars | 5⅓ bars flat at .2, then a step down to .1 | **circle**: one breath of a sweep, with no flat third |
| baustelle `&edge ramp loop=.37 .2 1 .4` | a grinder's filter | a third flat, then a cut | **edge** (keep): the cut is the tool's |
| waveforms `&pluck ramp loop=&tune 1 .4 0` | a volume per note | decays and stays at 0 until the next note | **edge** (keep): an envelope, restarted by each note |
| lullaby `&ring ramp loop=&song 1 .35 .1` | each note rings and fades | the same | **edge** (keep) |
| waveforms `&saw loop=C2 ramp` (0…11 of the grid) | the tutorial's saw | rises over 11/12 of a cycle and falls back over the last twelfth (`wave.ts` comes round) | **the phase:** a helix of span 12, restarted each lap, falls at once; it waits for #1030's spelling |

**Decided (the owner, 2026-12-04): as recommended.** Four circles, written `ramp wrap` then and `ramp` since #1039 (`&turn`, `&space`,
`&wander`, `&sweep`: [#1036](https://github.com/yggi/cells/pull/1036)); three edges kept; the saw when the helix can be
written. The two waves first recommended as circles were circles already: audio-rate waves (`wave.ts`) come round, while
control-rate ramps (`series.ts`) don't. That is one more inconsistency for part 1's inventory.

The 22 that close carry a flat last step, one value long: a vibrato `0 .3 0 -.3 0` holds 0 for a fifth of its period.
Written as a circle without the repeated 0 (`0 .3 0 -.3`), it becomes a pure triangle. That is a sound change too, a
cleanup the owner may want for the vibratos alone.

## Refinement 4, discussed: whose are the onsets?

The question is whether a cell says that its steps start notes (decision (a): bare for events, `hold` or `ramp` for a
signal), or whether the reader decides (refinement 4: a voice takes a cell's steps as notes, a parameter takes its value).

**For the reader:**
- **The reading slot is between alone.** `hold`, `ramp` and `smooth` with no empty corner, and the principle stays whole:
  the cell owns its time, the reader owns its use.
- **One cell, two uses.** A line could start a voice's notes and move a filter at once, without a second cell.
- **`ramp` on a melody gets a meaning:** a glide from each note to the next, instead of being dropped without a word.

**Against:**
- **A product commutes** (`a * b = b * a`, `mix.md`'s law, and the voice is whichever factor is a signal). In
  `(&tune + &vibrato) * &pluck * &square`, the reader is the mix, and nothing in it says which term's steps start the
  notes. If the cell doesn't say so, the mix must: by position (which breaks the law) or by a new mark (a new form, in
  every voice).
- **The glide exists already** on the voice: `glide=n` slides tied notes. A melody that glides is a voice's choice
  about how its notes join, which is where `glide=` puts it.
- **It revisits a decision,** and no line in the examples writes `ramp` on a line that starts notes, so it fixes
  nothing that is written today.

**Recommendation: keep the onsets on the cell, and take refinement 4's good half.**
- `ramp` (or `smooth`) on a line whose steps start notes becomes a diagnostic where it is written ("a line that starts
  notes is held; for a glide, `glide=` on its voice"), instead of being dropped without a word.
- The empty corner becomes a type error, as refinement 2 makes the others.
- If a cell-side glide is ever wanted, it is a fourth reading (events, ramped) and needs no reader. Nothing changes in
  how a piece sounds.

## Open (the owner's)

- **The words left:** `hold`, `smooth`; `helix`, `rest`; `>>` for a time offset (`ramp`, `edge` and `mirror` are built, and
  circle, the default, needs none). Events after their lap: `rest` is silence, `edge` the last note sustained, so the
  earlier open question has a word each; `edge` is a ramp's alone so far.
- **`%n` or `$`** for a lookup that comes round (above), and what `%` counts in a clock (a tap, or the driver's ticks).
- **`[<<n]` on a braid of numbers:** today it climbs, under the shape it doesn't (no example reads one). Refinement 2
  proposes the answer: it climbs where a span is given.
- **`error` beyond:** for a lookup with no outside (a kit's fifth drum), checked where the index is written; never on time.
- **The between rules besides these:** `next` (b), `mid`, `min`, a rest; none has a use in the library yet.
- **S1 and a modulator:** reading a signal by what it plays, not by its spelling, before F2 can be a Normalise rule.
