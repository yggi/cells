# 156 · Every number moves

**Date:** 2027-01-01 · **Status:** proposed (built on the owner's "cover all of them for the next release, ideally in the context of a meaningful next step"; the spellings are this record's, his to overrule) · Issues: #1315, #1316, #1330, #1332, #1335, #1340, and item 2 of #1231

*Extends [143](143-processors-as-templates-of-lanes.md)'s point 3 (a generator's number moves at its lap) to every number that shapes a line; amends [081](081-swing-moved-at-the-bar-line.md) (a tap's swing is its meter's alone) and [123](123-the-instrument-interface.md) (a knob is live where it multiplies); completes [151](151-a-value-is-a-value.md).*

## Context

Six issues asked for the same thing in two places.
A lane of a sequencer could not move its length, swing by itself, lean its chances or set the level of one note of a chord.
A synth patch could not let its filter follow the note, multiply two oscillators, or turn a knob that goes through a curve, a depth and an offset, an envelope's time or a voice's level.
Each was a number the language had and would not move, or a product it had no meaning for.

## Decision

### Lanes

1. **A number that shapes a line moves at the line's lap,** wherever it stands: `x!&n`, `x@&n`, `x/&n`, `x(&k,&n,&r)`, `&x[<<&r]`, `&x[&r:]`, a generator's argument, its length included. The cell is stepped there (`step=cycle(&line)`) or is a sum of such cells and numbers. Each lap plays as the line with that lap's numbers written in, and is as long as they make it. Law L37.
2. **More hits than steps is every step:** `euclid(9, 8)` is `euclid(8, 8)`, and a walk past a place's edge is held there. It was an error.
3. **`swing=r` on a line or a clock that taps or steps on another leans the pairs of its own steps,** in place of the meter's swing. It did nothing, and warned.
4. **A chord of levels is a level a note:** `[1,.5,.3]` in a `map=amp` line over `[0,4,7]`; the last is for the notes past it.
5. **A braid left free holds a choice of numbers,** `free([0|4|7] ~)`.
6. **The seed's `lane` has a bias:** `&odds [&chance - &bias]`, one number over every step's chance. No new form.

### Patches

7. **`lpkey=`, `hpkey=`, `bpkey=`,** 0 to 1: how far a filter's cutoff follows the note, from the voice's own pitch (`loop=`). What the note multiplies is the cutoff as it is by then. On an instrument it follows the note the instrument is played at.
8. **`&a * &b` of two voices is their product,** sample by sample: ring modulation. What acts on a sound goes on the mix they are in. Each wave holds its harmonics under a quarter of the sample rate, so no sum folds back.
9. **`low=` `lowf=` `mid=` `midf=` `midq=` `high=` `highf=`:** a three-band equalizer, its gains in dB, after the filters and an instrument's grit, before the compressor.
10. **`map=&curve` on a value a parameter reads looks it up in a table of numbers,** 0 the first and 1 the last, straight between.
11. **A knob is live through all of these:** a curve, a depth and an offset, a level in an instrument's mix, each from the next 32-frame block, and an envelope's times from the next note. `instrumentOf`'s panel says which are, and why one isn't.

## Why

- **One rule instead of six features.** Whoever can write a number can write a cell there. What is left is when it is read: at the block, the note, the step, the lap or the bar.
- **Law before form.** Points 1, 2, 4 and 7 are each stated by what plays with the number written in, which is how they are tested.
- **Ring modulation took the table's one empty place** in the algebra of a mix; it needed no word.
- **Clock swing is where a device has it:** each track's own. The meter's stays for the band.

## Measured

| what | result |
|---|---|
| the cutoff an octave up and down at `lpkey=1` | twice and half, the sound within −100 dB of the cutoff written so |
| 400 × 300 Hz | 100 and 700 Hz equal; 300 and 400 more than 60 dB under |
| a saw at 2.8 kHz times a square at 3.5 kHz | nothing between the true sums above −70 dB |
| each band at ±12 and ±15 dB | within .1 dB at its centre or plateau |
| a knob turned before the piece plays | within −100 dB of the piece with it written |
| rendering an instrument that uses none of it | 0 to 5 % more time |

No example and no seed instrument plays differently.

## Left out

- **A scan's intervals** stay as built: they are a grid, not a line's length.
- **A knob beside a line that moves in one sum** (`[&lfo * .5 + &k]`) is not live: the panel says so, and a load moves it.
- **A filter before the product:** `(&a filtered) * &b` is refused. A mix in a product would need a voice of its own.
- **A ratchet counted by a cell in a line of chords,** read by another line's `over=`, is not yet opened there.
- **The depth of a macro over several knobs** (#1133) and #1231's items 1 and 3 stay open.
