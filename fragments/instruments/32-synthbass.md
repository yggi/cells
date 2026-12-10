---
id: synthbass
source: seed
---

```cells
&bass from (&cutoff, &res)
&bass s=saw loop=C2 range=E1..G3 lpf=0..6000 * &cutoff lpq=1..21 * &res env=&(map=adsr .005 .15 .5 .05)
&cutoff .15
&res .15
```

The seed's bass engine: an oscillator through a resonant low-pass, at C2, sounding from E1 to G3. Its parameters: `cutoff` (0 to 6 kHz) and `res` (a Q of 1 to 21), both live. Its defaults are Hypercell's bass; a patch sets its wave on the copy (`zell_bass` a square, `brothers_sub` a sine).

An engine (decision 131, #1129): its signature is its parameter set, and a patch takes it with its settings. It has no style point (decision 090): a piece or a patch takes it by its name.
