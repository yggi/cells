---
title: Ramps
tags: [tutorial, genre:ambient, sound]
tier: 6
description: One pad, moved four ways by ramps - a swell, a filter sweep, a vibrato and a slow random drift that comes round its lap.
trim: 8.53
---

```cells
&rampNote label="ramp: values glide from each to the next instead of holding. As a factor it is a level, in a sum a pitch." about=&swell
&roundNote label="A ramp comes round: its last step ramps to the next lap's first too, so a line glides round instead of jumping. A one-step chance cell drifts, never jumps. (edge would hold its last value instead.)" about=&drift
&bar from bar &tempo
&tempo step=66bpm
&key from diatonic(mode=dorian) &tonic
&tonic D

&chords over=&key step=1m/2 [0,2,4] [3,5,7] [-2,0,2] [1,3,5]

&swell ramp step=1m/2 .3 1 .7 .5
&sweep ramp step=1m/4 0 1
&vibrato ramp loop=5 0 .12 0 -.12 0
&drift ramp step=1m/8 seed=4 [.4|.6|.8|1]

&pad s=saw loop=C3 lpf=200..2400 * &sweep lpq=6 pitch=&vibrato env=&(map=adsr 1.5 .5 .8 2)
&out [&chords * &pad * &swell * &drift * .25]
```
