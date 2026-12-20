# Processors of events

A processor plays over what it is given, `&in`, and plays it out changed (#1219). Each is written once, here, and a frontend plays the same text over a score, the keys held, a setup's chain, or a device that reads cells.

## The contract

- **`&in` is the input**, a stack in force at each change: the notes sounding, in the order struck, as semitones from C4. Over a score it is the import's harmony (`cellsFromMidi` with `harmony`, decision 119), renamed; over the keys a player holds it is what `withHeldNotes(source, keys, velocities, { into: 'in' })` writes at each key struck or let go (decision 128). A stack's level is `&inLevel` (`map=amp`, the loudest velocity on the square law), written beside it in both cases.
- **Drums are not in `&in`**, nor in `&inNotes`, the score's notes as one mix (Transpose's input): the import's harmony leaves channel 10 out, and its notes' mix the kit's lines, so a processor never moves a drum and the frontend plays a kit's part past it as it was.
- **The stand-in.** Each plays on its own over a stand-in `&bar`, `&in` and `&inLevel`, which a frontend replaces with the score's or the keys'.
- **Out through `map=midi`.** A processor ends in a MIDI card, `&keys map=midi [… * &lead]`, a voice at C4 (`&lead loop=C4`) giving its notes their pitch: what a device plays, or a frontend's instrument of cells through `* from …`. Live over the keys, a key struck is heard at most one step of the line late: the text loaded swaps in at the next window (43 ms at 48 kHz), shorter than a sixteenth to 220 bpm (`heldnotes.test.ts`).
- **The performer's controls are its `free()`s**, at most six, each with an address (`controlsOf`): a choice by its names, a number by its range, a braid by its steps.

## Arpeggiator

The chord in force, a figure over it: `figure(n, laps)` chooses the figure by a number (up 0, down 1, updown 2, played 3, pick 4), so one control picks it ([tables.md](tables.md)). A new chord starts the figure again from its first note, over a score's chords and over the keys alike: the player strikes a harmony anew where it is loaded with other notes (#1222).

```cells
&bar meter("4/4") step=120bpm
&in step=1m [0,4,7] [-3,0,4] [-7,-3,0,5] [-5,-1,2]
&inLevel map=amp step=1m 1 .6 .8 .6
&arp over=&in gaps=free(1, 0..1, "latch gaps") step=4n*free(4, 1..8) legato=free(.5, .1..1) figure(free(0, 0..4, "up down updown played pick"), free(2, 1..4))
&lead loop=C4
&keys map=midi [&arp * &inLevel * &lead]
```

- **latch**: `gaps=`, 1 resting where nothing is held, 0 playing on over the chord before. **mode**: the figure. **octaves**: its laps. **rate**: notes a beat, `step=4n*n` (3 triplets, 4 sixteenths). **gate**: `legato=`, moved live (decision 122).

## Sequencer

A pattern of steps over the root of the chord in force: the chords transpose it, and it rests where nothing is held. Its steps are a braid left free, played as written until a take from the keys is held in their place (decision 018).

```cells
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

- **steps** and **accents**: braids left free, each its own length. **rate**: `&clock`, the one both step on. **gate**: `legato=`. **octave**: semitones added to the root, `-24` two octaves down.

## Transpose

Every note of a score moved by a number of semitones, a control from four octaves down to four up, each with its own start and length. It reads the score's notes rather than its harmony: `&inNotes`, its pitched lines on their voices as one mix (`cellsFromMidi` with `notes`, written `&heldNotes` and renamed as `&in` is, #1220). A pitch held on a mix moves each of its voices (decision 006), and the drums are not in it: the card plays them beside it, where they were.

```cells
&bar meter("4/4") step=120bpm
&bass step=1m -12 -15 -19 -17
&tune step=4n 4 7 12 7 0 4 9 4 0 5 9 12 -1 2 7 11
&bassVoice loop=C4
&tuneVoice loop=C4
&inNotes [&bass * &bassVoice * .25, &tune * &tuneVoice * .25]
&shift hold step=1m free(0, -48..48)
&keys map=midi [&inNotes * &shift]
```

Over the keys held, whose notes are a stack (`&in`), the same move is `[(&in + free(0, -48..48)) * &inLevel * &lead]`; a key held is struck again there when another is struck beside it.

## Tape echo

A processor of audio, not events: the input an audio stage is played through, `&in s=input(in)`, recorded on a loop of tape a beat long and read back a lap later.

```cells
&in s=input(in) label="the input"
&dry [&in]
&time step=free(150bpm, 40..600) 0
&tape write=&dry length=&time erase=free(.5, .1..1) tone=4500 drive=.3 hiss=.002
&back read=&tape at=&time wander=.0005 wanderhz=.7
&out map=sample [&in, &back * free(.5, 0..1)]
```

## Chords, not yet

A chord built on each key held, in a key (the autochord): the key held read as a degree of the key, then a stack of degrees above it. Cells reads a degree as a note (`over=&key`), but not a note as a degree: a line of semitones has no form that snaps each to the key's nearest entry and counts its place. That form is the follow-up this processor waits on.

## The processors' profile

What a native reader (yggi/microcell, whose parser reads profile 0 today) must read to play the four processors of events above, as their cores write them (`toCore`), beyond profile 0's voices, levels, numbers, rests, holds and lists:

| Form | What it is | Used by | Profile |
| --- | --- | --- | --- |
| `step=` a tap (`pulse*n`), a line as a clock (`step=&clock`, `step=&in`) | the rate a line steps at | all | 1 |
| `meter(…)` | the stand-in's bar (a frontend gives its own) | all | 1 |
| `over=&in` | a line read over a table: here the chord in force | Arpeggiator, Sequencer | 1 |
| `up(n)` `down(n)` `updown(n)` `played(n)` `pick(n)`, `figure(kind, n)` | a figure over the chord in force, counted from where it was struck (decision 120) | Arpeggiator | 2 |
| `gaps`, `gaps=n` | a reader that rests where its harmony rests, or latched | Arpeggiator, Sequencer | 2 |
| `free(v, lo..hi)`, `free(v, lo..hi, "names")`, `free(0 2 4 ~ …)` | the performer's controls | all | 2 |
| `hold` | a line of values held, which starts no notes: the root, the shift | Sequencer, Transpose | 3 |
| `legato=` | the share of each step a note sounds | Arpeggiator, Sequencer | 0 |
| `map=amp`, `[a + b + n]`, `[a * b]` | levels, sums of pitches, products | all | 0 |
| `map=midi` | the MIDI card its notes go out on | all | 0 |

So the processors of events need profiles 0 to 3 and nothing of physics: `profileNeeds(core)` says 3 for the Sequencer (`hold`), 2 for the Arpeggiator (`gaps`), 3 for Transpose (`hold`). The figures and `gaps` are profile 2's since #1219 (before it they needed none, so a reader of profile 1 was promised pieces it couldn't play). The Tape echo, a processor of audio, needs profile 4's tapes. Their vectors would come from cells as the instruments' do (`npm run vectors:native`, #1175).
