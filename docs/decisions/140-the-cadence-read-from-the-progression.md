# 140 · A progression's cadence is read from the progression: the lap's last bar, a tonic reached from its dominant, the turnaround's tonic

**Date:** 2026-12-19 · **Status:** proposed (#948 asks the owner to choose among three shapes; this is the second, derived), built · Issues: #948, #946, yggi/jambot#760

*Amends [052](052-variations-as-operators.md) point 8 (its cadence). Reads with [052](052-variations-as-operators.md) point 11 (`fixedStepsOf`, the mask).*

## Context

Vary keeps a progression's cadence: no operator moves its steps, and `anchorsOf` and `fixedStepsOf` give it. Until now the cadence was every step in bars 4, 8, 12 … of a lap of 4k bars, else the lap's last bar (`PHRASE_BARS`, 4). For a four-bar phrase that is the idiom; for a twelve-bar blues it fixes bar 4, the I7 that leads to IV, and bar 8, and leaves the turnaround's tonic in bar 11 free; for an eight-bar vamp it fixes bar 4 of a held chord.

#948 offers three shapes: the phrases written in the fragment, the cadence derived from the chords, or the slots taken from the form the progression plays under (which waits on #946's rung 3). The derived shape writes nothing new in the language and hardwires no phrase length, so it is the one built here.

## Decision

1. **A progression's cadence bars** are, read from its own chords:
   - **the lap's last bar**, always;
   - **an authentic cadence:** each tonic reached straight from its dominant, through the last bar it is held (`[4,6,8] [0,2,4]!2` cadences on the second bar of the tonic), but for the lap's first step, which the lap's last bar already cadences into;
   - **the turnaround:** where the lap ends on its dominant reached straight from its tonic, the tonic's last bar (a twelve-bar blues' bar 11, before bar 12's V).
2. **Its steps** are every step that sounds in a cadence bar, as before.
3. **A chord's root is its first tone**, as written. A tonic is a root on the pitch class of the table's first degree, its dominant a root a fifth (7 semitones) above it, both read by pitch through the table, so a table with no such fifth (a whole-tone scale) has no dominant, and its cadence is its last bar. A step's two halves arrive by their first chord and leave by their last.
4. **`PHRASE_BARS` is gone**: no phrase length is assumed.

## Consequences

- Every four-bar seed keeps its cadence, the last bar (`dark_cadence`, `axis_progression`, `montuno`, `ninth_vamp`, `ninth_loop`, `ii_v_i`, `authentic_cadence`, `four_chord_pop`, `bebop_ii_v_i`), and so does the two-bar `turnaround` (its last bar, ii and V).
- Nine seeds' cadences move, the same in C major and minor (`src/engine/vary/cadence.test.ts` names each):

| seed | before | after |
|---|---|---|
| `twelve_bar` | bars 4, 8, 12 | bars 11, 12 (the turnaround) |
| `minor_swing` | bars 4, 8 | bars 6, 8 (the turnaround, i then V7) |
| `tonic_vamp`, `vamp_to_the_seventh`, `vamp_to_the_fourth`, `vamp_to_the_sixth` | bars 4, 8 | bar 8 |
| `haunted_progression`, `fifths_sequence`, `pachelbel_canon` | bars 4, 8 | bar 8 |

  `vamp_to_the_fifth` keeps bars 4 and 8, now as its turnaround (I's last bar, then V), and `korobeiniki_changes` bars 4 and 8, now as two authentic cadences.
- Fewer fixed steps leave more for the operators: the number of variations of the seeds moves (`harmony.test.ts` counts them). No example's events move: the cadence is read only by Vary.
- `anchorsOf` and `fixedStepsOf` read the same cadence, on every seed in both modes.

## Open

- **A cadence inside the lap on the dominant** (a half cadence, `haunted_progression`'s V at bar 4 before vi, a deceptive cadence) is not read: which of them a phrase ends on needs its phrase lengths, and those are #948's first and third shapes.
- **A plagal cadence** (IV–I, a blues' bars 5 to 8) is not read.
- Jambot's `CADENCE` at bar 4 of its tables (yggi/jambot#760) is its own; it reads this one where it varies a progression through cells.
