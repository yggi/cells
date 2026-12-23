---
title: "A voice: a source and an envelope"
tags: [tutorial, sound]
tier: 2
description: "Four voices, each a source and an envelope: a pluck, a swell, a bass and a breath."
trim: 2.62
---

Two instruments playing the same note at the same loudness still sound different.
Part of it is the wave, how strong each of its harmonics is; as much is how the note's loudness moves, from its start to its end: a plucked string is loud at once and dies away, a bowed one swells.
That movement is the note's **envelope**.
A voice in cells is the two together: a source, `s=`, and an envelope, `env=`.

```cells
&sourceNote label="s= is the source: sine, tri, saw, square, pulse, or a noise (white, pink, brown); loop=C4 is its note." about=(&pluck &pad &low &air)
&envNote label="env= is its volume on every note: map=adsr, attack, decay and release in seconds, sustain a level. Written where it is used, &( … ) is a cell without a name." about=&pluck
&bar from bar &tempo
&tempo step=free(moderato)

&tune step=8n 0 4 7 12 7 4 0 ~ 2 5 9 14 9 5 2 ~
&line step=2n 7 9 5 7
&bass part=bass step=4n 0 0 7 0 2 2 9 2

```

The clock is [the last piece's](clock.md), a little faster: `moderato` is 108 to 120 beats a minute.
Over it run three lines: a tune in eighths, up and down the chord of C major and then of D minor; a slow line in half notes; and a bass in quarters.
Four voices play them.

```cells
&pluck s=tri loop=C4 env=&(map=adsr .005 .3 .1 .2)        # quick to start, quick to fade: a pluck
&pad s=saw loop=C4 env=&(map=adsr .5 .3 .6 .8)            # slow in, held, slow out: a swell
&low s=square loop=C2 env=&(map=adsr .005 .25 .5 .1)
&air s=pink env=&(map=adsr .3 .2 .5 .6)                   # a noise: no note of its own
```

[`map=adsr`](../docs/language/sound.md#envelopes-env-and-pitch) makes a cell an envelope, and its four numbers are its shape:

- **attack**, the seconds from silence to full;
- **decay**, the seconds from full down to the sustain;
- **sustain**, the level it holds at for as long as the note lasts, from 0 to 1;
- **release**, the seconds it takes to fall silent once the note has ended.

So `&pluck` is at full in 5 milliseconds and heading down to a tenth over the next .3 s, and `&pad` takes half a second to arrive and .8 s to leave, each note running into the next.
`&( … )` is a cell written where it is used, with no name ([Cells](../docs/language/cell.md)); an envelope several voices share gets a line and a name of its own.

The sources are four of the [built-in waves](../docs/language/sound.md#voices).
`tri` is soft; `saw` has every harmonic, and is bright; `square` has only the odd ones, and sounds hollow.
`pink` is **noise**: every frequency at once, the low ones stronger, so there is no note to hear, and `&air` has no `loop=`.
It sounds like breath, or the sea.

```cells
&out map=sample [&tune * &pluck * .3, &line * &pad * .06, &bass * &low * .12, &line * &air * .04]
```

`&line` is played by two voices, the pad and the breath, as [Two voices](twovoices.md) did: the noise gives the pad its air.

Try swapping two envelopes, the pad's on the pluck and the pluck's on the pad: the waves stay, and yet the instruments seem to trade places.
Try a sustain of `0` on `&low`, or `s=white` for the breath.
Next, [Filters and effects](effects.md) shapes a voice after its source.
Waves built by hand are in tier 6, [Sound: voices, waveforms, envelopes](waveforms.md); every sound parameter is in the [reference](../docs/language/reference.md#parameters).
