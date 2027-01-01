# free()

A number left to the performer: a slider on the node, and moving it rewrites the `free(…)` in the code.

**`free(default, lo..hi)`** goes wherever a number is written ([decision 078](https://github.com/yggi/cells/blob/main/docs/decisions/078-every-number-may-be-free.md)): a rate, `step=free(90bpm, 60..240)` (the tempo); a shift, `shift=free(0, 0..6)` (a mode selector, which turning the wheel moves too); a gain in a mix, `&strings * free(.4, 0..1)` (a fader); an interval, `scan(free(2, 1..3) 1)` (the swing ratio of the Swing blues); a style's axis, `sync=free(.3, 0..1)` ([style.md](style.md); the example *Radio*); and a count, an index, a step.

- **A number read as the piece is built** (`%n`, `x!n`, `&x[i]`, `euclid(k, n)`) is the number its slider holds now. Moving the slider compiles the piece again.
- **A tempo moved keeps the beat** ([#56](https://github.com/yggi/cells/issues/56)): the piece compiled again goes on from where it was heard, its main meter's steps taken so far (the beat in progress, its fraction included) where they were, and only what follows at the new rate; the frontend passes the second it swaps at (the host's `load` with `anchor`, or `keepBeat`, `src/engine/keepbeat.ts`). A swing's share or a bend's depth moved so waits for the bar line, as a cell moving it does (decision 081, [#701](https://github.com/yggi/cells/issues/701)): the bar in progress plays as before, and the piece compiled again goes on from the next bar line of its main meter, anchored there (the host does it for an anchored `load`; a frontend swapping plans itself asks `keepBar`). A tempo moved with it waits too; a tempo moved alone doesn't.
- **A whole place** (a count, an index, a turn) takes a whole range, and its value is rounded; its slider moves by ones.
- **A range stays within the place's**: a count's at 1 or more, a probability's within 0 to 1.

**A played `free()` moves without compiling** ([decision 122](https://github.com/yggi/cells/blob/main/docs/decisions/122-controls-and-takes.md)). A `free()` where a cell may move the number (the table's places with a cell that moves) is a control: a cell the host holds, moved by `set(free, value, at)` on the renderer with no compile. Its value holds from `at` on, as a hold line's step, and the set is heard from the next 32-frame block, on notes that ring too. The renderer lists the ones it moves this way (`live`): a voice's or an instrument's filters and sends, today. The rest still compile again, until the player lays them at a note’s start (#1081, #1079). Keep writes the value held last (`withHeld(…, renderer.held())`). A performance is its take written (law L27): the sets played sound as the `free()` replaced by its range moved by a held line of them, `lpf=200..5000 * &take` (#1078), or, for a gain in a mix, by a held line of its levels, `[&x * &take]` with `&take map=amp hold …`, stepping where the notes it moves start (decision 127). A gate's `accents=`, a line's own rate and a body's tuning are written as a range times a line as well (#1145).

**Each `free()` has an address a controller binds** (#1077). `controlsOf(result, source)` (`@yggi/cells/edit`) lists the piece's `free()`s as controls, each with an address: its cell and what it sets (`bar/step`, `fx/param:lpf`, and a second of the same in one cell `mix/gain#1`). Unlike a `free()`'s place in reading order (`Held`'s key), an edit elsewhere in the text moves no address. A control also has its words, `key`, exactly what it sets (`lpf`, a line's `gaps`, a voicing's `invert`), and `label`, its name for a performer: the text's own where it gives one, `free(0, -3..3, label="inversion")` ([decision 147](https://github.com/yggi/cells/blob/main/docs/decisions/147-a-control-says-what-it-sets.md)), else what it sets. It has its range and unit, its choices, and its `scale`: `log` for a frequency or a rate over three octaves or more, `choice` for a keypad, `text` for a text or a braid, `linear` otherwise. It also says whether it is `played` (moved live, decision 122) and whether it is `written` in the piece's own text: a `free()` written inside a fragment the piece uses is not, so a host can't hold it. `controlValue(control, t)` and `controlPosition(control, v)` run a knob over it from 0 to 1, as Cell studio's slider does. A frontend's MIDI learn keeps the address; cells hears no MIDI ([decision 039](https://github.com/yggi/cells/blob/main/docs/decisions/039-midi-lives-in-webmidi.md)).

**A cell is the playing's, or fills a place.** A cell (`&k`) or a range moved by cells (`lo..hi * &k`) moves a number read while the piece plays: a sound's parameters, an envelope's slots, a gain. Where the number shapes the piece, a range moved by cells is an error that says so: changing the program's shape while it plays is a selector's work.

**A cell may fill a place read as the piece is built** ([decision 105](https://github.com/yggi/cells/blob/main/docs/decisions/105-a-number-read-as-the-piece-is-built-may-be-a-cell.md)): `seed=&s`, `shift=&k`, `stride=`, a restart `%n`, `laps=`, `chance=`, `size=`, each read once, as the number written. The cell is one number or a sum of numbers alone, so a number may be generated through cells (`&seed2 [&seed + 1]`), and a template takes one as it takes a jack (`ticks(seed=&a)`, `ticks(seed=&b)`: two copies that draw apart). A generator's value arguments read cells the same way ([decision 101](https://github.com/yggi/cells/blob/main/docs/decisions/101-a-text-cell.md)); the braid's places (`x!n`, a pick, a turn) are the next rung. A table or a stepped cell has no one value, and is an error that says what is read.

The places, from the parser's own table:

<!-- places:begin (generated by `npm run reference` from src/engine/parser/numbers.ts) -->
| where | `free(v, lo..hi)` | a cell | example |
|---|---|---|---|
| lpf=n, and every sound parameter | ✓ | `&k`, `lo..hi * &k`, on a parameter that moves (postgain= doesn't: the renderer's; pan= is read at each note's start, and so are a gate's accents= and licence=) | `&lead s=saw loop=C4 lpf=free(1200, 200..5000)` |
| level=&a * n (a gate) | ✓ | `&a * &b * n` | `&out play=&tune level=&accent*free(.4, 0..1) &tune` |
| attack=n (an envelope by name) | ✓ | `&k`, `lo..hi * &k`: `&k` its values as the slot's (seconds; sustain a level), held at 0 until a note reads it | `&env map=adsr attack=free(.01, 0..1) decay=.3 sustain=.5 release=.4` |
| sync=n (a style by name) | ✓ | `&k`, `lo..hi * &k`, within the axis (#576); `lo..hi` alone is the style's area there, its centre the value (decision 132) | `&mine map=style sync=free(.3, 0..1) harm=.45 bite=.55 mood=.5` |
| lo..hi * &k (a moving range’s ends) · c ± r | ✓ | ✗ not yet: a range’s end is a number or a slider; its cells move what lies between (decision 079) | `&lead s=saw loop=C4 lpf=free(400, 200..800)..free(2400, 1200..4800) * &lfo` |
| swing=8n:n (a swing’s share) | ✓ | `&k`, `lo..hi * &k`, one level alone, read at each bar line and held through the bar (decision 081) | `&bar meter("4/4") step=90bpm swing=8n:free(.6, .5...75)` |
| bend=4n:&t:d (a bend’s depth) | ✓ | `&k`, `lo..hi * &k`, read at each line of its table’s span, held through it (decision 081) | `&bar meter("*.-.+.-.") step=90bpm bend=4n:&(27 23 26 24):free(1, -1..2)` |
| legato=8n:n (a legato’s share by level) | ✓ | ✗ not yet: a meter’s legato by level is its lines’ default; a line moves its own, legato=&artic | `&bar meter("4/4") step=90bpm legato=8n:free(.5, .25..1)` |
| [&x * n] (a gain in a mix) | ✓ | `&k`; a range moved by cells is a cell of its own, `&g [&k * .6 + .2]`, then `[&x * &g]` (decision 079) | `&out [&strings * free(.4, 0..1)]` |
| &x:0:n (a hit’s gain) | ✓ | ✗ a hit’s gain is a number; a moving one is `velocity=&accent`, or a gate’s `level=` | `&beat step=8 &bd &hh:0:free(.4, 0..1)` |
| style=[&a * n, …] (a weight) | ✓ | ✗ a weight is a number; a crossfade is `style=&a..&b * &curve` | `&s style=[&funk * free(.8, 0..1), &bossa * .2]` |
| scale(name, n) (a tonic) | ✓ whole | `&k` (a note); a tonic is a pitch class, never a range | `&key scale(dorian, free(2, 0..11))` |
| step=n · loop=n (a rate) | ✓ | a clock (`step=&bar`): another meaning; `lo..hi * &k`, a meter’s rate read at each 64n of its bar (decision 130), a line’s own read at each of its steps, a body’s tuning read as it rings (`loop=434..446hz * &k`, #1145) | `&bar meter("4/4") step=free(90bpm, 60..240)` |
| step=&bar*n · step=&bar/n | ✓ | `&k`, a cell that is one number, or a sum of numbers alone, filled as the piece is built (decision 105) | `&fast step=&bar*free(2, 1..4) 0 2` |
| shift=n | ✓ whole | `&k`, a cell that is one number, or a sum of numbers alone, filled as the piece is built (decision 105) | `&key step=cycle(&theme) shift=free(0, 0..11)` |
| stride=n | ✓ whole | `&k`, a cell that is one number, or a sum of numbers alone, filled as the piece is built (decision 105) | `&key step=cycle(&theme) stride=free(0, 0..7)` |
| %n | ✓ whole | `&k`, a cell that is one number, or a sum of numbers alone, filled as the piece is built (decision 105); a stepped line, where it strikes (decision 121: step=16n%&chords) | `&key step=cycle(&theme)%free(12, 1..24) stride=2` |
| helix=span | ✓ | ✗ read as the piece is built | `&seq over=&key helix=free(1, -7..7) step=8n%4m 0 2 4 2 4 6 4 2` |
| laps=n | ✓ whole | `&k`, a cell that is one number, or a sum of numbers alone, filled as the piece is built (decision 105) | `&bar meter("4/4") step=84bpm laps=free(30, 1..60)` |
| chance=p | ✓ | `&k`, a cell that is one number, or a sum of numbers alone, filled as the piece is built (decision 105); a cell that steps or a sum of cells, read at each step (decision 143) | `&ghost chance=free(.7, 0..1) step=4 0? 0?` |
| seed=n | ✓ whole | `&k`, a cell that is one number, or a sum of numbers alone, filled as the piece is built (decision 105) | `&ghost seed=free(7, 0..99) step=4 0? 0? 0? 0?` |
| size=x | ✓ | `&k`, a cell that is one number, or a sum of numbers alone, filled as the piece is built (decision 105) | `&theme size=free(2, .25..4) step=2 0 2 4` |
| scan(n …) (an interval) | ✓ | ✗ read as the piece is built | `&mode scan(2 2 free(1, 1..2) 2 2 2 1)` |
| scan(n!k …) (an interval’s repeat) | ✓ whole | ✗ read as the piece is built | `&map scan(1!free(4, 1..8) 2)` |
| geo(r, n, k …) | ✓ | ✗ read as the piece is built | `&series scan(geo(free(5, 2..8), 25, 0 10 5))` |
| euclid(k, n, r) · sin(n) … | ✓ whole | `&k`, a cell that is one number, filled as the piece is built (decisions 093, 101) | `&hits euclid(free(3, 0..8), 8) step=8` |
| brown(n, step) (its step) | ✓ | `&s`, a cell that is one number, filled as the piece is built (decisions 101, 109) | `&walk step=1m/8 seed=3 brown(64, free(.06, .01..0.3), 0..1)` |
| brown(n, step, lo..hi, start) (its start) | ✓ | `&s`, a cell that is one number, filled as the piece is built (decisions 101, 109) | `&walk step=1m/8 seed=3 brown(64, .06, 0..1, free(.3, 0..1))` |
| even(k, n, phase) (an argument) | ✓ whole | `&k`, a cell that is one number, filled as the piece is built (decision 093); a mode’s name only as even(7, 12)’s phase; a key’s phase may step, read at each bar line | `&key scale(even(7, 12, free(3, 0..6)), D)` |
| fifths(n) | ✓ whole | `&k`, a cell that is one number, or a sum of numbers alone, filled as the piece is built (decision 105) | `&circle fifths(free(1, 0..11))` |
| meter(n, n) | ✓ | `&k`, filled as the piece is built (decision 101): a text cell for its signature (`&meter "3/4"`), a cell that is one number for its step | `&bar meter(free(2, 0..3, "2/4 3/4 4/4 6/8")) step=90bpm` |
| gaps=n · ramp=n · hold=n · mirror=n · edge=n · off=n · tie=n · lead=n · each=n (a line’s word) | ✓ whole | `&k`, a cell that is one number, or a sum of numbers alone, filled as the piece is built (decision 105) | `&arp over=&in gaps=free(1, 0..1, "latch gaps") step=16n up(2)` |
| snap=n | ✓ whole | `&k`, a cell that is one number, or a sum of numbers alone, filled as the piece is built (decision 105); a cell that steps or a sum of cells, read where each note starts, a rest there off (decision 143) | `&locked over=&key snap=free(0, 0..3, "nearest down up off") [&in * &lead]` |
| figure(kind, n) (its kind) | ✓ whole | `&k`, a cell that is one number, filled as the piece is built (decisions 101, 150) | `&arp over=&in step=16n figure(free(0, 0..4, "up down updown played pick"), 2)` |
| map=edo(n) · map=ed(n, r) · map=midi(c, p) | ✓ whole | `&k`, a cell that is one number, or a sum of numbers alone, filled as the piece is built (decision 105) | `&edo map=edo(free(19, 5..31))` |
| map=ed(r) | ✓ | `&k`, a cell that is one number, or a sum of numbers alone, filled as the piece is built (decision 105) | `&bp map=ed(13, free(3, 1.5..4))` |
| 0 2 4 (a step of a braid) | ✓ | a cell plays there (`&k`, spliced) | `&tune step=2 0 free(2, 0..7) 4` |
| x!n · x@n · x*n · x/n | ✓ whole | `&k`, a cell that is one number, or a sum of numbers alone, filled as the piece is built (decision 105); a cell that steps or a sum of cells, read at the step, as x*&k alone (decision 143) | `&beat step=4 0!free(4, 1..8) 2` |
| x?p | ✓ | `&k`, a cell that is one number, or a sum of numbers alone, filled as the piece is built (decision 105); a cell that steps or a sum of cells, read at the step (decision 143) | `&hats step=4 0 0?free(.3, 0..1)` |
| x(k, n, r) | ✓ whole | `&k`, a cell that is one number, or a sum of numbers alone, filled as the piece is built (decision 105) | `&groove step=1 0(free(3, 0..8),8)` |
| &x[i] · &x[a:b:s] · &x[$i] | ✓ whole | `&k`, a cell that is one number, or a sum of numbers alone, filled as the piece is built (decision 105) | `&tune step=2 &motif[free(0, 0..3)]` |
| &x[<<n] · &x[>>n] | ✓ whole | `&k`, a cell that is one number, or a sum of numbers alone, filled as the piece is built (decision 105) | `&canon step=2 &theme[>>free(4, 0..7)]` |
| &x^n · &x^$n · degree(&x, n) | ✓ whole | `&k`, a cell that is one number, or a sum of numbers alone, filled as the piece is built (decision 105) | `&tune step=2 &motif &motif^free(1, -7..7)` |
| invert(&x, n) · drop(&x, k) · spread(&x, n) | ✓ whole | `&k`, a cell that is one number, or a sum of numbers alone, filled as the piece is built (decision 105) | `&chord step=1 invert(&shape, free(1, -3..3))` |
| &x:n (a hit’s number) | ✗ a pitched hit is not yet: it is 0 | ✗ read as the piece is built | `&beat step=8 &bd:0` |
<!-- places:end -->

**A control's own name** is a `free()`'s last argument, `label=`, after its range, choices and unit, or after a marking, a note or a text: `figure(free(0, 0..4, "up down updown played pick", label="order"), free(2, 1..4, label="octaves"))`. It is shown and never read, and moves no address. A braid left free takes none: its cell's `label=` names it.

A tempo marking is its range, centred: `step=free(adagio)` (largo larghetto adagio andante moderato allegro vivace presto).

A rate's unit can be an argument, its numbers then the core's (a second): `step=free(2, 1.5..2.5, unit=bpm)` is `step=free(120bpm, 90..150)`, the same slider shown in bpm. The unit written after the number, and a marking, are its sugar: `toCore` writes a slider so (decision 069). The unit is said once, after the number or as `unit=`, and only on a rate.

```cells
&bar meter("4/4") step=free(90bpm, 60..240) swing=&swing
&slow step=free(adagio)                 # a tempo, a marking's range
&swing swing=8n:free(2/3, 1/2..3/4)   # a share left free, its ends fractions
```

## A braid left free

**`free(0 2 4 ~ …)`** around a braid is the same thing for notes: steps left to the performer ([decision 018](https://github.com/yggi/cells/blob/main/docs/decisions/018-free-braid.md)). It is a cell's whole braid, nothing beside it.

```cells
&key scan(2 2 1 2 2 2 1)
&bar meter("4/4") step=&tempo
&tempo step=96bpm
&riff over=&key step=16n free(0 2 4 ~ 4 2 0 ~)
```

- **It plays as written** until a take is held in its place. Its **length** (8 steps here) is the frame a take fills, as `lo..hi` is a number's range.
- **A take.** Arm the cell (its sheet open, or *Play with* in the MIDI page: [../ui/midi.md](https://github.com/yggi/cell-studio/blob/main/docs/ui/midi.md#recording-a-braid-left-free)) and press **●** on the transport: play starts, and the next whole pass of the cell's loop is taken from the keys (a MIDI keyboard, the computer keys, the on-screen keys, the piano roll's rows). Steps are quantised to the cell's own clock, swing and moving clocks undone. Keys held together are a chord `[0,4]`, a key held across steps `4@2`, nothing `~`.
- **Held, not written.** The take plays in the braid's place until **Keep** (the cell's sheet, or *Save* on the transport) writes it, `free(0 4 7 5 ~ 4@2 [0,4])`; **Revert** goes back to what is written, and Stop lets go of it, as of every held value. Another take replaces it. The piano roll and the steps on its sheet edit a braid left free the same way: held until Keep.
- **Keys outside the table** follow one setting, for playing and recording alike: *allow* (as played; written with an accidental, `3#`), *snap* (the nearest entry) or *ignore* (nothing).
- Only numbers, rests, chords and a choice of them (`[0|4|7]`), held, repeated, ratcheted, go inside; not in a mix, a pick or `spell(…)` (where `free("…")` is a text).

The graph's sliders are described on [../ui/editor.md](https://github.com/yggi/cell-studio/blob/main/docs/ui/editor.md); a MIDI controller's knob can move them too ([../ui/midi.md](https://github.com/yggi/cell-studio/blob/main/docs/ui/midi.md#midi-learn)).
