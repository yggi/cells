---
title: "Two voices: a mix"
tags: [tutorial, sound]
tier: 1
description: "One tune, played by two voices at once: a sine on top and a saw three octaves below it, quieter."
trim: 0.8
---

One melody can be played by more than one voice at once: what the sound card holds is a **mix**, and its voices sound together, each as loud as its gain ([The algebra of a mix](../docs/language/mix.md#the-algebra-of-a-mix)).
Here a tune is played high, on a sine, and three octaves lower, on a saw, quieter.

```cells
&twovoicesNote label="A chord in the brackets is a mix: the sound card plays what is in it at once. * .5 and * .25 are gains: how loud each voice is in the mix." about=&out
&tagsNote label="tags= groups cells in the graph, the first tag naming the group: both voices sit in one, the tune beside them." about=(&lead &bass &tune)

&tune tags="melody" step=3 0 4 7 4 0 4 7@2 5 9 12 9 5 9 12@2   # a tune
```

The tune moves three steps a second, up and down the notes of two chords: `0 4 7` is C E G, the C major triad, and `5 9 12` is F A C, the F major triad.
A **triad** is a note with the third and the fifth above it, and these two are the first chords most songs use.

```cells
&lead tags="voices" s=sine loop=C5
&bass tags="voices" s=saw loop=C2
```

`&lead` is a sine on C5, `&bass` a saw on C2 (every wave there is: [Voices](../docs/language/sound.md#voices)): three octaves below, so the same numbers sound at an eighth of the frequency.
A saw is rich where a sine is plain: above its note it carries every whole multiple of it (its **harmonics**), which is why it sounds buzzy, and why a bass on a sine would be hard to hear.
`tags=` groups cells in the graph: the two voices sit in one group, the tune in another.

```cells
&out map=sample [&tune * &lead * .5, &tune * &bass * .25]
```

The comma in the brackets separates the mix's members: `&tune * &lead * .5` and `&tune * &bass * .25` sound at once, the saw at half the sine's gain: its harmonics lie where the ear is keenest, so it sounds louder than its gain says.

Try another tune for the bass: give it a cell of its own, `&low step=3 0 ~ ~ ~ 5 ~ ~ ~`, and write `&low * &bass` in its place.
Try `loop=C3` for the bass, or `* .5` for both.
Next, [Steps](steps.md) puts all of tier 1 together in a whole tune.
More on mixes in [Mixes and the sound card](../docs/language/mix.md), on tags in [Display](../docs/language/display.md).
