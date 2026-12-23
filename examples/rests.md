---
title: "Rests, holds and repeats: a rhythm on one note"
tags: [tutorial, rhythm]
tier: 1
description: "One note, played as a rhythm: some steps rest, some are held, some are played twice."
trim: 1.18
---

A rhythm is time cut into steps, each the same length, and a choice on each step: a note starts, or nothing does.
A step where nothing starts is a **rest**; a note can also be **held** over the steps after it, so it lasts longer.
Here one note, the same pitch all through, is played as a rhythm, so you hear nothing but the time.

```cells
&restsNote label="~ is a rest, @2 holds a step for two, _ holds the one before it a step longer (0 _ _ is 0@3), !2 plays it twice. step=4 moves four steps a second." about=&rhythm

&rhythm step=4 0 ~ 0 ~ 0!2 ~ 0@2 ~ ~ 0 0 ~ 0 _ _   # one note, in time
```

`step=4` moves `&rhythm` four steps a second, so each step lasts a quarter of a second.
Its steps, from the left (each mark is in the reference, under [Steps](../docs/language/reference.md#steps) and [Modifiers](../docs/language/reference.md#modifiers)):

- `0 ~ 0 ~`: a note, a rest, a note, a rest.
- `0!2 ~`: `!2` repeats a step, so this is `0 0`, two notes of a step each, then a rest.
- `0@2`: `@2` holds the note for two steps, a note twice as long.
- `~ ~ 0 0 ~`: two rests, two notes, a rest.
- `0 _ _`: each `_` holds the step before it one step longer, so this is `0@3`, a note three steps long.

Whatever follows a `#` (after a space) is a comment, for the reader: the cell ignores it.
When the braid ends it starts again, so the rhythm loops.

```cells
&voice s=tri loop=C3
&out map=sample [&rhythm * &voice * .5]
```

The voice is a triangle wave, `s=tri`, a little brighter than a sine, on C3.
In the mix, `* .5` is a [gain](../docs/language/mix.md#the-algebra-of-a-mix): a plain number multiplied into a voice scales how loud it is, here by half.

Try moving the `~`s, or writing `0!4` and `0@4`: the same four steps of time, as four notes or as one.
The same steps with pitches make a tune: [Steps](steps.md).
Next, [Semitones](semitones.md) gives the numbers pitches.
More on steps and modifiers in [Cells](../docs/language/cell.md).
