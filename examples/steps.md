---
title: "Steps: a tune on one line"
tags: [tutorial, genre:folk]
tier: 1
description: "Frère Jacques written as steps: numbers, rests, holds and repeats, four steps a second."
trim: 0.8
---

Everything of tier 1 together: *Frère Jacques*, written as steps.
Its numbers are semitones above the voice's C ([Semitones](semitones.md)); its rhythm is notes, rests, holds and repeats ([Rests, holds and repeats](rests.md)).

```cells
&stepsNote label="A number is a step: so many semitones above the voice's note. ~ is a rest, @2 holds a step for two, !2 plays it twice." about=&tune
&outNote label="The sound card: map=sample turns what it plays into samples, at the rate the computer plays them (loop=SAMPLE_RATE). One chord in its brackets: one channel, mono." about=&out
# &tune moves at step=4: four steps a second. Its numbers are semitones above the voice's C.
&tune step=4 0 2 4 0 0 2 4 0 4 5 7@2 4 5 7@2 7 9 7 5 4 ~ 0 ~ 7 9 7 5 4 ~ 0 ~ 0!2 -5 0@2 0!2 -5 0@2
```

A line that starts with `#` is a comment, all of it.
The tune is four phrases, each played twice, as the song sings each line twice:

- `0 2 4 0 0 2 4 0`: *Frère Jacques, frère Jacques*, C D E C, twice.
- `4 5 7@2 4 5 7@2`: *dormez-vous?*, E F G, the G held for two steps, twice.
- `7 9 7 5 4 ~ 0 ~ 7 9 7 5 4 ~ 0 ~`: *sonnez les matines*, quicker notes that fall back to C, a rest after each.
- `0!2 -5 0@2 0!2 -5 0@2`: *ding, dang, dong*, C C, the G below, C held, twice.

```cells
&voice s=sine loop=C4                           # a voice: a sine, on C4
&out loop=SAMPLE_RATE map=sample [&tune * &voice * .5]
```

`loop=SAMPLE_RATE` writes out what the other pieces leave unsaid: [the sound card](../docs/language/mix.md#the-sound-card) turns once for every sample, at the rate the computer plays them (48,000 a second, usually).
One chord of the mix in its brackets is one channel, mono.

Try `step=6` for a quicker round, or `loop=G4` on the voice to sing it a fifth higher.
*Frère Jacques* is a round: the same tune, entering again two bars later over itself. [Canon](canon.md), in tier 5, plays it that way.
Next, tier 2 gives the piece a clock, a bar and a tempo in beats per minute: [A clock](clock.md).
