---
title: "Strudel's spelling: laps, slow and euclid"
tags: [tutorial, rhythm]
tier: 4
description: "A tune and a beat in Strudel's own spelling: an alternation, a slowed group, a euclid on a step and a note's length as a share."
trim: 1.68
---

[Strudel](https://strudel.cc) is a language for playing music by typing it live, in the browser, and it has a very short way of writing rhythms, its **mini-notation**.
Cells' steps are that notation: a spelling the two share keeps Strudel's meaning, so a pattern written there can be pasted here ([For Strudel users](../docs/language/overview.md#for-strudel-users)).
Rests, holds, repeats and subsequences you know already.
This piece has the ones that change from one time round to the next.

```cells
&altNote label="<0 2 4> plays one step each lap of the cell, in turn: the first lap 0, the next 2, then 4. <5 [7 9]> alternates a step with a group." about=&tune
&slowNote label="[0 2]/2 spreads its group over two laps: 0 on the first, 2 on the second." about=&tune
&legatoNote label="legato=.5: every note sounds half its written length, a staccato; 1 would be as written." about=&tune
&euclidNote label="&bd(3,8) is three kicks spread over the eight parts of its step; &hh(5,8,2) five hats, turned two to the right." about=&beat
&bar from bar &tempo
&tempo step=free(moderato)

```

## A tune that comes round different

```cells
&tune legato=.5 step=4n 0 <2 4 7> [0 2]/2 <5 [7 9]>
```

Four steps, a quarter each, so a **lap** of the tune is a bar.
(What cells calls a lap of a line, Strudel calls a cycle.)

- [`<2 4 7>`](../docs/language/cell.md) is an **alternation**: one of its steps each lap, in turn. The angle brackets take the time of one step, whatever is inside.
- `[0 2]/2` is **slow**: the group stretched over two laps, so `0` on one and `2` on the next.
- `<5 [7 9]>` alternates a single note with a pair.

Written out, the laps are:

| lap | | | | |
|---|---|---|---|---|
| 1 | 0 | 2 | 0 | 5 |
| 2 | 0 | 4 | 2 | 7 9 |
| 3 | 0 | 7 | 0 | 5 |
| 4 | 0 | 2 | 2 | 7 9 |
| 5 | 0 | 4 | 0 | 5 |
| 6 | 0 | 7 | 2 | 7 9 |

One step changes every three bars and two others every two, so it takes six before the tune is where it began: a six-bar melody out of four steps.

`legato=` is a line's [articulation](../docs/language/sound.md#articulation), Strudel's too: each note sounds its written length times this share.
At .5 it is **staccato**, half a note and half a silence; 1 is as written, and 1.5 rings on into the next note.

## Euclid on one step

```cells
&beat step=2n &bd(3,8) &hh(5,8,2)

```

[Drums](drums.md) had `euclid(5, 16)` as a line of its own.
`&bd(3,8)` puts one inside a single step: three hits spread as evenly as they go over eight parts of it.
The step is a half note here, so its eight parts are sixteenths, and the kick plays the tresillo in half a bar.
A third number turns the hits to the right, as Strudel's `bd(3,8,2)` does: the five hats of `&hh(5,8,2)` are `x.xx.xx.` moved two sixteenths along, and the last of them wraps round to the front, `x.x.xx.x`.

```cells
&bd, &hh from gm_kit
&pluck s=tri loop=C4 env=&(map=adsr .005 .3 .1 .2)
&out map=sample [&tune * &pluck * .3, &beat * .5]
```

Try square brackets for the angle ones, `[2 4 7]`: all three notes at once in the time of one step, a triplet.
Try `[0 2 4 5]/2`, a pair each lap.
Try `legato=1.5`, and hear the notes overlap.
Try `<&bd(3,8) &bd(5,8)>` for the kick, a different rhythm every other bar.

A number in this tune is a semitone, since the line reads through no table; give it `over=scale(minor)` and the same pattern moves in a key, as `.scale("C:minor")` has it do in Strudel.
Next, [Alla breve](breve.md) looks at what a beat is.
Every form a step can take is in the [reference](../docs/language/reference.md#steps).
