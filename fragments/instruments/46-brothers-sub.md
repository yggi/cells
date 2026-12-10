---
id: brothers_sub
source: seed
---

```cells
&bass from (&cutoff, &res)
&bass s=sine env=&(map=adsr .005 .4 .6 .1) from synthbass(cutoff=&cutoff, res=&res)
&cutoff 1
&res 0
```

Cellular Brothers' sub: the bass engine as a sine, its filter open, a longer decay. Its panel: `cutoff` and `res`.

A patch of `synthbass` (decision 131, #1129): the engine with its settings, its own signature its panel. It has no style point: a piece takes it by its name.
