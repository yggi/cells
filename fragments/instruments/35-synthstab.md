---
id: synthstab
source: seed
---

```cells
&stab from (&cutoff, &res, &space)
&stab s=square loop=C4 range=C3..C6 lpf=300..4000 * &cutoff lpq=1..13 * &res room=0..1 * &space env=&(map=adsr .002 .14 .1 .1)
&cutoff .5
&res 0
&space .25
```

The seed's stab engine: a square through a low-pass, short and in a room, at C4, sounding from C3 to C6. Its parameters: `cutoff` (300 Hz to 4 kHz), `res` (a Q of 1 to 13) and `space` (the room), all live.

An engine (decision 131, #1129): its signature is its parameter set, and a patch takes it with its settings. It has no style point (decision 090): a piece or a patch takes it by its name.
