---
title: "Advanced meter: a bent bar, a leaning three"
tags: [tutorial, rhythm]
tier: 4
description: "A 7/8 of two, two and three whose three leans long, short, short: a bend gives the eighths the lengths of a table, and the bar stays as long as it was."
trim: 1.52
---

Not every bar is made of equal beats.
In the dances of the Balkans and Turkey a bar of seven is counted *short, short, long*: two beats of two eighths and one of three.
This piece is in that seven, and then does to its long beat what swing can't.

```cells
&leanNote label="A table of seven numbers, one a eighth: the twos are 3 3 and 3 3, even, the three 4 3 3, long, short, short. bend=8n:&lean gives the eighths those lengths; the bar is as long as before." about=&lean
&depthNote label="The bend's depth is a slider after the table: 0 even, 1 as written, 2 twice as far. Drag it and the three leans more or less, the bar as long as it was." about=&bar
&bar meter("2+2+3") step=&tempo bend=8n:&lean:free(1, 0..2)
&tempo step=free(150bpm, 100..200)
&lean 3 3 3 3 4 3 3

```

## Two, two and three

`meter("2+2+3")` writes [a bar by its groups](../docs/language/time.md#meters): seven eighths in beats of two, two and three.
Its bpm counts the beats, three to a bar, the last half as long again as the others.
(`meter("7/8")` is a seven too, with the three first: 3+2+2.)

A line taps this bar as it taps any other.
`step=8n` is seven steps to the bar and `step=beat` three, unequal, and neither would have to change if the meter did.

## A three that leans

[Swing](swing.md) leans pairs, and it leaves a group of three even: there is no second of a pair to be late.
So the long beat needs another tool, a **bend**.
[`bend=8n:&lean`](../docs/language/foundations.md#feel-on-the-meter) gives the eighths of the bar the numbers of a table as their lengths, in turn.
`&lean 3 3 3 3 4 3 3` is one number an eighth: the twos are 3 and 3, even, and the three is 4, 3, 3, long, short, short.

The numbers are shares of the bar, so the bar stays as long as it was, and what one eighth gains the others give.
Here they add up to 22, and the long beat has 10 of them, a little more than its three sevenths: at this tempo it starts about 30 milliseconds early, and the two short beats are shorter by as much between them.
To lean inside the three and leave every beat where it was, the groups have to add up to 2 : 2 : 3, as in `10 10 10 10 12 9 9`: 20, 20 and 30, and the 12, 9, 9 are the same 4 : 3 : 3.

After the table comes a second colon and a **depth**, how far to apply it: 0 is even, 1 as written, and 2 squares the ratios (16 : 9 : 9 in the three).
It is a slider here, so you can lean the bar while it plays.

## Three lines on it

```cells
&line over=scale(minor) step=8n 0 2 4 2 4 5 4
&roots over=scale(minor) step=beat 0 0 -3
&beat step=beat &bd ~ &hh

```

A tune in eighths, seven to the bar, so it comes round with it.
The bass and the drums tap the beats: a root on each, the kick on one, a hat on the long beat.
Listen to those two for the *short, short, long*, and to the tune for the lean.

```cells
&bd, &hh from gm_kit
&pluck s=tri loop=C4 env=&(map=adsr .005 .3 .1 .2)
&bass s=saw loop=C2 lpf=500 env=&(map=adsr .01 .25 .4 .15)
&out map=sample [&line * &pluck * .3, &roots * &bass * .4, &beat * .5]
```

Try the depth at 0, then at 2.
With the depth back at 1, try `10 10 10 10 12 9 9` for `&lean`: the bass is as even as the bar allows, and only the tune's last three notes lean.
Try `10 10 10 10 9 9 12`, which leans them the other way, short, short, long.
Try the other seven, `meter("3+2+2")` with `&lean 12 9 9 10 10 10 10`: the long beat comes first, and the tune's own notes are heard in new groups.
Or take the bend out and write `swing=8n:2/3` in its place: the pairs lean and the three doesn't.

A bar of twos and threes from the library, with a band on it, is [Aksak](aksak.md); a slow blues whose every beat is a leaning three is [Twelve-eight](twelve.md).
Next, [Digits](digits.md) asks the bar where it is.
