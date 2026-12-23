---
title: "Semitones: a scale up and down"
tags: [tutorial, diatonic]
tier: 1
description: "A number is a note: so many semitones above the voice's own. Up the C major scale and back."
trim: 0.773
---

A note an **octave** above another comes round exactly twice as often: A4 is 440 Hz, A5 880.
The two sound alike, the same note higher, and music names them the same.
The music of the West cuts the octave into twelve equal steps, the **semitones** (cells can cut it otherwise: [Tuning](../docs/language/tuning.md)): each is a frequency about 1.06 times the one below it (the twelfth root of two), so twelve of them make the doubling.
The twelve are the white and black keys of a piano between one C and the next.

In a melody, a number counts semitones from the voice's own note: `0` is the voice's note, `1` a semitone above it, `12` an octave, and a minus goes below.

```cells
&semitonesNote label="0 is the voice's note, 1 a semitone above it, 12 an octave; a minus goes below. The scale skips the semitones between E and F and between B and C." about=&climb

&climb step=6 0 2 4 5 7 9 11 12 11 9 7 5 4 2 0 -5 0@2   # the scale, then G below C and home
```

On a voice tuned to C, `0 2 4 5 7 9 11 12` is the **major scale**, C D E F G A B C: the white keys.
Its steps are two semitones (a whole tone), except from E to F and from B to C, which are one.
That pattern of whole and half steps, rather than the notes themselves, is what makes it major ([The mode and the key](../docs/language/foundations.md#the-mode-and-the-key)): started on any other note, the same numbers play that note's major scale.
After climbing back down, `-5` is the G five semitones below C, and `0@2` comes home and stays.

```cells
&voice s=sine loop=C4
&out map=sample [&climb * &voice * .5]
```

Change the voice to `loop=D4` and the same numbers play D major.
Try `0 2 3 5 7 8 10 12`, the minor scale, a darker sound: its third, sixth and seventh are a semitone lower.

Counting semitones is the plainest way to write a pitch.
Later a melody reads its numbers through a scale instead, so `0 1 2` are its first three degrees, whatever the key ([Key and mode](transpose.md), and [Tables](../docs/language/tables.md)).
Next, [Two voices](twovoices.md) plays one tune on two voices at once.
