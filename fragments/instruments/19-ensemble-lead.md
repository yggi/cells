---
id: ensemble_lead
source: seed
---

```cells
&lead from (&cutoff, &echo)
&lead s=square loop=C5 range=C4..C7 lpf=400..8000 * &cutoff delay=0..1 * &echo delaytime=.25 delayfeedback=.35 env=&(map=adsr .02 .2 .7 .2)
&cutoff .5
&echo .3
```

The ensemble's lead (decision 123 item 5, #1086): a square through a low-pass, its reference C5 and its range C4 to C7. Its panel is two knobs, `&cutoff` (400 Hz to 8 kHz) and `&echo` (a quarter-second echo's send), both live.

An instrument with no point (decision 090): no query finds it; a piece takes it by its name.
