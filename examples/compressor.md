---
title: "A compressor: evening a voice out"
tags: [tutorial, sound]
tier: 2
description: "The same plucked bass three bars running: as it is, through a compressor that takes hold at once, and through one that lets each attack through first: compressor= in Strudel's one value."
trim: 0.536
---

A plucked note is loud at its start and quiet in its tail, and in a mix the start is all there is room for.
A **compressor** evens that out: it turns a voice down where it is loud and leaves it alone where it is quiet.
Loudness is counted in **decibels** (dB), 0 the loudest there is and everything else below it: 6 dB down is half the level, 20 a tenth, 40 a hundredth.

Here one bass plays the same bar three times: as it is, through a compressor that takes hold at once, and through one that takes hold a moment late.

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

```

A line for each time: `~!16` is a rest played sixteen times ([Rests, holds and repeats](rests.md)), two bars of eighths, so each line plays one bar of the three and is silent for the other two.

```cells
&dry s=saw loop=C2 lpf=1600 env=&pluck
&even s=saw loop=C2 lpf=1600 env=&pluck compressor=-40:6:6:0:.2
&punch s=saw loop=C2 lpf=1600 env=&pluck compressor=-40:6:6:.01:.2
```

The three voices are one voice but for `compressor=`, whose five numbers are, in Strudel's order:

- the **threshold**, `-40` dB: below it nothing happens;
- the **ratio**, `6`: above it, 6 dB more in is 1 dB more out;
- the **knee**, `6`: the dB around the threshold over which the ratio eases in, rather than at a corner;
- the **attack**, `0` or `.01`: the seconds it takes to take hold;
- the **release**, `.2`: the seconds it takes to let go again.

`compressor=-40` alone leaves the other four at their defaults, and each has a name of its own, `compressorRatio=`, `compressorKnee=`, `compressorAttack=` and `compressorRelease=` ([Dynamics](../docs/language/sound.md#dynamics-a-compressor)).

The attack is the one to listen for.
`&even` clamps down the moment a note starts: the notes are flatter, their tails nearer to their starts, and the bass sits still.
`&punch` waits 10 milliseconds, so the first click of each note is through before it does: the tails are as even, and every note hits.

```cells
&out map=sample [&first * &dry * 1.4, &second * &even * .4, &third * &punch * .4]
```

A compressor makes a voice quieter, so this one gives some of it back, a **make-up gain** worked out from its settings: 20 dB here.
For a voice as far below full as this bass that is more than was taken, so it comes out louder; the gains in the mix, 1.4 against .4, make up for it, and the three bars sound about as loud.
(Compare at equal loudness, always: the louder of two sounds seems the better one.)

Try a ratio of `2`, then `20`; try a threshold of `-20`, where only the loudest moments are touched.
A compressor can sit on a whole [mix](../docs/language/mix.md) too, and listen to another one, so that a kick drum pushes a pad down on every beat: [Dynamics](../docs/language/sound.md#dynamics-a-compressor) plays one.

That is tier 2: a clock, and voices with a shape.
Next, tier 3 gives the numbers a key to be read in: [Key and mode](transpose.md).
