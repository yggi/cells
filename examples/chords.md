---
title: Chords and a progression
tags: [tutorial, harmony, diatonic]
tier: 3
description: Four chords in A minor, struck on the beat, and the bass that follows them.
trim: 1.13
---

Notes sounded together make a **chord**, and chords one after another a **progression**.
Written in degrees both are simple: take every other note of the scale and you have a chord; start from another degree and you have the next.
This piece is four chords in A minor.

```cells
&chordNote label="[0,2,4] is a chord: three steps at once, in the scale the cell reads. 6# raises the seventh a semitone: the dominant E major." about=&chords
&keyNote label="The key from the library: diatonic, a mode (minor) on a tonic. &tonic A names the note it starts on; change it, and every line over &key moves with it." about=(&key &tonic)
&sumNote label="&chords + &strike: a sum of pitches. The finer one, &strike, starts the notes; the chords hold under it and move it." about=&strike
&bar from bar &tempo
&tempo step=free(andante)
&key label="{mode} on {tonic}" from diatonic(mode=minor) &tonic     # A minor: the library's key, on the tonic
&tonic A

```

The key comes from the library, as the bar does: [`diatonic`](../fragments/modes/01-diatonic.md) is the family of the seven modes, `mode=minor` chooses one, and what follows it is the tonic ([The tonic](../docs/language/foundations.md#the-tonic)).
It gives the table that `scale(minor, A)` would.
`&tonic` has a line of its own so that it can be changed there, or left to a performer.

## Four chords

```cells
&chords over=&key step=1m [0,2,4] [3,5,7] [4,6#,8] [0,2,4]         # i – iv – V – i
```

Numbers in brackets with commas between them are one step that sounds them all.
`[0,2,4]` is the first, third and fifth notes of the scale, A C E: a **triad**, the common chord of three.
`[3,5,7]` is the same shape on the fourth degree, D F A, and `[4,6#,8]` on the fifth, E G♯ B.

Musicians number chords by the degree they stand on, in Roman numerals, small for a minor chord and capital for a major one.
This is i, iv, V, i.
What makes a triad minor or major is the distance from its first note to its second: three semitones from A to C, minor; four from E to G♯, major.

That G♯ isn't in A minor, which has a G.
The [`#`](../docs/language/cell.md) after a degree raises it a semitone, as the old rule for a minor key asks: G♯ is a semitone below A and pulls towards it, so the chord on the fifth degree, the **dominant**, wants to go home, and the last chord lets it.
A move from V to i is a **cadence**, music's full stop.

## Struck on the beat

```cells
&strike step=4n 0 0 12 0                                           # on the beat, an octave up on three
```

`&chords` changes once a bar; `&strike` is a rhythm, four beats, with a `12` on the third.
The mix below adds the two, [`&chords + &strike`](../docs/language/mix.md#the-algebra-of-a-mix): in a sum pitches add up, a chord's notes each moved by the same amount.
The quicker of the two starts the notes, so each chord is struck four times, the third time an octave higher.
`&strike` reads through no table, so its 12 is in semitones, an octave.

```cells
&roots over=&key step=1m 0 3 4 0

```

The bass plays the **root** of each chord, the degree it stands on: 0, 3, 4, 0.
It reads the same key, so it moves when the tonic does.

```cells
&keys s=tri loop=C3 env=&(map=adsr .01 .5 .3 .3)
&bass s=sine loop=C3 env=&(map=adsr .01 .6 .6 .2)
&out map=sample [(&chords + &strike) * &keys * .15, (&roots - 24) * &bass * .5]
```

`&roots - 24` is a sum too: two octaves down.
The parentheses make the sum first, before the voice plays it.

Try `[4,6,8]` in place of `[4,6#,8]`, the scale's own G: E minor now, and the way home is softer.
Try four notes to a chord, `[0,2,4,6] [3,5,7,9] [4,6#,8,10] [0,2,4,6]`: **sevenths**, as in jazz.
Try `&tonic D`: every chord and the bass move together.

The hands of a pianist wouldn't jump from chord to chord as these do.
A chord may be played with any of its notes at the bottom, an **inversion**, and `[0,2,4] [0,3,5] [-1#,1,4] [0,2,4]` is the same four chords with no note moving more than three semitones.
(On a line of chords that starts its own notes, without a `&strike` over it, the word `lead` finds that voicing for you: [Voicings and a scale lock](../docs/language/tables.md#voicings-and-a-scale-lock).)

Next, [An arpeggio over the chords](figures.md) plays them a note at a time.
More progressions to take from the library are in its fragments, from [a cadence](../fragments/harmony/18-authentic-cadence.md) to [a twelve-bar blues](../fragments/harmony/10-twelve-bar.md).
