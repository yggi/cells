---
id: hypercell_hook
source: seed
---

```cells
&hook from (&cutoff, &echo, &space, &time)
&hook [&hookA * .5, &hookB * .5]
&hookA loop=C5 from synthlead(cutoff=&cutoff, echo=&echo, space=&space, time=&time)
&hookB loop=527.4 from synthlead(cutoff=&cutoff, echo=0, space=&space, time=&time)
&cutoff .65
&echo .2
&space .3
&time step=160bpm 0
```

Hypercell's hook: two copies of the lead engine mixed on one head (decision 123 item 4), the second 13.6 cents above the first and with no echo: a detuned pair of saws. The copy's `loop=` tunes both. Its panel: `cutoff`, `echo`, `space` and `time`, each passed to both.

A patch of `synthlead` (decision 131, #1129): the engine with its settings, its own signature its panel. It has no style point: a piece takes it by its name.
