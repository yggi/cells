---
title: "Digits: where in the bar"
tags: [tutorial, rhythm]
tier: 4
description: "A 7/8 counted out loud: &bar.beat, &bar.pulse and a line's .step say where the piece is, each a cell, each a semitone higher as it counts."
trim: 2.15
---

Ask a musician where they are in a tune and the answer has several parts: *the third bar, second beat, on the and*.
A clock's time is told the same way, hours, minutes, seconds: each part counts up, starts again, and moves the one before it on.
A piece of cells can read those parts of its own time as numbers, and play with them.
Here they are used in the plainest way there is, to make the bar count itself out loud.

```cells
&countNote label="&bar.beat is the beat of the bar, from 0; &bar.pulse the pulse of that beat. Each lifts its tone a semitone a count: listen for 0 1 2 and 0 1 2 0 1 0 1." about=&bar
&walkNote label="&walk.step is which of &walk's entries is playing: here the bar of the four-bar phrase, 0 1 2 3, lifting the bell and the tick with it." about=&walk
&click from envelopes
&bar meter("3+2+2") step=&tempo
&tempo step=free(140bpm, 90..200)
&walk over=scale(minor) step=1m 0 3 4 -1

```

The bar is a seven again, this time three, two and two.
`&walk` is a bass line, one step a bar over four bars, C, F, G and B♭: a **phrase**, the next thing up from a bar.

## Reading the time

A name after a dot reads [a digit](../docs/language/time.md#a-digit-by-name):

- **`&bar.beat`** is the beat the bar is on, counted from 0: `0 1 2` in this meter.
- **`&bar.pulse`** is the pulse within that beat, the next digit down: `0 1 2`, then `0 1`, then `0 1`.
- **`&walk.step`** is which of a line's steps is playing: here the bar of the phrase, `0 1 2 3`.

They count from 0, as the steps of a scale do, so the first of anything adds nothing.

```cells
&beats step=beat 0
&pulses step=8n 0
```

These two lines have a single step each, a `0`.
One is struck on every beat and the other on every eighth, and on their own they would be two notes repeated for ever.

```cells
&bell s=sine loop=C5 env=&(map=adsr 0 .25 0 .1)
&tick s=sine loop=C6 env=&click
&bass s=saw loop=C2 lpf=400 env=&(map=adsr .01 .4 .5 .2)
&out map=sample [(&beats + &bar.beat + &walk.step) * &bell * .4, (&pulses + &bar.pulse + &walk.step) * &tick * .15, &walk * &bass * .3]
```

All the movement is in the mix.
`&beats + &bar.beat + &walk.step` is [a sum of pitches](../docs/language/mix.md#the-algebra-of-a-mix), like the chords and their strike in [Chords](chords.md).
A digit starts no note of its own; it is a value, held for as long as its beat or its bar lasts, and it moves the notes that start meanwhile.
So the bell goes up a semitone with each beat and falls back at the bar line, the tick does the same with the pulses of each beat, and `&walk.step` lifts both a semitone a bar until the phrase begins again.

Nothing here says "seven".
Try `meter("6/8")`: two beats of three, and the count is right at once, `0 1` in the bell and `0 1 2 0 1 2` in the tick.
Try `meter("4/4")`: the bell counts to four, and the tick stands still within the bar, since in 4/4 a beat is a single pulse and there is nothing below it to count.
Try `&bar.bar` in place of `&walk.step` in the bell's sum: the number of the bar in the whole piece, which never starts again, so the bell climbs from bar to bar for as long as you let it.

A line that knows where it is can do something at the end of a phrase, or grow bar by bar; [Helix](helix.md), in tier 6, climbs that way on purpose.
Next, [Strudel's spelling](strudel.md) has steps that change each time round.
