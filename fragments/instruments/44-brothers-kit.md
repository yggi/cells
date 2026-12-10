---
id: brothers_kit
source: seed
---

```cells
&bd, &sd, &hh, &cp, &sn, &tick from (&punch, &snare, &hats, &space)
&bd oneshot=1 gain=1 distort=.5, &sd gain=1 distort=.6 crush=7, &hh gain=1 crush=6, &cp, &sn gain=1 hpf=1000 distort=.4 env=&(map=adsr 0 .06 0 .03), &tick from drumkit(punch=&punch, snare=&snare, hats=&hats, space=&space)
&punch .6
&snare .3
&hats .7
&space .2
```

Cellular Brothers' kit: the drum engine distorted and crushed, the kick played to its end, the roll's snare shorter. Its panel: `punch`, `snare`, `hats` and `space`.

A patch of `drumkit` (decision 131, #1129): the engine with its settings, its own signature its panel. It has no style point: a piece takes it by its name.
