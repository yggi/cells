---
title: An arpeggio over the chords
tags: [tutorial, harmony, diatonic]
tier: 3
description: Four chords in A minor, each played one note at a time, up two octaves, and a second line that rests where the chords do.
trim: 2.18
---

A chord needn't be struck.
Played one note at a time it is an **arpeggio**, from the Italian for *harp*, and a steady one makes harmony and rhythm out of a single line.
Here two lines play the chords of [the last piece](chords.md) that way, and neither writes down a note of them.

```cells
&upNote label="up(2): two octaves of the chord in force, low to high, a note each sixteenth. A new chord starts it again from its lowest note, whatever size the chord is: the seventh's figure is longer than the triads'." about=&arp
&gapsNote label="gaps: where the chords rest, this line rests too. Without it, the chord before a rest stays in force and the line plays on over it." about=&pulse
&bar from bar &tempo
&tempo step=free(andante)
&key label="{mode} on {tonic}" from diatonic(mode=minor) &tonic     # A minor: the library's key, on the tonic
&tonic A

```

The clock and the key are the last piece's, A minor on a tonic of its own.

```cells
&chords over=&key step=2n [0,2,4] ~ [3,5,7] ~ [4,6#,8,10] [4,6#,8,10] [0,2,4] ~   # i – iv – V7 – i, each struck for half a bar
```

Each chord is struck for half a bar and followed by a rest of half a bar, but for the dominant, which is struck twice.
It has a fourth note this time, `10`, D: E G♯ B D, the **dominant seventh**, which pulls home harder still.

Nothing plays `&chords`.
It is a table, as a key is, with one difference: every step of it is a chord, so a line that reads through it reads [the chord in force](../docs/language/tables.md#the-chord-in-force), whichever is sounding at that moment.
Over A C E, `0 1 2` are A, C and E, and `3` is A an octave up; once the next chord comes, the same numbers are D F A and D.

## Up, two octaves

```cells
&arp over=&chords step=16n up(2)                                   # up two octaves, played on through the rests
```

`up(2)` is a **figure**: it writes the numbers for you, the notes of the chord from low to high, over two octaves ([Figures over a chord](../docs/language/tables.md#figures-over-a-chord)).
A triad has six notes in two octaves, so in the sixteen sixteenths of a bar the line climbs twice, sets out a third time and is cut short by the next chord, which starts it again from its lowest note.
The seventh has eight, exactly the half bar it is struck for.
A run of six over beats of four: each beat lands on a different note of the run from the beat before, and that is where the ripple comes from.

A chord stays in force through the rest after it, so `&arp` never stops.

## There and back, with gaps

```cells
&pulse over=&chords gaps step=8n figure(updown, 1)                 # there and back, silent where the chords rest

```

`figure(updown, 1)` is a figure with its name as an argument: up one octave and down again, the end notes played once.
Over a triad that is four notes, A C E C, half a bar of eighths.
(The seventh would take six, there and back; the chord is struck again after four, so you hear only the climb.)

`gaps` has the line rest where the chords do.
So `&pulse` says when the chords are struck, and `&arp` what they are.

```cells
&keys s=tri loop=C4 env=&(map=adsr .005 .2 .3 .2)
&low s=sine loop=C3 env=&(map=adsr .01 .3 .5 .2)
&out map=sample [&arp * &keys * .12, &pulse * &low * .3]
```

Try `down(2)`, `updown(2)`, or `pick(2)`, which draws a note of the chord by chance at each step (the same ones each time you play the piece).
Take `gaps` away from `&pulse`, or give it to `&arp`.
Try a figure of your own, `0 2 1 2`: the Alberti bass, a pattern nearly as old as the piano, and it fits every chord here as it stands.
Then change a chord in `&chords`, and both lines follow.

That is tier 3: a key, motifs, chords, and lines that follow them.
Next, tier 4 is about time, the bar and the groove: [Meter and rhythm](rhythm.md).
How cells reads a harmony is on [Tables](../docs/language/tables.md#the-chord-in-force) in full.
