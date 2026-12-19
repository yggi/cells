---
title: "Digits: where in the bar"
tags: [tutorial, rhythm]
tier: 4
description: "A 7/8 counted out loud: &bar.beat, &bar.pulse and a line's .step say where the piece is, each a cell, each a semitone higher as it counts."
---

A place in a piece is a number with several digits, as a clock's time is: which bar, which beat, which pulse. **`&bar.beat`** is the beat of the bar the piece is on, counted from 0, and **`&bar.pulse`** the pulse of that beat, the next digit down: in `meter("3+2+2")` the beats count `0 1 2`, the pulses `0 1 2 0 1 0 1`. A line's own **`.step`** is which of its entries is playing: `&walk.step` counts the four bars of its phrase, `0 1 2 3`.
Each is a cell that holds its value: it starts no note, and it moves the notes that start. Added to a pitch, a digit lifts it a semitone for each count, so here you hear where you are. The bell sounds the beats, the tick the pulses, and the phrase's bar lifts both. Change the meter and the digits follow it, with no line rewritten.

```cells
&countNote label="&bar.beat is the beat of the bar, from 0; &bar.pulse the pulse of that beat. Each lifts its tone a semitone a count: listen for 0 1 2 and 0 1 2 0 1 0 1." about=&bar
&walkNote label="&walk.step is which of &walk's entries is playing: here the bar of the four-bar phrase, 0 1 2 3, lifting the bell and the tick with it." about=&walk
&click from envelopes
&bar meter("3+2+2") step=&tempo
&tempo step=free(140bpm, 90..200)
&walk over=scale(minor) step=1m 0 3 4 -1

&beats step=beat 0
&pulses step=8n 0
&bell s=sine loop=C5 env=&(map=adsr 0 .25 0 .1)
&tick s=sine loop=C6 env=&click
&bass s=saw loop=C2 lpf=400 env=&(map=adsr .01 .4 .5 .2)
&out map=sample postgain=.8 [(&beats + &bar.beat + &walk.step) * &bell * .4, (&pulses + &bar.pulse + &walk.step) * &tick * .15, &walk * &bass * .3]
```
