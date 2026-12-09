# The canonical spellings: what Normalise writes

The language has several ways to write one thing, and keeps them: a text is its author's. **Normalise** (`normalise(source)`,
`npm run normalise -- <files>`) writes each such thing one way, for the examples, a corpus, the round trip, and before a
fragment is hashed. It is a command of its own, never offered while a piece is being written (decision 017). It writes the canonical form, which may change, add and remove cells
(decision 049, amended for #196); each rewrite sounds identical (S1), or is not made, and a normal text stays as it is. Shorten, which makes a piece more compact, is another tool.
On a page of the docs, whose cells blocks are each a piece of their own, `npm run normalise -- --blocks <pages>` normalises each block alone; `--rules meter,tempo` keeps a pass to those rules' rows (a Rewrite's `rule`), as the docs' meters were written (#196).

A row joins this page when the owner rules it (the canonical table, [#27](https://github.com/yggi/cells/issues/27)), and
Normalise writes it from then on.

## Parameters: ours, not Strudel's or dough's other name

Strudel and dough have other names for some of the sound parameters ([sound.md](sound.md)); cells reads them as its own, in
the same units (decision 027). Normalise writes ours, whatever its length; Shorten offers it only where ours is shorter.

| written | Normalise writes |
|---|---|
| `sound=` | `s=` |
| `cutoff=` `ctf=` `lp=` | `lpf=` |
| `resonance=` | `lpq=` |
| `hcutoff=` `hp=` | `hpf=` |
| `hresonance=` | `hpq=` |
| `bandf=` `bp=` | `bpf=` |
| `bandq=` | `bpq=` |
| `verb=` `reverb=` | `room=` |
| `delayt=` `dt=` | `delaytime=` |
| `delayfb=` `dfb=` | `delayfeedback=` |
| `clip=` | `legato=` (Strudel's `clip` is its `legato`; `clip=` warns until it is rewritten, #94) |

```cells
&bar meter("4/4") step=120bpm
&tune over=scale(major) step=8n legato=.5 0 2 4 2 4 5 7 4
&lead s=saw loop=C4 lpf=800 room=.3
&mix [&tune * &lead]
```

An alias written beside its own name (`cutoff=800 lpf=900`) is one parameter given twice, which the parser says; Normalise
leaves it for the author.

## The main key: named, `over=&key`


| written | Normalise writes |
|---|---|
| `over=key` | `over=&key`, the main key by its name |

## The names for people: `&bar`, `&tempo`, `&key`, `&tonic`

The names Normalise writes where the piece names each unambiguously (`normalise/names.ts`, #196), so a reader finds the meter, its tempo, the key and its tonic by the same names in every piece. A convention of the tool's, which nothing reads: a piece that names its meter `&m` plays as one that names it `&bar` ([decision 075](https://github.com/yggi/cells/blob/main/docs/decisions/075-a-name-is-only-a-name.md)).

- **`&bar`** is the piece's one meter, of its own lines (the compile's main meter, and no other meter beside it), where it is a bar: its first four beats at 40 to 300 bpm (`BAR_BPM`). A clock that laps a day (fiveto12's `&day`) or a scan of slow durations (studie's `&time`) is a meter and no bar, and keeps its name.
- **`&tempo`** is a bar's rate written as a value: `step=120bpm` becomes `step=&tempo` and a cell `&tempo step=120bpm`, a slider (`free(…)`) with it. The same where the bar is a template's copy: `&bar from bar 120bpm` becomes `&bar from bar &tempo` and `&tempo step=120bpm`, the one spelling of a piece's tempo (the owner's ruling, 2026-11-15).
- **`&key`** is the piece's one key, the one cell of its own lines whose braid is `scale(…)` (the compile's main key).
- **`&tonic`** is the key's tonic written as a note: `scale(minor, A)` becomes `scale(minor, &tonic)` and a cell `&tonic A`; a key with none (`scale(major)`, the voice's `loop=` its tonic) has no `&tonic`.

None is written where the name is taken, where the line runs on to the next, or where the cell has one of these names already (BWV 847's tempo map, `&tempo`, isn't renamed `&bar`). A rename rewrites every reference.

| written | Normalise writes |
|---|---|
| `&time scan(1 1 1 1) step=96bpm` (the one meter, at 96 bpm) | `&bar meter("4/4") step=&tempo` and `&tempo step=96bpm` |
| `&scale scale(dorian, D)` (the one key) | `&key scale(dorian, &tonic)` and `&tonic D` |

## A meter built by hand: the meter it is

A meter a text builds out of something else is written as the meter's own form (`normalise/meter.ts`, #645, part of #15), each only where the two sound identical:

- **Even beats as a signature.** The main meter as a scan of equal entries, `scan(1 1 1)` or `scan(4 4 4 4)`, is `meter("3/4")`, `meter("4/4")`: the beats it counts, two to twelve each entry a beat (1) or four sixteenths (4); #196 wrote `scan(1 1 1 1)` so, and this is every count. A scan of 3s may be 6/8 or 3/16, and stays. Where a piece reads `&bar` as more than a meter (its values: baustelle, effects, moving, waveforms), they don't sound the same, and the scan stays.
- **A swing clock as a swing.** A clock of two that lines tap by its pulse to play long and short, `&swing scan(2 1) step=8n` read by `step=&swing:pulse`, is the main meter's swing: `&bar … swing=&swing`, the clock a swing alone, `&swing swing=8n:2/3` ([time.md](time.md), #308), its lines on the note value, `step=8n`. The share is the clock's first entry over the two, x / (x + b). A ratio left free is a share left free, `free(2, 1..3)` → `free(2/3, 1/2..3/4)`: the same notes where it starts, its slider now the share. The clock keeps its name, so a note about it still points at it. A clock on a level whose pairs the meter doesn't lean (eighths in 6/8, which are threes: decision 071), or one a line reads as more than a pulse, stays as it is.
- **A bent bar stays a scan.** `scan(27 23 26 24) step=&tempo` is the sugar decision 080 names for `meter("++++") bend=4n:&(27 23 26 24)`, and Normalise writes the sugar (068); `toCore` writes the meter (the owner, 2026-12-03, #27's F3).

| written | Normalise writes |
|---|---|
| `&bar scan(1 1 1 1) step=&tempo` | `&bar meter("4/4") step=&tempo` |
| `&bar scan(1 1 1 1 1) step=&tempo` | `&bar meter("5/4") step=&tempo` |
| `&swing scan(2 1) step=8n`, `&ride step=&swing:pulse …` | `&bar … swing=&swing`, `&swing swing=8n:2/3`, `&ride step=8n …` |
| `&swing scan(free(2, 1..3) 1) step=8n` | `&swing swing=8n:free(2/3, 1/2..3/4)` |

## The library's lines: a `from` line

A line of the piece that is a library fragment's line word for word, its comment aside, is written as a `from` line of that fragment (`normalise/library.ts`, #196): the piece says what it takes from the library rather than writing it again.

- A line has one home: the first fragment, in the library's order, that holds it.
- The lines taken from one fragment are one `from` line, written where the first of them was, their comments kept; a `from` line of that fragment the piece already writes takes the names too.
- Nothing is taken where it would not sound identical (a fragment whose helper the piece writes otherwise, which the compile refuses, or a template's line, which a `from` line takes only with its arguments).
- The library comes with the call, `normalise(source, { resolve, library })`; `npm run normalise` reads the seed library. With none given, Normalise takes nothing.

| written | Normalise writes |
|---|---|
| the General MIDI kit's `&bd`, `&sd` and `&hh` lines, word for word | `&bd, &sd, &hh from gm_kit` |
| `pitch=&(ramp loop=5 0 .1 0 -.1 0)`, the `vibrato` fragment's cell written inline | `pitch=&vibrato` and `&vibrato from vibrato` |

A fragment's cell written inline, `&(…)` word for word, is taken the same way: every place it is written becomes the cell by name, and one `from` line of it joins the piece's (a line of that fragment already written, or a new one before the first line that reads the cell). Not where the piece defines the name itself, and not inside a line that is a fragment's own, word for word: that line is taken whole. A fragment's own file is normalised against the rest of the library, never as a `from` line of itself.


## A second clock: the main meter's tap

A second clock a piece's lines tap is written as the main meter where it is one (`normalise/meter.ts`, #668), each only where it sounds identical:

- **A clock whose ticks are a tap's** (`tapClock`): where every tick of the clock is a tick of one of the main meter's taps (a note value, dotted or a triplet, the pulse, the beat, the bar), its readers read that tap, and the clock goes where nothing else reads it (its line stays where a note is about it). The clock's first 64 ticks are compared with the tap's to 1e-9 s, so a clock slower than S1's window, its first 1200 s, is checked past its first tick (#669). A clock slower than every tap is read as a chained one, every k-th tick of the coarsest tap whose every k-th tick it is: a meter at 30 bpm under one at 120 is `step=1m/4`, Daytime's day `1m/1440` (#722); the times compared to 1e-9 s, or to a double's rounding where they are large.
- **A meter that is the main one but for its swing** (`shadowMeter`): a second meter on the main one's own rate (the same cell or the same written rate), read only by taps, carrying a swing or a legato the main meter doesn't: the main meter takes it, and its readers its taps.
- **Two sliders never become one:** a clock with a `free()` rate of its own stays. So does a clock that is a rhythm (a clave, `scan(3 3 4 3 3)`, whose ticks are no tap) or a table (`over=&bell`).

| written | Normalise writes |
|---|---|
| `&bar meter("2/2", 2) step=&tempo`, `&sixteenths scan(1 1 1 1) pulse=16n step=&tempo`, `&run step=&sixteenths:16n …` | `&run step=8n …`, `&sixteenths` gone |
| `&bar meter("4/4") step=&tempo`, `&bar2 meter("4/4", 2) step=&tempo swing=8n:2/3`, `&comp step=&bar2:8n …` | `&bar meter("4/4") step=&tempo swing=8n:2/3`, `&comp step=8n …`, `&bar2` gone |

The examples whose second clock is what they teach keep it (`breve`, `daytime`: `normalise/kept.ts`).

## A turn in bars: `loop=cycle(&bar)`

A line whose lap is a bar or longer, or a number of another cell's laps, writes it per lap: `loop=cycle(&bar)/2` turns once every two bars, `loop=cycle(&bar)` once a bar, in any meter (the owner on #27's F2, #1123).
`loop=&bar/8` is a lap per eight of the bar's steps, its beats: two bars in 4/4, 2⅔ in 3/4.
`loop=&x` stays where a step of x is the unit: a lap faster than the bar counts beats (`&vibrato hold loop=&bar*3`, three a beat), and `&pluck ramp loop=&tune 1 .4 0` is a shape per note.
The library is written so; Normalise doesn't rewrite it yet (#1123).

| written | canonical |
|---|---|
| `&swell ramp loop=&bar/16 .2 1 .2` (a 4/4 bar) | `&swell ramp loop=cycle(&bar)/4 .2 1 .2` |
| `&swell ramp loop=&bar/4 .2 1 .2` (a 4/4 bar) | `&swell ramp loop=cycle(&bar) .2 1 .2` |
| `&wobble ramp loop=&bar*2 0 1` | itself: a lap per half beat counts beats |

## A template's line: a `from` line with its arguments

A line that is a template's head line with its parameters filled in is written as a `from` line of the template with those arguments (`libraryTemplates`, #524): the piece says it takes the library's meter or key, and with what.

- The line's attributes are the template's, by key, each filling the parameter the template writes there; a template's `base=&p` is filled by the line's own braid (a copy of `&p` is `&p`'s braid); its braid matches the template's, a parameter where the template has one.
- A parameter the line doesn't write is its default, and an argument equal to its default is left out.
- A parameter takes a value of its default's kind (a generator by its name, a word), or a cell: a grouping is a `meter(…)`, so a bent bar, `scan(27 23 26 24)`, a bend since decision 080, stays as written; so does a line with anything the template doesn't write (`motor=`, `label=`, `over=`).
- The library lists a template's points (`diatonic(mode=dorian)`); the template itself is read through the resolver.
- Each only where it sounds identical.

| written | Normalise writes |
|---|---|
| `&bar meter("4/4") step=&tempo` | `&bar from bar &tempo` |
| `&bar meter("7/8") step=&tempo swing=8n:2/3` | `&bar swing=8n:2/3 from bar(meter="7/8") &tempo` |
| `&bar meter("4/4") step=&tempo swing=&swing` | `&bar swing=&swing from bar &tempo` |
| `&key scale(minor, &tonic)` | `&key from diatonic(mode=minor) &tonic` |

An example whose point is the form itself keeps it (`breve`, a tutorial of alla breve's `meter("2/2", 2)`; `normalise/kept.ts` names each, and why).

## `from`: kept, never expanded

Normalise keeps each `from` line in its order, a collection's the narrowest (`* from gm_kit` as the cells of it the piece reads, `normalise/narrowest.ts`, #449). It never writes the used fragment's lines into the piece: that is no canonical form (decision 049; `expand` writes them out on request). A text with `from` lines is normalised with the host's resolver, `normalise(source, { resolve })`, so that it compiles. A `from` line of a fragment that only forwards, a retired id, is written as the line it forwards to (Migrate's rule, `migrate/forwarded.ts`: `* from "core kit"` is `&bd, &rim, … from gm_kit`, #196). A `use` line is retired, and read by nothing since #588 ([use.md](use.md)).

## `from`: what a `use` line was

A `use` line was the old way ([decision 065](https://github.com/yggi/cells/blob/main/docs/decisions/065-fragments-take-arguments.md)). Since #588 nothing reads one, and [use.md](use.md#use-retired) says how to write it by hand.

## The narrowest `from`: the cells a piece uses

`* from foo` is a shorthand for all of `foo` that the piece uses (the owner, on [#157](https://github.com/yggi/cells/issues/157); [#27](https://github.com/yggi/cells/issues/27)'s row). So a collection's `* from` is written as the cells of it the piece reads, in the fragment's order, and a list of names drops any the piece reads nothing of, keeping the order written (`normalise/narrowest.ts`). A named cell brings what it reads, as `*` did ([use.md](use.md)).

| written | Normalise writes |
|---|---|
| `* from gm_kit` and `&beat … &bd ~ &hh …` | `&bd, &hh from gm_kit` |
| `&bd, &rim, &hh from gm_kit`, `&rim` read by nothing | `&bd, &hh from gm_kit` |

- A cell the piece defines itself is its own, its line winning, so it isn't taken.
- A `from` line the piece reads nothing of stays as it is: a band of performers plays by itself. Every rewrite is checked to play the same (S1), so a `*` that brings lines which sound on their own stays too.
- A template's copy (`&key from dorian D`) names its heads already: nothing to narrow.
