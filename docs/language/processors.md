# Processors of events

A processor plays over what it is given and plays it out changed (#1219): written once, here, and played over a score, the keys held, a setup's chain or a device that reads cells.

## The contract

- **`&in`**, a stack in force at each change, semitones from C4 in the order struck: a score's harmony (`cellsFromMidi` with `harmony`, decision 119) or the keys held (`withHeldNotes(…, { into: 'in' })`, decision 128); its level `&inLevel`. **`&inNotes`**, a score's notes as one mix (`notes`, #1220). Neither holds drums: the frontend plays a kit's part past the processor.
- **Its stand-ins are its signature's parameters** (decision 143, #1237): `&keys from (&in, &inLevel, &bar)` declares them, and each one's line is its default, so a processor plays alone. A frontend replaces a default's line, or passes its own cell by keyword where it takes the processor as a template (decision 065). What each stands for is read from its default's own line, never from its name (I4, I10): a meter, a level (`map=amp`), a mix of notes, a harmony (a line of notes or chords). The bytecode's header lists them so ([bytecode.md](bytecode.md)).
- **A line stepped by `&in`** (`step=&in`) strikes at each change of it; over the keys, held with no step, it is one step that lasts, struck again at each load that changes them, and let go there (#1234).
- **Out through `map=midi`**, a voice at C4 giving the pitch. Over the keys, a key struck is heard at most one step late (`heldnotes.test.ts`), and a figure starts again from its first note (#1222).
- **Its controls are its `free()`s**, each with an address (`controlsOf`), all of them in the bytecode's header (#1236), and each named for its performer where what it sets doesn't say it, `label="inversion"` ([free.md](free.md), decision 147). No bound is set on how many (decision 143).

## On a voice of a piece: through

`through` and a processor's id end a voice's line ([decision 148](https://github.com/yggi/cells/blob/main/docs/decisions/148-a-processor-on-a-voices-line.md), #1286): what the piece plays on that voice goes through it, once for each `through`, in order.

```
&bar meter("4/4") step=120bpm
&tune step=1m [0,4,7] [-3,0,4]
&lead loop=C4 from synthlead through chords(key=scale(dorian, D)) through arpeggiator(arp.legato=.3)
&out map=sample [&tune * &lead]
```

- **It hears the voice's notes** as the piece plays them, its swing and its sections in them, over the piece's lap: a processor over `&in` as a harmony, one over `&inNotes` each note with its own length and level. The stand-ins and the processor's own voice are bound by it, so they take no argument.
- **It is heard where the voice was,** at its level, through its instruments and with its envelope. No other voice moves.
- **Its controls** are the piece's, `lead_arpeggiator_arp/param:legato`, and Keep writes a moved one in its parentheses. The live player hears one moved by loading the text with its value written (`withHeld`): the notes are worked out again.
- **A processor of sound** comes after those of notes ([decision 149](https://github.com/yggi/cells/blob/main/docs/decisions/149-a-mix-is-a-place.md), #1214): a page whose stand-in is a live input, `&in s=input(in)`, hears the voice's sound where the input's was, and what it plays is heard where the voice was: `&lead s=saw loop=C4 through chords through tapeecho`.
- **An id** is the library's (the host's `resolve`: the pages below are texts a host keeps, not seeds), a word or in double quotes; a page with no signature is read by the contract's names (`&in`, `&inLevel`, `&inNotes`, `&bar`, and its `map=midi` cell).
- **What each gives out** is there for a view to draw (#1291): `stageNotes(plan, from, to)`, each note with its voice, its place among the `through`s, its id, key, start and end, the last one's being the voice's own; or as it plays, beside the voices' notes in a live player's `onsets()`, asked for by `probe('stages')`. A processor of sound gives no notes: tap its mix.
- **It is an error** on a voice nothing plays, a kit's drum, a mix with notes of its own, a voice that plays one line in one place and another in another, and in a piece with no meter.
- A part drawn by chance is read over at least 16 bars, then comes round; one longer than 30 minutes is cut there, with a warning.

## Arpeggiator

```cells
&keys from (&in, &inLevel, &bar)
&bar meter("4/4") step=120bpm
&in step=1m [0,4,7] [-3,0,4] [-7,-3,0,5] [-5,-1,2]
&inLevel map=amp step=1m 1 .6 .8 .6
&arp over=&in gaps=free(1, 0..1, "latch gaps", label="latch") step=4n*free(4, 1..8, label="rate") legato=free(.5, .1..1, label="gate") figure(free(0, 0..4, "up down updown played pick", label="order"), free(2, 1..4, label="octaves"))
&lead loop=C4
&keys map=midi [&arp * &inLevel * &lead]
```

**latch** `gaps=`, **order** `figure(n, …)` (up 0, down 1, updown 2, played 3, pick 4), **octaves** its laps, **rate** notes a beat (`step=4n*n`), **gate** `legato=`.

## Sequencer

A copy of the seed's `lane` over the root of the chord in force (decision 143: a lane is the unit, a clock and the lines it steps, each a braid left free), resting where nothing is held.

```cells
&keys from (&in, &inLevel, &bar)
&bar meter("4/4") step=120bpm swing=16n:free(.5, .5..1)
&in step=1m [0,4,7] [-3,0,4] [-7,-3,0,5] [-5,-1,2]
&inLevel map=amp step=1m 1 .6 .8 .6
&clock step=4n*free(4, 1..8) 0
&root over=&in gaps hold step=&in 0
&cutoff step=&clock free(.5!16)
&resonance step=&clock free(0!16)
&send step=&clock free(0!16)
&lead loop=C4 cc74=&cutoff cc71=&resonance cc91=&send
&track from lane(clock=&clock, root=&root, voice=&lead, shift=free(-24, -48..24), notes=free(0*&track_ratchet? 0*&track_ratchet? 12*&track_ratchet? 0*&track_ratchet? 3*&track_ratchet? ~ 7*&track_ratchet? 0*&track_ratchet? 0*&track_ratchet? 12*&track_ratchet? ~ 10*&track_ratchet? 0*&track_ratchet? 7*&track_ratchet? 12*&track_ratchet? 3*&track_ratchet?), velocity=free(1 .5 .5 .5 1 .5 .5 .5 1 .5 .5 .5 1 .5 .5 .5))
&keys map=midi [&track * &inLevel]
```

Each step's note, velocity, gate, chance and ratchet is a braid left free on the lane's clock, the copy's own controls (`track_notes/braid`, decision 143, point 7): the line passes the notes and velocities it plays as keywords, and keeps the gate, chance and ratchet the lane's own. A hit is written `x*&track_ratchet?`, its ratchet's count and its chance read at the step (decision 143's point 3), the copy's own ratchet line read by its name; `x@n` or `_` is a step tied over the next. The cutoff, resonance and send locks are lines of the piece's, on the same clock, read by the voice it passes (`voice=&lead`). A drum machine is a lane a sound, `&kick from lane(clock=&clock, voice=&bd)`, as many as it has: no bound.

## Euclid

A lane on a generator: k hits spread over n steps, turned by a rotation that drifts at each lap.

```cells
&keys from (&in, &inLevel, &bar)
&bar meter("4/4") step=120bpm swing=16n:free(.5, .5..1)
&in step=1m [0,4,7] [-3,0,4] [-7,-3,0,5] [-5,-1,2]
&inLevel map=amp step=1m 1 .6 .8 .6
&root over=&in gaps hold step=&in 0
&clock step=16n*free(1, 1..4) 0
&rotation step=cycle(&hits) seed=free(1, 0..99) brown(16, free(.05, .01..1), 0..15)
&hits step=&clock legato=free(.5, .1..1) euclid(free(5, 0..16), 16, &rotation)
&accent map=amp free(1 .6)
&flip map=amp step=&clock free(1!16)
&add step=&clock free(~!16)
&lead loop=C3
&keys map=midi [(&root + &hits) * &(map=amp over=&accent hold step=&hits &hits.hit) * &flip * &inLevel * &lead, (&root + &add) * &inLevel * &lead]
```

**pulses** `euclid(k, …)`, **rotation** `&rotation`, moving at each lap (decision 143, point 3): a walk drawn from its seed, its **mutation** the walk's step; a still rotation writes `&rotation step=cycle(&hits) free(0)`. **Accent** the lap's first hit, a table of levels read by `&hits.hit` (#1261). **Flips** two braids left free: `&flip`, a level a step (0 mutes a hit), and `&add`, hits added.

## What fifth's features are

Each of fifth's sequencer features (yggi/microcell `seq/sequencer.h`, `seq/euclid.h`), spelled or refused (#1240):

| Feature | Spelled | Where |
| --- | --- | --- |
| Step notes, rests, length (1 to 32) | a braid left free, its length its own | Sequencer |
| Velocity, gate, probability, ratchet a step | `&velocity`, `legato=&gate`, `chance=&chance` with `x?`, `x*&ratchet` (decision 143, point 3) | Sequencer |
| Tie over steps | `x@n`, `_` | Sequencer |
| Track bias over the probabilities | refused: a sum over a lane's chances is no form; the chance braid is edited whole | |
| Cutoff, resonance, send locks | `cc74=&cutoff`, `cc71=`, `cc91=`, a line a step | Sequencer |
| Rate, swing | `step=4n*n` on the clock, `swing=` on the meter | both |
| Transpose follow, transpose | `&root over=&in`, a number added | both |
| Scale lock | `snap=` (#1246) | |
| Euclid steps, pulses, rotation, rate | `euclid(k, n, r)` on its own clock | Euclid |
| Mutation of rotation, pulses | a cell moving at the lap, drawn (decision 143) | Euclid |
| Mutation of steps | refused: a lap is its steps, so its length can't move at its lap | |
| First-hit accent | a table of levels read by `.hit` (#1261) | Euclid |
| Manual flips | two braids left free, a mask of levels and the hits added | Euclid |
| Melodic lane as chord, up, down, up-down, random | `figure(…)` over the keys (the Arpeggiator) | |
| 16 drum lanes, 8 melodic | a copy of the seed's `lane` per part, `&kick from lane(clock=&clock, voice=&bd)`, its sliders the copy's controls (decision 143, point 7); no bound | lane |
| Mute, solo, roll, kill, recording | the device's, outside the processor | |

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
&key scale(even(7, 12, free(5, 0..6, "locrian phrygian aeolian dorian mixolydian ionian lydian", label="mode")), free(C))
&chord over=&key on=&in step=&in lead each=free(0, 0..1, "lowest each", label="chord on") free([0,2,4,6])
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
&chord over=&key on=&in step=&in spread(invert(&shape, free(1, -3..3, label="inversion")), free(0, 0..2, label="spread"))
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
&key scale(even(7, 12, free(2, 0..6, "locrian phrygian aeolian dorian mixolydian ionian lydian", label="mode")), free(C))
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
&key scale(even(7, 12, free(2, 0..6, "locrian phrygian aeolian dorian mixolydian ionian lydian", label="mode")), free(C))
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
| `x?`, `x*&r`, `chance=&p`, a generator's argument moving at its lap, `brown(…)` | Sequencer, Euclid | 2 |
| `swing=` | Sequencer, Euclid | 3 (each processor's profile is its join, law L28: the Sequencer and the Euclid are 3's for their swing alone) |

None needs physics (profile 4, the Tape echo's); a Sequencer or a Euclid without its swing is profile 2's. The figures, `gaps` and `on=` are profile 2's since #1219 and #1221; `tie`, `lead` and `each` since #1243 to #1245; `snap=` since #1246. A line stepped by the keys held ties by default (#1244), whatever its profile: a reader holds a tone a load keeps on, as the vectors over the keys show.

## Vectors over the keys

`npm run vectors:native` writes each processor of events played over the keys (#1238): `fixtures/native/processor-<name>.json`, its core cored up to its signature, its bytecode, and the notes the live player plays over a fixed timeline of keys (`HELD_TIMELINE` in `tools/native-vectors.ts`: 8 s at 120 bpm, 9 keys, a chord, a key added to one held, keys let go mid-step), each change loaded at its time into `&in` as a host holds them. A native reader is held to them as to the instruments' (#1175). Moved by k semitones, the keys give the notes moved by k, but for Chords and the Scale lock, whose key is their own (law L30).
