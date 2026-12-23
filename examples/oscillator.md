---
title: An oscillator
tags: [tutorial, sound]
tier: 1
description: "The smallest piece that sounds: one cell turning its braid 440 times a second, held, heard through the built-in card."
trim: 1.59
---

Sound is air moving back and forth.
A sound with a pitch is a movement that repeats: its shape comes round so many times a second, its **frequency**, counted in hertz (Hz).
The more often it comes round, the higher it sounds.
A4, the A above middle C, comes round 440 times a second: the note an orchestra tunes to.

The smallest piece of cells is one line:

```cells
&a loop=A4
```

Every line of cells is a [**cell**](../docs/language/cell.md): its name first, after an `&`, then what it does.
`loop=` says how fast the cell turns, a whole turn at a time: `loop=A4` is once for every period of A4, 440 times a second.
A note's name is a rate, so `loop=440` is the same sound, and `loop=A3`, an octave down, turns half as fast, 220 times a second.
A cell that turns as fast as this, 20 times a second and more, is heard as a tone rather than as beats.
Alone in a piece, with nothing to say where it goes, it is played through [a sound card the player lends it](../docs/language/mix.md#the-sound-card), so one line is a whole piece: one A, held for as long as you let it play.

Try `loop=A5`, `loop=C4`, `loop=100`: each is a cell turning at another rate, so another pitch.

Next, [A tone](tone.md) writes out what this piece left to the player: a voice, a melody for it to play, and the sound card.
More on rates in [Time](../docs/language/time.md#step-and-loop) and on note names in [Tuning](../docs/language/tuning.md).
