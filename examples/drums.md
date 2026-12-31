---
title: "Drums: a groove of voices"
tags: [tutorial, rhythm]
tier: 4
description: "A drum part written with the drums' names: a beat, a fill with ratchets and a subsequence, a Euclidean rhythm and a kit."
trim: 1.13
---

[The last piece](rhythm.md) gave each drum a line of levels.
A drummer's part is easier to read the other way round: one line, with the drums as its words.
In cells a voice can stand in a braid as a number can, so a groove is written as it would be spoken, *kick, rest, hat*.

```cells
&grooveNote label="A stepped braid of voices plays them: &bd ~ &hh is kick, rest, hat. &beat and &fill are drum motifs, spliced into &groove like any other." about=&groove
&levelNote label="&hh:0:.5 plays that hit at a gain of its own, here half: the hats between the kick and the snare lean back. &hh:0:1.5 would be louder." about=&beat
&ratchetNote label="&sd*3 plays the snare three times in one step: a ratchet. [&sd &sd] squeezes two steps into one: a subsequence." about=&fill
&euclidNote label="euclid(5, 16): five hits spread as evenly as they go over sixteen steps." about=&clave
&hitNote label="oneshot: the hat plays its envelope through, whatever its step: a hit, as on a drum machine." about=&hh
&kitNote label="A braid of voices read with over= is a kit: its numbers pick the voices, 0 the first." about=(&kit &toms)
&bar from bar &tempo
&tempo step=free(moderato)

```

The notes say what each line shows; the clock is the library's bar at a moderate pace.

## A beat and a fill

```cells
&beat &bd ~ &hh:0:.5 ~ &sd ~ &hh:0:.5 [&bd,&hh]
&fill &sd [&sd &sd] &sd &sd*3
&groove step=8n &beat!3 &bd ~ &hh ~ &fill
```

These are motifs, as the lines of [Twinkle Twinkle](twinkle.md) were, only their steps are voices ([Cells](../docs/language/cell.md)).
`&beat` is eight steps, and `&groove` plays them as eighths, so it is a bar: the kick on one, the snare on three, soft hats between them, and at the end a kick and a hat together, `[&bd,&hh]`, a chord of drums.

`&hh:0:.5` is a hat at half its level.
The last field is the hit's **gain**; the `0` before it is its number in Strudel's spelling, and always 0 for now.

`&fill` is what a drummer plays to say that something is about to change.
`[&sd &sd]` is a **subsequence**, two steps squeezed into the time of one; `&sd*3` is a **ratchet**, one step struck three times within its own length.
So the four steps of the fill are one stroke, two, one and three.

`&groove` puts them in order: the beat three times, then a bar that starts like the beat and ends in the fill.
Four bars, and you can hear the fourth coming: that is what a fill is for.

## As even as it goes

```cells
&clave step=16n euclid(5, 16)
```

`euclid(5, 16)` spreads five hits over sixteen steps [as evenly as they go](../docs/language/braid.md#generators).
Sixteen doesn't divide by five, so the gaps can't all be equal: they come out 3, 3, 3, 3 and 4.
Rhythms made like this are called **Euclidean**, after the old method for finding a common divisor, which can compute them, and a surprising number are ones people already play.
`euclid(3, 8)` is the tresillo.
`euclid(5, 8)` is the cinquillo, its Cuban cousin.
And these five, begun at another of their hits, are the clave of the bossa nova: `euclid(5, 16, 10)`, where the third number turns the rhythm so many steps to the right.

## A kit

```cells
&kit &lo &mid &hi
&toms over=&kit step=16n ~!12 0 1 2 1

```

A braid of voices that nothing plays is a table, and a table of voices is a **kit**.
`&toms` reads it with [`over=&kit`](../docs/language/tables.md#reading-through-a-table), as a melody reads a scale, so its numbers pick drums: `0` the low tom, `1` the middle, `2` the high.
It rests for twelve sixteenths and runs up and back on the last beat of each bar.
A line of numbers can be turned, reversed or drawn by chance, and with a kit under it all of that works on drums.

## The sound

```cells
&bd, &sd, &rim from gm_kit
&click, &thump, &snap from envelopes
&hh note=42 oneshot=1 s=white hpf=8000 env=&click
&lo note=41 s=sine loop=G2 pitch=0..12 * &(map=adsr 0 .05 0 0) env=&thump
&mid note=45 s=sine loop=C3 pitch=0..12 * &(map=adsr 0 .05 0 0) env=&(map=adsr 0 .2 0 .05)
&hi note=48 s=sine loop=F3 pitch=0..12 * &(map=adsr 0 .05 0 0) env=&snap
&out map=sample [&groove * .6, &clave * &rim * .15, &toms * .4]
```

The kick, the snare and the rim are the library's [General MIDI kit](../fragments/instruments/01-gm-kit.md); the hat and the toms are made here.
Each tom is the falling sine of the last piece's kick, tuned higher.

[`oneshot=1`](../docs/language/sound.md#voices) makes the hat a hit: it plays its envelope to the end however short its step, as a drum machine does.
Otherwise a note lasts as long as its step and no longer, which would cut a ringing drum short on a fast grid (this hat is so brief that you won't hear the difference).
`note=42` is the number a [MIDI](../docs/language/midi.md) drum machine knows a closed hat by, for when the piece is played on one; in the browser it changes nothing.

Try the turned rhythm, `euclid(5, 16, 10)`, on `&clave`, and then `euclid(7, 16)`, which is busier.
Try `&bd &hh:0:.3 &hh:0:.5 &hh:0:.3` in place of the first four steps of `&beat`: the hats run on, and the beat moves forward.
Try `&sd*4` at the end of the fill, or `2!2 1 0` for the last four steps of `&toms`, a run down.

Next, [Swing](swing.md): the same grid, with every second eighth late.
Whole drum parts to take, from techno to salsa, are in the library's fragments, [Funk drums](../fragments/rhythms/06-funk-drums.md) among them.
