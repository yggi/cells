---
id: synthlead
source: seed
---

```cells
&lead from (&cutoff, &echo, &space, &time)
&lead s=saw loop=C4 range=C3..C7 lpf=0..8000 * &cutoff delay=0..1 * &echo delaytime=&time delayfeedback=.3 room=0..1 * &space env=&(map=adsr .01 .2 .7 .2)
&cutoff .65
&echo .2
&space .3
&time step=160bpm 0
```

The seed's lead engine: a saw through a low-pass, with an echo and a room, at C4, sounding from C3 to C7. Its parameters: `cutoff` (0 to 8 kHz), `echo` (the echo's send), `space` (the room's send), all live, and `time` (the echo's time, a cell that keeps time, passed by reference: `time=&bar`). Its defaults are Hypercell's hook.

An engine (decision 131, #1129): its signature is its parameter set, and a patch takes it with its settings. It has no style point (decision 090): a piece or a patch takes it by its name.
