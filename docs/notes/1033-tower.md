# The tower: a position as a mixed-radix number

Date: 2026-12-04 · Status: open (a proposal; the engine's half built in [#1028](https://github.com/yggi/cells/pull/1028)) · Issue: [#1033](https://github.com/yggi/cells/issues/1033) (where [#1027](https://github.com/yggi/cells/issues/1027), lap ends, meets [#51](https://github.com/yggi/cells/issues/51), multiscale; the engine is [1029-lap-engine.md](1029-lap-engine.md), the syntax [1030-lap-sugar.md](1030-lap-sugar.md))

**The question** (the owner's, 2026-12-04). The tower of levels is a chain of `%`, so a position in a piece is a
mixed-radix number. How can we use that to express where an event is, in several units (hours, minutes, seconds; bar,
beat, tap), and in other nested systems (a note in a scale)? It would give cells a dot accessor. And the meeting of the
two epics, lap ends and multiscale: is it the capstone?

**The short answer.** Yes. A position read through a tower of cells is a mixed-radix number:
- the **top digit is the lap**, the beyond rule;
- **each digit below is a child**, the braid between: a subdivision;
- **the last is a fraction** of the leaf it lands in.

One function reads the digits (`digits`) and one writes them back (`position`), for meters, clocks and scales alike.
The dot accessor reads a digit as a cell (`&bar.beat`, `&day.hour`, `&tune.degree`), and brackets are its inverse:
`&t[i]` goes down from an index to a value, and `&t.level` goes up from where a cell is to the digit it is on.

## One function, built

`src/engine/lap.ts` (#1028) has the tower as **a nested braid of widths**: a number is a leaf that wide, and a list is a
level whose children follow one another.

| tower | written | a position | its digits (lap, path, fraction) | read as |
|---|---|---|---|---|
| a bar of 7/8, 3+2+2, in pulses | `[[1,1,1],[1,1],[1,1]]` | 5.5 | 0, [2, 0], .5 | bar 0, beat 2, pulse 0, half-way |
| a day, in seconds | `uniform(24, 60, 60)` | 43 230.5 | 0, [11, 55, 30], .5 | 11:55:30.5 |
| the major scale, in semitones | `[2,2,1,2,2,2,1]` | 18 | 1, [3], .5 | octave 1, degree 3 (F), half its width up: F♯ |
| the same | | 19 | 1, [4], 0 | G, an octave up |

- **Laws** (in `lap.test.ts`, over random towers): `position(digits(x)) = x`. A flat tower's digits are a braid's inverse
  lookup over its prefix sums (`inverse`, the tap). A digit past its level's end carries into the level above, as the 9th
  degree is the 2nd an octave up.
- **A radix can depend on the digit above it.** In 7/8 grouped 3+2+2, the pulse digit runs to 3 under beat 0 and to 2
  under beats 1 and 2, which a list of radices can't say and a tree can. The major scale is the same: its degrees are
  two semitones wide, or one.
- **The meter already reads this way.** `clocking.ts` now computes a meter's step-to-time map and its inverse with
  `value` and `inverse` from the same module (with every event snapshot unchanged). A meter's levels (`meter("4/4")`'s
  `*.-.+.-.`, decision 072) are the tower; the taps `step=beat` and `step=16n` step when a digit changes.

## The same position in several units

One event, at 75.25 s in a piece of 4/4 at 120 bpm (a bar is 2 s), read through four towers:

| tower | digits | written as musicians or machines write it |
|---|---|---|
| hours, minutes, seconds | 0, 1, 15, .25 | 0:01:15.25 |
| frames at 25 a second (SMPTE) | 0, 1, 15, 6, .25 | 00:01:15:06 |
| bar, beat, sixteenth (0-based) | 37, 2, 2, 0 | 37.2.2 |
| the same, 1-based (a DAW's bar, beat, tick) | | 38.3.3 |

And a pitch, MIDI 66, in C major:

| tower | digits | written |
|---|---|---|
| the grid: octave, semitone | 5, 6 | MIDI 66 |
| the scale: octave, degree, alteration | 5, 3, +½ of the degree (1 semitone) | F♯4 (scientific, octave − 1), degree 4♯ (1-based) |
| D major, the same pitch | 5, 2, 0 | F♯ is D major's third degree, no alteration |

A note name is already a mixed-radix number (letter, accidental, octave). Read through a scale, the same pitch gets the
scale's own spelling: the alteration is what's left over after the degree, as a share of that degree's width. That is
also how a microtonal grid reads a pitch between two degrees.

## The dot accessor

**`&cell.level` is a cell: the digit at that level of where `&cell` is now.** Brackets read the braid down (an index to
a value); the dot reads the position up (a time or a pitch to its digits). The two are inverses: on a meter written as a scan,
`&bar[&bar.beat]` is the position at which the current beat starts.

| written | what it is | a use |
|---|---|---|
| `&bar.beat` | the beat of the bar it is on: 0, 1, 2, 3, held, stepping on each beat | an accent on the downbeat, a fill on beat 3 |
| `&bar.bar` | bars since the start | a section every 8 bars (`&bar.bar%8`) |
| `&bar.beat.phase` | how far into the beat, 0 to 1, ramped: a saw at the beat's rate | a sidechain duck, a swing read off it |
| `&bar.phase` | how far into the bar: today's `%1m` | "where am I in the bar after 2.5 beats" |
| `&day.hour`, `&day.minute` | the digits of a day clock | a radio that changes each hour (#576) |
| `&tune.degree`, `&tune.octave`, `&tune.alter` | the digits of the melody's pitch through its `over=` tower | a bass on the melody's degree; a second voice a third above in the key, not in semitones |
| `&song.section` | the form's digit | the form above the bar (#51) |

- **A tap is a digit's change.** `step=beat` is `step=&bar.beat` (a step each time the beat digit moves), and `step=16n`
  the same for the sixteenth's digit. The taps are already the levels' names (decision 040); the accessor makes them
  values as well as clocks.
- **A digit is a cell like any other.** It holds (it is a whole number until it changes); `.phase` ramps. It can be read
  through a table (`&accents over=&bar.beat`), driven by, summed, gated. `%` on a digit reads it modulo: `&bar.bar%4` is
  the bar within a four-bar phrase, `%` reading one more digit off the number.
- **Where the names come from.** A meter's levels have names already: bar, beat, pulse (decision 040), and the taps' note
  values. A clock's come from its units (d, h, min, s). A scale's are octave, degree, alter. A form's come from its
  levels as written (#51's form above the bar). A user's tower names its levels where it is written: open, below.

## Positions written as digits

A position written in a tower's own digits, read through the tower of the clock it is written against:

- **It exists once already.** `anchor=11.55` on a day clock is 11:55, hours.minutes (`time.md`).
- **Generalized:** `anchor=37.2.2` on a meter is bar 37, beat 2, sixteenth 2. A cue or a loop region could be `from=8.0`
  and `to=16.0`. A pitch could be a degree with its alteration in any key.
- **The separator is the question.** A dot inside a number is a decimal point; `anchor=11.55` reads it as digits only
  because the attribute says so. Two dots (`37.2.2`) are unambiguous, but one dot is not. `:` is taken (`&claves:0:.5`,
  a fragment's slots). This is the owner's.

## The capstone: where lap ends meet multiscale

The tower is the shape both epics were reaching for, seen from two sides:

1. **One structure, at every scale.** A tower is a nested braid (between: subdivision) under a lap map (beyond: the top
   digit's helix). A cell is a tower of one level. A meter is two (decision 072: `even` twice). A piece's form is the
   levels above the bar. #51's goal, "one shape at every level", is this structure, read at each digit.
2. **Two directions.** `value` and `position` go down the tower (digits to a position: playing). `digits` and `inverse`
   go up it (a position to digits: listening, analysing). The multiscale note's "Cell studio generates, GTTM analyses"
   is these two directions. The folder, the conversion, `findMeter` and the MIDI importer are all readers going up,
   and C7 (the conversion as a projection, #980) is the law that up then down gives a fixed point.
3. **The isometry condition is a tower nesting.** A level nests when the level above is a whole number of its laps; a
   tower is a tower (a tree) exactly when every level nests. Otherwise two levels come round together only at their
   least common multiple: a polymeter. That is a lint the engine can now state (#51's first step): for each cell driven
   by another, does it nest?
4. **Variation at every scale is the lap map at every digit.** The index half (rotation, retrograde) at the beat's digit
   varies a bar; at the section's digit it varies the form (decision 052's slot operators). The value half (a helix) at
   the bar's digit is a sequence, and at the section's digit a modulation.
5. **Pitch and time are one helix** (#51's goal). The octave is the pitch tower's lap, and the bar is the meter's. Hz and
   bpm are each the rate at the bottom of a tower. Stockhausen's continuum is one tower from the form down to a
   waveform: a voice `loop=C4` is the level below the pulse, `&song.section.phrase.bar.beat.pulse` and then the wave's
   lap.
6. **Chance and the walks are towers too.** Pink noise is a sum over a tower's levels (a draw per octave of rates); a
   walk is a helix whose span is drawn. A random choice keyed on (seed, lap) is keyed on a digit, and a choice made
   once a section is keyed on that digit.

**What the engine still needs:**
- towers whose widths are cells (a bend, a swing, a tempo curve: today's `bentSteps` and `swingIn`);
- named levels;
- the accessor compiled to a cell that reads `digits`;
- the nesting lint.

Each is a rung, after the owner's word on the spelling.

## Open (the owner's)

- **The separator** for written positions (`.` with two or more digits; something else), and whether digits are written
  0-based (as picks are: `&x[0]`) or 1-based (as musicians count bars and beats). One option: values 0-based and
  display 1-based, as a DAW does.
- **`.phase` and `%`:** `&bar.phase` is `%1m` read as a value; whether both stay.
- **Names for a user's own tower** (a form's sections and phrases): written where the tower is written, or taken from
  the levels' labels.
- **`step=beat` and `step=&bar.beat`:** one an alias of the other, or the tap respelled.
