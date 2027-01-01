# Processors of events

A processor plays over what it is given and plays it out changed (#1219): written once, here, and played over a score, the keys held, a setup's chain or a device that reads cells.

## The contract

- **`&in`**, a stack in force at each change, semitones from C4 in the order struck: a score's harmony (`cellsFromMidi` with `harmony`, decision 119) or the keys held (`withHeldNotes(…, { into: 'in' })`, decision 128); its level `&inLevel`. **`&inNotes`**, a score's notes as one mix (`notes`, #1220). Neither holds drums: the frontend plays a kit's part past the processor.
- **Its stand-ins are its signature's parameters** (decision 143, #1237): `&keys from (&in, &inLevel, &bar)` declares them, and each one's line is its default, so a processor plays alone. A frontend replaces a default's line, or passes its own cell by keyword where it takes the processor as a template (decision 065). What each stands for is read from its default's own line, never from its name (I4, I10): a meter, a level (`map=amp`), a mix of notes, a harmony (a line of notes or chords). The bytecode's header lists them so ([bytecode.md](bytecode.md)).
- **A line stepped by `&in`** (`step=&in`) strikes at each change of it; over the keys, held with no step, it is one step that lasts, struck again at each load that changes them, and let go there (#1234).
- **Out through `map=midi`**, a voice at C4 giving the pitch. Over the keys, a key struck is heard at most one step late (`heldnotes.test.ts`), and a figure starts again from its first note (#1222).
- **Its controls are its `free()`s**, each with an address (`controlsOf`), all of them in the bytecode's header (#1236), and each named for its performer where what it sets doesn't say it, `label="inversion"` ([free.md](free.md), decision 147).

## On a voice of a piece: through

`through` and a processor's id end a voice's line ([decision 148](https://github.com/yggi/cells/blob/main/docs/decisions/148-a-processor-on-a-voices-line.md), #1286): what the piece plays on that voice goes through it, once for each `through`, in order.

```
&bar meter("4/4") step=120bpm
&tune step=1m [0,4,7] [-3,0,4]
&lead loop=C4 from synthlead through harmonizer(key=scale(dorian, D)) through arpeggiator(gate=.3)
&out map=sample [&tune * &lead]
```

- **It hears the voice's notes** as the piece plays them, its swing and its sections in them, over the piece's lap: a processor over `&in` as a harmony, one over `&inNotes` each note with its own length and level. The stand-ins and the processor's own voice are bound by it, so they take no argument.
- **It is heard where the voice was,** at its level, through its instruments, with its envelope.
- **Its controls** are the piece's, `lead_arpeggiator_gate/param:value`, and Keep writes a moved one in its parentheses. The live player hears one moved by loading the text with its value written (`withHeld`).
- **A processor of sound** comes after those of notes ([decision 149](https://github.com/yggi/cells/blob/main/docs/decisions/149-a-mix-is-a-place.md), #1214): a template that takes what sounds (`tape_echo`, `lowpass`), or a page whose stand-in is a live input, `&in s=input(in)`, hears the voice's sound where the input's was, and what it plays is heard where the voice was: `&lead s=saw loop=C4 through harmonizer through tape_echo`.
- **An id** is the library's (the host's `resolve`), a word or in double quotes: one of [the pieces](#the-pieces) below, or a page a host keeps. A template with a main argument, `&arp from (&clock) &in`, is given what comes through as that argument; a page over the contract's stand-ins is given them by keyword, and one with no signature is read by the contract's names (`&in`, `&inLevel`, `&inNotes`, `&bar`, and its `map=midi` cell).
- **What a main argument stands for** is read from how the template reads it ([decision 150](https://github.com/yggi/cells/blob/main/docs/decisions/150-processors-from-small-pieces.md)): in `over=`, `step=` or an operation it is a harmony; as a term of a mix, what sounds, and the template is one of notes where it moves their pitch, else one of sound.
- **What each gives out** is there for a view to draw (#1291): `stageNotes(plan, from, to)`, the last one's being the voice's own; or as it plays, in a live player's `onsets()`, asked for by `probe('stages')`. A processor of sound gives no notes: tap its mix.
- **It is an error** on a voice nothing plays, a kit's drum, a mix with notes of its own, a voice that plays one line in one place and another in another, and in a piece with no meter.
- A part drawn by chance is read over at least 16 bars, then comes round; past 30 minutes it is cut, with a warning.

## The pieces

The library's processors are small templates (decision 150): each does one thing to what the one before it gives.
A bigger one is a chain, or a fragment made of them.

| Id | Takes | Gives | Its arguments |
| --- | --- | --- | --- |
| `chord_root` | a harmony | the root of each chord | |
| `harmonizer` | a harmony | the key's chord on the note held | `key` `shape` `each` |
| `voice_leading` | a harmony | each chord's tones in the octave nearest the last chord's | |
| `voicing` | a harmony | the chord turned over and opened | `turn` `open` |
| `arpeggiator` | a harmony | its tones one at a time | `clock` `gate` `order` `octaves` `gaps` |
| `transposer` | what sounds | every note moved | `shift` |
| `scale_lock` | what sounds | every note moved onto a key | `key` `snap` |
| `tape_echo` | what sounds | it, and an echo of it | `time` `wet` |
| `first_accent` | a line of hits | a level a hit, the lap's first apart | `levels` |
| `lap_walk` | a line of hits | a number that takes a step each lap | `amount` `seed` |
| `step_sequencer` | a harmony | a `lane` on `chord_root` | `clock` `voice` |
| `euclid_sequencer` | a harmony | even hits on `chord_root`, `lap_walk` and `first_accent` | `clock` `pulses` `rotation` `gate` `voice` |

The modules `lowpass`, `highpass`, `bandpass`, `lowpass24` and `amp` go on a `through` too.

```cells
&bar meter("4/4") step=100bpm
&line step=1m 2 7 -1 4
&lead s=saw loop=C4 through harmonizer(key=scale(dorian, D)) through voice_leading through arpeggiator(order=2) through lowpass
&out map=sample [&line * &lead * .3]
```

In a piece each is a template like any other: `&arp from arpeggiator &chords`, then `&arp * &lead`. [Pipes](../../examples/pipes.md) is a piece of three chains. They chain by name too: `&c from harmonizer &roots`, then `&arp from arpeggiator &c`.
The pages below put the contract's stand-ins, a voice and a card around these pieces, for a host that plays the keys, a score or a device through one.

## Arpeggiator

```cells
&keys from (&in, &inLevel, &bar)
&bar meter("4/4") step=120bpm
&in step=1m [0,4,7] [-3,0,4] [-7,-3,0,5] [-5,-1,2]
&inLevel map=amp step=1m 1 .6 .8 .6
&arp from arpeggiator &in
&lead loop=C4
&keys map=midi [&arp * &inLevel * &lead]
```

Its controls are the fragment's: **latch** `gaps`, **order** (up 0, down 1, updown 2, played 3, pick 4), **octaves**, **rate** notes a beat (its `clock`), **gate**.

## Sequencer

A copy of the seed's `lane` over the root of the chord in force (decision 143: a lane is the unit, a clock and the lines it steps, each a braid left free), resting where nothing is held.

```cells
&keys from (&in, &inLevel, &bar)
&bar meter("4/4") step=120bpm swing=16n:free(.5, .5..1)
&in step=1m [0,4,7] [-3,0,4] [-7,-3,0,5] [-5,-1,2]
&inLevel map=amp step=1m 1 .6 .8 .6
&clock step=4n*free(4, 1..8) 0
&root hold=1 from chord_root &in
&cutoff step=&clock free(.5!16)
&resonance step=&clock free(0!16)
&send step=&clock free(0!16)
&lead loop=C4 cc74=&cutoff cc71=&resonance cc91=&send
&track from lane(clock=&clock, root=&root, voice=&lead, bias=free(0, -.5...5), shift=free(-24, -48..24), notes=free(0*&track_ratchet? 0*&track_ratchet? 12*&track_ratchet? 0*&track_ratchet? 3*&track_ratchet? ~ 7*&track_ratchet? 0*&track_ratchet? 0*&track_ratchet? 12*&track_ratchet? ~ 10*&track_ratchet? 0*&track_ratchet? 7*&track_ratchet? 12*&track_ratchet? 3*&track_ratchet?), velocity=free(1 .5 .5 .5 1 .5 .5 .5 1 .5 .5 .5 1 .5 .5 .5))
&keys map=midi [&track * &inLevel]
```

Each step's note, velocity, gate, chance and ratchet is a braid left free on the lane's clock, the copy's own controls (`track_notes/braid`, decision 143, point 7): the line passes the notes and velocities it plays as keywords, and keeps the gate, chance and ratchet the lane's own. A hit is written `x*&track_ratchet?`, its ratchet's count and its chance read at the step (decision 143's point 3), the copy's own ratchet line read by its name; `x@n` or `_` is a step tied over the next. **The bias** (`track_bias`, decision 156) is one number over every step's chance: above 0 the track is busier, below it sparser, the chance braid as written at 0. The cutoff, resonance and send locks are lines of the piece's, on the same clock, read by the voice it passes (`voice=&lead`). A drum machine is a lane a sound, `&kick from lane(clock=&clock, voice=&bd)`.

## Lanes

Seventeen copies of the seed's `lane`, each on a clock of its own (decision 143: a lane is the unit), played side by side: a device's whole track, its steps and a kit's sixteen Euclidean lanes beside them, each of its own length and rate.

```cells
&keys from (&in, &inLevel, &bar)
&bar meter("4/4") step=120bpm
&in step=1m [0,4,7] [-3,0,4] [-7,-3,0,5] [-5,-1,2]
&inLevel map=amp step=1m 1 .6 .8 .6
&kit loop=C4 cc74=&cutoff cc71=&resonance cc91=&send
&c1 step=4n*free(4, .5..8) swing=free(.5, .5...75) 0
&cutoff step=&c1 free(~!16)
&resonance step=&c1 free(~!16)
&send step=&c1 free(~!16)
&c2 step=4n*free(4, .5..8) swing=free(.5, .5...75) 0
&c3 step=4n*free(4, .5..8) swing=free(.5, .5...75) 0
&c4 step=4n*free(4, .5..8) swing=free(.5, .5...75) 0
&c5 step=4n*free(4, .5..8) swing=free(.5, .5...75) 0
&c6 step=4n*free(4, .5..8) swing=free(.5, .5...75) 0
&c7 step=4n*free(4, .5..8) swing=free(.5, .5...75) 0
&c8 step=4n*free(4, .5..8) swing=free(.5, .5...75) 0
&c9 step=4n*free(4, .5..8) swing=free(.5, .5...75) 0
&c10 step=4n*free(4, .5..8) swing=free(.5, .5...75) 0
&c11 step=4n*free(4, .5..8) swing=free(.5, .5...75) 0
&c12 step=4n*free(4, .5..8) swing=free(.5, .5...75) 0
&c13 step=4n*free(4, .5..8) swing=free(.5, .5...75) 0
&c14 step=4n*free(4, .5..8) swing=free(.5, .5...75) 0
&c15 step=4n*free(4, .5..8) swing=free(.5, .5...75) 0
&c16 step=4n*free(4, .5..8) swing=free(.5, .5...75) 0
&c17 step=4n*free(4, .5..8) swing=free(.5, .5...75) 0
&l1 from lane(clock=&c1, voice=&kit, notes=free(-24*&l1_ratchet? ~ ~ ~ -24*&l1_ratchet? ~ ~ ~ -24*&l1_ratchet? ~ ~ ~ -24*&l1_ratchet? ~ ~ ~))
&l2 from lane(clock=&c2, voice=&kit, notes=free(~ ~ ~ ~ -22*&l2_ratchet? ~ ~ ~ ~ ~ ~ ~ -22*&l2_ratchet? ~ ~ ~))
&l3 from lane(clock=&c3, voice=&kit, notes=free(-18*&l3_ratchet? ~ -18*&l3_ratchet? ~ -18*&l3_ratchet? ~ -18*&l3_ratchet? ~ -18*&l3_ratchet? ~ -18*&l3_ratchet? ~ -18*&l3_ratchet? ~ -18*&l3_ratchet? ~))
&l4 from lane(clock=&c4, voice=&kit, notes=free(~!16))
&l5 from lane(clock=&c5, voice=&kit, notes=free(~!16))
&l6 from lane(clock=&c6, voice=&kit, notes=free(~!16))
&l7 from lane(clock=&c7, voice=&kit, notes=free(~!16))
&l8 from lane(clock=&c8, voice=&kit, notes=free(~!16))
&l9 from lane(clock=&c9, voice=&kit, notes=free(~!16))
&l10 from lane(clock=&c10, voice=&kit, notes=free(~!16))
&l11 from lane(clock=&c11, voice=&kit, notes=free(~!16))
&l12 from lane(clock=&c12, voice=&kit, notes=free(~!16))
&l13 from lane(clock=&c13, voice=&kit, notes=free(~!16))
&l14 from lane(clock=&c14, voice=&kit, notes=free(~!16))
&l15 from lane(clock=&c15, voice=&kit, notes=free(~!16))
&l16 from lane(clock=&c16, voice=&kit, notes=free(~!16))
&l17 from lane(clock=&c17, voice=&kit, notes=free(~!16))
&lanes [&l1, &l2, &l3, &l4, &l5, &l6, &l7, &l8, &l9, &l10, &l11, &l12, &l13, &l14, &l15, &l16, &l17]
&keys map=midi [&lanes * &inLevel]
```

Each lane's steps are its copy's braids (`l1_notes/braid`, `_velocity`, `_gate`, `_chance`, `_ratchet`), each of a length of its own, its rate its clock's (`c1`, steps a beat, a half to eight), and so its swing: `swing=` on the clock leans the pairs of its own steps, eighths on a track of eighths (decision 156). A step may be a chord, `[0,4,7]`, its velocity one level for all or one a note, `[1,.5,.3]`; or a choice, `[0|4|7]`, drawn at each hit. The cutoff, resonance and send locks are lines on the first lane's clock (`cutoff/braid`), read by the voice every lane plays (`cc74=`, `cc71=`, `cc91=`), as the Sequencer's are: a device's locks are its track's steps', and its channel is one. A rest locks nothing and sends nothing (#1252), so a device writes a value at a locked step and its own where a lock ends, and the controls stay the performer's between. Alike, they are still seventeen: a slider left free is never merged with one written like it (#1322). It stands on no key: a lane's notes are pitches from C4, a drum's the note it plays in a kit (`-24` the GM kick, C1). A device writes its lanes in as it has them: fifth (yggi/microcell `brain/track_cells.h`) its track's steps the first, each Euclidean lane after it as its hits over its length, a hit's velocity, accent, gate, chance and ratchets, its notes (a chord, or the next of an arpeggio). A lane that drifts at its laps is written as its hits over its length, each number a cell stepped there: `notes=[0*&l2_ratchet?](&k2, &n2, &r2)@&n2` with `&r2 from lap_walk &l2_notes` (decision 156); a braid written out turns as `&x[&r2:] &x[:&r2]`.

## Euclid

A lane on a generator: k hits spread over n steps, turned by a rotation, its turn and its length each free to drift at each lap.

```cells
&keys from (&in, &inLevel, &bar)
&bar meter("4/4") step=120bpm swing=16n:free(.5, .5..1)
&in step=1m [0,4,7] [-3,0,4] [-7,-3,0,5] [-5,-1,2]
&inLevel map=amp step=1m 1 .6 .8 .6
&root hold=1 from chord_root &in
&clock step=16n*free(1, 1..4) 0
&rotation from lap_walk &hits
&hits step=&clock legato=free(.5, .1..1) euclid(free(5, 0..16), &length, &rotation)
&length [&steps + &wander * &drift]
&steps free(16, 1..32)
&drift free(0, 0..8)
&wander step=cycle(&hits) seed=free(2, 0..99) brown(16, .3, -1..1)
&accent from first_accent &hits
&flip map=amp step=&clock free(1!16)
&add step=&clock free(~!16)
&lead loop=C3
&keys map=midi [(&root + &hits) * &accent * &flip * &inLevel * &lead, (&root + &add) * &inLevel * &lead]
```

**pulses** `euclid(k, …)`, **rotation** `&rotation`, moving at each lap (decision 143, point 3): `lap_walk`, its **mutation** the walk's step. **Steps** `&steps`, and **their drift**: `&length` is the steps and a walk of up to `&drift` more or fewer, read at each lap, so each lap is as long as it says (decision 156); at 0 it stays. **Accent** the lap's first hit, `first_accent`: a table of levels read by `&hits.hit` (#1261). **Flips** two braids left free: `&flip`, a level a step (0 mutes a hit), and `&add`, hits added, each of a length of its own, so they stay with the hits only where the length does.

## What fifth's features are

Each of fifth's sequencer features (yggi/microcell `seq/sequencer.h`, `seq/euclid.h`), spelled or refused (#1240):

| Feature | Spelled | Where |
| --- | --- | --- |
| Step notes, rests, length (1 to 32) | a braid left free, its length its own | Sequencer |
| Velocity, gate, probability, ratchet a step | `&velocity`, `legato=&gate`, `chance=&chance` with `x?`, `x*&ratchet` (decision 143, point 3) | Sequencer |
| Tie over steps | `x@n`, `_` | Sequencer |
| Track bias over the probabilities | `chance=&odds` with `&odds [&chance - &bias]`, the lane's `bias` (#1315) | Sequencer |
| Cutoff, resonance, send locks | `cc74=&cutoff`, `cc71=`, `cc91=`, a line a step | Sequencer |
| Rate, swing | `step=4n*n` on the clock; `swing=` on the meter, or on the clock for its own pairs (#1332) | both; Lanes |
| A chord a step, each note's velocity; one of several notes at random | `[0,4,7]` with `[1,.5,.3]`; `[0\|4\|7]` (#1332) | Lanes |
| Transpose follow, transpose | `&root over=&in`, a number added | both |
| Scale lock | `snap=` (#1246) | |
| Euclid steps, pulses, rotation, rate | `euclid(k, n, r)` on its own clock | Euclid |
| Mutation of rotation, pulses | a cell moving at the lap, drawn (decision 143) | Euclid |
| Mutation of steps | `euclid(k, &length, r)`, the length a sum read at each lap (#1316) | Euclid |
| First-hit accent | a table of levels read by `.hit` (#1261) | Euclid |
| Manual flips | two braids left free, a mask of levels and the hits added | Euclid |
| Melodic lane as chord, up, down, up-down, random | `figure(…)` over the keys (the Arpeggiator) | |
| 16 drum lanes, 8 melodic | a copy of the seed's `lane` per part, `&kick from lane(clock=&clock, voice=&bd)`, its sliders the copy's controls (decision 143, point 7) | lane; a track's all at once, its steps among them: Lanes |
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
&moved from transposer(shift=&shift) &inNotes
&keys map=midi [&moved]
```

Over the keys, a line stepped by the keys held is one step that lasts, struck where they change (#1234), and it ties (#1244): a key held sounds on beside a new one, which is struck alone, and a key let go is let go alone. Its default `&in` is a chord with no step, as `withHeldNotes` writes keys: stepped, both lines would start notes.

```cells
&keys from (&in, &inLevel, &bar)
&bar meter("4/4") step=120bpm
&in [0,4,7]
&inLevel map=amp 1
&held step=&in &in
&lead loop=C4
&shift hold step=&in free(0, -48..48)
&moved from transposer(shift=&shift) [&held * &inLevel * &lead]
&keys map=midi [&moved]
```

## Chords

The key's chord on each note held, the seed's `harmonizer`: `on=&in` counts the degrees from the key's degree nearest the lowest note held (#1221). Its shape is a braid left free (`[0,2,4]` a triad).
How it goes from one chord to the next is three words on its line, each a choice too (`word=n`), which a copy writes before `from`:

- `tie` (#1244): a tone both chords hold sounds on, and only the tones that change are struck; a key added that keeps the chord strikes nothing. It is the default on a line stepped by the keys held, so Chords and Transpose tie without saying so; `tie=0` strikes every change anew.
- `lead` (#1243): each tone of a new chord at the octave that moves the voices least from the chord before (matched one for one), within an octave either side of the chord as written or a range it names, `lead=C3..C5`. The first chord plays as written; over the keys, a load leads from the chord sounding.
- `each` (#1245): a chord on every note held, not only the lowest, a tone two chords share sounding once: a melody harmonized over a bass.

```cells
&keys from (&in, &inLevel, &bar)
&bar meter("4/4") step=120bpm
&in step=1m [0,4,7] [-3,0,4] [-7,-3,0,5] [-5,-1,2]
&inLevel map=amp step=1m 1 .6 .8 .6
&key scale(even(7, 12, free(5, 0..6, "locrian phrygian aeolian dorian mixolydian ionian lydian", label="mode")), free(C))
&chord lead=1 from harmonizer(key=&key, shape=free([0,2,4,6])) &in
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
&shape [0,2,4,6]
&chord from harmonizer(key=&key, shape=spread(invert(&shape, free(1, -3..3, label="inversion")), free(0, 0..2, label="spread"))) &in
&lead loop=C4
&keys map=midi [&chord * &inLevel * &lead]
```

## Scale lock

Every note it is given moved onto a key (#1246): to the nearest degree, a tie going down, to the one below, to the one above, or left as it is (off), a choice of the performer's (`snap=`, [tables.md](tables.md)). The key is the text's own, a control as Chords' is. It runs over a score's notes, each voice moved, as the Transpose does, and a kit's drums go past it at their own pitches:

```cells
&keys from (&inNotes, &bar)
&bar meter("4/4") step=120bpm
&bass step=1m -12 -15 -19 -17
&tune step=4n 4 7 12 7 0 4 9 4 0 5 9 12 -1 2 7 11
&bassVoice loop=C4
&tuneVoice loop=C4
&inNotes [&bass * &bassVoice * .25, &tune * &tuneVoice * .25]
&key scale(even(7, 12, free(2, 0..6, "locrian phrygian aeolian dorian mixolydian ionian lydian", label="mode")), free(C))
&locked from scale_lock(key=&key) &inNotes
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
&locked from scale_lock(key=&key) [&held * &inLevel * &lead]
&keys map=midi &locked
```

Over C minor, its default, the keys held over C major lose their E and A to E♭ and A♭ (a tie each, so down), and C, D, F and G stay.

## Tape echo

A processor of audio, over the input its stage is played through.

```cells
&in s=input(in) label="the input"
&dry [&in]
&echo from tape_echo &dry
&out map=sample [&echo]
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
| `x?`, `x*&r`, `chance=&p`, a number that shapes a line moving at its lap, `brown(…)`, a sum of lines | Sequencer, Euclid | 2 |
| `swing=` | Sequencer, Euclid, Lanes | 3 (law L28: without their swing they are profile 2's) |

None needs physics (profile 4, the Tape echo's). A line stepped by the keys held ties by default (#1244): a reader holds a tone a load keeps on, as the vectors over the keys show.

## Vectors over the keys

`npm run vectors:native` writes each processor of events played over the keys (#1238): `fixtures/native/processor-<name>.json`, its core cored up to its signature, its bytecode, and the notes the live player plays over a fixed timeline of keys (`HELD_TIMELINE` in `tools/native-vectors.ts`: 8 s at 120 bpm, 9 keys, a chord, a key added to one held, keys let go mid-step), each change loaded at its time into `&in` as a host holds them. A native reader is held to them as to the instruments' (#1175). Moved by k semitones, the keys give the notes moved by k, but for Chords and the Scale lock, whose key is their own (law L30).
