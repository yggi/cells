---
id: wales_bleep
source: seed
---

```cells
&lead from (&cutoff, &echo, &space, &time)
&lead s=tri env=&(map=adsr .003 .12 .3 .1) from synthlead(cutoff=&cutoff, echo=&echo, space=&space, time=&time)
&cutoff .6
&echo .35
&space .25
&time step=160bpm 0
```

42 Wales's bleeps: the lead engine as a triangle, plucked short, with a long echo. Its panel: `cutoff`, `echo`, `space` and `time`.

A patch of `synthlead` (decision 131, #1129): the engine with its settings, its own signature its panel. It has no style point: a piece takes it by its name.
