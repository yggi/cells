# Time

What moves a cell: `step=` and `loop=`, the chains that scale them, `stride=`, meters and their taps, laps and selectors.
What a meter and a tempo are, beside the key and the tonic, and how they line up: [foundations.md](foundations.md); this page is their reference.

## step= and loop=

`step` counts single steps; `loop` whole turns of the braid. They are one clock in two units: a k-step braid with `loop=r` moves at the rate of `step=r·k`, and starts the same notes ([#1027](https://github.com/yggi/cells/issues/1027)'s (a), the owner, 2026-12-03, option C of [decision 068](https://github.com/yggi/cells/blob/main/docs/decisions/068-the-core-grammar.md) §4). How a line reads its values is a word of its own: bare, its steps are events (notes, in a product with a voice); **`hold`**, a held signal that starts no notes, a bend or a stepped wave; **`ramp`**, a signal that ramps ([sound.md](sound.md)). So `&vib hold loop=5 0 .1 -.1` in `[(&theme + &vib) * &lead]` bends the theme every 1/15 s, where `&vib loop=5 0 .1 -.1` there would play 15 notes a second, as `&vib step=15 0 .1 -.1` does. A voice's `loop=A4` is its frequency, and so is a wave's (a braid at an audio rate, `&square loop=220 0 1`: a waveform, or FM in a pitch sum); a meter's, a mix's or the sound card's `loop=` is a rate alone. None of them takes a word (a voice played alone, `&a loop=A4`, sounds as one held note).

|          | rate (`1`, `84bpm`, `440hz`) | `&x`               | `cycle(&x)`            | a tap (`pulse`, `beat`, `16n`, `1m`) |
|----------|------------------------------|--------------------|------------------------|--------------------------------------|
| `step=`  | one step per second          | one per step of &x | one per cycle of &x    | one per pulse, beat or note value of the meter ([taps](#taps)) |
| `loop=`  | whole braid per second       | whole braid per step of &x | whole braid per cycle of &x | whole braid per tap: `loop=1m` |

A meter's steps are its beats, so `loop=&bar` is a lap a beat, `loop=&bar*2` twice a beat; a lap of a bar or longer is a lap per **cycle** of the bar, `loop=cycle(&bar)/2` once every two bars, in any meter (#1123).

Driven forms and taps take a chain of `*n` (n per one: faster) and `/n` (one per n: slower), read left to right, n any positive number: `step=&x*4` is four steps per step of `&x`, `&x/2` one per two, `&x*3/2` triplets — three steps per two; `step=pulse*2` two a pulse, `step=1m/4` one every four bars. The signs mean what they mean on a step (`x*n`, a ratchet) and in Strudel (`fast`, `slow`). As a length, any of these is one turn ([below](#taps)): `delaytime=&bar*2` is half a step of `&bar`.

A played cell starts at most 2,000 notes a second (`MAX_NOTES_PER_SECOND`, `src/engine/program.ts`): faster, `step=1000000`, is an error, and the player keeps the last piece that compiled. A rate left `free(…)` has its slider stop where the cap does, with a warning when its written range goes past it (`step=free(100bpm, 60..9999999)`). Cells at audio rate that start no notes (a voice's wave, a vibrato) aren't counted.

- **`stride=n`** — each step moves a stepped table n places (`stride=7`: fifths).
- **`%n`** after a clock — where it comes round ([decision 113](https://github.com/yggi/cells/blob/main/docs/decisions/113-lap-ends.md)): after n of its own steps (`step=cycle(&theme)%12`, a turning table's turns beginning again there), or on a tap after n bars (`step=16n%2m`; `step=1m%4`, the bar's steps being bars). See [tables.md](tables.md), where `over=&key%2` bounds a read past a table's end. A line on a tap walks its own braid across the bar line, as a melody does; with `%nm` it comes round every n bars, its steps past them dropped and a shorter braid repeated up to them (#116): `&kick note=36 step=16n%1m` with 16 sixteenths plays 14 of them in a bar of 7/8, and begins again. **`%&c`**, a stepped line where n stands, comes round wherever &c strikes ([decision 121](https://github.com/yggi/cells/blob/main/docs/decisions/121-coming-round-on-strikes.md), #1068): `&arp over=&chords step=16n%&chords 0 2 1 2` begins its order again at each chord, however long the chord lasts, cut at the next one and repeated up to it; a rest strikes nothing, and before the first strike plays the last one's. A cell of one number is still its count (`%&n`), as anywhere a number is read from a cell (decision 105). The two lines are on one clock or tap one meter.
- **`helix=span`** — each lap of a line plays its values span higher than the lap before ([decision 113](https://github.com/yggi/cells/blob/main/docs/decisions/113-lap-ends.md)): `&seq over=&key helix=1 step=8n%4m 0 2 4 2 4 6 4 2` climbs a degree a bar and comes back after four, as a restart takes it to its first lap; a negative span descends. Held, the value steps up each lap; ramped, the last step ramps on to the next lap's first, so `&y ramp helix=12 loop=.25 0` is an endless glissando, and a wave `loop=C2 ramp helix=12` (0…11 of the grid) a saw, rising the whole cycle and falling at once. A digit that grows counts on one: `&bar.bar`, the bar the piece is on, and `&line.lap`, how many times a line has come round, each from 0. A table read through turns with `stride=` instead, and `edge`, which holds the last value, can't be written with it.
- Rates can be a **free** number: `step=free(90bpm, 60..240)`; see [free.md](free.md). Moved while it plays, the piece goes on with its beat kept ([#56](https://github.com/yggi/cells/issues/56)), from the next 64n of the bar ([decision 130](https://github.com/yggi/cells/blob/main/docs/decisions/130-a-tempo-moved-by-cells.md)).
- **A meter's rate moved by cells** ([decision 130](https://github.com/yggi/cells/blob/main/docs/decisions/130-a-tempo-moved-by-cells.md), #1102): `&bar meter("4/4") step=60..180bpm * &take` puts a cell's 0..1 on a range of rates, in the range's unit. The rate is read at each 64n of the bar as it plays (through its swing) and held to the next, so a line on `64n` is a tempo map: `&take hold step=64n .5@64 .75@64` plays a bar at 120 bpm, then one at 150. A note is placed whole at the tempo in force where it starts (its end, and what it reads over its length), as any number read as notes start is, and what the meter leads follows it (a clock it drives, a tap's, the tempo cell's). A length in note values follows it (decision 154). A reader with no time (the meter's drawing) holds the rate its cells give at the start. A take of a tempo's `free()` is written so (`withTake`). A meter's rate moves so, or a tempo cell's a meter reads (`&tempo step=60..180bpm * &take` with `&bar meter("4/4") step=&tempo`), and not under a motor. A line no meter reads moves its own rate the same way, read at each of its own steps and held to the next (`&key step=4..30 * &speed`, #1145), and a body's fundamental too, as it rings ([physics.md](physics.md)). A lap's rate (`loop=`) on a line doesn't move yet.

```cells
&bar meter("4/4") step=&tempo
&tempo step=84bpm
&tune step=4t 0 2 4
&fast step=8n 0 1
```

## Meters

A meter is a cell whose braid is a `scan` or a `meter(…)`: `scan(27 23 26 24)` is a bent 4/4 bar, `scan(3 3 2)` the tresillo. A scan places its steps within the bar; other clocks step evenly, unless a swing leans them.

**`meter(signature, step)`** writes a bar as levels, one per step. **A meter is two applications of `even`** ([decision 072](https://github.com/yggi/cells/blob/main/docs/decisions/072-even-is-the-foundation.md), [#506](https://github.com/yggi/cells/issues/506), yggi/music-commons `contracts/meter` v2):
- **Its pulses into beats, by its signature:**
  - **x/8** (and x/16) is the canonical even set of ⌈x/3⌉ groups, the fewest 2s and 3s as evenly as they go: `3/8` one beat, `5/8` 3+2, `7/8` 3+2+2, `8/8` 3+3+2, `10/8` 3+2+3+2, `11/8` 3+3+3+2, `13/8` 3+3+2+3+2.
  - **x/4 and x/2** count beats of the denominator (`2/2` two halves, `3/2` three, `7/4` seven quarters), or threes where x is a multiple of 3 from 6 (`6/4` two dotted halves, against `3/2`'s three halves).
- **Its beats into halves:** two or three groups each start a beat (`+`); four or more are halved by `even(2, count)` (5/4 as 3+2, 7/4 as 4+3), each half again, a tier for each halving: the second half's first is `+`, the others a tier below. So `meter("4/4", 2)` is eight steps, `*.-.+.-.`, and `meter("6/8")` six, `*..+..`.

**Its tiers** run from the bar to the step, and **its grades are its tiers mapped from the ends**:
- `*` is the bar, `,` the step and `.` the eighth;
- the tiers between take `+ - : ;` from the top. A group of 4 or 6 eighths holds pairs a tier below its start: `meter("4/2", 2)` is `*:-:+:-:`, and 2/2 grades as 4/4.
- **The numbers it writes are its tiers from the ends into five:** 0 the bar, 1 a beat, 2 any tier between, 3 the eighth, 4 finer. Read through a kit, each picks its own sound (the Metronome's five clicks, in any meter: in 4/4 its second and fourth beats click a half's beat).

**The step:**
- a number of steps a pulse (`meter("6/8", 2)`);
- or a note value (`meter("6/8", 16n)`, the same meter).

**Groups as sizes:** `meter("2+2+3")` writes eighths in groups of 2 and 3, each 2, 3, 4 or 6, and `meter("2+2+3/4")` quarters. A signature is a name for one grouping (`meter("7/8")` is `meter("3+2+2")`, the same meter). Its beats are its groups, and its bpm counts them.

**Counted in n beats** ([decision 102](https://github.com/yggi/cells/blob/main/docs/decisions/102-a-meter-counted-in-n.md)): `meter("4/4 in 2")` is 4/4's tree counted in two, alla breve, its bpm counting half notes and its steps quarters, as `meter("2/2", 2)` but for its pulse (a quarter here, a half there: a tap of `pulse` tells them apart); `meter("3/4 in 1")` a waltz in one, `meter("12/8 in 2")` 12/8 in half bars, `meter("6/8 in 6")` a slow six. The steps and their grades are the signature's; only the beats change, to the nodes of the tier of its tree that has n (4/4: 1, 2 or 4; 3/4: 1 or 3; 12/8: 1, 2, 4 or 12; 7/8: 1, 3 or 7, its three groups having no tier of two). A count no tier has is an error that lists those it has; a meter's own count is the signature alone; levels written out count by their marks.

**Levels can be written directly**, `meter("*.+.+..")`, every mark but `.` and `,` starting a beat: `meter("*.-.+.-.")` is 4/4. Their step's note value is their pulse: alla breve is `meter("*,.,+,.,", 8n)`, a waltz in one `meter("*..", 4n)`.
The levels are the tree's ([contracts/meter](https://github.com/yggi/music-commons/blob/main/contracts/meter/README.md)'s grades) and the beats are read off them, which is the tree's beat wherever the tier above the eighth is a beat's: every x/8 meter, and x/4 and x/2 in their own beats. Where a tier sits between the beat and the eighth, the quarters of a compound x/4 (6/4, 9/4, 12/4: `*--+--`) and the quarters of x/2 at 2 steps a beat, each `-` written would start a beat, so such a meter is written by its signature, `meter("6/4")`, and the core keeps it so ([#545](https://github.com/yggi/cells/issues/545)).
- Written out at a step a pulse, every signature from 2/8 to 16/8, 2/4 to 7/4 and 2/2 to 4/2 is the same meter again.
- One whose quarters sit inside its beats (6/4, or 2/2 in quarters) reads those quarters as beats, and is written by its signature or sizes.

**A meter's tempo read from a cell** ([#290](https://github.com/yggi/cells/issues/290)): `&bar meter("4/4") step=&tempo` with `&tempo step=104bpm`, a cell that is a rate alone (no braid), keeps time as `&bar meter("4/4") step=104bpm` does, its swing and its beats as written, so it is the piece's main meter and its taps read it; `step=&tempo*2` doubles it. A fragment that leaves its tempo to the text that uses it reads it so, a hole like a name (the seed meters do). A meter stepped by any other cell steps by that cell's steps, as before.

A meter knows four things ([decision 040](https://github.com/yggi/cells/blob/main/docs/decisions/040-pulse-beat-and-laps.md)):

| | What it is | 3/4 | 4/4 | 6/8 | 9/8 | 12/8 | 7/8 |
|---|---|---|---|---|---|---|---|
| **bar** | its lap | 3 quarters | 4 quarters | 6 eighths | 9 eighths | 12 eighths | 7 eighths |
| **pulse** | the numerator: equal steps of the denominator's length | 3 | 4 | 6 | 9 | 12 | 7 |
| **beat** | what is counted, what `bpm` counts | 3 | 4 | 2 | 3 | 4 | 3, unequal (3+2+2) |
| **the tree** | its groups and their proportions | | | 3+3 | 3+3+3 | 3+3+3+3 | 3+2+2 |

A `scan(…)` has as many pulses as entries, each a quarter, and its beats are its entries. **`pulse=`** says another note value for its entries: `scan(1!432 .72!96 …) pulse=16n` is a tempo map in sixteenths, its beats quarters (four entries each, the last cut where the scan ends) and its bpm counting them, as BWV 847's; its taps read note values by it (`16n` an entry, `4n` four). A meter written as levels counts its steps as pulses (eighths; quarters when every step is a beat, sixteenths when every beat is four), its beats from each `+` to the next.

- **bpm counts beats**: `meter("6/8") step=60bpm` is two dotted quarters a second, a bar of 2 s. With unequal beats the bar lasts beats ÷ bpm and the beats keep their proportions: `meter("7/8") step=90bpm` is a bar of 2 s, beats of 0.86, 0.57 and 0.57 s.
- **`beat=n`** is retired (#502): a meter counts its beats by its signature or its levels, so alla breve is `meter("2/2", 2)` (its bpm counts half notes) and a waltz in one `meter("*..", 4n)`. `beat=` is an unknown attribute.
- **`swing=8n:r`** — swing on the bar ([#18](https://github.com/yggi/cells/issues/18)): one level of the meter leans, named by its note value. Of each pair of eighths, the second starts r of the way through their beat (.5 straight, .67 a triplet swing, .6 a light one); a share is a decimal or a fraction, `swing=8n:2/3` the exact triplet swing and `swing=16n:31/60` ([decision 042](https://github.com/yggi/cells/blob/main/docs/decisions/042-swing-share-as-a-fraction.md)); `swing=16n:.55` leans the sixteenths and leaves the eighths straight.
  - **Pairs lean, a group of three stays straight** ([decision 071](https://github.com/yggi/cells/blob/main/docs/decisions/071-swing-leans-pairs.md)): `meter("7/8") swing=8n:2/3` swings the eighths of each two-eighth beat and plays the first beat's three evenly, as a band swinging a mixed meter (5/8, 7/8, 10/8) does in jazz, as Jambot's band does (its T16) and as the family's swing contract reads it. A finer level leans inside a three (`swing=8n:2/3,16n:.55` leans the sixteenths in every group). Where every group of the level is three (6/8's eighths), it leans nothing, with a warning. `:pairs` after a share (`swing=8n:2/3:pairs`, [decision 053](https://github.com/yggi/cells/blob/main/docs/decisions/053-the-pairs-alone.md)'s word) is an error: a share takes no word after it.
  - **Every node keeps its ends**: a beat, a group's start and a bar line never move, so an odd bar never drifts. Swing never changes a meter's pulse or beat, so it never changes what a tap counts, only where its steps fall; a level no beat divides into (`swing=4n:.67` in 4/4, its quarters the beats) leans nothing, with a warning.
  - **Taps are placed through it**, whatever the meter's own steps: `meter("4/4") swing=8n:.67` swings `step=8n` and `step=pulse*2` alike. **A division is even within the finest node of the tree its length divides** ([#15](https://github.com/yggi/cells/issues/15)): 16ths under swung eighths are even within each eighth (the second at a third of a long eighth); `8t` divides the beat and not the eighth, so its thirds are even in the beat (a triplet under swung eighths stays straight, its third on the swung eighth); `16t` divides the eighth, so its thirds are even within each swung eighth.
  - **So are the parts of a step** ([#121](https://github.com/yggi/cells/issues/121), #15), as the division they are: `step=4n [0 0]` under `swing=8n:.67` plays its second eighth where `step=8n` does, `step=4n [0 0 0]` its thirds where `step=8t` does, `step=8n [0 0 0]` where `step=16t` does, and `step=1m &rim(7,16,0)` under `swing=16n:.6` its strokes where `step=16n` does. So a subsequence is the chain on its tap under a swing too: `step=4n 0 [2 4 5]` is `step=4n*3 0@3 2 4 5`.
  - It swings a `meter(…)` and a `scan(…)` alike: a scan's taps lean within its bent beats.
- **`bend=4n:&table`** bends a level's nodes ([decision 080](https://github.com/yggi/cells/blob/main/docs/decisions/080-a-meter-is-a-tree-placed-through-a-time-map.md)): the nodes of the level named by note value take the table's numbers as their relative lengths, in turn, the bar as long as before. `&bar meter("*.-.+.-.") step=90bpm bend=4n:&rubato` with `&rubato 27 23 26 24` plays a bent 4/4, its eighths leaning within each beat and tapped by level.
  - A table longer than the bar spans bars, a tempo map: `bend=16n:&map` with `&map 1!432 .72!96 …` bends the sixteenths of as many bars as it holds.
  - **Its depth** ([decision 081](https://github.com/yggi/cells/blob/main/docs/decisions/081-swing-moved-at-the-bar-line.md)), after another colon: how far the table applies, its ratios raised to it. `bend=4n:&rubato:.5` is half the rubato, `:0` even, `:2` exaggerated, `:-1` inverted (the long beats short); with none it is 1, as written. It is the swing's partner, and moves as the swing's share does: `bend=4n:&rubato:&d` takes the cell's values as depths, `bend=4n:&rubato:0..1 * &k` puts a cell's 0..1 on a range, each read at the line of the table's span (the bar line, where the table fits a bar) and held through it.
  - A swing composes with it, finer within each bent node.
  - A meter `scan(…)` is its sugar: `scan(27 23 26 24) step=r` is `meter("++++") step=r bend=4n:&(27 23 26 24)`, every entry a beat.

  ```cells
  &bar meter("*.-.+.-.") step=90bpm bend=4n:&rubato
  &rubato 27 23 26 24
  &tune step=8n 0 2 4 5 7 5 4 2
  &v s=sine loop=C4
  &out map=sample [&tune * &v]
  ```
  - **A note's level is read where it is written**, before the swing ([#287](https://github.com/yggi/cells/issues/287)): a level line that multiplies a line (`[&euclid * &euclidLevel]`) gives each note the level of its step as written, as Strudel's `.gain("…")` is read at a hit's place in the cycle. So a line times a level line on another grid gives each note its own step's level, whatever the swing does to either.
  - **Read from a cell** ([#308](https://github.com/yggi/cells/issues/308)): `swing=&swing`, with `&swing swing=8n:2/3`, a cell that is a swing alone (no braid, no step, nothing but its `swing=`), swings the meter as the swing written on it would, in any of its forms (a fraction, `free(…)`, several levels), as `step=&tempo` reads a rate alone. So a fragment can leave its swing to the text that uses it, or give its own as a helper: the seed `meter` does, its `&swing` a parameter (`&bar swing=8n:2/3 from bar &tempo`), and a text that swings otherwise passes its own (`&bar swing=&swing from bar &tempo`, `&swing swing=8n:free(.64, .5..0.75)`). Anything else read there is an error.
  - **Several levels** nest, coarse to fine, each node keeping its ends: `swing=8n:.6,16n:.55`. One level alone can be left free: `swing=8n:free(.5, .5..75)`.
  - **Moved by a cell** ([decision 081](https://github.com/yggi/cells/blob/main/docs/decisions/081-swing-moved-at-the-bar-line.md)), one level alone: `swing=8n:&lean` takes the cell's values as shares, and `swing=8n:.5...75 * &k` puts a cell's 0..1 on a range, its ends sliders or centre ± reach (decision 079). Each bar plays the share read at its bar line, held through the bar. The bar line is the one place no swing moves, so a cell the same meter steps can set it: `&lean step=1m .55 .67` leans every other bar further. A reader with no time (the meter's drawing) holds a range's first end, or the cell's first value. `swingOfBar(plan, meter, bar)` reads a bar's swing, for a host's frames.

```cells
&tempo step=120bpm
&bar meter("4/4") step=&tempo swing=8n:&lean
&lean step=1m .55 .67
&v s=tri loop=C4
&hat step=8n 0 0 0 0 0 0 0 0
&out map=sample [&hat * &v]
```

  - **Bare, `swing=r`**: on a list stepping at a rate (no bar), of each pair of its steps the second starts r of the way through the pair. On a meter it is an error, since the level of a cell's own steps changes with its subdivision: it names the level (`meter("4/4", 2) swing=.67` is `swing=8n:.67`). Where the meter's own steps are its beats, which swing never moves, it leans nothing and says so.
  - **A line's own swing** ([decision 156](https://github.com/yggi/cells/blob/main/docs/decisions/156-every-number-moves.md)): on a line or a clock that taps a meter or steps on another, `swing=r` leans the pairs of its own steps, in place of the meter's swing: an eighth on a line of eighths, a sixteenth on sixteenths. So each track of a machine swings by itself: `&c1 step=8n swing=.6 0` and `&c2 step=16n swing=.55 0`, and the lines they step. At `.5` a line plays straight under a meter that swings.

- **`legato=16n:.5`** — the meter's articulation ([#94](https://github.com/yggi/cells/issues/94)), a share of each note's written length by level (its steps, the end swung as the onset is: [sound.md](sound.md)), as swing names its levels: a line that taps the meter and states no `legato=` of its own sounds its notes at the share of its tap's level, the finest level at or above its step (`legato=16n:.5,4n:.8`: `step=16n` and `step=32n` at .5, `step=8n`, `step=pulse` and `step=beat` at .8 in 4/4, `step=2n` as written). An unequal beat (7/8's) is read by its longest. A line's own `legato=` wins ([sound.md](sound.md)); a line at a rate, or stepped by another cell, is as written. With swing, a meter fragment carries a feel: where its notes fall and how long they sound. One level alone can be left free: `legato=16n:free(.5, .25..1)`.

```cells
&bar meter("4/4") step=&tempo swing=8n:.6
&tempo step=100bpm
&eighths step=8n 0
&tick s=sine loop=A5 env=&(map=adsr 0 .03 0 .02)
&out loop=SAMPLE_RATE map=sample [&eighths * &tick]
```

In 7/8: the eighths of the first beat even, those of the second and third swung.

```cells
&bar meter("7/8") step=&tempo swing=8n:2/3
&tempo step=90bpm
&eighths step=8n 0
&tick s=sine loop=A5 env=&(map=adsr 0 .03 0 .02)
&out loop=SAMPLE_RATE map=sample [&eighths * &tick]
```

## Taps

A line taps a meter by pulse, beat or note value, never by the meter cell's own steps ([decision 040](https://github.com/yggi/cells/blob/main/docs/decisions/040-pulse-beat-and-laps.md)), so changing the meter (4/4 to 3/4) or its swing doesn't change what a line means:

- **`step=pulse`**, **`step=pulse*k`** — each pulse, or each in k equal steps: in 7/8, `pulse` is seven equal eighths, `pulse*2` fourteen sixteenths.
- **`step=beat`**, **`step=beat*k`** — each beat, or each in k equal steps: in 7/8, `beat` is a dotted quarter and two quarters, `beat*3` three eighths and two triplets.
- **Note values**: `1n` `2n` `4n` `8n` `16n` `32n`, triplets `4t` `8t` `16t`, dotted `2n.` `4n.` `8n.`, and the bar, `1m`.
- **A tap comes round at the bar**: a note value longer than what is left of the bar is cut at the bar line. `1n` in 3/4 is one step a bar, a bar long; `4n.` in 4/4 is 3+3+2 eighths, the tresillo. **`%nm`** after the tap runs it n bars before it comes round ([decision 113](https://github.com/yggi/cells/blob/main/docs/decisions/113-lap-ends.md)): `step=1n%4m` in 3/4 is three whole notes over four bars; on `step=1m` the steps are bars, `step=1m%4`.
- A tap reads the piece's **main meter**, its root: the one meter with a tempo of its own, a rate or a tempo cell's, wherever it is written ([decision 095](https://github.com/yggi/cells/blob/main/docs/decisions/095-one-root-meter.md)). Every other meter is derived from it by a tap (below) and is named by what reads it: `step=&clave:pulse`, `step=&waltz:4n`. A second meter with a tempo of its own is an error that writes its tap. The clocks of the wall (`loop=1d`, `loop=1min`) are the environment's, not the piece's tempo: a piece may hold any number, and where it holds several and no meter of its own every tap names its clock, `step=&minute:4n` ([decision 091](https://github.com/yggi/cells/blob/main/docs/decisions/091-a-tap-names-its-meter.md)).
- **A meter derived from another** ([#778](https://github.com/yggi/cells/issues/778)): a `meter(…)` stepped by a tap of a meter, `&waltz meter("3/4") step=beat/2`, is a meter of its own, a step of the tap a beat of it, as its bpm would count them. Lines read it as any meter, `step=&waltz:4n`, `&waltz:beat`, `&waltz:1m`, and it follows the meter it taps: three against four, a canon at a ratio (`step=beat*5/4`), a phase (`step=beat*121/120`) are each one tempo and a ratio. The ratio may be left free, `step=beat*free(1.25, .5..2)`: a second tempo slider is a slider on the ratio.
- **A length takes any time** (decision 154): `delaytime=`, `glide=`, an envelope's `attack=` `decay=` `release=`, a compressor's times, `ring=`, a tape's `length=`, a head's `at=`. `delaytime=8n` is an eighth at the tempo in force (a tape's: the start's), `4n.` .75 s at 120 bpm even where the bar line cuts it, `glide=2hz` half a second. An uneven beat is its bar's mean. No swing moves it.
- The meter places the tap's steps: a scan bends them, `swing=` leans them (each node keeping its ends), a motor drags them. A part of a step (a subsequence's steps, a Euclid's strokes) is placed from where it is written through the swing as the division it is, so it lands where a tap of that division does: `&euclid step=1m &rim(7,16,0)` under `swing=16n:.6` strikes where `step=16n` does ([#121](https://github.com/yggi/cells/issues/121)), `step=4n [0 0 0]` under swung eighths where `step=8t` does (#15). A note's end under `legato=` is placed so too where its division is one the swing doesn't hold (a triplet's), and otherwise continuously, even between the points of the finest level the swing leans. On a tap the swing doesn't place (`8t` under swung eighths), its parts are even within its step.

A line stepped by the meter cell's own steps (`step=&bar`, `step=&bar*2`) is an error that names the tap saying the same (`step=8n`): a line taps a meter, never its cell's own steps (decision 040).

```cells
&bar meter("7/8") step=&tempo
&tempo step=90bpm
&count step=beat 0 3 5
&eighths step=8n 0!7
&tresillo step=4n.%2m 0 0 0 0 0
&click s=sine loop=A5 env=&(map=adsr 0 .03 0 .02)
&out loop=SAMPLE_RATE map=sample [&count * &click, &eighths * &click * .3, &tresillo * &click * .5]
```

### A digit by name

A piece's digits are read by name after a dot ([decision 111](https://github.com/yggi/cells/blob/main/docs/decisions/111-the-dot-reads-a-digit.md), [#51](https://github.com/yggi/cells/issues/51)): **`&bar.beat`** is the beat of the bar it is on, counted from 0, so `0 1 2 3` in 4/4 and `0 1 2` in 7/8 as 3+2+2, each as long as its beat is; **`&bar.pulse`** is the pulse of that beat, the next digit down (`0 1 2 0 1 0 1` in that 7/8, always 0 in 4/4, where a beat is a pulse); and any stepped line's **`&tune.step`** is which of its entries is playing, on its own clock (a repeat `x!n` is n entries, a subsequence one), so a line of one step a bar counts a phrase's bars; and its **`&hits.hit`** is which of its hits, counted from 0 each lap, a rest holding the hit before it (`0 1 2` under `euclid(3, 8)`, wherever the first falls: [decision 143](https://github.com/yggi/cells/blob/main/docs/decisions/143-processors-as-templates-of-lanes.md), a lane's first hit). Each is a held value, like a `loop=` line's: it starts no notes, it moves the notes that start. Two grow ([decision 113](https://github.com/yggi/cells/blob/main/docs/decisions/113-lap-ends.md)): **`&bar.bar`** is the bar the piece is on, from 0, and never comes round, and **`&tune.lap`** the times a line has come round, on its own clock; each is a held 0 on a helix of 1 (`helix=`, above), so `&bar.bar` is `step=&bar:1m helix=1 0`. The tutorial's *Digits* piece hears the first three, *Helix* the bar. A dot after a reference is the digit's, and a line can't be named by one (`&bar.beat step=…` is an error: a line names a cell). So far there are these six; the others (`.sub`, `.phase`) come one at a time, and a name that isn't one yet says what there is. Below, the tune climbs a semitone a beat and comes down at the bar line:

```cells
&bar meter("4/4") step=&tempo
&tempo step=90bpm
&tune over=scale(major) step=8n 0 2 4 2
&lead s=saw loop=C4 env=&(map=adsr 0 .05 .3 .1)
&out loop=SAMPLE_RATE map=sample [(&tune + &bar.beat) * &lead * .4]
```

## Laws

A **law** computes a cell's notes instead of writing them: `fiveto12` is the 5 to 12 cycle, a day of music (`src/engine/fiveto12.ts`), a plugin-fragment cells holds itself ([decision 085](https://github.com/yggi/cells/blob/main/docs/decisions/085-plugin-fragments.md)). A piece takes it from the clock it reads, its main argument: **`&cycle from five_to_twelve &day`**, where `&day` is a day meter, a clock whose loop is a day, `&day scan(1!24) loop=1d`. **`anchor=hh.mm`** on that clock is the time of day it stands at when play starts (`anchor=11.55`); written on the law's head, it is a warning that says where it goes. Its notes are read by the language: a `from` line copies the fragment file's cells into the piece, each fill carrying its first lap (`fill(five_to_twelve, notes, &day) …`), and realize plays the laps one by one: degrees over its key, its levels and places as cells ([plugins.md](plugins.md)). Drawn **`show=sun`** (a built-in plugin), the day meter is a 24-hour dial, noon at the top. Rates take time units: `min` `h` `d` `wk` (`loop=1d` is one lap a day). See the example *5 to 12*.

```cells
&day scan(1!24) loop=1d anchor=11.55 show=sun
&cycle from five_to_twelve &day
&glass s=tri loop=C4
&out map=sample [&cycle * &glass * .3]
```

The old spelling, `&cycle law=fiveto12 over=&day`, is no longer written by a piece: a built-in plugin-fragment's block carries it, and a piece takes the law with `from`.

## Laps and selectors

**Three words, three things** ([decision 044](https://github.com/yggi/cells/blob/main/docs/decisions/044-tap-reads-the-meter.md)). A **tap** reads a meter by pulse, beat or note value (`step=beat`, `step=16n`: [decision 040](https://github.com/yggi/cells/blob/main/docs/decisions/040-pulse-beat-and-laps.md); `src/engine/compiler/clocks.ts` and `src/engine/clocking.ts`). A **section** is a name in a selector's table that steps a part's cells ([decision 016](https://github.com/yggi/cells/blob/main/docs/decisions/016-arranging-at-the-input.md), `src/engine/compiler/sections.ts`). A **reader** reads a net: a canon's copy, a tape's head ([decision 010](https://github.com/yggi/cells/blob/main/docs/decisions/010-canon-copies.md)); a pick is a fixed reader on a turning cell ([braid.md](braid.md)).

- **`laps=n`** — a clock plays n laps, then nothing it drives sounds: a piece that ends. The transport stops at the end.

```cells-fragment
&bar scan(27 23 26 24) step=free(66bpm, 40..96) laps=30   # thirty bars, then it ends
```

- **A selector** switches sections: an arrangement ([decision 016](https://github.com/yggi/cells/blob/main/docs/decisions/016-arranging-at-the-input.md)). A stepped table of names (`&sections step=4n &verse &chorus`) declares them as its **sections**, each stepped as the table is; a part's cells are stepped by its section (`step=&verse*2`); the selector reads the table (`over=&sections`) and steps through it, each of its steps naming the sections that are on (a chord of numbers turns several on together). What a section steps plays while it is on, from its top each time it is turned on; the rest stands still. That is every line it steps, whatever it is read for: a melody, a level (`map=amp`), a line a parameter or `legato=` reads, a pitch added, a harmony. Read by a part that plays on while the section is off, such a line holds where it stopped. A section steps only what is stepped or looped from it: a drone on a clock of its own plays on. Two selectors reading one table AND together: a section is on only while every one of them has it on (`&song` the form, `&mute` a second selector over the same `&sections`, a section plays where both pick it). The parts' sound goes straight to the sound card. Pop song and 8-bit: Korobeiniki are arranged this way; [BWV 847](../../examples/bwv847.md) the other way round, its table the five voices and its selector's steps the piece's sections, each step naming the voices that play (`[0,1]@384 1@48 …`), with `restart=resume`.

```cells
&bar meter("4/4") step=&tempo
&tempo step=100bpm
&lead s=saw loop=C4
&bass s=saw loop=C2
&sections step=4n &tuneBar &bassBar
&tune step=&tuneBar 0 2 4 5
&roots step=&bassBar 0
&song over=&sections step=1m laps=1 [1] [0,1] [0,1]
&out loop=SAMPLE_RATE map=sample [&tune * &lead * .3, &roots * &bass * .5]
```

A section may have a line of its own with attributes only, and stays a section (`&tuneBar off` switches the tune's part off in every step of the song; holding its bulb in the graph writes that line). A name the table declares must step something (`step=&tuneBar`), or the compiler says so, and so does a table of sections no selector reads (every part would play all the time); a table of names none of which steps anything is a braid of cells as before (an unknown name an error). The old form, a selector reading a table of mixes and their sound through it, is an error now, and the error says what to write instead.

**`restart=`** names what switching a part on does to its time ([decision 032](https://github.com/yggi/cells/blob/main/docs/decisions/032-restart-policies.md)), on a section's line (`&tuneBar restart=resume`) or on the selector, for all its sections (a section's own line wins): **`restart`**, from its top each time (the default); **`resume`**, its time paused while it is off, going on where it stopped; **`free`**, its time running on as if never switched, only its sound gated (Strudel's default), so it lands where an unswitched copy would be. With several selectors on one part, the first that names a policy other than `restart` rules. A part the selector's next step names again stays on: under `resume` and `free` its notes go on through the step, a note held across it held whole; under `restart` it starts again from its top, as each step that names it switches it on. [In C, a sketch](../../examples/in-c.md) needs `resume`: each player repeats a cell until moving on, and one who sits out comes back where they left off.

```cells
&bar meter("4/4") step=&tempo
&tempo step=120bpm
&major scale(major)
&sections step=4n &mel
&mel restart=resume
&song over=&sections step=4n laps=1 0@2 ~@2 0@3 ~ 0 ~
&tune over=&major step=&mel 0 1 2 3 4 5 6 7 8 9 10 11
&lead s=sine loop=C4
&out map=sample [&tune * &lead]
```

- **A band** switches performers: who plays when ([decision 061](https://github.com/yggi/cells/blob/main/docs/decisions/061-the-band.md), `src/engine/compiler/band.ts`). A table whose entries are performers, gates or roles ([mix.md](mix.md)), is a band, a table as a kit is, with no step= of its own; a selector reading it steps through it, each of its steps naming the entries that play. A role stands for all its players, and a gate named itself is switched alone; a gate is one entry of a band. The selector switches their sound and leaves their time on the meter: their parts tap it as they did, so they swing, and a part a `from` line takes is arranged as it is taken, with no section to step it. So a performer's `restart=` is **`free`** unless one is written, as a player who sits out comes back in time; `restart` and `resume` work as on a section, on the selector or on a performer's own line, and warn where the selector switches off the bar (`step=1m` keeps each note's place in the bar). A part a section steps too keeps the section's `restart`: a band that keeps it on step after step changes nothing.

```cells
&bar meter("4/4") step=&tempo swing=8n:2/3
&tempo step=120bpm
&key scale(major, G)
&violinV s=saw loop=G4 env=&(map=adsr .05 .2 .7 .3)
&celloV s=saw loop=G2 env=&(map=adsr .05 .2 .7 .3)
&melody over=&key step=8n 0 2 4 5 4 2 0 ~
&harmony over=&key step=4n -3 0 -1 0
&violin play=&melody level=.6 &violinV
&violin2 play=&harmony^$-12 level=.4 &violinV
&cellist play=&harmony &celloV
&lead map=role &violin
&comp map=role &violin2 &cellist
&band &lead &comp
&form over=&band step=1m 1 [0,1]!3 ~ 0   # the comp alone, then all, then a bar's rest, then the lead
&out loop=SAMPLE_RATE map=sample [&violin, &violin2, &cellist]
```

The transport marks a selector's steps and jumps to them ([../ui/transport.md](https://github.com/yggi/cell-studio/blob/main/docs/ui/transport.md)). Selectors reading in a voice's or a melody's position are not built ([../limits.md](https://github.com/yggi/cell-studio/blob/main/docs/limits.md)).
