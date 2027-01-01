---
id: lane
source: seed
---

```cells
&lane from (&clock, &root, &voice)
&lane [(&root + &notes + &shift) * &velocity * &voice]
&clock step=16n 0
&root 0
&voice loop=C4
&shift free(0, -48..48)
&notes step=&clock legato=&gate chance=&odds free(0*&ratchet? ~ ~ ~ 0*&ratchet? ~ ~ ~ 0*&ratchet? ~ ~ ~ 0*&ratchet? ~ ~ ~)
&velocity map=amp step=&clock free(1!16)
&gate step=&clock free(.5!16)
&chance step=&clock free(0!16)
&odds [&chance - &bias]
&bias 0
&ratchet step=&clock free(1!16)
```

A lane, a sequencer's track (decision 143: a lane is the unit, a clock and the lines it steps): its notes over a root, each step's velocity, gate, chance and ratchet, each a braid left free, so a device edits a step as a performer does a slider.

**Its notes**, `&notes`: a braid left free on its clock, its length its own (a lap of four beats of sixteenths where the use says nothing), a rest where nothing strikes, `x@n` or `_` a step tied over the next. Each hit is written `x*&ratchet?`: its ratchet's count read at the step (`x*&r`), and dropped with the chance read there (`chance=&odds`, decision 143's point 3). A step a device adds writes the same.
**Its sliders are each copy's controls** (#1264), by the copy's name (`kick_notes/braid`): kept, a moved one is written on the copy's own line as a keyword, `&kick from lane(clock=&tick, voice=&bd, notes=free(0 ~ 0 ~))`: any of the lane's cells but `&lane` itself may be passed by name.
**Each step's** velocity (`&velocity`, a level), gate (`legato=&gate`, a share of the step), chance (`&chance`, 0 never dropped) and ratchet (`&ratchet`, the hits in the step), one entry a step; its transpose, `&shift`, in semitones. A step of a chord takes a level for each of its notes, `[1,.5,.3]` (decision 156).
**The track's bias**, `&bias`: one number taken from every step's chance at once (`&odds [&chance - &bias]`, held to 0 to 1), so above 0 the track is busier, below it sparser, 0 as written. A use that wants the control passes it, `bias=free(0, -.5...5)`; a step written without `?` always plays.
**Its length and its turn at each lap** are its braid's: `notes=[0*&kick_ratchet?](&k, &n, &r)@&n`, each of `&k`, `&n` and `&r` a number, a cell stepped at the lap (`step=cycle(&kick_notes)`) or a sum of them (decision 156).

**Its signature** (decision 065): `&lane from (&clock, &root, &voice)`. `&clock`, the line it steps on (sixteenths where the use passes none); `&root`, the pitch its notes stand on (the chord in force's root, in the Sequencer); `&voice`, what plays it (a drum by its name, `voice=&bd`). A kit is a lane a sound, `&kick from lane(clock=&clock, voice=&bd)`, as many as it has: no bound (decision 143). Written in, a copy plays as its lines do (law L9).

Associated as the facet `module` with no point: no style's (#540); in a processor it is a track (processors.md).
