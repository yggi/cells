---
title: "Helix: each lap a step higher"
tags: [tutorial, motifs]
tier: 6
description: "A sequence that climbs a degree a bar and comes back after four, over a bass that counts the bars, and a saw: helix= on a line, a digit and a wave."
---

A line comes round to where it began. **`helix=span`** moves each lap span higher than the one before: the same figure a degree up, then two, as a sequence climbs. Written with a restart on its clock, `step=8n%4m`, it climbs for four bars and starts again at the bottom. A negative span descends.
A held line on a helix counts: `&count hold helix=1 step=1m%4 0` is 0, 1, 2, 3 a bar at a time, then 0 again, and here it lifts a bass a semitone a bar. With no restart it counts for as long as the piece plays, as the digit **`&bar.bar`** does, the bar the piece is on, from 0.
A wave ramped on a helix of 12, `ramp helix=12` over the twelve of its grid, rises through the whole cycle and falls at once: a saw.

```cells
&seqNote label="helix=1 on a figure a bar long: each bar a degree higher, four bars, then back to the bottom (%4m)." about=&seq
&bassNote label="&count is a held 0 on a helix of 1, restarted every four bars: 0 1 2 3, added to the bass, a semitone a bar and back." about=&count
&bar from bar &tempo
&tempo step=free(moderato)
&key from diatonic &tonic
&tonic D

&seq over=&key helix=1 step=8n%4m 0 2 4 2 4 6 4 2
&count hold helix=1 step=1m%4 0
&root over=&key step=2n -7 -3

&saw loop=C3 ramp helix=12 lpf=1800 env=&(map=adsr .01 .2 .5 .2)
&bass s=tri loop=C3 env=&(map=adsr .01 .4 .6 .3)
&out map=sample postgain=.4 [&seq * &saw * .3, (&root + &count) * &bass * .4]
```
