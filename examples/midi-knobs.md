---
title: "MIDI knobs: a patch and a filter on a synth"
tags: [tutorial, genre:electronic, MIDI]
tier: 9
description: "The voice tells the synth what to be: the patch to recall before the first note, and how its knobs stand, a filter that opens and closes over two bars, its resonance set once."
---

```cells
&patchNote label="program= and bank= recall the synth's patch on the voice's channel, once, before its first note: bank 1, program 12 (a synth that counts from 1 shows 13)." about=&lead
&knobNote label="cc74= is the synth's controller 74, often its cutoff: a share from 0 to 1, sent as 0 to 127. Moved by &open, it is sent each sixteenth it moves; cc71=.4, the resonance on many synths, goes once, as 51." about=&open
&bar from bar &tempo
&tempo step=110bpm

&tune over=scale(minor, A) step=8n 0 2 4 7 4 2 0 ~
&open ramp loop=cycle(&bar)/2 .2 .9

&lead s=saw loop=A2 program=12 bank=1 cc74=&open cc71=.4 env=&(map=adsr .01 .2 .6 .2)

&out map=sample postgain=.4 [&tune * &lead * .5]
&synth map=midi [&tune * &lead]
```

The synth on channel 1 makes the sound: the piece says which patch, and moves its knob. Here the saw stands in for it.
