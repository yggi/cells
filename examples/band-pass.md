---
title: "A band-pass: letting a band through"
tags: [tutorial, sound]
tier: 2
description: "A saw through a band-pass whose centre steps up and down the spectrum, against the same filter in two stages: bpf=, bpq= and ftype=."
trim: 10.3
---

A low-pass lets the lows through and a high-pass the highs ([Filters and effects](effects.md)).
A **band-pass** lets one band through, around a centre, and turns down what is on either side.
A telephone does it to a voice; a wah pedal does it to a guitar, its centre moved by a foot.
This piece is the pedal.

```cells
&bandNote label="bpf= is the band-pass's centre in Hz, bpq= how narrow the band is (its Q): the saw is heard only around the centre, which &sweep moves between 300 and 3000 Hz." about=(&wah &sweep)
&stagesNote label="ftype=24db puts two stages in series: the same sweep, a steeper skirt. &wah is one stage, 12db, the default." about=&wah24
&bar from bar &tempo
&tempo step=free(moderato)

&tune step=8n 0 0 7 0 3 0 5 7 0 0 7 0 3 5 3 ~
&line step=2n 0 7 5 3
&sweep hold loop=&bar*2 0 .15 .4 .7 1 .7 .4 .15

```

`&sweep` is the foot: eight values that rise from 0 to 1 and fall back.
`loop=&bar*2` turns it twice a beat, so once for each eighth of the tune, and `hold` makes it a value to be read, not notes to be played, as the [vibrato](effects.md#filters) was.

```cells
&wah s=saw loop=C3 bpf=300..3000 * &sweep bpq=4 env=&(map=adsr .005 .2 .5 .15)
&wah24 s=saw loop=C3 bpf=300..3000 * &sweep bpq=4 ftype=24db env=&(map=adsr .01 .3 .6 .3)
```

`bpf=` is the centre, in Hz.
`300..3000 * &sweep` is a range scaled by a cell ([Parameters as cells](../docs/language/sound.md#parameters-as-cells)): 300 where `&sweep` is 0, 3000 where it is 1, and in between in proportion.
So the band opens and closes within every note of the tune, once an eighth, and four times in each half note of `&line`.

`bpq=` is how narrow the band is, its **Q**: the centre divided by the band's width, so at 4 a band around 1000 Hz is 250 Hz wide.
1 is wide and mild; 8 is narrow, and rings.

`ftype=` is the filter's model.
`12db`, one stage, is what you get without it; `24db` runs the sound through the same filter twice, so whatever one pass turns down is turned down again, and the edges of the band are twice as steep.
(`ladder` is the third, a low-pass after the filter of the old analogue synths; [Voices](../docs/language/sound.md#voices) has all three.)
The two voices are otherwise the same saw through the same sweep: listen for the slow line sounding thinner than the tune.

```cells
&out map=sample [&tune * &wah * .3, &line * &wah24 * .3]
```

Try `bpq=1` and `bpq=12`.
Try `loop=&bar/2` on `&sweep`: one sweep over two beats, so each note of the tune catches the band somewhere else.
Try `lpf=` in place of `bpf=` on `&wah` (and take its `bpq=` away): the lows stay, and the pedal is a synth's filter instead.
Filters that glide rather than step, or open afresh on every note, are in tier 6, [Moving parameters](moving.md).
Next, [Filters that follow, and an equalizer](equalizer.md) moves a filter with the note.
