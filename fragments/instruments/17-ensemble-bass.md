---
id: ensemble_bass
source: seed
---

```cells
&bass from (&cutoff, &res)
&bass s=saw loop=C2 range=E1..G3 lpf=60..3000 * &cutoff lpq=1..12 * &res env=&(map=adsr .005 .2 .7 .05)
&cutoff .4
&res .3
```

The ensemble's bass (decision 123 item 5, #1086): a saw through a resonant low-pass, its reference C2 and its range E1 to G3. Its panel is two knobs, `&cutoff` (60 Hz to 3 kHz) and `&res` (a Q of 1 to 12), both live.
A piece plays an absolute part on it by the copy's `loop=` (`&bass loop=D2 from ensemble_bass`).

An instrument with no point (decision 090): no query finds it; a piece takes it by its name.
