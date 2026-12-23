---
title: "A clock: one bar drives every part"
tags: [tutorial, rhythm]
tier: 2
description: "A bar sets the tempo, and every part steps with it: on the beat, twice as fast, or once every two beats."
trim: 0.564
---

In tier 1 each part ran at a rate of its own, so many steps a second.
Music is counted instead: a steady **beat**, the one a foot taps, and the beats in groups, the **bars**.
How fast the beats come is the **tempo**, in beats a minute (bpm).
Here one cell counts, and every part steps with it, so a change of tempo moves them all together.

```cells
&barNote label="&bar is the clock: a meter of 4/4, four even beats, stepped by &tempo; step=free(andante) a tempo marking, a slider from 76 to 108 beats a minute." about=(&bar &tempo)
&ratesNote label="Each part taps the bar by a note value: step=4n a step a beat (a quarter), 8n two steps a beat, 2n a step every two beats." about=(&tune &eighths &bass)
&bar from bar &tempo  # four beats, andante
&tempo step=free(andante)

```

`&bar` is the clock, a [meter](../docs/language/foundations.md#the-meter): four beats to the bar, 4/4.
It isn't written out here: [`from`](../docs/language/use.md) takes a line from cells' library, the fragment called [`bar`](../fragments/meters/bar.md), and what follows it, `&tempo`, is the tempo it is to run at.
`&tempo` is a rate and nothing else, a [tempo](../docs/language/foundations.md#the-tempo): `step=92bpm` would be 92 beats a minute.
[`free(…)`](../docs/language/free.md) leaves a number to whoever plays the piece, as a slider: `andante`, a walking pace, is one from 76 to 108 that starts in the middle, at 92.
Move it under the last block while the piece plays.

```cells
&tune step=4n 0 4 7 4 5 9 7@2 4 7 5 2 0@4       # a step a beat
&eighths step=8n 12 7 16 7 12 7 16 7 12 9 17 9 14 7 12 ~       # two steps a beat
&bass part=bass step=2n -12 -7 -12 -5         # a step every two beats

```

A line **taps** the clock by a note value, a share of the bar ([Taps](../docs/language/time.md#taps)): `4n` is a quarter of a 4/4 bar, one beat; `8n` an eighth, two to a beat; `2n` a half, two beats long.
So the three lines run at three speeds, one twice the next, and still meet at every bar line.
The tune is sixteen quarters, four bars; the eighths and the bass are two bars each, so they come round twice while the tune is played once.
`part=bass` says which part of a band the line is, for a performer who plays the score with a feel of their own ([The score and the band](../docs/decisions/063-the-score-and-the-band.md)); played as written, it changes nothing.

```cells
&high s=sine loop=C5
&low s=sine loop=C3
&out map=sample [&tune * &high * .35, &eighths * &high * .12, &bass * &low * .6]
```

Two lines share one voice here, `&high`: a voice is a sound, not a player, so any number of lines can play it at once.

Try `step=8t` on `&eighths`: a **triplet**, three steps to a beat against the tune's one.
Try `&bar from bar(meter="3/4") &tempo`: three beats to the bar, and a half note no longer fits twice, so the bass plays a long step and a short one.
Next, [A voice](voice.md) gives each note a shape.
More on tempo and meter in [A piece's ground](../docs/language/foundations.md), and on every rate a line can take in [Time](../docs/language/time.md#step-and-loop).
