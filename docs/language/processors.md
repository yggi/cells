# Processors of events

A processor plays over what it is given and plays it out changed (#1219): written once, here, and played over a score, the keys held, a setup's chain or a device that reads cells.

## The contract

- **`&in`**, a stack in force at each change, semitones from C4 in the order struck: a score's harmony (`cellsFromMidi` with `harmony`, decision 119) or the keys held (`withHeldNotes(…, { into: 'in' })`, decision 128); its level `&inLevel`. **`&inNotes`**, a score's notes as one mix (`notes`, #1220). Neither holds drums: the frontend plays a kit's part past the processor.
- **Its stand-ins are its signature's parameters** (decision 143, #1237): `&keys from (&in, &inLevel, &bar)` declares them, and each one's line is its default, so a processor plays alone. A frontend replaces a default's line, or passes its own cell by keyword where it takes the processor as a template (decision 065). What each stands for is read from its default's own line, never from its name (I4, I10): a meter, a level (`map=amp`), a mix of notes, a harmony (a line of notes or chords). The bytecode's header lists them so ([bytecode.md](bytecode.md)).
- **A line stepped by `&in`** (`step=&in`) strikes at each change of it; over the keys, held with no step, it is one step that lasts, struck again at each load that changes them, and let go there (#1234).
- **Out through `map=midi`**, a voice at C4 giving the pitch. Over the keys, a key struck is heard at most one step late (`heldnotes.test.ts`), and a figure starts again from its first note (#1222).
- **Its controls are its `free()`s**, each with an address (`controlsOf`), all of them in the bytecode's header (#1236). No bound is set on how many (decision 143).

## Arpeggiator

```cells
&keys from (&in, &inLevel, &bar)
&bar meter("4/4") step=120bpm
&in step=1m [0,4,7] [-3,0,4] [-7,-3,0,5] [-5,-1,2]
&inLevel map=amp step=1m 1 .6 .8 .6
&arp over=&in gaps=free(1, 0..1, "latch gaps") step=4n*free(4, 1..8) legato=free(.5, .1..1) figure(free(0, 0..4, "up down updown played pick"), free(2, 1..4))
&lead loop=C4
&keys map=midi [&arp * &inLevel * &lead]
```

**latch** `gaps=`, **mode** `figure(n, …)` (up 0, down 1, updown 2, played 3, pick 4), **octaves** its laps, **rate** notes a beat (`step=4n*n`), **gate** `legato=`.

## Sequencer

Steps over the root of the chord in force, a braid left free (decision 018), resting where nothing is held.

```cells
&keys from (&in, &inLevel, &bar)
&bar meter("4/4") step=120bpm
&in step=1m [0,4,7] [-3,0,4] [-7,-3,0,5] [-5,-1,2]
&inLevel map=amp step=1m 1 .6 .8 .6
&clock step=4n*free(4, 1..8) 0
&root over=&in gaps hold step=&in 0
&steps step=&clock legato=free(.5, .1..1) free(0 0 12 0 3 ~ 7 0 0 12 ~ 10 0 7 12 3 0)
&accent map=amp step=&clock free(1 .5 .5 .5)
&lead loop=C4
&keys map=midi [(&root + &steps + free(-24, -48..24)) * &accent * &inLevel * &lead]
```

## Transpose

Every note of a score moved, each with its own start and length: a pitch held on the notes' mix moves each of its voices (decision 006).

```cells
&keys from (&inNotes, &bar)
&bar meter("4/4") step=120bpm
&bass step=1m -12 -15 -19 -17
&tune step=4n 4 7 12 7 0 4 9 4 0 5 9 12 -1 2 7 11
&bassVoice loop=C4
&tuneVoice loop=C4
&inNotes [&bass * &bassVoice * .25, &tune * &tuneVoice * .25]
&shift hold step=1m free(0, -48..48)
&keys map=midi [&inNotes * &shift]
```

Over the keys, a line stepped by the keys held is one step that lasts, struck where they change (#1234), and it ties (#1244): a key held sounds on beside a new one, which is struck alone, and a key let go is let go alone. Its defaults are keys held as `withHeldNotes` writes them, a chord with no step: a stepped `&in` and a line stepped by it would both start notes.

```cells
&keys from (&in, &inLevel, &bar)
&bar meter("4/4") step=120bpm
&in [0,4,7]
&inLevel map=amp 1
&shift step=&in free(0, -48..48)
&lead loop=C4
&keys map=midi [(&in + &shift) * &inLevel * &lead]
```

## Chords

The key's chord on each note held: `on=&in` counts the degrees from the key's degree nearest the lowest note held (#1221). Its shape is a braid left free (`[0,2,4]` a triad).
How it goes from one chord to the next is three words on its line, each a choice too (`word=n`):

- `tie` (#1244): a tone both chords hold sounds on, and only the tones that change are struck; a key added that keeps the chord strikes nothing. It is the default on a line stepped by the keys held, so Chords and Transpose tie without saying so; `tie=0` strikes every change anew.
- `lead` (#1243): each tone of a new chord at the octave that moves the voices least from the chord before (matched one for one), within an octave either side of the chord as written or a range it names, `lead=C3..C5`. The first chord plays as written; over the keys, a load leads from the chord sounding.
- `each` (#1245): a chord on every note held, not only the lowest, a tone two chords share sounding once: a melody harmonized over a bass.

```cells
&keys from (&in, &inLevel, &bar)
&bar meter("4/4") step=120bpm
&in step=1m [0,4,7] [-3,0,4] [-7,-3,0,5] [-5,-1,2]
&inLevel map=amp step=1m 1 .6 .8 .6
&key scale(even(7, 12, free(5, 0..6, "locrian phrygian aeolian dorian mixolydian ionian lydian")), free(C))
&chord over=&key on=&in step=&in lead each=free(0, 0..1, "lowest each") free([0,2,4,6])
&lead loop=C4
&keys map=midi [&chord * &inLevel * &lead]
```

Its voicing is the shape's, turned, dropped or spread by octaves of the key ([braid.md](braid.md#voicings-a-stacks-tones-by-octaves), #1247): `invert(&shape, free(0, -3..3))` turns the chord through its inversions, `drop(&shape, 2)` is its drop-2, `spread(&shape, 1)` opens it.

```cells
&keys from (&in, &inLevel, &bar)
&bar meter("4/4") step=120bpm
&in step=1m [0,4,7] [-3,0,4] [-7,-3,0,5] [-5,-1,2]
&inLevel map=amp step=1m 1 .6 .8 .6
&key scale(ionian, C)
&shape free([0,2,4,6])
&chord over=&key on=&in step=&in spread(invert(&shape, free(1, -3..3)), free(0, 0..2))
&lead loop=C4
&keys map=midi [&chord * &inLevel * &lead]
```

## Scale lock

Every note it is given moved onto a key (#1246): to the nearest degree, a tie going down, to the one below, to the one above, or left as it is (off), a choice of the performer's (`snap=`, [tables.md](tables.md)). Each note keeps its start and length, and the key is the text's own, a control as Chords' is. It runs over a score's notes, each voice moved, as the Transpose does, and a kit's drums go past it at their own pitches:

```cells
&keys from (&inNotes, &bar)
&bar meter("4/4") step=120bpm
&bass step=1m -12 -15 -19 -17
&tune step=4n 4 7 12 7 0 4 9 4 0 5 9 12 -1 2 7 11
&bassVoice loop=C4
&tuneVoice loop=C4
&inNotes [&bass * &bassVoice * .25, &tune * &tuneVoice * .25]
&key scale(even(7, 12, free(2, 0..6, "locrian phrygian aeolian dorian mixolydian ionian lydian")), free(C))
&locked over=&key snap=free(0, 0..3, "nearest down up off") [&inNotes]
&keys map=midi &locked
```

Over the keys held, each key struck is moved as it sounds:

```cells
&keys from (&in, &inLevel, &bar)
&bar meter("4/4") step=120bpm
&in [0,4,7]
&inLevel map=amp 1
&held step=&in &in
&lead loop=C4
&key scale(even(7, 12, free(2, 0..6, "locrian phrygian aeolian dorian mixolydian ionian lydian")), free(C))
&locked over=&key snap=free(0, 0..3, "nearest down up off") [&held * &inLevel * &lead]
&keys map=midi &locked
```

Over C minor, its default, the keys held over C major lose their E and A to E♭ and A♭ (a tie each, so down), and C, D, F and G stay. It can sit before another processor or an instrument in a chain: what reads `&keys` reads the notes locked.

## Tape echo

A processor of audio, over the input its stage is played through.

```cells
&in s=input(in) label="the input"
&dry [&in]
&time step=free(150bpm, 40..600) 0
&tape write=&dry length=&time erase=free(.5, .1..1) tone=4500 drive=.3 hiss=.002
&back read=&tape at=&time wander=.0005 wanderhz=.7
&out map=sample [&in, &back * free(.5, 0..1)]
```

## The profile

What a native reader (yggi/microcell, profile 0 today) needs for the processors of events, beyond profile 0's voices, levels, sums, products and `map=midi`:

| Form | Used by | Profile |
| --- | --- | --- |
| `step=` a tap or a line, `meter(…)`, `over=`, `scale(…)`, `even(…)` | all | 1 |
| `up(n)` `down(n)` `updown(n)` `played(n)` `pick(n)` `figure(kind, n)`, `gaps`, `gaps=n` | Arpeggiator | 2 |
| `on=`, `lead`, `each`, `tie` (and each as `word=n`) | Chords | 2 |
| `snap=` | Scale lock | 2 |
| `free(…)`, a braid left free | all | 2 |
| `hold` | Sequencer, Transpose | 1 (#1239: how a stepped line reads, profile 1's by its word) |

None needs physics (profile 4, the Tape echo's). The figures, `gaps` and `on=` are profile 2's since #1219 and #1221; `tie`, `lead` and `each` since #1243 to #1245; `snap=` since #1246. A line stepped by the keys held ties by default (#1244), whatever its profile: a reader holds a tone a load keeps on, as the vectors over the keys show.

## Vectors over the keys

`npm run vectors:native` writes each processor of events played over the keys (#1238): `fixtures/native/processor-<name>.json`, its core cored up to its signature, its bytecode, and the notes the live player plays over a fixed timeline of keys (`HELD_TIMELINE` in `tools/native-vectors.ts`: 8 s at 120 bpm, 9 keys, a chord, a key added to one held, keys let go mid-step), each change loaded at its time into `&in` as a host holds them. A native reader is held to them as to the instruments' (#1175). Moved by k semitones, the keys give the notes moved by k, but for Chords and the Scale lock, whose key is their own (law L30).
