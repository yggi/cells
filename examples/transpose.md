---
title: "Key and mode: one theme, two wheels"
tags: [tutorial, genre:classical, modal, diatonic, harmony]
tier: 3
description: One theme, read through a mode and a key.
trim: 0.844
---

Tiers 1 and 2 counted a melody in semitones, all twelve of them.
Most music uses fewer: a **scale** picks some of the twelve, seven as a rule, and a tune moves among those.
Which steps the scale takes is its **mode**, the note it starts from is its **tonic**, and the two together are the **key**.
In cells a scale is a **table**, a list of notes that a melody's numbers look themselves up in, so the tune is written once and the key can change under it.

```cells
&turnNote label="Turn either, and the theme follows." about=(&key &mode)
# The mechanism on its own: a theme read through two wheels.
# Change shift= on &key or &mode — the theme follows.
&bar from bar &tempo
&tempo step=96bpm
&swell from envelopes

```

The first lines are a note, two comments and the clock; `&swell` is an envelope of the library's, as `&pluck` was in [Filters and effects](effects.md).

## Two tables, one over the other

```cells
&key label="key: **{tonic}**" shift=2 size=1.5                # the 12, turned two: D. Turning it transposes
&mode label="{mode} on {tonic}\n{notes}" over=&key scan(2 2 1 2 2 2 1) shift=1   # turned one: it walks the modes
```

Neither cell is played: a tune reads through them.

`&key` writes no steps, and a cell without any holds the twelve semitones of the octave, `0` to `11`.
[`shift=2`](../docs/language/tables.md#turning-a-table) turns it by two, so it starts on `2`, D (the voice below is tuned to C).
Turning the twelve moves everything read through them by as many semitones: that is **transposing**.

`&mode` picks seven of them.
[`scan(2 2 1 2 2 2 1)`](../docs/language/braid.md#generators) lists the distances from each note to the next and adds them up, 0 2 4 5 7 9 11: the pattern of whole and half steps that [Semitones](semitones.md) found in the major scale.
[`over=&key`](../docs/language/tables.md#reading-through-a-table) says what those numbers count in, entries of `&key`, so the scale starts on D.
Its own `shift=1` begins the pattern one step along, 2 1 2 2 2 1 2.
The seven notes stay D major's, but home is now the second of them, E, and the pattern from there is another mode, **dorian**.

Turned from 0 to 6, `&mode` gives the seven modes of the major scale, each with its home a note further up:

| `shift=` | mode | home, over a key on D |
|---|---|---|
| 0 | major (ionian) | D |
| 1 | dorian | E |
| 2 | phrygian | F♯ |
| 3 | lydian | G |
| 4 | mixolydian | A |
| 5 | minor (aeolian) | B |
| 6 | locrian | C♯ |

`size=` draws a cell larger in the graph, and the words in braces in a label are filled in from the cell as it stands, so the label renames itself when the key turns ([Names and notes](../docs/language/display.md#names-and-notes)).

```cells
&fixed label="fixed for a piece, in one line: {mode} on {tonic}" scale(dorian, E)   # the same seven notes: a key and a mode in one, the tonic its argument
```

Most pieces keep one mode, and need one line for both: [`scale(dorian, E)`](../docs/language/tables.md#scales-by-name) is a mode by its name on a tonic by its name, the same seven notes as the two cells above.
Nothing reads `&fixed` here; it stands beside them for you to compare.

## The theme

```cells
&theme label="the theme: {notes}" show=notes over=&mode step=4n 0 2 4 7 4 2 0@2

```

A number in `&theme` is now a **degree**, a place in the scale: `0` is home, `2` the third note, `4` the fifth, and `7`, past the seventh note, home an octave up ([Degrees and tables](../docs/language/foundations.md#degrees-and-tables)).
Follow the `2` down: in `&mode`, turned by one, the third entry is 5; in `&key`, turned by two, the entry 5 is the semitone 7, a G.
The whole theme is E G B E, and back.
[`show=notes`](../docs/language/display.md#show) has the graph write those names on it.

```cells
&flute s=tri loop=C4 room=.3 env=&swell
&mix map=sample [&theme * &flute]
```

Try `shift=3` on `&key`: the same tune a semitone higher.
Try `shift=0` on `&mode`: the tune now starts on D, and its third is wider, major where it was minor.

To compare modes on one home, read `over=&fixed` in the theme, and change the name there.
This theme touches only the first, third and fifth notes, which dorian, minor and phrygian share, so give it more to walk through first: `0 1 2 4 5 4 2 1`.
Then `scale(minor, E)` lowers its sixth note, and `scale(phrygian, E)` its second as well.

Next, [Motifs and reuse](twinkle.md) builds a tune from pieces of itself.
More on keys in [The mode and the key](../docs/language/foundations.md#the-mode-and-the-key), and on every scale cells knows in [Tables](../docs/language/tables.md#scales-by-name).
