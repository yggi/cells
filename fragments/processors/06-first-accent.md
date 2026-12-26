---
id: first_accent
source: seed
---

```cells
&accent from &hits
&accent map=amp over=&levels hold step=&hits &hits.hit
&levels map=amp free(1 .6)
```

A level for each hit of a line: the first of its lap at the first of `&levels`, every other at the last (#1261). It counts hits, not steps, so the accent stays on the first hit wherever a turn of the pattern puts it.

A line of levels, multiplied in: `[(&root + &hits) * &accent * &voice]`. More levels accent the hits after the first, `first_accent(levels=1 .8 .6)`.

**Takes a line of hits** and gives a line for another to read. It is a part to build with, not one for a voice's `through`.

The facet `processor`, with no style: taken by its name (decisions 090, 150).
