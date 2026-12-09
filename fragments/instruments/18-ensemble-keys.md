---
id: ensemble_keys
source: seed
---

```cells
&keys from (&bright, &bite)
&keys range=C3..C6 [&keysBody * .5, &keysShine * .2]
&keysBody s=tri loop=C4 lpf=300..6000 * &bright lpq=1..10 * &bite room=.3 env=&(map=adsr .01 .4 .5 .3)
&keysShine s=saw loop=C5 lpf=300..6000 * &bright lpq=1..10 * &bite room=.3 env=&(map=adsr .01 .25 .3 .3)
&bright .5
&bite .2
```

The ensemble's keys (decision 123 item 5, #1086): an instrument of two voices (item 4, #1085), a triangle body and a saw an octave up for shine, mixed on its head. Its reference is its first voice's, C4, and the copy's `loop=` moves both by the same interval, so the octave between them stays. Its range is C3 to C6. Its panel is two knobs, `&bright` (both voices' low-pass, 300 Hz to 6 kHz) and `&bite` (the low-pass's resonance, a bark at the cutoff), both live.

An instrument with no point (decision 090): no query finds it; a piece takes it by its name.
