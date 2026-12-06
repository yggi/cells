---
title: "A compressor: evening a voice out"
tags: [tutorial, sound]
tier: 2
description: "The same plucked bass three bars running: as it is, through a compressor that takes hold at once, and through one that lets each attack through first: compressor= in Strudel's one value."
---

A **compressor** takes a voice down where it is loud and leaves it where it is quiet: above its **threshold**, in dB, each dB in lets only a share through, one in its **ratio**.
`compressor=-40:6:6:0:.2` is Strudel's one value: the threshold, then the ratio, the knee (the dB around the threshold where it eases in), the attack and the release (the seconds it takes to take hold and to let go). `compressor=-40` alone keeps the rest at their defaults, and each has a name of its own, `compressorRatio=` and the others.
The bass plays a bar as it is, a bar through a compressor that takes hold at once, its attacks cut to its tails, more even, and a bar through one that takes 10 ms, each attack through before it does, punchier.
What it takes away it gives back, Web Audio's make-up gain: the cut at full scale, to the power .6 (here 20 dB). A voice well under full scale comes out louder for it, so the bar as it is plays at 1.4 and the compressed ones at .4, to sound as loud.

```cells
&pluck from envelopes
&dryNote label="As it is: each note's attack well above its tail." about=&dry
&evenNote label="compressor=-40:6:6:0:.2: above -40 dB a sixth of each dB through, eased in over 6 dB, taking hold at once and letting go over 200 ms." about=&even
&punchNote label="compressor=-40:6:6:.01:.2: the same, taking hold over 10 ms, so each attack is through before it does." about=&punch
&bar from bar &tempo
&tempo step=free(moderato)

&first step=8n 0 0 12 0 7 0 12 5 ~!16
&second step=8n ~!8 0 0 12 0 7 0 12 5 ~!8
&third step=8n ~!16 0 0 12 0 7 0 12 5

&dry s=saw loop=C2 lpf=1600 env=&pluck
&even s=saw loop=C2 lpf=1600 env=&pluck compressor=-40:6:6:0:.2
&punch s=saw loop=C2 lpf=1600 env=&pluck compressor=-40:6:6:.01:.2
&out map=sample postgain=1.5 [&first * &dry * 1.4, &second * &even * .4, &third * &punch * .4]
```
