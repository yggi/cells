# 130 · A tempo moved by cells, read at each 64n: a take of a tempo and a swing written

**Date:** 2026-12-09 · **Status:** accepted (the owner, 2026-12-09, on #1102: "sets wait for 64n"), built; amended 2026-12-12 (#1145: a line's own rate, a body's tuning) · Issues: #1102, #1074, #1113, #1118, #1119, #1120, #1145

*Amended by [154](154-a-time-is-a-time.md): a length in note values follows the tempo.*

*Read with [126](126-a-take-written.md) (a take is a hold line on the piece's 64n), [127](127-a-set-read-as-notes-start.md) (a set read as notes start, heard at a window or the bar line) and [081](081-swing-moved-at-the-bar-line.md) (a swing moved by cells, read at the bar line).*

## Context

Decision 126 writes a take of a control the renderer moves live, a filter's or a send's, and names the rest in `problems`. Decision 127 made a set on a note-start `free()` cheap, a patch of the compiled piece swapped in at the next window. In the examples most played `free()`s are note-start, and most of those are a meter's tempo: 65 of them, with 7 swings. A take of those had no form to be written in. A swing's share can be moved by cells already (`swing=8n:.5...75 * &k`, decision 081), read at each bar line. A meter's rate couldn't: `step=60..180bpm * &k` was an error ("a range moved by cells isn't read here").

L27 says a performance is its take written: the text with the take, played, sounds as the performance did. For a tempo that is exact only if both agree on three things: where a move takes effect, what the rate is between moves, and how long a note that starts before a move and ends after it lasts.

## Decision

1. **A meter's rate may be moved by cells: `step=lo..hi<unit> * &x`.** It is a range in a rate's unit (bpm, hz, min) times one cell or more, as a parameter's range is (decision 079). The rate is read at each 64n of the bar as it plays and held until the next one: a hold line on `64n` is a tempo map, `&take hold step=64n .5@64 .75@64`. A 64n under a swing is where the swing puts it, so the line tapping the meter and the rate it moves step together. A bar line is a 64n, so a swing moved by cells and a tempo moved by cells meet there. A tempo cell a meter reads (`&bar meter("4/4") step=&tempo`, #290) may be moved so, as most examples hold their tempo: the meter moves as if its range, times the chain (`step=&tempo*2`), were written on it.
2. **A note is placed whole at the tempo in force where it starts**, as every number read as notes start is (decision 127): its end, and what it reads over its length (a parameter's line on a clock the meter leads, a sweep). A whole note struck at 60 bpm lasts 4 s, however the bar goes on. Its noise is keyed on its seconds at that tempo, as a text holding it from the start places it (`Played.code`): what the live set's piece keys it on. A reader with no time holds the rate its cells give at the start, each its first value (a delay written as a note value, `pieceTime`, the meter's drawing), and a swing moved by a range holds its share so too (amending 081's "a range's first end").
7. **What a meter leads follows its moving tempo**: a clock driven by it, by a tap of it (`step=pulse*7/12`) or by the tempo cell it reads (`step=&tempo*2`). A swing cell a meter reads (`&bar swing=&swing`) is written as a meter's swing is.
8. **A set that moves more than the clocks isn't written.** A delay written as a note value under the tempo (`delaytime=8n`) moves with a set, and a take holds it as written, so `withTake` names that free() in `problems` (#1120).
9. **A set leaves alone what it doesn't move** (#1118): a clock whose rate a set leaves alone, its drivers' too, runs on in the time it ran in, so a vibrato or an LFO in seconds keeps its phase through a tempo set, where it restarted at the new piece's own origin. The player hands the clocks of a set's piece how far behind its own seconds they run (`clocksBehind`), and a note on one is keyed for its noise so too. A load is as it was: a new text's clocks are its own.
10. **A glide's run is one note** (#1118): placed whole at the tempo its first note starts in, its later notes too, as the live set's piece placed it.
3. **Only a meter's rate moves so, and not under a motor.** A rate moved by cells on any other cell is an error that says so, and so is one with `motor=` beside it (a motor places the meter's time itself).
   *Amended (the owner, 2026-12-12, #1145, option A):* a line no meter reads may move its own rate so, `&key step=4..30 * &k`, read at each of its own steps and held to the next (a node a step, where a meter has one each 64n); a set on such a line, where it is the piece's beat clock, waits for its next step, as a meter's waits for the next 64n (`keepBar`). A body's fundamental may move so too, `body=fork loop=434..446hz * &k`, read as it rings by the host that rings resonators (`Cell.tuneMoves`). *Amended (the owner, 2026-12-16, on #1164: "retune it in place"):* cells' renderer retunes such a body in place as it rings (`bodyTunings`, a window's `tunings`), what it rings kept; a set on a body's `loop=` retunes the body it carries over the same way, and waits for the next 64n (or the line's next step) as a tempo set does, so a take of the sets is the performance. A lap's rate on a line (`loop=1..4 * &k`) still doesn't move, and another voice's pitch moves by `pitch=`; both are errors that say so.
4. **A tempo moved is heard from the next 64n** (amending 127's item 3 and #56). A set or a load that moves the tempo alone keeps the beat as before (keepBeat), but the old piece answers up to the next 64n of the bar as it plays, and the new one from there. That is at most a sixteenth of a beat, 31 ms at 120 bpm (`keepBar` returns that line, as it returns a bar line for a swing moved). The new piece is anchored at that line exactly, not at the frame it falls in, so a note on the line starts on it in both.
5. **`withTake` writes a tempo's and a swing's `free()`.** `step=free(120bpm, 60..180)` becomes `step=60..180bpm * &barStepTake`, and `swing=8n:free(.55, 1/2..2/3)` becomes `swing=8n:0.5..0.6666666666666666 * &barSwingTake`, each with its hold line on `64n`. The grid is the one the moves place: the writer lays the probe line through the moved tempo and swing. A note-start share is written as the number it is (its shortest exact decimal), not to decision 126's 6 digits: a tempo written to 6 drifts by milliseconds over a minute, and one written to 12 by a picosecond, enough to put an onset that falls on a frame onto the next one. Other note-start `free()`s (a gain, a level, an axis, a tempo marking, a `loop=`) are still named in `problems`. *Amended (#1146, #1145):* a gain in a mix and a style's axis are written (decision 127's consequences), and a line's own rate as a meter's is; its line is on the take's grid in seconds where there is no meter, each move written on the first point past the line's step before the one that hears it.
6. **A move is in force from the window the player hears it at** (decision 127). A take recorded with each move at that window's second is the performance.

## Measured

- A tempo set twice and a swing once, as the piece plays on the live player, written: the take played is the performance within −100 dB (−144 dB; `take.test.ts`).
- Every example with a played tempo or swing `free()`, three sets over 30 s, written (`take.slow.test.ts`, 65 examples): every take written is the performance within −100 dB, 51 of them, most below −140. 13 are refused for a delay in note values (#1120), and the player refuses metronome's swing (its meter's shape is a `free()`). Before items 9 and 10 and the fixes below, ten examples that read a clock in seconds and three after a third set were apart (#1118, #1119).
- What it took, besides the form: a note's start, a parameter's point and an envelope's opening read with one slack, a millionth of a frame (the player's own at a takeover), so a second's last bits don't move a note a frame; a moved swing's share read as it is, not to 1e-9; a take's share written so that its range gives back the set's value exactly (`exactShare`).
- And (#1119): a line's laps end where the moving clocks put them, not at the tempo held (in-c); a node's tempo read a hair past its line, and a note on a line held from that line's node, so a step laid on it counts whatever its last bits say (pop); the writer's probe moves a swing cell a meter reads, as the take does (aksak).
- 1000 tempo sets, one each 2 ms, played in 315 ms on the player (`player.test.ts`): no compile, as before. A set now replaces one still waiting for its line (a 64n or a bar line) instead of queueing behind it (the player's `setStart` picks the piece asked for by then, not the one started by then).

## Why

- **The 64n is decision 126's grid.** A take's values change only there, so a tempo read there is exactly what the line says, and a move heard there is exactly what the take writes. The only other grid that would be exact everywhere is every frame, and then a tempo would move within a note.
- **The note's end at its start's tempo** is what the performance does: the piece in force when the note started placed its end, and a takeover leaves a sounding note alone. It is also what a note-start number means.
- **A wait of a 64n** is shorter than a window at most tempi (a window is 43 ms) and below what a hand on a slider can place.

## Why not the others

- **The rate read continuously (a ramp, or each frame):** a take would then have to be a ramp line, decision 122 chose holds, and a performance of sets is a step function anyway.
- **A take of a tempo as a list of loads:** the take would not be one text, and L27 is about one text.
- **Notes stretched by a tempo moved under them:** the performance would have to re-place every sounding note at each set. A takeover doesn't, and shouldn't: what sounds goes on.

## Consequences

- A frontend that moves a tempo (Cell studio's slider, Jambot's seam) hears it up to a 64n later than before. No event snapshot moves: a piece played with no move plays as it did.
- `keepBar` returns a 64n's line for a tempo moved alone, where it returned null; a host that loads with an anchor waits for it, as it waits for a bar line under a swing moved.
- `heldFrom(seconds, f)` (`clocking.ts`) holds every moving tempo from a second on while `f` places a note; `Clocking.code(clock, seconds)` gives a note's seconds at the tempo it starts in.
- A note whose second falls within a millionth of a frame past a frame starts on that frame, where it started on the next past a billionth: no snapshot moves.
- A take of hands (#1113) can write its keys on the same grid.
