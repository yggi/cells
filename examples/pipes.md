---
title: "Pipes: one line through small processors"
tags: [tutorial, sound, harmony, rhythm]
tier: 8
description: One note a bar, played by three voices. Each sends it through its own chain of small processors, and it comes out as a pad, an arpeggio with an echo and a bass line.
trim: 1.1
---

A **processor** hears what a voice plays and gives out something else.
Each of the ones here does one small thing, and `through` puts them one after another, so what one gives out the next one hears.

This is all the piece writes: a key, and one note a bar in it.

```cells
&bar from bar &tempo
&tempo step=96bpm
&key from diatonic(mode=dorian) &tonic
&tonic D
&line over=&key step=1m label="one note a bar" 0 3 6 4
```

Three voices play that same line.

```cells
&out map=sample [&line * &pad * .22, &line * &arp * .2, &line * &bass * .5]
```

**The pad** makes a chord of each note, and moves from one chord to the next by the shortest way.

```cells
&pad s=tri loop=C4 lpf=1600 env=&(map=adsr .2 .3 .8 .5) through harmonizer(key=&key, shape=[0,2,4,6]) through voice_leading through voicing(turn=-1, open=1)
```

- `harmonizer` builds a chord of the key on the note it hears, `shape=` its degrees counted from that note: here a seventh chord.
- `voice_leading` puts each tone of a new chord in the octave nearest to where the last chord was.
- `voicing` turns the chord over, `turn=-1` its top tone an octave down, and `open=1` spreads it out.

**The arpeggio** starts with the same chord, plays its tones one at a time, and goes on into two processors of sound.

```cells
&sweep ramp loop=cycle(&line) .25 .7
&arp s=saw loop=C4 env=&(map=adsr .002 .15 .2 .08) through harmonizer(key=&key) through arpeggiator(clock=step=16n, order=2, octaves=2) through lowpass(cutoff=&sweep) through tape_echo(time=step=8n., wet=.4)
```

- `arpeggiator` plays what is held a note at a time, a sixteenth each: `order=2` is up and down again, over two octaves.
- `lowpass` is a filter, moved by `&sweep`.
- `tape_echo` records what comes out of the filter and plays it back later, softer.

**The bass** is one processor, itself made of smaller ones.

```cells
&bass s=square loop=C2 lpf=500 env=&(map=adsr .004 .12 .4 .06) through euclid_sequencer(pulses=7, rotation=0, gate=.8)
```

`euclid_sequencer` spreads seven hits as evenly as they go over sixteen steps.
It takes its note from `chord_root`, the turn of its pattern from `lap_walk` and its accents from `first_accent`: three processors of a line or two each, which a piece can take on their own.

The order of a chain is heard.
Try `through arpeggiator through harmonizer` on `&arp`: now each note of the arpeggio gets a chord of its own.
Then take `voice_leading` off the pad and hear the chords jump, or put `through transposer(shift=12)` at the end of any of the three.
What each processor here is made of, and how to write one, is on the page [Processors](../docs/language/processors.md).
