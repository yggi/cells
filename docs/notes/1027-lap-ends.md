# Lap ends: a cell is a table read at a phase

Date: 2026-12-04 · Status: open (a proposal for the owner; (a) and (c) decided, (b), `%` and (d) open) · Issue: [#1027](https://github.com/yggi/cells/issues/1027) (#26, #1021, #27's F2)

**The question.** `loop=`, `step=`, `ramp`, `wrap`, `shift=`, `stride=`, `cycle=` and the noises arrived one at a time, and
each welded together choices that are independent. Is there a cleaner shape under them? **The answer proposed:** a cell that
moves is a table read at a phase, and six choices say how. Each choice gets one spelling, and the lap's end, which has six
spellings today, gets a default by what drives the phase.

## One formula

```text
value(t) = read( table, phase(t) )
phase(t) = shift + stride · ticks(t)          ticks from a clock, in steps or in laps
read     = interpolate (held | ramped) + what the lap does at its end + map= (another lookup)
```

`over=` and `map=&curve` are the same operation again: a table looked up through another.

| choice | spelled today |
|---|---|
| **the clock's unit:** a phase per step or per lap | `step=` / `loop=`; only `step=` takes a tap (`loop=8m` is an error) |
| **offset and increment** | `shift=`, `[<<n]`, `^n`, `stride=`; slices rotate without climbing |
| **the fill** | the written braid, generators, `white`/`pink`/`brown` (fixed tables), `[a\|b]` and `x?` (drawn again each lap) |
| **interpolation** | `ramp` (`map=lin` before #782) |
| **the lap's end** | climb a lap (a shift, `over=` past the end), `cycle=n`/`1`/`0`, plain repeat (a melody), `wrap`, brown's fold and bridge, a tap cut at the bar line |
| **the role:** starts notes, or a signal | inferred: the finest `step=` line starts notes, coarser ones hold under it; `loop=` never starts notes |

## The debt, measured

At `d9f90d5`, by compiling small texts and counting the library:

1. **`loop=` welds three choices:** the unit (per lap), the role (a signal) and, as `loop=&tune`, a restart on every note.
   Korobeiniki's `&changes loop=&bar/32 … # a bar each` uses it only to break a tie: as `step=1m`, the compile refuses two
   lines starting notes on one voice at one rate. A line of levels under chords meets the same tie (the piece below, `&dice`).
2. **`ramp` is ignored, silently, on a line that starts notes:** `&vib ramp step=4 0 1` added to a melody plays 16 notes
   with no glide.
3. **`wrap` patches a missing choice, and the library works round it:** of 46 `ramp loop=` lines, 42 repeat their first
   value at the end (`ramp loop=5 0 .1 0 -.1 0`): a wrap by hand, which holds the last fifth of every vibrato flat. None
   writes `ramp wrap loop=`; `wrap` is written 3 times, all on `step=`. Of the other 4, two are a shape per note
   (`loop=&tune`, `loop=&song`) and two are LFOs that jump at each lap (cellscape `.1 .9 .2`, baustelle `.2 1 .4`).
4. **A lap's end has six spellings,** and within one cell they disagree: a melody that repeats doesn't climb, the same melody
   under `shift=1` does (`0 2 4` plays D E C′, its slice rotation `&a[1:] &a[:1]` D E C).
5. **Two rules for chance:** the noises are fixed tables that repeat each lap; `[a|b]` draws again each lap. Decision 109
   bridges the walk so its repeat doesn't jump, because no lap end lets it go on.
6. **S1 reads a modulator by its spelling,** so a respelled clock is refused where its events agree to 1e-9 s (#27's F2).

## Decided (the owner, 2026-12-03)

- **(a) `loop=` is a unit only.** `loop=r` is `step=r·k`, and both take taps. The role is a reading word: bare for events,
  `hold` for a held signal, `ramp` for a ramped one. A signal never starts notes, and `ramp` on a line that does is an
  error rather than a silence. This is option C of decision 068 §4, which waited for the ramp to have a spelling of its own;
  #782 gave it one.
- **(c) The true walk, now:** a table drawn again each lap that carries. It completes the grid below.

## What a lap does at its end

A table `0 .5 1` read with `ramp`, three steps a lap:

| lap end | lap 1 | lap 2 | in a line |
|---|---|---|---|
| **repeat** | 0 ↗ .5 ↗ 1 — 1 | jumps to 0 ↗ .5 ↗ 1 — 1 | each lap is lap 0 again; the last step has nothing to ramp to, so it stays flat, then jumps |
| **round** (periodic) | 0 ↗ .5 ↗ 1 ↘ | 0 ↗ .5 ↗ 1 ↘ | the table is a circle: the last step ramps to the first (today's `wrap`) |
| **once** (hold) | 0 ↗ .5 ↗ 1 — 1 | — 1 — 1 … | the last value stays until a restart |
| **carry** | 0 ↗ .5 ↗ 1 ↗ | 1.5 ↗ 2 ↗ 2.5 ↗ | each lap is lap 0 moved by the lap's span |

- **Round and repeat play the same values;** they differ only under `ramp`, at the seam.
- **Once holds until the clock restarts it:** a shape per note (`loop=&tune`) at the next note; a restart in the clock
  (`%`, below) every so many bars; no restart, never: it plays once (a fade-in that stays). Called `once` here so that
  `hold` stays the reading word.
- **Carry moves by the span, the sum of the lap's intervals:** 12 for a major scale's scan, an octave for a pitch read
  through a key, its own drift for a walk (the next lap starts a step past where this one ended). A negative span
  descends. A table of plain values has none: `carry=n` gives one, and carry without a span is an error, not a runaway.
- **Fill × lap end** is the whole grid:

| | repeat / round | carry | once |
|---|---|---|---|
| **fixed** | a melody, an LFO | a scale's helix, a sequence | an envelope, a fade |
| **drawn each lap** | `[a\|b]`, `x?` | the true walk (c) | one draw, held |

## The wrong end, heard

| material | repeat | round | once | carry |
|---|---|---|---|---|
| vibrato `ramp loop=5 0 .1 0 -.1` | ✗ flat at −.1, then a jump (why 42 lines add a trailing `0`) | ✓ | wobbles once, then stays bent: out of tune | no span: an error; with one, a siren, out of hearing in about 20 laps |
| filter LFO `.1 .9 .2` | a tick at each lap (cellscape and baustelle today) | ✓ | sweeps once, then sits at .2 | creeps up until the range clamps it: the filter opens and stays open |
| a shape per note `loop=&tune 1 .4 0` | the lap is the note: as once | ✗ glides 0→1 at each note's end, a swell into the next onset | ✓ | no span |
| a fade `ramp loop=… 0 .33 .67 1` | a saw: rises, drops, rises | ✗ a triangle | ✓ in once, then stays | past 1: louder each lap, dangerous on a gain |
| a melody `0 2 4` | ✓ | the same without a glide; with one, the last note slides into the first (a sliding bass) | plays once; then silence or the last note sustained (a rule to choose) | with `carry=2`, `0 2 4 \| 2 4 6 \| 4 6 8`: a sequence; `cycle=4` brings it back |
| a scale read by `over=` | degree 7 is degree 0 again: one octave (today's `cycle=1`) | as repeat | every degree past 6 plays the 7th | ✓ the helix (today's default) |
| a walk `brown(64, .08)` | ✓ today: the same 64 values each lap, bridged | glides across the bridge | walks once, then stops | fixed: the same wander a drift higher each lap, a staircase; drawn each lap: the true walk |

A wrong end is most often the same sound (round against repeat without a ramp), then a small artifact (a tick, a glide at a
note's end); the dangerous one is carry where there is no span or on a gain, and defining the span makes most of those errors.

## (b) The default lap end (open)

- **B1, one default (repeat), the rest written.** One rule, read locally. But the common case pays a word, and the library
  shows nobody pays it (0 of 44 free-running ramp loops write `wrap`; 42 duplicate their end); and tables already carry by
  default, so B1 isn't one rule today either.
- **B2, by kind** (a signal round, a note line repeat, a table carry, a shape per note once). Right without a word, but
  meaning by context (#1021): changing `loop=5` to `loop=&tune` would flip a line from round to once, and the laws and
  S1 must work out what each cell is.
- **B3, by what drives the phase (recommended).** Time comes round: a phase from `step=` or `loop=` is round, which is
  repeat without a ramp. An index carries: a value read through a table, a shift. `once` and `carry` on time are written,
  and a restart is written in the clock. Nothing is inferred; tables don't change; the 42 vibratos sound the same, and may
  drop their duplicated end on purpose; `wrap` retires. What it costs, each listed before it is built:
  - the 2 shapes per note (waveforms, lullaby) gain `once`, which Migrate writes and which sounds the same;
  - the 2 jumping LFOs (cellscape, baustelle) glide instead of jumping: a sound change, the owner's;
  - ramps whose ends differ and that mean one way (the docs' `0 .33 .67 1`, `0 1`) gain `once`; a ramp that rises
    and drops, a saw, is `saw(n)` or needs a `repeat` word;
  - style's `&turn ramp step=1m 0 … .25` glides its last bar back to 0 where today it holds it and jumps.

## `%`: a restart in the clock (open)

`cycle=` has three jobs today: the carry's modulus on a table (absent unbounded, `1` a circle, `n` laps, `0` a constant:
the examples' 3 uses, cycle and pertonos), a tap's restart in bars (`&clave step=16n cycle=2`, 29 lines of the fragments), and a unit in a rate (`step=cycle(&x)`). A restart
written in the clock, beside `*` and `/`, takes the second:

```text
&kick step=16n%1m 36 …                  # today: step=16n cycle=1 (cut at 7/8's bar line)
&harm step=1m%4m [0,2,4] [3,5,7] …      # today: step=1m cycle=4
&wob  ramp loop=3%1m 0 1                # new: 3 Hz, restarted on every bar
&x    loop=&bar%2 …                     # a lap per step of &bar, restarted every two of them
```

- **For:** once's "until when" has a spelling; time lives in the clock; a restarted LFO is new; `cycle=` keeps one job,
  the carry's modulus (and could become `carry%n`, so `%` reads "comes round after" everywhere).
- **Against:** a new operator, with a rule for what it counts: `&bar%2` counts the driver's ticks, `3%1m` needs a
  duration, so `%` takes a tap or a count of the driver's ticks, and that choice is named. Strudel has no twin (its
  nearest, `restart` and `reset`, take triggers). The 29 taps' `cycle=` lines in the fragments migrate.

## (d) `shift=` on a time line (open)

`shift=` moves two phases at once: which step comes first (time) and which octave (an index, with carry). Measured:
`&m step=1 shift=1 0 2 4` plays D E C′, `&a[<<1]` E₂ C D, the slice `&a[1:] &a[:1]` D E C.

- **D1, keep it.** An index offset, so it carries, as B3 says. Inversions (`[0,2,4] shift=1` is 2 4 7), modes that rise,
  the 14 `[<<` canon voices (canon, pachelbel, pertonos, cellscape) keeping their order; music theory's rotation with the
  octave. But `shift=3` on three steps is the line an octave up, not itself; it isn't Strudel's `early`; drum hits don't
  climb, so what it does depends on the values; a time rotation is only a slice.
- **D2, time comes round.** "The same line started later", as Strudel and as B3's time. But the 18 uses change sound, and
  inversion loses its spelling.
- **D3, split them (recommended).** `shift=` and `[<<n]` stay index operations, which climb; a time offset joins the
  clock beside `*`, `/` and `%` and comes round (`step=8n>>1` here; its spelling is the owner's). Nothing moves; the
  braid's operations are the index's and the clock's are time's, which is the lookup's own split. One more operator.

## (c) The true walk: its one cost

A walk drawn each lap and carried has no seam, so 109's bridge goes. Each lap's draws are a function of the seed and the
lap, so no host holds state; but where lap L starts depends on every lap before it, and since the walk folds at its range's
ends the laps can't simply be added: reading lap L costs n·L draws (about 350,000 in a day at four steps a second, cheap
with a memo). This is 109's "accumulating series", which it set aside as a new core kind; (c) takes it.

## The piece: every combination, proposed

The basis for the discussion. Each line says what it shows, and what it is written as today. The proposed syntax doesn't
compile; its words (`once`, `carry=`, `redraw`, `%`, `>>`) are placeholders until the owner names them.

```text
# Lap ends: one piece, each combination (proposed, #1027)
&bar meter("4/4") step=&tempo
&tempo step=96bpm
&key scale(minor, &tonic)
&tonic A
&m 0 2 4 2 7 4 2 0

## the clock: step= and loop= are units, both take taps; % restarts; >> moves in time (D3)
&tune    over=&key step=8n &m                       # events; time comes round        today: the same
&echo    over=&key step=8n>>1 &m                    # a step later, round: no climb   today: &m[-1:] &m[:-1]
&inv     over=&key step=8n shift=1 &m               # an index offset: 0 climbs to 7  today: the same
&turn    ramp loop=8m 0 .25 .5 .75 1 .75 .5 .25     # a turn of eight bars, round     today: ramp step=1m (holds its last bar, jumps)
&wob     ramp loop=3%1m 0 1                         # 3 Hz, restarted every bar       today: none

## the reading: bare = events, hold = a held signal, ramp = a ramped one; a signal starts no notes
&changes hold step=1m 0 0 -5 0 5 0 -5 0             # bends what sounds, a bar each   today: loop=&bar/32
&dice    hold step=1m [.4|.6|.8|1]                  # a level a bar, under the chords today: loop=&bar/4
&vib     ramp loop=5 0 .1 0 -.1                     # round: no flat fifth            today: ramp loop=5 0 .1 0 -.1 0

## the lap's end on time: round (the default), once, carry
&pluck   ramp once loop=&tune 1 .4 0                # a shape per note, held to the next   today: ramp loop=&tune 1 .4 0
&fade    ramp once loop=8m 0 1                      # in over four bars, then 1 for good   today: none
&swell   ramp once loop=2m%8m .2 1                  # up over a bar, held, again every 8   today: none
&seq     over=&key step=8n carry=2 cycle=4 0 2 4    # up a third each lap, back after four today: &c &c^2 &c^4 &c^6

## the lap's end on an index: carry (the default, the helix); cycle=1 a circle
&high    over=&key step=8n 7 9 11                   # past the scale: the octave above      today: the same
&circle  scale(minor, &tonic) cycle=1
&folded  over=&circle step=8n 7 9 11                # the circle: the octave of 0 2 4       today: the same

## the fill: fixed, or drawn each lap (redraw)
&drift   hold step=1m seed=2 white(8, .4..1)        # fixed: the same eight every 8 bars    today: loop=&bar/32
&wander  ramp step=8n seed=3 brown(64, .08, 0..1)   # a fixed walk, round, bridged (109)    today: the same
&walk    ramp step=8n seed=3 redraw carry brown(64, .08, 0..1)   # (c) never repeats, folds at 0 and 1   today: none

&lead   s=saw loop=C4 lpf=400..3000 * &walk env=&(map=adsr .01 .2 .6 .2)
&bass   s=tri loop=C2 env=&(map=adsr .01 .3 .7 .2)
&pad    s=saw loop=C3 lpf=300..1800 * &turn * &wob env=&(map=adsr 1 .5 .8 2)
&root   over=&key step=2n 0 -3
&chords over=&key step=1m [0,2,4]
&out [(&tune + &vib) * &lead * &pluck * &fade * .3, &echo * &lead * .15, &inv * &lead * .1, &seq * &lead * .1,
      &high * &lead * .05, &folded * &lead * .05, (&chords + &changes) * &pad * &dice * &swell * .1,
      (&root + &changes) * &bass * &drift * .4]
```

### The same piece today

What today's language can say of it, compiled by the docs' check: `&fade`, `&swell`, `&wob` and `&walk` have no
spelling, and `&wander` stands in for `&walk`. Two lines need `loop=` only to break a tie (`&changes`, `&dice`).

```cells
&bar meter("4/4") step=&tempo
&tempo step=96bpm
&key scale(minor, &tonic)
&circle scale(minor, &tonic) cycle=1
&tonic A
&m 0 2 4 2 7 4 2 0
&c 0 2 4
&tune over=&key step=8n &m
&echo over=&key step=8n &m[-1:] &m[:-1]
&inv over=&key step=8n shift=1 &m
&turn ramp step=1m 0 .25 .5 .75 1 .75 .5 .25
&changes loop=&bar/32 0 0 -5 0 5 0 -5 0
&dice loop=&bar/4 [.4|.6|.8|1]
&vib ramp loop=5 0 .1 0 -.1 0
&pluck ramp loop=&tune 1 .4 0
&seq over=&key step=8n &c &c^2 &c^4 &c^6
&high over=&key step=8n 7 9 11
&folded over=&circle step=8n 7 9 11
&drift loop=&bar/32 seed=2 white(8, .4..1)
&wander ramp step=8n seed=3 brown(64, .08, 0..1)
&lead s=saw loop=C4 lpf=400..3000 * &wander env=&(map=adsr .01 .2 .6 .2)
&bass s=tri loop=C2 env=&(map=adsr .01 .3 .7 .2)
&pad s=saw loop=C3 lpf=300..1800 * &turn env=&(map=adsr 1 .5 .8 2)
&root over=&key step=2n 0 -3
&chords over=&key step=1m [0,2,4]
&out [(&tune + &vib) * &lead * &pluck * .3, &echo * &lead * .15, &inv * &lead * .1, &seq * &lead * .1, &high * &lead * .05, &folded * &lead * .05, (&chords + &changes) * &pad * &dice * .1, (&root + &changes) * &bass * &drift * .4]
```

## What it moves

Counted at `d9f90d5`, before any rung; each is re-counted when its rung is built:
- (a): every `loop=` line that isn't a voice and has no `ramp` gains `hold` (about 5: korobeiniki's two, band-pass,
  effects, patchbay, and any in fragments); a voice's `loop=A4` is a lap rate already, its waveform's, and stays.
- B3: the 2 shapes per note gain `once`; the 2 jumping LFOs and style's `&turn` glide where they jump; the 3 one-way
  ramps in the docs gain `once`.
- `%`: the 29 `cycle=` lines on taps, all in the fragments (the claves, the charleston stabs, the build and the outro,
  Pachelbel's harmony); the examples' 3 are a table's modulus and stay.
- D3: nothing.

## Open, besides (b), `%` and (d)

- **The words:** `once` (against `hold`, the reading), `carry=n`, `redraw`, `>>`, and whether `repeat` (a ramp that
  jumps, a saw) needs one.
- **A melody once:** after its lap, silence or its last note sustained.
- **S1 and a modulator:** reading a signal by what it plays, not by its spelling (needed before F2 can be a Normalise rule).
