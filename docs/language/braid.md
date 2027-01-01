# Braids

What goes inside a cell: generators, and how to pick from, shift and transpose another cell's braid.

## Generators

- **`scan(intervals)`** — running totals, its lap their sum. `scan(2 2 1 2 2 2 1)` is the major scale (0 2 4 5 7 9 11, lap 12); `scan(3 3 2)` the tresillo (lap 8); `scan(27 23 26 24)` a bent 4/4 bar (beats at 0 27 50 76 % of a lap of 100). Turning a scan walks its modes.
- **`even(k, n)`**, **`even(k, n, phase)`** — the maximally even necklace, k places spread as evenly as they go over n, as a table: the scan of its intervals (`even(3, 8, 2)` is `scan(3 3 2)`, the tresillo's places; `even(7, 12, 5)` is `scan(2 2 1 2 2 2 1)`, the major scale and the standard bell). Its phase, 0 to k − 1, is its mode, each phase one place moved, every mode starting on 0: `even(7, 12, p)` is the diatonic mode of phase p, darkest to brightest, as `scale(&mode)` reads it; `even(5, 12)` the major pentatonic and phase 3 the minor. Each argument may be a cell that is one number, filled as the piece is built (`even(7, 12, &mode)`, [decision 093](https://github.com/yggi/cells/blob/main/docs/decisions/093-a-generator-reads-a-cell-that-is-one-number.md)); a mode's name is a phase of `even(7, 12)` alone. It is the one generator under the scales, the even rhythms and a meter's groups ([decision 072](https://github.com/yggi/cells/blob/main/docs/decisions/072-even-is-the-foundation.md)). `euclid(k, n, r)` below is the same set as a rhythm of n steps, turned as Strudel's; `euclid(k, n, r)` strikes `even(k, n, r + offset)`'s places, the offsets in yggi/music-commons `contracts/euclid` (decision 037).
- An interval can be **`geo(r, n, k …)`**: r^(k/n) for each k, a geometric series; `x!n` repeats it n times.
- **`euclid(k, n)`** — k hits spread evenly over n steps (`euclid(3, 8)` is the tresillo); `euclid(k, n, shift)` turned right by shift steps, as Strudel's `(k, n, r)`: `euclid(3, 8, 2)` is `x.x..x..`. The same rhythm inside one step is Strudel's `x(k,n,r)` on that step: `0(3,8,2)`, `&bd(3,8)` ([cell.md](cell.md)).
- **`sin(n)`** — one cycle of a sine in n steps (a voice's waveform); **`saw(n)`**, **`tri(n)`**, **`square(n)`** the same for a saw, a triangle and a square. Each runs −1…1 from the start of its cycle, as Strudel's bipolar signals (`sine2`, `saw2`, `tri2`, `square2`) taken at each step: `saw(4)` is −1 −.5 0 .5, `tri(4)` −1 0 1 0, `square(4)` −1 −1 1 1. A range after the steps lays the wave within it, `sin(12, 0..1)` (Strudel's `sine.range(0, 1)`): the share a factor reads, since a value below 0 is held at 0 there (decision 067 §5, amended by #884).
- **`white(n)`**, **`pink(n)`**, **`brown(n, step)`** — n values of a noise, drawn from the cell's `seed=` (0 where it writes none), −1…1 or laid within a range after the arguments as a wave is ([decision 109](https://github.com/yggi/cells/blob/main/docs/decisions/109-noise-as-a-table.md)): white each value its own draw; pink the mean of draws held for runs of 1, 2, 4 … values (Voss and McCartney), so it moves slowly and quickly alike; brown a walk from the middle by uniform steps of ±`step`, a share of its range, folded back at its ends and bridged so the lap's end meets its start. The control-rate twins of `s=white`, `s=pink`, `s=brown`: `&wander ramp step=8n seed=3 brown(64, .08, 0..1)` then `lpf=180..2400 * &wander` (the example `noises`). n and the step may each be a cell that is one number (`brown(&n, &rough, 0..1)`, filled as the piece is built), and the step a slider, `free(.06, .01..0.3)`. A start after the range begins the walk there, in the range's units, and the bridge brings its lap back to it: `brown(4096, .03, 0..1, .3)`, a cell or a slider too. Sugar over a table: the cell plays its values, and the core keeps it as written.
- **`spell("text", &table, "names")`** — a text spelled through a table: each character that is one of the names plays that entry of the table, then a rest; a character not among them (a space) rests two steps. The text may be `free("…")`, a field to type in, and the text and the names may each be a text cell (`&names "S O /"`, decision 101). What an entry plays depends on what it is (#968): a number its note; a chord, whole; a subsequence, whole and divided within its one step (`[0 0]` two halves, as Strudel reads it); a cell, spliced at its own length, each of its steps one of the spelling line's (`&dah 0@3 ~` takes four steps), so characters may be as long as their codes. The examples: `dtmf` (a keypad, each key a chord) and `telegraph` (the library's `morse`, each letter a cell of dits and dahs at the ITU's timing).
- **A generator's argument may be a cell** that is one value, filled as the piece is built ([decision 101](https://github.com/yggi/cells/blob/main/docs/decisions/101-a-text-cell.md), after 093): a number (`euclid(&k, 8)` with `&k 3`), or a **text cell**, a cell whose braid is one text in quotes (`meter(&meter)` with `&meter "3/4"`). A fragment's parameter passes a generator's argument so: `&bar from bar(meter="3/4") &tempo`. A text is read by a generator alone.
- **A generator's number may move at its lap** ([decision 143](https://github.com/yggi/cells/blob/main/docs/decisions/143-processors-as-templates-of-lanes.md)): a cell stepped once each time the line comes round, `&k step=cycle(&hits) 3 5 2` under `&hits step=16n euclid(&k, 16)`, plays each lap as the call with that lap's value written in, `<euclid(3,16) euclid(5,16) euclid(2,16)>@16` (law L31); its laps are its cells' lengths' least common multiple. A drawn cell is a pattern that mutates, keyed on its seed and the lap: `&k step=cycle(&hits) seed=4 brown(16, .2, 2..9)`, rounded to whole hits. An argument that sets the length (euclid's n) makes each lap as long as it says, and it may be a sum, `[16 + &wander * &drift]` ([decision 156](https://github.com/yggi/cells/blob/main/docs/decisions/156-every-number-moves.md); [cell.md](cell.md)).
- **A root** is a bare grid: `&edo19 map=edo(19)` ([tuning.md](tuning.md)).

```cells
&major scan(2 2 1 2 2 2 1)
&tresillo scan(3 3 2)
&hits euclid(5, 12)
&wave sin(12) loop=220
&ramp saw(8) loop=110
&k 3
&tresillo2 euclid(&k, 8)
&moves step=cycle(&mutating) 3 5 2
&mutating step=16n euclid(&moves, 16)
&sig "7/8"
&aksak meter(&sig) step=120bpm
```

## Picks and shifts

These read a braid *as written* or moved. They go where a braid is used — braids, `out`, and (shifts only) `over=`; `step=` and `map=` take whole cells.

- **`&t[i]`**, **`&t[a:b]`**, **`&t[a:b:step]`** pick from the braid *as it is turned*, Python-style: `&x[0]` first, `&x[-1]` last, `&x[1:3]`, `&x[:-1]`; `&x[::-1]` is the retrograde, `&x[::2]` every other. A pick keeps each token's modifiers and length; a subsequence (`[2 4]`) is one token, and so are `<2 4>`, `[2 4]/2`, `2(3,8)` and `[2 4|5]`, whatever lap they are on. A pick is a fixed reader on a turning wheel: with `&key shift=2`, `&key[0]` is D and `&key[0] &key[4] &key[7]` D F♯ A; an entry that wraps climbs a lap (`&key[10]` is the C above). It follows the shift as it stands when the note sounds — a stepped key, a `free()` one — when the cell it picks from is plain numbers and is read in another cell's braid (in a mix a cell plays on its own clock, picked or not).
- **`&t[$i]`**, **`&t[$a:b]`** pick *as written*, whatever the shift: with `&key shift=2`, `&key[$0] &key[$4] &key[$7]` is C E G.
- **`&t[<<n]`**, **`&t[>>n]`** — &t shifted back / forward by n (default 1), on top of its own rotation; wrapped entries climb a lap. `&john[<<]` is the theme one unit behind; `over=&scale[<<]` reads one step lower. In `out` the brackets keep shifts apart from pitch arithmetic: `(&alto[<<] - 7) * &cello` — a bar behind, a fifth below.
- Slices rotate too, without the climb: `&x[-1:] &x[:-1]`.
- **`&x^n`** moves a reference n steps of the table it is read through (degrees: relative), **`&x^$n`** n steps of the grid after its tables (semitones on the 12: absolute): `&m^1` a degree up, `&m^$7` a fifth up ([decision 015](https://github.com/yggi/cells/blob/main/docs/decisions/015-caret-is-degrees.md); below).
- **`shift=n`** rotates the braid by n (wrapped entries climb a lap: a shift of more than twenty laps carries its notes out of hearing, and warns).

```cells-fragment
&canon [&theme * &lead, &theme[<<] * &lead, &theme[<<2] * &lead]
&back &theme[::-1]
```

```cells
&key shift=2
&tonic &key[0]
&major &key[0] &key[4] &key[7]
&cmajor &key[$0] &key[$4] &key[$7]
```

## Operations: degrees and inversion

A reference's numbers are indices into the table it is read through, so they can move before the table reads them. Two operations do that, by name; they go where a step goes, in a braid:

- **`degree(&x, n)`**, short **`&x^n`** — &x moved n steps of its table: a degree up the scale (`&x^-1` one down, past the tonic into the octave below). Not `&x^$n`, which moves grid steps after the table: over C major, `&m^1` makes C D E into D E F, `&m^$1` into C♯ D♯ F. `$` is the absolute frame, as in a pick (`&x[$0]`: as written). n is a whole number, signed or not, spaces allowed (`degree( &x , +1 )`); one `^` per reference (nest with `degree(…)`), and only where a braid plays the cell, `base=` copies it or a gate's `play=` plays it: after `over=`, `step=` and the like it would be ignored, and warns. A degree of more than a hundred octaves of the grid carries the notes out of hearing (above 20 kHz they are dropped), and warns.
- **`inverse(&x)`** — &x mirrored round its table's first entry: inversion within the scale, its steps kept (C D E into C B A). An accidental is mirrored with its note.
- They nest, innermost first: `degree(inverse(&x), 4)` is 4 − each value, mirrored round the third degree; `inverse(inverse(&x))` is `&x`. Picks and modifiers work as on any reference: `degree(&x[::-1], 2)!2`.

```cells
&major scan(2 2 1 2 2 2 1)
&motif 0 1 2 4
&tune over=&major step=4 &motif &motif^1 inverse(&motif) degree(inverse(&motif), 4)
```

### Voicings: a stack's tones by octaves

A stack keeps its chord while its tones move by octaves of the table it is read through: a lap of the table, 7 steps over a diatonic key, 5 over a pentatonic, the grid's own 12 where it reads none (#1247, [decision 143](https://github.com/yggi/cells/blob/main/docs/decisions/143-processors-as-templates-of-lanes.md)). Each onset of the cell is a stack, its tones counted from the lowest:

- **`invert(&x, n)`** — turned n times: its lowest tone up an octave each time, so a triad turned once is its first inversion (C E G into E G C) and turned three times the same a whole octave up. A negative n turns it down, its highest tone an octave down each time.
- **`drop(&x, k)`** — its k-th tone from the top down an octave: `drop(&x, 2)` is a drop-2 voicing (C E G B into G C E B), `drop(&x, 3)` a drop-3; 0, or past the stack, drops none.
- **`spread(&x, n)`** — every other tone from the second up n octaves: an open voicing at 1 (C E G into C G E).
- Each count is a whole number and may be left free (`invert(&x, free(0, -3..3))`) or filled by a cell, as a degree's is. They nest with each other and with `degree(…)` and `inverse(…)`, innermost first: `spread(invert(&x, 1), 1)` opens the first inversion; `degree(invert(&x, 1), 1)` moves the voiced stack a degree up, as `invert(degree(&x, 1), 1)` does; under an `inverse(…)` inside it the stack is upside down, and its lowest tone is the one it reads as lowest.

```cells
&key scale(major, C)
&shape [0,2,4,6]
&comp over=&key step=1 &shape invert(&shape, 1) drop(&shape, 2) spread(&shape, 1)
```

`&x^k` plays what a cell reading a shifted table plays (`&y over=&scale[>>k] &x`), without the cell. Mixes move pitch in semitones instead (`(&x + 12) * &lead`, [mix.md](mix.md)). The other operators are decided together, in one pass (#179).


## A copy, changed: base=

**`base=&x`** makes a cell a copy of &x, changed where it says ([decision 026](https://github.com/yggi/cells/blob/main/docs/decisions/026-base.md)): an overdub,
a delta. A fugue's entries are this: one subject, each entry a little bent.

- **Its braid goes over the base's, step by step.** `=` keeps the base's step as it is there (read "the same"); a value
  in its place changes it; `=!n` keeps n steps, `=@n` keeps one's pitch held n; what goes past the base's end is added, and nothing
  written is the base as it is. A run in the base (`x!3`) counts as its steps.
- **Transposed:** `base=&x^$n` moves what it keeps n steps of the grid (a cell that reads no table: semitones), `base=&x^n`
  n steps of its table. What the cell writes itself is what it plays.
- **Its attributes:** what it doesn't set, the base's (its table, its clock, its shift, a voice's sound); its label,
  notes, `laps=` and `off` are its own. `&lead2 base=&lead lpf=2000` is the lead, brighter.
- A copy of a copy works; one that comes round to itself is an error on `base=`.
- **A copy of a meter is a meter** (#507): `&bar base=&grouping step=&tempo swing=&swing` with `&grouping meter("7/8")` is 7/8 at that tempo, swung; the seed `meter` fragment is written so, its grouping an argument.

```cells
&bar meter("4/4") step=&tempo
&tempo step=90bpm
&subject 0 -1 0@2 -5@2 -4@2 0 -1 0 2 -5@4
&answer base=&subject^$7 =!3 0@2
&last base=&subject^$-12 =!9 =@8
&tune step=16n &subject &answer &last
&v s=tri loop=C4
&out map=sample [&tune * &v * .4]
```

The folder (`engine/fold`, [notes/fold.md](https://github.com/yggi/cells/blob/main/docs/notes/fold.md)) writes what returns nearly the same this way when a MIDI
file is converted to cells: BWV 847's subject and its bent entries.
