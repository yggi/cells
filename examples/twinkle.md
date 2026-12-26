---
title: "Motifs and reuse: Twinkle Twinkle"
tags: [tutorial, genre:classical, genre:folk, diatonic, motifs]
tier: 3
description: Twinkle Twinkle from three motifs, one of them read a step up the scale, in solfège.
trim: 0.568
---

A tune is seldom new from end to end.
It is made of short figures, **motifs**, that come back, as they were or a little changed, and an ear that has heard one before follows it the second time.
*Twinkle Twinkle Little Star* has six lines and only three motifs, one of them another moved up a step.

```cells
# Three motifs make the whole tune. The middle line is &down again,
# a step up the scale: &down^1.
&bar from bar &tempo
&tempo step=96bpm
&swell from envelopes
&key label="{mode} on {tonic}" scale(major)                 # C major

```

The key is one line, C major: [`scale(major)`](../docs/language/tables.md#scales-by-name) with no tonic named is on C.
What reads through it counts in degrees, as [the theme of the last piece](transpose.md) did.

## Three motifs

```cells
&up label="*twinkle twinkle, little star*" 0 0 4 4 5 5 4@2                    # twin-kle twin-kle lit-tle star
&down label="*how I wonder what you are*" 3 3 2 2 1 1 0@2                  # how I won-der what you are
&mid label="*up above the world so high*" &down^1                # up a-bove the world so high
```

`&up` and `&down` are braids with no rate and no table of their own: material, which plays nothing until a line uses it.
`&up` goes home, home, fifth, fifth, sixth, sixth, fifth; `&down` walks from the fourth degree back home.

`&mid` is `&down` again.
[`^1`](../docs/language/braid.md#operations-degrees-and-inversion) moves a cell one degree up the table it is read through, so `3 3 2 2 1 1 0` becomes `4 4 3 3 2 2 1`.
Moved so, it stays in the key: `&down` is F F E E D D C and `&mid` G G F F E E D, where the step from F to E is a semitone and the one from G to F is two.
Seven semitone numbers with 2 added to each would have kept the distances and left the key, with an F♯ in it.
A motif repeated a step higher or lower like this is a **sequence**, one of the oldest ways there is to go on with a tune.

```cells
&tune over=&key step=4n show=do &up &down &mid!2 &up &down         # show=do: in solfège, motifs and all

```

A cell named among a line's steps is **spliced** in: it plays its steps there, at the line's rate and through the line's table ([Cells](../docs/language/cell.md)).
So `&tune` is the whole song, and its form can be read off it: `&up &down`, a middle of `&mid` twice, and `&up &down` again, twelve bars.
Change a note of `&up` and it changes in both places.

`show=do` has the graph write the notes in **solfège**, the singer's names: do do sol sol la la sol.

## The bass

```cells
&bu 0 0 3 0
&bd 3 0 4 0
&roots over=&key step=2n &bu &bd &bu^1!2 &bu &bd       # the bass moves the same way

```

The bass is built the same way, a note every half bar: two motifs, and `&bu^1!2`, the first of them a degree up and played twice.
It makes the same move as the tune in the same bars, so the middle of the song leans away from home in both.

```cells
&lead s=tri loop=C5 env=&swell
&bass s=sine loop=C3 env=&(map=adsr .005 .5 .5 .1)
&mix map=sample [&tune * &lead, &roots * &bass * 0.8]
```

Try `scale(minor)` on `&key`: the third and the sixth drop a semitone, in the tune and the bass alike, and the motifs are as they were.
Try `scale(major, G)`, another home.
Try `&down^-1` for `&mid`, a step down instead of up, or `&down` with no `^` at all, to hear what the step was doing.

Next, [Chords and a progression](chords.md) plays several degrees at once.
The other ways to change a motif, backwards, upside down and in pieces, are in tier 5, [Mirrors](mirrors.md); a library of them to start from is in the fragments, [Hook](../fragments/motifs/01-hook.md) the first.
