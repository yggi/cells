---
id: synthfx
source: seed
---

```cells
&riser, &siren from (&tone, &res, &rise, &echo, &time)
&riser seed=3 s=white lpf=300..9000 * &tone * &rise lpq=1..11 * &res env=&(map=adsr 1 .5 .9 .5)
&siren s=sine loop=C5 range=C4..C7 delay=0..1 * &echo delaytime=&time delayfeedback=.35 env=&(map=adsr .3 .5 .9 .6)
&tone 1
&res .5
&rise 1
&echo .3
&time step=160bpm 0
```

The seed's effects engine, two voices: a noise riser whose low-pass a piece's own cell opens (`rise`, passed by reference: `from synthfx(rise=&up)`), and a sine siren with an echo. Its parameters: `tone` (the riser's top, live), `res` (its Q, live), `rise`, `echo` (the siren's echo send, live) and `time` (the echo's time, a cell that keeps time). Its defaults are Hypercell's riser.

An engine (decision 131, #1129): its signature is its parameter set, and a patch takes it with its settings. It has no style point (decision 090): a piece or a patch takes it by its name.
