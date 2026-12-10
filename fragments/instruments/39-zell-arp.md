---
id: zell_arp
source: seed
---

```cells
&stab from (&cutoff, &res, &space)
&stab env=&(map=adsr .002 .1 .2 .05) from synthstab(cutoff=&cutoff, res=&res, space=&space)
&cutoff .5
&res .25
&space 0
```

Zelluläre Aktivität's arpeggio: the stab engine, shorter, with a ringing filter (a Q of 4) and no room. Its panel: `cutoff` (the piece passes its slow sweep: `from zell_arp(cutoff=&sweep)`), `res` and `space`.

A patch of `synthstab` (decision 131, #1129): the engine with its settings, its own signature its panel. It has no style point: a piece takes it by its name.
