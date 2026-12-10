---
id: zell_lead
source: seed
---

```cells
&lead from (&cutoff, &echo, &space, &time)
&lead env=&(map=adsr .03 .2 .7 .2) from synthlead(cutoff=&cutoff, echo=&echo, space=&space, time=&time)
&cutoff .275
&echo .3
&space .2
&time step=160bpm 0
```

Zelluläre Aktivität's melody: the lead engine with a slower attack, its filter at 2.2 kHz, an echo a bar long (`time=&bar`) and a little room. Its panel: `cutoff`, `echo`, `space` and `time`.

A patch of `synthlead` (decision 131, #1129): the engine with its settings, its own signature its panel. It has no style point: a piece takes it by its name.
