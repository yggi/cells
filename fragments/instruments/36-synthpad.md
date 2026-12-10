---
id: synthpad
source: seed
---

```cells
&pad from (&cutoff, &space, &attack)
&pad s=saw loop=C4 range=C3..C6 lpf=0..8000 * &cutoff room=0..1 * &space env=&(map=adsr attack=0..4 * &attack decay=.5 sustain=.8 release=1.5)
&cutoff .2
&space .5
&attack .2
```

The seed's pad engine: a saw that swells through a low-pass into a large room, at C4, sounding from C3 to C6. Its parameters: `cutoff` (0 to 8 kHz) and `space` (the room), live, and `attack` (0 to 4 s, read as the piece is built). Its defaults are Hypercell's pad.

An engine (decision 131, #1129): its signature is its parameter set, and a patch takes it with its settings. It has no style point (decision 090): a piece or a patch takes it by its name.
