---
id: lap_walk
source: seed
---

```cells
&walk from (&amount, &seed) &hits
&walk step=cycle(&hits) seed=&seed brown(16, &amount, 0..15)
&amount free(.05, .01..1)
&seed free(1, 0..99)
```

A whole number from 0 to 15 that takes a step each time a line comes round: a slow, drawn walk (`brown`), for an argument that moves at a pattern's lap (decision 143, point 3), or any number that shapes a line (decision 156). `amount` is how far a step goes, a share of the range, and `seed` says which walk.

`&rotation from lap_walk &hits` turns `&hits step=16n euclid(5, 16, &rotation)` a little each bar.

**Takes a line of hits** and gives a line for another to read. It is a part to build with, not one for a voice's `through`.

The facet `processor`, with no style: taken by its name (decisions 090, 150).
