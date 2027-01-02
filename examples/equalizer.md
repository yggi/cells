---
title: Filters that follow, and an equalizer
tags: [tutorial, sound]
tier: 2
description: A tune over three octaves with the same brightness on every key, a noise that plays it in tune, and a bell of two sines multiplied, each balanced by an equalizer.
trim: 1.46
---

[Filters and effects](effects.md) closes a low-pass at a number of Hz, and so does every filter so far.
A tune moves, and that number doesn't: played high, a voice comes near its cutoff and goes dull; played low, it is all edge.
A filter can go with the note instead.

```cells
&keyNote label="lpkey=1: the cutoff moves with the note, an octave for an octave, so the reed is as bright at the bottom of its tune as at the top. hpkey= and bpkey= are the same for a high-pass and a band-pass." about=(&reed &thin &breath)
&ringNote label="Two voices multiplied are ring modulation: the sums and differences of their frequencies, and neither of them." about=&bell
&eqNote label="low=, mid= and high= are an equalizer: decibels up or down, 0 as if it weren't there." about=&bell
&bar from bar &tempo
&tempo step=free(moderato)

&tune step=8n -12 0 7 12 24 19 12 7 -14 -2 5 10 22 17 10 5
&line step=2n 7 12 10 5
&chimes step=4n ~ 12 ~ 7 ~ 10 19 ~

```

`&tune` climbs three octaves and comes back, twice.

```cells
&reed s=saw loop=C3 lpf=900 lpkey=1 env=&(map=adsr .005 .2 .5 .12)
&thin s=square loop=C4 hpf=800 hpkey=.5 env=&(map=adsr .2 .3 .6 .4)
&breath s=pink bpf=262 bpq=25 bpkey=1 env=&(map=adsr .05 .2 .8 .2)
```

[`lpkey=`](../docs/language/sound.md#voices) says how far the low-pass follows the note: 1 is all the way, an octave for an octave, and 0 is not at all, as without it.
The 900 Hz of `&reed` is its cutoff at its own note, `loop=C3`; an octave up it is 1800.
`hpkey=` does it for the high-pass, here half the way, and `bpkey=` for the band-pass.
`&breath` is a noise, with no note of its own, through a band so narrow that it nearly has one.
The band follows the line, so the noise plays it.

```cells
&ping s=sine loop=C4
&pong s=sine loop=366
&bell env=&(map=adsr .002 .9 0 .6) low=-9 lowf=250 mid=5 midf=1400 midq=1.5 high=-6 highf=5000 [&ping * &pong, &ping * .15]
```

Two voices multiplied, `&ping * &pong`, are **ring modulation** ([Mixes](../docs/language/mix.md)).
262 Hz and 366 Hz give 628 and 104 Hz: two tones of no one scale, which is what a bell is made of.
A little of `&ping` alone tells the ear which note was struck.

`&bell` is a mix, and its numbers are an **equalizer**: three bands, each in decibels.
`low=` turns down what is below `lowf=`, here the rumble of the differences; `high=` what is above `highf=`.
`mid=` lifts what lies around `midf=`, and `midq=` is how narrow that is, as a band-pass's `bpq=`.

```cells
&out map=sample [&tune * &reed * .3, &line * &thin * .18, &line * &breath * 1.8, &chimes * &bell * .35]
```

Try `lpkey=0` on `&reed`: the high notes go dull, and the low ones rasp.
Try another number for `loop=366`: 392 is a fifth above `&ping`, and the bell turns into a chord.
Next, [A compressor](compressor.md) evens out how loud a voice is.
