---
title: Alla breve and sixteenths
tags: [tutorial, rhythm]
tier: 4
description: Alla breve, 2/2 a step a quarter, counts a bar in halves, and pulse=16n gives a scan's entries a sixteenth each.
trim: 1.76
---

How fast is a piece?
It depends on what you count.
A march written in quarter notes at 120 to the minute can as well be conducted in halves at 60: the notes come just as fast, and the hand moves half as often.
Counting the halves is called **alla breve**, or cut time, and it makes quick music feel broad.

```cells
&bar meter("2/2", 2) step=60bpm      # alla breve: two beats a bar, bpm counts half notes, its steps quarters
```

`meter("2/2", 2)` is a bar of two half notes, and the `2` after it gives the meter two steps to each, quarters ([Meters](../docs/language/time.md#meters)).
A tempo counts [beats](../docs/language/foundations.md#the-tempo), and the beat here is a half note, so `60bpm` is a half a second: a bar of two seconds, the bar of 4/4 at 120.

## A clock with note values of its own

```cells
&sixteenths scan(1 1 1 1) pulse=16n step=pulse*4   # a scan whose entries are sixteenths

```

`&sixteenths` is a second meter that runs on the first.
`step=pulse*4` gives it four steps for each pulse of the bar, a pulse of 2/2 being a half note.

A scan's entries are quarters unless it says otherwise, and [`pulse=16n`](../docs/language/time.md#meters) says otherwise: each is a sixteenth, so the four together make one quarter.
But a quarter of *this* clock.
Its lap lasts a half note of `&bar`, so everything on it goes at half the speed the names suggest, and its sixteenths are as long as the bar's eighths.
A note value is always a share of the meter that is tapped, never a length in seconds.

## Two lines, two clocks

```cells
&low step=&bar:beat 0 4
&run over=scale(minor) step=&sixteenths:16n 0 2 4 2

```

`&low` taps the main bar by its beat, one long note a half.
`&run` taps the other clock, [`step=&sixteenths:16n`](../docs/language/time.md#taps), a note for each of its entries, so it plays four notes to each of the low ones.

The low line reads no table, so its `4` is four semitones, C♯, while the run is in A minor, which has a C.
They rub against each other on every second beat.
Give `&low` the run's table, `over=scale(minor)`, and its `4` is the fifth degree, E: the rub is gone.

```cells
&bell s=sine loop=A2 env=&(map=adsr 0 .3 0 .1)
&out map=sample [&low * &bell * .6, &run * &bell * .3]
```

Try `meter("4/4") step=120bpm` for the bar.
The quarters go by as fast as they did, but now they are the beats, so the low notes come twice as often, and the run with them.
Try `step=16n` for `&run`, the main bar's own sixteenths, twice as fast as the other clock's.
Try `scan(3 1 3 1)`: a clock can be uneven, and then the run goes long, short, long, short.

That is tier 4: a bar bent and leaning, drums and their fills, swing, unequal beats, steps that change from lap to lap, and the bar read as numbers.
Next, tier 5 is about development, what a piece can do with a theme once it has one: [Canon](canon.md) sings *Frère Jacques* against itself.
How a line finds its place in a bar is in [Taps](../docs/language/time.md#taps) in full.
