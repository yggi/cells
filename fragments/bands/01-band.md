---
id: band
source: seed
---

```cells
&band, &drums, &bass, &pad, &stab, &lead, &drumsOut, &bassOut, &padOut, &stabOut, &leadOut, &clickOut, &bassV, &padV, &keysV, &leadV, &sound, &midi from (&drumlines, &bassline, &padline, &stabline, &leadline, &clickline, &bassLevel, &padLevel, &stabLevel, &leadLevel, &clickLevel, &style, &intensity) style=&(map=style sync=.5 harm=.5 bite=.5)
&band &drums &bass &pad &stab &lead
&drums, &drumsOut from drums_performer(drumsDrive=&drumsDrive) &drumlines
&bass, &bassOut from bass_performer(bassLevel=&bassLevel, bassV=&bassV, bassDrive=&bassDrive, style=&style) &bassline
&pad, &padOut from pad_performer(padLevel=&padLevel, padV=&padV, style=&style) &padline
&stab, &stabOut from stab_performer(stabLevel=&stabLevel, keysV=&keysV, stabDrive=&stabDrive, style=&style) &stabline
&lead, &leadOut from lead_performer(leadLevel=&leadLevel, leadV=&leadV, style=&style) &leadline
&bassV from bass(style=&style)
&padV from pad(style=&style)
&keysV from keys(style=&style)
&leadV from lead(style=&style)
&clickOut [&clickline * &clickLevel]
&bassLevel map=amp .8
&padLevel map=amp .8
&stabLevel map=amp .8
&leadLevel map=amp .8
&clickLevel map=amp .8
&energy [&intensity * (&intensity > 0) * (&intensity < 1) + (&intensity >= 1)]
&drumsDrive [&energy * .35 + .65]
&bassDrive [&energy * .25 + .75]
&stabDrive [&energy * .2222 + .7778]
&sound map=sample [&drumsOut, &bassOut * .8, &padOut * .35, &stabOut * .4, &leadOut * .45]
&midi map=midi &leadOut &bassOut [&padOut, &stabOut] ~!6 &drumsOut ~!5 &clickOut
&drumlines step=1m ~
&bassline step=1m ~
&padline step=1m ~
&stabline step=1m ~
&leadline step=1m ~
&clickline step=1m ~
&style map=style sync=.5 harm=.5 bite=.5 mood=.5
&intensity 1
```

The default band (decision 063 §1, #391): who plays a score, on what, and where it goes out. A score ends in `* from band(…)`, the same line on every client, and each client's resolver answers `band` with its own; this is the one cells' library holds.

**Its signature** (decision 065; decision 075, #560): its heads, `&band` and the roles, the gates, the voices and the cards, keep their names in the score; its inputs are optional parameters, `(&drumlines, &bassline, &padline, &stabline, &leadline, &clickline, &bassLevel, &padLevel, &stabLevel, &leadLevel, &clickLevel, &style, &intensity)`. A score passes what it writes, `* from band(bassline=&bassline, …, style=&style)` (`bandLine(score)`, `src/repository/band.ts`). A part it doesn't pass is a tacet, `&bassline step=1m ~`, and says nothing; a level it doesn't pass is .8; a style it doesn't pass is the centre of style space, `&style map=style sync=.5 harm=.5 bite=.5 mood=.5`. A score that took them by name before passes them now, and Migrate writes it.

**Its head, `&band`,** is decision 061's table of performers: the five role cells, `&drums`, `&bass`, `&pad`, `&stab` and `&lead`, so a score's selector over the band (`&form over=&band step=1m …`) reads the client's players. Who plays when is the score's; who they are, the band's.

**The performers** are the seed library's five (decisions 058 and 061), each a copy taken by its signature (decision 065): its role and its gate, `&bass, &bassOut from bass_performer(bassLevel=&bassLevel, bassV=&bassV, style=&style) &bassline`. The pitched four take the band's `&style` too, as their instruments do (the drummer has none: its sounds are its kit's, and style reaches its drums through the score's lines). The part each plays is the score's, passed as the band's argument (`bassline=&bassline`), and so are its levels (`bassLevel=&bassLevel`). A level the score doesn't pass is the band's own, one level of .8, the performers' default. A part it doesn't pass rests (decision 063 §4).

**The click** (decision 110, #964): a member outside the table, `&clickOut [&clickline * &clickLevel]`, the line a score passes (`clickline=&clickline`, the count it takes, `&clickline=count from click &bar`) at its level, .8 where the score passes none, as every level. A score that passes no line has its tacet, as every part, so the click rests unless a score asks for it. It stands outside `&band` because a form arranges the band by that table (an intro plays `[0,1,2,3]`), and a click sounds through every section, whoever plays: its own line places it. It plays as written, no performer's feel on it (a metronome isn't felt), and goes out on the MIDI card alone, on channel 16, which no other part uses: a click is the players', routed apart, to their headphones, not the room's mix, so the sound card doesn't hear it.

**Its intensity** (decision 096): `&intensity`, an optional parameter, the section's from 0 to 1 (the song's plus its kind's offset, a sum the score writes: `&intensity [&song + -.45]` for a breakdown), its own 1. The band holds it to 0 to 1, `&energy`, with two comparisons (#1306): at 0 below 0 and at 1 above 1, since a sum isn't held where it is written (decision 151) and a drop in a loud song says more than 1. It drives three of its performers by that, each a sum on the velocity's scale, Jambot's dynamics lifted (yggi/jambot `packages/engine/src/dynamics.ts` @ 602cb26, `baseVelocityOf`): the drums `[&energy * .35 + .65]`, the bass `[&energy * .25 + .75]`, the stab `[&energy * .2222 + .7778]` (its 70 + 20e over 90). The pad's velocity reads the bite beside the energy, and the lead's no energy, so neither is driven. At its own 1 every drive is 1: a score that writes no intensity plays its levels as written.

**The instruments** are the performers' own (`bass`, `keys`, `pad`, `lead`, and 13 of `gm_kit`'s voices), each with a sound. The band takes each pitched one itself, `&bassV from bass(style=&style)`, and passes it to its performer (`bassV=&bassV`), so a score's own `&bassV` is the one played, and `bandAt` replaces the band's line for it. They read the score's style, `&style` (decision 063 §3), passed by the band, which declares it (#560), where Jambot's `timbreOf` reads it (yggi/jambot `packages/engine/src/sound.ts` @ 227aa74): the bass's cutoff opens with bite; the lead blends from a triangle to a square as bite rises, its cutoff opening with it; the chords' attack and release shorten as bite rises (decision 066, #411). The section's style is the composer's: the score writes it and passes it; the band's own `&style` is only its default, the centre.

**Which instrument a performer plays at a style** is the band's choice, made by a query at resolution, not by a line: `resolveBand(score)` answers `band` with this text, each pitched voice the first instrument the library ranks at the score's style that defines it, within 0.3 (`INSTRUMENT_REACH`, #540), where that isn't the performer's own (`bandAt`, `src/repository/band.ts`; yggi/jambot#527's rule, moved here). At Synth-pop's, Techno's, Deep house's, Lo-fi hip hop's and Bossa nova's points that is the performer's own instrument, so the band plays as written; at Ambient's the sine bass, at Funk's the brass stab, at Swing jazz's the upright bass and the muted trumpet (#540); at Electro swing's point the upright bass, the brass stab and the clarinet, at Spooky's the round bass, the organ, the celesta and the theremin (#366). Each holds its default's register, so MIDI out sends the same notes. Each is voiced for its own point and reads no `&style`: where one plays, the style moves no cutoff of that voice, as it does the default bass's and lead's. The instruments are found at the score's style where it starts, so a section that glides into or out of Electro swing plays the instruments of its first end throughout. A line can't make that choice: a voice reads a style as a moving parameter, and a wave or a set of envelopes is no such parameter.

**The cards:** a sound card that hears every gate, the drums at full, the bass at .8, the lead at .45 and the chords under it (the pad at .35, the stab at .4), as Jambot's synth balances its parts (`PEAK`, yggi/jambot `apps/web/src/audio/voices.ts` @ 227aa74, its chords' several notes each quieter), and a MIDI card on Jambot's channels: 1 the lead, 2 the bass, 3 the pad and the stab, 10 the drums, 16 the click. A person with a fifth synth gives the stab its own channel in their band.

A score played on this band sends the MIDI Jambot's section text sends on its single card (channel, note, velocity, onset and end): its twenty sections at the ten presets, seeds 1 and 2, 0 mismatched (`band.slow.test.ts`).

Associated once as the facet `band` at the centre of style space, at weight 1: it plays every style, reading the style it is given.
