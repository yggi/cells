---
title: An arpeggio over the chords
tags: [tutorial, harmony, diatonic]
tier: 3
description: Four chords in A minor, each played one note at a time, up two octaves, and a second line that rests where the chords do.
---

```cells
&upNote label="up(2): two octaves of the chord in force, low to high, a note each sixteenth. A new chord starts it again from its lowest note, whatever size the chord is: the seventh's figure is longer than the triads'." about=&arp
&gapsNote label="gaps: where the chords rest, this line rests too. Without it, the chord before a rest stays in force and the line plays on over it." about=&pulse
&bar from bar &tempo
&tempo step=free(andante)
&key label="{mode} on {tonic}" from diatonic(mode=minor) &tonic     # A minor: the library's key, on the tonic
&tonic A

&chords over=&key step=2n [0,2,4] ~ [3,5,7] ~ [4,6#,8,10] [4,6#,8,10] [0,2,4] ~   # i – iv – V7 – i, each struck for half a bar
&arp over=&chords step=16n up(2)                                   # up two octaves, played on through the rests
&pulse over=&chords gaps step=8n updown(1)                         # there and back, silent where the chords rest

&keys s=tri loop=C4 env=&(map=adsr .005 .2 .3 .2)
&low s=sine loop=C3 env=&(map=adsr .01 .3 .5 .2)
&out map=sample postgain=2.99 [&arp * &keys * .12, &pulse * &low * .3]
```
