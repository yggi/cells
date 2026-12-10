---
id: ensemble_kit
source: seed
---

```cells
&kick, &snare, &hat from (&tone, &snap)
&kick note=36 gain=.8 s=sine loop=A1 pitch=0..24 * &(map=adsr 0 .05 0 0) env=&(map=adsr 0 .3 0 .05)
&snare seed=0 note=38 gain=.4 s=white bpf=400..6000 * &snap bpq=1.5 lpf=1000..16000 * &tone env=&(map=adsr 0 .14 0 .05)
&hat seed=1 note=42 gain=.25 s=white hpf=6000 lpf=1000..16000 * &tone env=&(map=adsr 0 .04 0 .02)
&tone .5
&snap .5
```

The ensemble's kit (decision 123 item 5, #1086): a kick, a snare and a hat, the drums of the conformance case. Its panel is two knobs: `&tone` opens a low-pass over the snare and the hat together, from 1 kHz to 16 kHz (dark to bright), `&snap` moves the snare's band from a thud at 400 Hz to a crack at 6 kHz. Both multiply a filter, so both are live (decision 123 item 3).
A piece takes the three by name (`&kick, &snare, &hat from ensemble_kit`) and plays them as voices in its drum part, as gm_kit's are.

An instrument with no point (decision 090): what an ensemble plays on is no style's, so no query finds it; a piece takes it by its name.
