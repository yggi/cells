---
title: "Meter and rhythm: the tresillo"
tags: [tutorial, genre:world, rhythm]
tier: 4
description: The tresillo over a meter of its own, with hats, triplets and chords on the beat.
trim: 1.04
---

Tier 2 took its bar from the library, four even beats ([A clock](clock.md)).
Music needn't keep them so: a beat can be lingered on and the next one hurried, as a Viennese orchestra does in every bar of a waltz.
This piece writes its own bar, with the leaning in it, and lays two rhythms over it that count in threes.

```cells
&thump, &click from envelopes
# A meter is a scan: the intervals between its beats, adding up to the bar.
# scan(27 23 26 24): beats at 0 27 50 76 % — the first long, the third leaning.
&bar scan(27 23 26 24) step=100bpm             # 4/4, bent
```

## A bar that isn't even

`scan(…)` listed the distances between the notes of a scale in [Key and mode](transpose.md), and here it lists the distances between the beats of a bar: the [generator](../docs/language/braid.md#generators) is the same, only what it measures has changed.
Its four numbers add up to 100, so read them as hundredths of the bar: the first beat takes 27 of them, the second 23, the third 26 and the last 24.
A cell whose braid is a list of lengths like this is a [meter](../docs/language/time.md#meters), and it can be tapped as the library's bar was, `step=8n` or `step=2n`.
Whatever taps it bends with it.
`step=100bpm` counts the four entries, so a bar lasts 2.4 seconds, as an even one would; only the beats inside it have moved, by a few hundredths of a second.

## The tresillo

```cells
&tresillo label="tresillo: **x..x..x.**" scan(3 3 2) step=2t                # x..x..x. — three strokes a bar: its lap (8) is the bar

```

Eight steps in groups of three, three and two: `x..x..x.`, three strokes to the bar.
This is the **tresillo**, one of the most travelled rhythms there is, heard in the habanera, in New Orleans, and in much of the pop of today.
Its strokes start out as though they were counting in threes, and the short last group brings them home in time for the next bar.

It is a second meter beside `&bar`.
`2t` is a half-note triplet, three to a bar, and the scan has three entries, so it comes round once a bar.
Its strokes fall at exactly 3/8 and 6/8 of the bar, whatever `&bar` does with its beats: the last one comes just ahead of the bent fourth beat, which waits until 76 hundredths.

## A rhythm of levels

```cells
# volumes (map=amp) as gates: their steps start the notes, their values set the level
&kick map=amp step=&tresillo:pulse 1
&hats map=amp step=8n 1 .3 .6 .3                    # eighths, accented on the beat
```

A drum has no melody to play, so these lines hold no pitches.
[`map=amp`](../docs/language/sound.md#volume-streams) says that a cell's numbers are levels, 1 full and 0 silent; in the mix below, each step starts a note and its number is how loud it is.

`&kick` strikes once for each entry of the tresillo: [`step=&tresillo:pulse`](../docs/language/time.md#taps) names the meter it taps, where a plain `step=8n` taps the piece's own.
`&hats` are eighths at `1 .3 .6 .3`.
The loud ones are the beats and the soft ones fall between, and without those **accents** eight equal ticks would say nothing about where the bar begins.

```cells
&shake label="triplets: three against two" map=amp step=4t .5 .2 .2                     # triplets: three per two beats
```

`4t` is a quarter-note triplet: three steps in the time of two beats.
Three against two is the simplest **polyrhythm**, two counts at once, each steady, that meet only where both begin.
Follow the shaker alone for a bar, then the hats, then try to hear both.

```cells
&chord label="chords: {notes}" over=scale(minor) step=2n [0,2,4] [-2,0,2]

```

Two chords a bar hold it together, C minor and A♭ major, read through a scale as in [Chords](chords.md).
A degree below 0 counts down from home, so `-2` is the A♭ under the C.

## The sound

```cells
# each voice with its envelope (env=, map=adsr: attack decay sustain release)
&bd s=sine loop=A1 pitch=0..24 * &(map=adsr 0 .05 0 0) env=&thump
&hh s=white hpf=7000 env=&click
&sh s=white hpf=4000 env=&click
&keys s=saw loop=C4 lpf=900 env=&(map=adsr .02 .4 .3 .3)
&mix map=sample [&kick * &bd, &hats * &hh * 0.4, &shake * &sh * 0.3, &chord * &keys * 0.5]
```

A kick drum is a tone that falls: `&bd` is a sine on a low A, and [`pitch=0..24 * &(…)`](../docs/language/sound.md#envelopes-env-and-pitch) starts each note two octaves higher and drops it to its place in a twentieth of a second.
The hats and the shaker are noise with the lows filtered out, shaped by the library's shortest envelope, `&click`.

Try `scan(1 1 1 1)` for the bar: the same rhythms, with even beats under them.
Try `scan(30 20 30 20)`, which is no longer a lean but a limp.
Try `.3 1 .3 1` for the hats, the accents between the beats.
Then try another rhythm for the kick, `&tresillo scan(3 3 4 2 4) loop=1m`: five strokes over sixteen, the **son clave** ([`loop=1m`](../docs/language/time.md#step-and-loop) fits the whole braid into a bar, however many entries it has).

Next, [Drums](drums.md) writes a groove with the drums themselves as its steps.
What a meter is, beside a key: [The meter](../docs/language/foundations.md#the-meter).
