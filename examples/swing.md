---
title: "Swing: the long and the short"
tags: [tutorial, rhythm]
tier: 4
description: "A jazz swing in F: the meter leans its eighths, a slider from straight to hard, and every line that taps it swings."
trim: 0.852
---

Eighth notes are written as halves of a beat, and a swing band doesn't play them so.
The first of each pair is held and the second comes late, long, short, long, short, and that lilt is **swing**.
How late is a matter of taste and tempo, and no notation says it exactly; here it is a number.

Swing is the meter's: `swing=8n:2/3` leans one level of it, the eighths, and every line that taps the meter plays through it ([Feel on the meter](../docs/language/foundations.md#feel-on-the-meter)).
Of each pair of eighths the second starts a share of the way through their beat: 1/2 is straight, 2/3 the triplet swing, 3/4 hard.
The beats never move, nor the bar line: only the second eighth of each beat does.
The share here is a slider, 2/3 to start: in the Groove MIDI Dataset (#19, [the measurements](../docs/notes/groove-measure.md)), the jazz drummers who swing their eighths do so at .59 to .71, a median of .65, mostly a little short of the triplet.

```cells
&swingNote label="swing=8n: the eighths lean. Of each pair, the second starts this share of the way through the beat: 1/2 straight, 2/3 the triplet swing, 3/4 hard. Jazz drummers swing theirs at .59 to .71, a median of .65 (Groove, #19)." about=&swing
&bar swing=&swing from bar &tempo
&tempo step=free(160bpm, 100..240)
&swing swing=8n:free(2/3, 1/2..3/4)
```

The swing has a line of its own, `&swing`, as the tempo has, and the bar reads both.
An attribute written before `from`, here `swing=&swing`, is added to the line the library gives.
[`free(2/3, 1/2..3/4)`](../docs/language/free.md) is a slider with a range written out: where it starts, and how far it goes each way.
Move it under the last block while the band plays.

## The band

The drums are the library's, Jambot's Swing jazz bar ([`swing_jazz_drums`](../fragments/rhythms/08-swing-jazz-drums.md)): the ride's ding, ding-a ding, ding-a, the pedal hat on two and four, a kick on one, the snare on four with a little fill.
The bass is the library's walking bass (`walking_bass`), a note on every beat, over a ii–V–I in F: G minor, C seventh, two bars of F, each chord with its seventh.
Both tap the meter, so both swing; neither writes a swing of its own.

```cells
&kick, &backbeat, &fill, &ghost, &hat, &pedal, &groove from swing_jazz_drums
&key from diatonic F
&harm over=&key step=1m [1,3,5,7] [4,6,8,10] [0,2,4,6]!2
&bassline from walking_bass &harm
&rideNote label="The ride's ding-a: its a is the second eighth of beat four, tapped as a sixteenth (step=16n). A sixteenth is even within its eighth, so it falls where the swung eighth does: it leans." about=&hat
&beatNote label="The walk is on the beats, step=4n: the beats never move, however hard the swing. Nor does the pedal hat on two and four." about=(&bassline &pedal)
```

The ii–V–I is jazz's cadence, the V–I of [Chords](chords.md) with one more chord to lead into it, and a great many standards are made of little else.
`&bassline` reads [the chord in force](../docs/language/tables.md#the-chord-in-force), as an arpeggio does: root, third and fifth, then a note a semitone below the next chord's root, which is what makes the line seem to walk somewhere.

## What leans, and what doesn't

The piano comps on the swung eighths: a shell of the chord, its third and its seventh, on the and of two and on four.
The head is in quarters, a pair of eighths in a beat as `[a b]` and a triplet as `[a b c]`: the pair leans, the triplet stays in its beat, even, since a triplet divides the beat and not the eighth.

```cells
&comp over=&harm step=8n ~ ~ ~ [1,3] ~ ~ [1,3] ~
&head over=&key step=4n ~ [1 3] 5 [4 3] [2 3] 4 [6 4 3] 1 2@2 ~ [0 2] 4 [3 2 1] 0@2
&compNote label="The and of two is a second eighth: it leans late with the swing. Four is a beat: it stays." about=&comp
&headNote label="[1 3] is a pair of eighths in a beat: the second leans. [6 4 3] is a triplet in a beat: three even thirds, whatever the swing." about=&head
```

To **comp** is to accompany, chords dropped in where they push the soloist along; the **head** is a jazz tune's melody, played before and after the solos.
At 2/3 the two ways of dividing a beat meet: the late eighth falls exactly where the third note of a triplet does.
That is why this share is called the triplet swing, and why the slider's other settings make the two rub against each other.

## The sound

```cells
&bassV from upright_bass
&keys s=sine loop=C4 env=&(map=adsr .005 .3 .2 .2)
&horn s=saw loop=C4 lpf=1600 room=.3 env=&(map=adsr .02 .15 .6 .12)
&out map=sample [&groove, &bassline * &bassV * .6, &comp * &keys * .3, &head * &horn * .4]
```

Try the slider at 1/2: the notes are the same and the jazz is gone.
Try 3/4, the dotted rhythm of a march.
Then speed the tempo up to 240 and bring the share down towards .6: fast players swing less, and you can hear why.
Try `~ [1,3] ~ [1,3] ~ [1,3] ~ [1,3]` for `&comp`, a chord on the and of every beat, so every one of them is late.

Swing a level finer and it is funk's: [Funk: the sixteenths lean](funk.md) leans the sixteenths, lightly, and leaves the eighths straight.
Next, [Advanced meter](advanced-meter.md) has a bar with a group of three in it, which swing leaves alone.
Every form a swing can take is under [Meters](../docs/language/time.md#meters).
