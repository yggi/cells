---
id: brothers_fx
source: seed
---

```cells
&riser, &siren from (&tone, &res, &rise, &echo, &time)
&riser crush=8, &siren from synthfx(tone=&tone, res=&res, rise=&rise, echo=&echo, time=&time)
&tone .885057
&res .4
&rise 1
&echo .3
&time step=160bpm 0
```

Cellular Brothers' riser and siren: the effects engine, the riser crushed and its top at 8 kHz. Its panel: `tone`, `res`, `rise`, `echo` and `time`.

A patch of `synthfx` (decision 131, #1129): the engine with its settings, its own signature its panel. It has no style point: a piece takes it by its name.
