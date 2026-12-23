---
title: "A tone: one note, one voice"
tags: [tutorial, sound]
tier: 1
description: "The smallest piece that sounds: a note every second, played by a sine on A4."
trim: 0.783
---

[An oscillator](oscillator.md) was a sound with nothing to start or stop it.
Music is notes: a sound that starts, lasts a while and stops, then the next.
In cells a note takes three cells, each with one job: what to play (a melody), what it sounds like (a voice), and where it is heard (the sound card).
Keeping them apart is what lets one melody be played by any voice, and one voice play any melody.

The first block is a note about the piece, and the melody:

```cells
&toneNote label="Three cells make a sound. A melody (&note: step=1, a step a second, its 0 the voice's own note), a voice (&voice: a sine, on A4) and the sound card (&out), which plays the melody through the voice." about=(&note &voice &out)

&note step=1 0
```

A cell with only a `label=` is a note to the reader: it plays nothing, and the graph shows it beside the cells its `about=` names ([Names and notes](../docs/language/display.md#names-and-notes)).
`&note` is the melody.
What follows its attributes is its **braid**, its steps: here one step, `0`.
[`step=1`](../docs/language/time.md#step-and-loop) moves it one step a second, so it plays its `0` once a second, again and again.
A number in a melody is a pitch measured from the voice's own note, so `0` is the voice's note itself.

```cells
&voice s=sine loop=A4
```

`&voice` is the voice: [`s=sine`](../docs/language/sound.md#voices) is its source, a sine wave, the plainest sound there is, one frequency and nothing above it.
A sound parameter such as `s=` is what makes a cell a voice, and a voice's `loop=` is its pitch, A4, as the oscillator's was.

```cells
&out map=sample postgain=.5 [&note * &voice]
```

`map=sample` makes `&out` [the sound card](../docs/language/mix.md#the-sound-card): what it holds is turned into samples for the speakers.
The brackets hold its **mix**, and `&note * &voice` is the melody acting on the voice: the voice plays the melody's notes, at the melody's pitches.
`postgain=` is the card's master, a gain on everything it plays: `.5` is half (about −6 dB), and left out it is 1.
How loud the piece is beside the others in the library is the loudness check's to say, not yours: it writes its gain into the file's frontmatter, `trim:` ([Display](../docs/language/display.md#loudness-the-loudness-checks-trim)).

Try `step=2` or `step=.5`, `s=saw` or `s=square` (brighter, buzzier waves), or a `7` in place of the `0`, seven semitones up.
Next, [Rests, holds and repeats](rests.md) gives the one note a rhythm.
More on the sound card and the mix in [Mixes and the sound card](../docs/language/mix.md), on voices in [Sound](../docs/language/sound.md).
