# Tables

Reading through a table: `over=`, `shift=` and `scale()` say which grid a cell's numbers index into.
What a key, a tonic and a mode are, beside the meter and the tempo, and how the two line up: [foundations.md](foundations.md); this page is their reference.

## Reading through a table

- **`over=&t`** — a number x means entry x of &t; past the end it climbs a lap. Without `over=`, a cell reads through the table of whoever splices it. A table is its numbers: cells spliced into it aren't entries, and reading through one says so (unless it's a line of chords, below, a kit, a table of voices, or a table of sections a selector switches: [time.md](time.md)).

## The chord in force

- **Over a braid of stacks, the chord in force** ([#95](https://github.com/yggi/cells/issues/95)): when every step of the table is a stack, `over=` reads the stack sounding at the note's onset, as Strudel's `n(…)` reads `.chord(…).voicing()`. Over `&harm over=&key step=2n [0,2,4,6] [4,6#,8,10]` in A minor, `0 1 2 3` plays A C E G under the first stack and E G♯ B D under the second; past the chord's last tone it climbs to the same chord a lap up (`4` is A an octave up, not the next chord's E), below its first it falls a lap (`-1` is G below), and an accidental moves a degree of the table below (`0#` under Am7 is B). `over=&harm[>>]` reads the next chord, `[<<]` the one before; after the last the next is the first, a lap up. **A rest between stacks keeps the chord struck before it in force** ([#1052](https://github.com/yggi/cells/issues/1052)): over `[0,2,4] ~ [5,7,9] ~` a line reads C's chord through the first rest and A's through the second, and a lap that opens on a rest reads the braid's last chord, round its end. Chords written with `hold`, which start no notes of their own, are read the same ([#1334](https://github.com/yggi/cells/issues/1334)). A braid that mixes stacks and single numbers is not a braid of stacks: it reads as any table, its numbers in order as turned.
- **A line of chords is what it plays** ([decision 152](https://github.com/yggi/cells/blob/main/docs/decisions/152-a-line-is-its-notes.md), [#1308](https://github.com/yggi/cells/issues/1308)): chords spliced by name (`&harm step=1m &I &IV`), inverted, placed by `lead`, `each` or `on=`, or given by a processor are read as they sound, `0` the first note written. A melody stays a table.

## Figures over a chord

- **A figure over the chord in force** ([decision 120](https://github.com/yggi/cells/blob/main/docs/decisions/120-reading-a-harmony.md), [#1066](https://github.com/yggi/cells/issues/1066)): `up(n)`, `down(n)`, `updown(n)`, `played(n)` and `pick(n)` are a line's braid, one step read anew at each of its steps, over n laps (1 where left out, at most 8) of however many tones the chord in force has, counted from where it was struck, so a new chord starts it again. `&arp over=&chords step=16n up(2)` is an arpeggiator up two octaves of a triad or of a seventh alike: `up` low to high, `down` high to low, `updown` there and back without repeating its ends, `played` as the stack is written (the import's `&held` writes each in the order struck, decision 119), `pick` one of them drawn from the line's `seed=` at each step. **`gaps`** on a reader rests where the harmony rests, unlatched, where without it the chord before a rest stays in force (#1052): `&arp over=&chords gaps step=16n up(2)`; **`gaps=`** a choice between them, `gaps=free(1, 0..1, "latch gaps")` (#1222).
- **A figure chosen by a control** (#1219): `figure(kind, n)` is the figure as an argument, `figure(updown, 2)` the same as `updown(2)` (`up` 0, `down` 1, `updown` 2, `played` 3, `pick` 4), so a control picks the figure: `&arp over=&in gaps step=16n figure(free(0, 0..4, "up down updown played pick"), free(2, 1..4))`, its laps a second control. Moving the choice compiles the piece again.

## Voicings and a scale lock

- **A chord on the note held** (#1221): **`on=&line`** counts a reader's degrees from the degree of its table nearest the lowest note `&line` holds in force (the nearer below on a tie), and rests where it rests: `&chord over=&key on=&in step=&in [0,2,4,6]` is the key's seventh on each note held, D minor's on a D over C major. A line with steps is heard as it plays, a melody a note at a time. It needs `over=`, and takes the line unturned.
- **How a chord goes to the next** (#1243 to #1245, decision 143): three words on a line that reads a table, each a choice too (`word=n`, `tie=0`). **`tie`**: a tone the step before sounds up to this step's start is held on, not struck again (over C then Am, `[0,2,4]`, only the A is struck; on a melody `0 0` is one note); a line stepped by the keys held ties by default. **`lead`**, `lead=C3..C5`: each tone of a new chord at the octave that moves the voices least from the chord before, matched one for one, within an octave either side of the chord as written or the range named; the first chord as written. **`each`** (with `on=`): a chord on every note held, a tone two of them share sounding once (C4 and E4 held under `[0,2,4]` play C E G B). They go with the line where it is spliced, and `lead` and `each` hold where a finer line strikes it (`(&chords + &strike) * &lead`, #1298).
- **A scale lock** (#1246): **`snap=n`** on a mix moves every note it plays onto the table it reads: `snap=0` to the nearest degree, a tie going down (C# over C major is C), `snap=1` to the degree at or below it (C), `snap=2` at or above it (D), `snap=3` leaves it as it is: `&locked over=&key snap=free(0, 0..3, "nearest down up off") [&in * &lead]`. What the mix plays is read as semitones from its voice, as a table's degrees are; each note keeps its start and length, every note of a chord is moved alone, and the table is read as it stands when the note starts (a key that turns moves the lock with it). What is outside the mix is added after it, so `[&locked * &up]` moves the locked note by `&up`, and a lock inside a lock moves its notes first. A kit's drums go past it at their own pitches. It needs `over=`, and its braid is one mix. **A choice that moves while it plays**: `snap=&mode`, a stepped cell, is read where each note starts (decision 143's moving amount), a rest there switching the lock off, and so does any number but 0, 1 and 2; `free(…)` and a cell that is one number are read as the piece is built.

## Scales by name

- **The key is named: `over=&key`** ([decision 060](https://github.com/yggi/cells/blob/main/docs/decisions/060-the-key-is-named.md), [#301](https://github.com/yggi/cells/issues/301)). A fragment that leaves its key to the text that uses it reads `&key`, a hole like any name, the interface name the modes define (decision 047). A line names the key it reads, `over=&key`; the bare word `over=key` is no form. The piece's main key, the first cell in the text whose braid is `scale(…)` (never an unnamed `scale(…)` or a copy, `base=`), is what a host that shows one key and Normalise's interface name `&key` read. To turn a key, name it (`over=&key[<<2]`).
- **`scale(name, tonic)`** is a scale by name over the 12 turned to its tonic: a key and a mode in one, for when the mode is fixed. It is exactly two cells, the key (`shift=` the tonic) and the scale's `scan(…)` over it ([decision 013](https://github.com/yggi/cells/blob/main/docs/decisions/013-scale-generator.md)).
  - In a braid the cell is the scale: `&scale scale(minor, D)` is D minor. Its `shift=` walks its modes, as on any cell; the tonic argument transposes. The tonic is a note name (`D`, `F#`, `Bb`), a number, a cell that holds one, or `free(…)` (the cell's own slider, its *tonic*; `free(D)` chooses among the twelve by name, and is written back by name); left out, C. `shift=free(G)` turns a key the same way.
  - **A tonic read from a cell** ([#290](https://github.com/yggi/cells/issues/290)): `&key scale(dorian, &tonic)` with `&tonic D` is D dorian. The cell holds one note, a name or a pitch class (`&tonic 2`); anything else is an error at it. A fragment that leaves its tonic to the text that uses it reads it so, a hole like a name (`holesOf` lists `&tonic`), with no default: a default tonic plays a wrong key silently ([#117](https://github.com/yggi/cells/issues/117)). A tonic's room is the performer's: `&tonic free(D)`, a braid left free ([free.md](free.md), decision 018), plays D until a take is held in its place, and the take is the tonic.
  - **A stepped tonic** ([#301](https://github.com/yggi/cells/issues/301)): `&tonic step=1m/8 D F` holds a note a step, held (`D@2`) or repeated (`D!2`) as any braid, and the key turns with it: every line over the key, and over a harmony over it, plays in the tonic in force, as if the key were written out for each section, and it comes round after its steps. Its notes are pitch classes (an octave written is left out), so a move from B to C goes down. Left free, `&tonic step=1m free(D F)`. A rest or a chord in it is an error.
  - **A mode read from a cell** ([#363](https://github.com/yggi/cells/issues/363), decision 065): `&key scale(&mode, &tonic)` with `&mode dorian` and `&tonic D` is D dorian. The cell may hold the mode's table instead, any mode of the twelve: `&mode 0 2 3 5 7 8 10` or `&mode scan(2 1 2 2 1 2 2)` is `minor` (whole numbers from 0, rising, under 12; decision 069, the core's key). The seed library takes it so: `&key from diatonic(mode=dorian) D`, the one `diatonic` fragment, its mode an argument (#387). The seven diatonic modes are values, darkest to brightest, `locrian` 0 … `lydian` 6, the phase of `even(7, 12, phase)` ([foundations.md](foundations.md#the-mode-and-the-key); not `euclid(7, 12, shift)`'s, which turns by semitones: brighter is its shift plus 7), the order the old `scale(tonic, phase)` reads. A mode word reads as its number in any braid, as a note name reads as its pitch (`&mode major` is `&mode 5`). The cell holds one mode, a word or its phase; anything else is an error at it. A stepped mode, `&mode step=1m major dorian`, is read at each bar line of the main meter and held through the bar, the tonic kept ([decision 093](https://github.com/yggi/cells/blob/main/docs/decisions/093-a-generator-reads-a-cell-that-is-one-number.md) §5); one turned is not yet a form. Turned, the cell is the mode from that step, its intervals turned and the tonic kept, as `[<<n]` turns any table ([#942](https://github.com/yggi/cells/issues/942)): with `&blues scan(3 2 1 1 3 2)`, `scale(&blues[<<1], C)` is the major blues from C (`2 1 1 3 2 3`), and `scale(&mode[<<1], D)` with `&mode dorian` is D phrygian. A pick (`&blues[2]`) is one step, no table: an error.
  - After `over=` it is a table of its own, unnamed: `&tune over=scale(major, G) 0 2 4`.
  - The names: `major` `minor` `ionian` `dorian` `phrygian` `lydian` `mixolydian` `aeolian` `locrian` `harmonic` `melodic` `pentatonic` `minorpentatonic` `blues` `wholetone`; each a plain `scan(…)` you could write out, the diatonic modes and the pentatonics an `even(…)` ([braid.md](braid.md), decision 072): `scale(dorian)` is `even(7, 12, 3)`, `scale(pentatonic)` `even(5, 12)`.
  - **A key's grades** ([#508](https://github.com/yggi/cells/issues/508), decision 072): a key is a chain of levels, each `even` inside the one above, as a meter is: its degrees, its triad `even(3, 7)` of them, the triad's root and fifth `even(2, 3, 1)`, and the root (Lerdahl's basic space). A pitch's grade is the finest level it is in, in the meter's alphabet ([foundations.md](foundations.md#grades)): `*` the root, `+` the fifth, `-` the third, `.` the scale, `,` the chromatic, so C major's tonic is `*,.,-.,+,.,.` (`gradesOf` in `engine/grade`, from any degree's triad: on the fifth degree it is the dominant's). For a key of seven notes the grades are Lerdahl's; for any other they are the same chain taken as it is, its "triad" the three of its degrees as even as three go: a pentatonic's a sus2 (C D G), a blues scale's a sus4 (C F G), the whole tone's the augmented triad (C E G#). No new form: the chain plays as tables over the key, the triad on degree k `&triad over=&key[>>k] even(3, 7)` and its root and fifth `&power over=&triad even(2, 3, 1)`, the chord a level of the key as a beat is a level of the meter.
  - **Strudel's spelling reads the same** ([decision 027](https://github.com/yggi/cells/blob/main/docs/decisions/027-on-top-of-strudel.md)): `scale("D:minor")`, the tonic first and the name's words after colons, so `scale("F#:harmonic:minor")` is `scale(harmonic, F#)`. Inside the quotes every scale [tonal](https://github.com/tonaljs/tonal) knows reads, as Strudel reads it (`src/theory/tonal.ts`, its intervals copied): `melodic:minor`, `major:pentatonic`, `minor:pentatonic`, `whole:tone`, `diminished` (whole-half), `half-whole:diminished`, `chromatic`, `bebop`, `bebop:major`, `minor:blues`, `hirajoshi`, `in-sen`, `phrygian:dominant`, `lydian:dominant`, `altered`, `messiaen's:mode:#3` …, 131 names in all; ours read there too (`scale("D:minorpentatonic")`). Strudel's `n("0 2 4 6#").scale("C:minor")` is `over=scale("C:minor") 0 2 4 6#`. A tonic with an octave (`"C4:minor"`) is an error: the octave is the voice's (`loop=`).
  - Write the key and the mode as named cells when you want to turn or step them apart.
- **`fifths()`** is the circle of fifths: the twelve pitch classes a fifth apart, C G D A E B F# C# Ab Eb Bb F, as written from C. `fifths(1)` (or `fifths(G)`) turns it to start on G: it is its `shift=`, so `&circleG[0]` is G and `&circleG[$0]` C ([decision 012](https://github.com/yggi/cells/blob/main/docs/decisions/012-picks-are-taps.md)). A cell nothing plays whose entries are whole numbers, each once, within one lap, but in an order of their own (not the pitches'), is a table drawn evenly round its wheel in that order; its taps stay put as it turns. A curve of values (`0 1 .3 -1`, read by `map=`) or a motif with a repeat stays a braid, and so does a list with a decimal in it that nothing plays (`&k 0 .5 1`): entries are whole numbers. `fifths(n)` past a lap (`fifths(13)`) is a turn like any `shift=`: it climbs a lap, an octave, and warns; `fifths(G)` names the note and never climbs.

## Turning a table

- **`shift=n`** rotates the braid by n; wrapped entries climb a lap. On a table it turns what reads through it ([time.md](time.md) for a moving shift).
- **Picks and shifts of a table** (`over=&scale[<<]`) are on [braid.md](braid.md).
- **A stepped table turns by its braid's own steps** ([#122](https://github.com/yggi/cells/issues/122)): an entry held (`[0,2,4]@3`, or `[0,2,4] _ _`) or repeated (`[0,2,4]!3`) stays in force as many steps, and a subsequence's steps turn within its step (`[[5,7,9] [2,4,6]]` is one stack for the first half, the other for the second; `<a b>` one a lap), as the braid would play. A shift of such a table counts its entries, a subsequence's each one.
- **A table that also plays turns for what reads through it** ([#167](https://github.com/yggi/cells/issues/167)): a line over it reads the entry sounding, which is the entry the turn brings round when the table isn't played, so one rule covers both. A harmony both heard and read through: `&harm over=&key step=4n [0,2,4] [1,3,5] [2,4,6] [3,5,7]` played on a channel of its own, and `&pad over=&harm step=4n 0 0 0 0` plays each beat's root, C D E F, as it does when nothing plays `&harm`. What the table plays is its own braid, as written. Where the turn and the braid part (`stride=`, a restart of more than one lap), the reader follows the turn. A played cell nothing reads through (no `over=`, no relative pick `&k[0]`) doesn't turn: its moving shift is only its playhead ([#203](https://github.com/yggi/cells/issues/203)).
- **A turning table comes round after its own length**, its braid's steps: a stepped key of 12 after 12 turns (`&key … stride=7` goes round the circle of fifths), a scale after its 7, a braid of chords after its chords, `[0,2,4]@3 [5,7,9]` after 4. Within that, a turn that wraps climbs a lap, like every shift. **A restart on its clock**, `%n`, says where else it comes round ([decision 113](https://github.com/yggi/cells/blob/main/docs/decisions/113-lap-ends.md)): after n of its own steps, its turns climbing until then (per tonos' `&key step=cycle(&theme)%12 stride=2`, a whole tone a pass, rises two octaves in twelve passes, then starts again); on a tap after n bars (`&harm step=1m%4` and four chords: round after them; `step=1m`'s own steps are bars, so `%4` and `%4m` say the same).

## Past a table's end

**An index read past a table's end** climbs: the reader says how far, with `%n` after the table it reads ([decision 113](https://github.com/yggi/cells/blob/main/docs/decisions/113-lap-ends.md)), as two readers of one key may read it differently:

| `over=` | `[12]` of a 12 | `[24]` | |
|---|---|---|---|
| `over=&key` | 12 | 24 | walks the helix for ever |
| `over=&key%1` | 0 | 0 | wraps: one lap, the circle |
| `over=&key%2` | 12 | 0 | two laps, then round |
| `over=&key%0` | 0 | 0 | constant: the first entry, whatever the index |

`cycle=` said both, on the table, before decision 113; it is an error now that names what says it.

## Examples

```cells
&line step=1 over=&key 0 2 4 2 0
&key over=&twelve scan(2 2 1 2 2 2 1) step=cycle(&line)
&twelve step=cycle(&key) stride=7
```

```cells
&bar meter("4/4") step=120bpm
&key scale(aeolian, A)
&harm over=&key step=2n [0,2,4,6]@2 [3,5,7] [4,6#,8,10]
&bass over=&harm step=8n 0 2 4 2
&bassV loop=C2
&out map=midi ~ [&bass * &bassV]
```

```cells
&bar meter("4/4") step=100bpm
&key scale(dorian, D)
&bass over=&key step=8n 0 2 4 2
&v s=sine loop=C3
&out map=sample [&bass * &v]
```

```cells-fragment
&line2 over=scale(minor) step=1 0 2 4
&line3 over=scale(dorian, D) step=1 0 2 4
&blues scale(blues, Bb)
&line4 over=&blues step=1 0 1 2 3 4 5
&circleG fifths(G)
&line5 step=1 &circleG[0] &circleG[1] &circleG[$0]
```
