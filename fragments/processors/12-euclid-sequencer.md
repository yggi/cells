---
id: euclid_sequencer
source: seed
---

```cells
&euclid from (&clock, &pulses, &rotation, &gate, &voice) &in
&euclid [(&root + &hits) * &accent * &voice]
&clock step=16n 0
&pulses free(5, 0..16)
&gate free(.5, .1..1, label="gate")
&voice loop=C4
&hits step=&clock legato=&gate euclid(&pulses, 16, &rotation)
&rotation from lap_walk &hits
&root hold=1 from chord_root &in
&accent from first_accent &hits
```

`pulses` hits spread as evenly as they go over 16 steps, on the root of the chord in force: a line of its own, `&hits`, and three small fragments. `chord_root` gives the note, `lap_walk` the pattern's turn at each lap, `first_accent` the levels.

**Its arguments:** `clock`, a sixteenth a step; `pulses`; `rotation`, a number where the turn stays put (`rotation=0`), a line stepped at the lap where it moves; `gate`, each hit's share of its step. `voice` is the sound it plays on, the piece's own where it stands on a voice's `through`.

**Takes a harmony** and gives a mix, on its own voice: `through euclid_sequencer` on a voice, or `&x from euclid_sequencer(voice=&v) &chords`.

The facet `processor`, with no style: taken by its name (decisions 090, 150).
