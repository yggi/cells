---
id: drumkit
source: seed
---

```cells
&bd, &sd, &hh, &cp, &sn, &tick from (&punch, &snare, &hats, &space)
&bd note=36 gain=.8 s=sine loop=A1 pitch=0..40 * &punch * &(map=adsr 0 .05 0 0) env=&(map=adsr 0 .3 0 .05)
&sd seed=0 note=38 gain=.35 s=white hpf=0..3000 * &snare env=&(map=adsr 0 .12 0 .05)
&hh seed=1 note=42 gain=.2 s=white hpf=0..10000 * &hats env=&(map=adsr 0 .03 0 .02)
&cp seed=3 note=39 gain=.35 oneshot=1 s=white hpf=1400 room=0..1 * &space env=&(map=adsr 0 .12 0 .05)
&sn seed=2 gain=.25 s=white hpf=900 env=&(map=adsr 0 .08 0 .04)
&tick seed=4 s=square loop=A7 hpf=5000 env=&(map=adsr 0 .03 0 .02)
&punch .6
&snare .4
&hats .8
&space .2
```

The seed's drum engine: six voices on General MIDI's names, a sine kick with a pitch drop (`bd`), a noise snare (`sd`), a hat (`hh`), a clap in a room (`cp`), a short snare for rolls (`sn`) and a square tick high up (`tick`). Its parameters: `punch` (the kick's drop, 0 to 40 semitones, read as the piece is built), `snare` and `hats` (each one's high-pass, live), `space` (the clap's room, live). Its defaults are Zelluläre Aktivität's kit, and Hypercell's hat, clap and roll.

An engine (decision 131, #1129): its signature is its parameter set, and a patch takes it with its settings. It has no style point (decision 090): a piece or a patch takes it by its name.
