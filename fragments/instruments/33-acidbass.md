---
id: acidbass
source: seed
---

```cells
&acid from (&cutoff, &res, &accent)
&acid s=saw loop=C2 range=E1..G3 lpf=120..3600 * &cutoff * &(map=adsr .003 .17 .1 .06) * &accent lpq=1..21 * &res distort=.3 env=&(map=adsr .005 .15 .5 .05)
&cutoff 1
&res .65
&accent 1
```

The seed's acid engine: a saw whose low-pass opens on every note (an envelope from 120 Hz up to 3.6 kHz), further on the accents, with a resonance that rings and a little drive. Its parameters: `cutoff` (how far the filter opens, live), `res` (its Q, 1 to 21, live) and `accent` (a cell of accents a piece passes by reference: `from acidbass(accent=&accent)`). Its defaults are Cellular Brothers' acid line.

An engine (decision 131, #1129): its signature is its parameter set, and a patch takes it with its settings. It has no style point (decision 090): a piece or a patch takes it by its name.
