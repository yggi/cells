---
title: "Filters and effects: shaping a voice"
tags: [tutorial, sound]
tier: 2
description: "What shapes a voice after its source: filters, a reverb and an echo, grit, and a vibrato."
trim: 0.665
---

A source is raw material.
A **filter** takes part of its spectrum away; a **reverb** and an **echo** put it in a place; **distortion** adds what wasn't there.
The notes here are [the last piece's](voice.md), so what you hear change is the sound alone.

```cells
&pluck from envelopes
&filterNote label="lpf= lets the lows through (a cutoff in Hz) and lpq= rings at the cutoff; hpf= and hpq= the same from above." about=(&warm &thin)
&effectsNote label="room= sends to a reverb, delay= to an echo: delaytime= apart, delayfeedback= how long it repeats. distort= and crush= add grit." about=(&glass &grit)
&vibratoNote label="pitch= is a voice's own pitch on every note: here a vibrato, a cell that turns three times a beat, in semitones." about=&warm
&bar from bar &tempo
&tempo step=free(moderato)

&tune step=8n 0 4 7 12 7 4 0 ~ 2 5 9 14 9 5 2 ~
&line step=2n 7 9 5 7
&bass part=bass step=4n 0 0 7 0 2 2 9 2
&sparkle step=1m 12 14

```

`&pluck` is an envelope of the library's, one of the shapes in the fragment [`envelopes`](../fragments/expression/02-envelopes.md).
`&sparkle` is new, a high note a bar: `1m` is one step a **measure**, another word for a bar.

## Filters

```cells
&warm s=saw loop=C4 lpf=1400 lpq=6 env=&(map=adsr .08 .2 .7 .4) pitch=&(hold loop=&bar*3 0 .15 0 -.15)
&thin s=saw loop=C4 hpf=2500 hpq=3 env=&(map=adsr .005 .2 .2 .2)
```

Both voices are the same saw on the same C.
`lpf=1400` is a **low-pass**: it lets through what is below its cutoff, 1400 Hz, and turns down what is above, more the higher it lies, so the buzz goes and the note stays.
`hpf=2500` is a **high-pass**, the other way round: the lows go, the note's own frequency with them, and what is left is thin and bright.
You still hear which note it is, since the harmonics that remain are spaced as that note's are, and the ear fills in the rest.
`lpq=` and `hpq=` are the **resonance**: how much the filter rings right at its cutoff.
The cutoffs are in Hz; every filter parameter is in the table under [Voices](../docs/language/sound.md#voices).

`&warm` also has a **vibrato**, the small wavering of a singer's held note.
`pitch=` adds a cell to every note the voice plays, in semitones: this one goes up .15, back, down .15 and back.
`loop=&bar*3` turns it three times for each step of the bar, a beat, and [`hold`](../docs/language/time.md#step-and-loop) says its values only bend the note: without it each would start a note of its own.

## Space and grit

```cells
&glass s=sine loop=C5 room=.6 delay=.4 delaytime=.33 delayfeedback=.5 env=&(map=adsr .01 .8 0 .8)
&grit s=square loop=C2 lpf=900 distort=.3 crush=8 env=&pluck
```

`room=` and `delay=` are **sends**: how much of the voice goes to the reverb and to the echo, from 0 to 1, beside the voice itself.
The reverb is the sound of a room, so many reflections that they blur into a tail.
The echo repeats what it is sent `delaytime=` seconds later, and `delayfeedback=.5` sends each repeat round again at half its level, until it has died away.
`distort=` bends the wave out of shape, which gives it harmonics it didn't have; `crush=8` rounds it to 8 bits, the grain of an old sampler.

```cells
&out map=sample [&tune * &thin * .2, &line * &warm * .15, &sparkle * &glass * .2, &bass * &grit * .3]
```

Try `lpf=400` and `lpf=5000` on `&warm`, then `lpq=15`.
Try `delaytime=8n.` on `&glass`, a dotted eighth, so the echo keeps time with the tempo.
A cutoff written as a slider, `lpf=free(1400, 200..5000)`, is one you can move while it plays ([`free()`](../docs/language/free.md)).
Next, [A band-pass](band-pass.md), the third filter, with a cutoff that moves.
