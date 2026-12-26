---
id: step_sequencer
source: seed
---

```cells
&steps from (&clock, &voice) &in
&steps [&track]
&clock step=4n*free(4, 1..8, label="rate") 0
&voice loop=C4
&root hold=1 from chord_root &in
&track from lane(clock=&clock, root=&root, voice=&voice)
```

A sequencer of one track over the chord in force: the seed's `lane` on the root `chord_root` gives, and nothing else.

Its steps are the lane's braids, each left free, the copy's own controls (`&<name>_track_notes`, `_velocity`, `_gate`, `_chance`, `_ratchet`). `clock` is what steps it, sixteen steps of a sixteenth by default. A sequencer of several tracks is a `lane` each on one clock and one root ([processors.md](../../docs/language/processors.md#sequencer)).

**Takes a harmony** and gives a mix, on its own voice: `through step_sequencer` on a voice, or `&x from step_sequencer(voice=&v) &chords`.

The facet `processor`, with no style: taken by its name (decisions 090, 150).
