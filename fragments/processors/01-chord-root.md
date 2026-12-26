---
id: chord_root
source: seed
---

```cells
&root from &in
&root over=&in gaps step=&in 0
```

The root of the chord in force: the first tone it was struck with, once at each change of it, a rest where nothing is held (`gaps`).

A sequencer plays over it. There it bends the hits and starts none of its own, which its copy says: `&root hold=1 from chord_root &in`, as `step_sequencer` and `euclid_sequencer` write it.

**Takes a harmony**, a line of notes or chords, and gives a line: `through chord_root` on a voice, or `&x from chord_root &chords`, played `&x * &voice`.

The facet `processor`, with no style: taken by its name (decisions 090, 150).
