---
title: "Noises: a filter that wanders, accents that jitter"
tags: [tutorial, sound]
tier: 6
description: A bass line whose filter wanders by a brown walk, its accents jittered by white noise and its place drifting by pink, each drawn from its cell's seed.
---

A noise can be a braid as a wave can: `white(n)`, `pink(n)` and `brown(n, step)` write n values drawn from the cell's `seed=`, from −1 to 1 or within a range after the arguments ([decision 109](https://github.com/yggi/cells/blob/main/docs/decisions/109-noise-as-a-table.md)). White is a new draw at every value, pink moves slowly and quickly alike, and brown is a walk: each value a small step from the last, so the filter wanders rather than jumps, and the walk's lap ends where it starts.

```cells
&bar from bar &tempo
&tempo step=free(moderato)

&line step=8n 0 0 7 0 10 0 7 12
&jitter map=amp step=8n seed=1 white(16, .55..1)
&wander ramp wrap step=8n seed=3 brown(64, .08, 0..1)
&space ramp wrap step=1m seed=2 pink(8, .25..0.75)

&bass s=saw loop=C2 lpf=180..2400 * &wander lpq=6 pan=&space
&out map=sample postgain=4.36 [&line * &bass * &jitter * .4]
```
