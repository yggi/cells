---
title: "An ensemble: four parts in a key, four instruments with panels"
tags: [genre:electronic, diatonic, sound]
description: Drums, bass, chords and a lead in D minor, each part played on an instrument taken by name, tuned by its copy's loop= and turned by its knobs.
---

The instrument interface's own piece (decision 123, #1086). The parts are absolute: degrees over the key, D minor, which put them in semitones from C. Each is played on an instrument taken by name, and the copy's `loop=` says where its C is: the bass's at C2, the keys' at C4, the lead's at C5. An instrument keeps its own keys and a piece tunes the copy, so swapping one for another (`&lead loop=C5 from ensemble_bass`) moves no note. Each instrument has a panel of two knobs, its signature's optional parameters: the kit's `tone` and `snap`, the bass's `cutoff` and `res`, the keys' `bright` and `bite`, the lead's `cutoff` and `echo`. A host turns them live (`bass.cutoff`), and Keep writes them into the copy's line (`from ensemble_bass(cutoff=.7)`).

```cells
&partsNote label="Four parts over the key: degrees of D minor, absolute once a copy's loop= puts its C." about=(&beat &bassline &chords &melody)
&instrumentsNote label="Four instruments taken by name, each copy tuned by its loop=, each with two knobs." about=(&bass &keys &lead &kick)
&bar meter("4/4") step=&tempo laps=4
&tempo step=free(100bpm, 80..120)
&key label="{mode} on {tonic}" from diatonic(mode=minor) &tonic     # D minor
&tonic D

&beat step=8n &kick &hat &snare &hat &kick &kick &snare &hat
&bassline over=&key step=4n 0 0 0 4 5 5 5 2 2 2 2 6 6 6 6 4        # D · B♭ · F · C
&chords over=&key step=1m [0,2,4] [5,7,9] [2,4,6] [6,8,10]
&melody over=&key step=4n 4 3 2 0 2 4 5 4 4 5 6 4 3 2 1 ~

&kick, &snare, &hat from ensemble_kit
&bass loop=C2 from ensemble_bass
&keys loop=C4 from ensemble_keys
&lead loop=C5 from ensemble_lead

&out map=sample postgain=2.1 [&beat, &bassline * &bass * .5, &chords * &keys * .3, &melody * &lead * .25]
```

A knob is live where it multiplies a filter or a send (decision 123 item 3): all eight here are. The keys are an instrument of two voices (item 4), a triangle and a saw an octave above it, and their copy's `loop=C4` moves both.
