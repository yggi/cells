# MIDI cards

A piece can say where its notes go on MIDI: which voice on which channel, and voices that only go to MIDI. A cell with `map=midi` is a **MIDI card**, the sound card's sibling ([mix.md](mix.md)): the sound card's entries are its audio channels, a MIDI card's are its MIDI channels, in order ([decision 019](https://github.com/yggi/cells/blob/main/docs/decisions/019-midi-card.md)).

```cells
&theme step=1 0 2 4 5
&reed s=square loop=220
&bass step=2 0 ~ 5 4
&sub loop=55
&bar meter("4/4") step=&tempo
&tempo step=2
&groove step=8n &bd ~ &hh ~ [&bd,&sd] ~ &hh &hh
&bd note=36 s=sine loop=A1
&sd note=38 s=white
&hh note=42 s=white hpf=8000
&out loop=SAMPLE_RATE map=sample [&theme * &reed, &groove]
&synth map=midi [&theme * &reed] [&bass * &sub] ~!7 &groove
```

- **Entries are channels.** Channel 1 gets the theme on the reed, channel 2 the bass on the sub, `~!7` leaves 3 to 9 empty, and channel 10 gets the groove. A chord on one entry (`[&theme * &reed, &alto * &cello]`) shares its channel; `x!n` puts one entry on n channels. A card has 16 channels.
- **An entry** is a mix written in place (its products, as on the sound card), a mix cell (`&lead`), or a pattern read through a kit (a groove, `&drums over=&kit`). A melody alone (`&theme`) is an error that names what it lacks: a voice, which gives it its pitch.
- **`map=midi(10)`** puts the whole card on one channel: `&drums map=midi(10) &groove`. There `x!n` would send each note n times on that channel, so it warns.
- **`map=midi(10, 2)`** is channel 10 on **output slot 2**. A slot is not a device: slot n is the nth output of the MIDI page, whose device is this browser's ([../ui/midi.md](https://github.com/yggi/cell-studio/blob/main/docs/ui/midi.md)), so the piece names only the number. Without one, a card goes to slot 1, the first output.
- **Heard and sent.** A voice on the sound card and on a MIDI card sounds and is sent, the same notes on both. A voice only on a MIDI card is **sent and heard**: heard at its entry's gain on the card, in the middle (the loudest, on several), as a frontend sounds it ([decision 064](https://github.com/yggi/cells/blob/main/docs/decisions/064-what-sounds.md)). A piece that writes only MIDI cards gets no built-in card: a written card, of either kind, replaces it ([decision 028](https://github.com/yggi/cells/blob/main/docs/decisions/028-the-smallest-piece.md)), so what its cards don't name sounds nowhere. A MIDI card doesn't turn, so it takes no `loop=` (an error).
- **What goes out**: each note, its velocity (its level at its start times the numbers in its product on the card, on the square law the default output uses), and its pitch, as a key and a bend for a microtonal note or a moving pitch; a `glide=` run as its notes, each held into the next by the slide (legato, which a synth's legato or portamento glides on). A kit's members go as General MIDI drum notes by their names, mapped per device at the output. A kit read beside a pitch term (a melody it is held under, a key, a number in the sum: [decision 029](https://github.com/yggi/cells/blob/main/docs/decisions/029-kits-pass-pitch.md)) transposes the member it picks, so its notes go out at their pitch, as a voice's do: on a card on its entry's channel (an entry is a channel, whatever plays in it); with no card each member on its own channel, as if played directly (`&theme * &orch` sends the theme on the lead's channel while the pattern picks the lead, on the organ's while it picks the organ). Plain drums, a kit read with no other pitch term, stay drum notes. A voice's sound parameters (`s=`, `lpf=` …) are not sent: the device makes the sound. A voice only on MIDI cards that has some says so once, as a warning, and its sheet says so. What a voice says to the device, its program and its knobs, goes out as below.
- **A drum's note, `note=`.** A kit member sends the note it writes, `&bd note=36 s=sine …`, a whole number 0–127 ([decision 075](https://github.com/yggi/cells/blob/main/docs/decisions/075-a-name-is-only-a-name.md), #560's rung 1): its name gives none, so `&kick note=36` sends what `&bd note=36` does. A member that writes none takes the next note from 36 that no other member of its kit has, so its note depends on its kit (`kitNotes` in `src/engine/midi.ts`). A member named as one of General MIDI's drums with no `note=` is warned, and Migrate writes the note the name gave (the `notes` rule): before decision 075 the name was the note (decision 054). The seed library's `gm_kit` gives a voice for each of General MIDI's 47 percussion notes, 35–81, each under Strudel's short name where Strudel has one, and General MIDI's name, spelled as one word, as its alias (`GM_KIT` in `src/engine/midi.ts`), each writing its note: `acousticbassdrum` 35, `bd` `kick` `kd` `bassdrum` 36, `rim` `rs` `sidestick` 37, `sd` `snare` `acousticsnare` 38, `cp` `clap` `handclap` 39, `electricsnare` 40, `lt` `lo` `lowfloortom` 41, `hh` `ch` `closedhihat` 42, `highfloortom` 43, `ph` `pedalhihat` 44, `mt` `tom` `mid` `lowtom` 45, `oh` `openhihat` 46, `lowmidtom` 47, `ht` `hi` `himidtom` 48, `cr` `crash` `crashcymbal` 49, `hightom` 50, `rd` `ride` `ridecymbal` 51, `chinesecymbal` 52, `ridebell` 53, `tb` `tambourine` 54, `splashcymbal` 55, `cb` `cowbell` 56, `crashcymbaltwo` 57, `vibraslap` 58, `ridecymbaltwo` 59, `hibongo` 60, `lowbongo` 61, `mutehiconga` 62, `openhiconga` 63, `lowconga` 64, `hightimbale` 65, `lowtimbale` 66, `highagogo` 67, `lowagogo` 68, `cabasa` 69, `sh` `maracas` 70, `shortwhistle` 71, `longwhistle` 72, `shortguiro` 73, `longguiro` 74, `claves` `clave` 75, `hiwoodblock` 76, `lowwoodblock` 77, `mutecuica` 78, `opencuica` 79, `mutetriangle` 80, `opentriangle` 81. `rim` is the side stick a drummer plays a clave rhythm with, `claves` the clave itself; `sh` is the maracas.
- **A piece with a card says it all.** Once a piece has a MIDI card, only what its cards name is sent: the app's default routing (every voice heard, on a channel of its own) doesn't also send the rest, and the MIDI page's matrix shows the piece's channels, read only. A piece with no card goes out as before.

## Programs and controllers

A voice says what the device it is sent to recalls and how its knobs stand ([decision 125](https://github.com/yggi/cells/blob/main/docs/decisions/125-programs-and-controllers.md), #1042): parameters the device reads, sent on every channel the voice's notes go out on, and never heard.

```cells
&bar meter("4/4") step=&tempo
&tempo step=110bpm
&tune step=8n 0 3 5 7 5 3 0 ~
&open ramp loop=cycle(&bar)/2 .2 .9
&lead loop=C3 program=12 bank=1 cc74=&open cc71=.4
&synth map=midi [&tune * &lead]
```

- **`program=`** is the program the device recalls, 0 to 127 (as sent: a device that counts from 1 shows 13 for `program=12`), and **`bank=`** the bank it is recalled from, 0 to 16383, sent as bank select (controller 0, then 32). Both go out once, at the piece's start, before its channel's first note: the bank, then the program.
- **`ccN=`**, `cc0=` to `cc119=`, is controller N, a share from 0 to 1 sent as 0 to 127 (`cc71=.4` sends 51). A number is sent once, at the start. It moves as `lpf=` does (`cc74=&open`, `cc74=.2...9 * &open`, `cc74=free(.5, 0..1)`): read on the sixteenths at the tempo (the main meter's, its swing included; 120 bpm where the piece has none), and sent on one where its value as sent differs from the one before. So it goes at most once a sixteenth: a step on a sixteenth at its time, one between them (a triplet's) on the next, a ramp each sixteenth it moves. A rest in the line it reads sends nothing (the lock is off, #1252): `cc74=&cut` with `&cut step=4n 1 ~ .5 ~` sends 127, then 64 a beat later, nothing between. Controllers 120 to 127 are MIDI's channel mode messages, not a device's knobs: `cc120=` is an error.
- **Where:** on each channel the voice is on (a card's entries, or with no card the channel it is routed to), and on each output slot; a kit's members and a gate's receivers send none.
- A MIDI file (`pieceMidi`) holds them on their channel's track, and `midiControls(plan, table, from, to)` gives them for any window, in order, the same however the windows are cut: a live MIDI out sends them with the notes, each before the notes at its time.
- A program at a section or as a cell changes, 14-bit controllers and NRPN are not built: [decision 125](https://github.com/yggi/cells/blob/main/docs/decisions/125-programs-and-controllers.md) names them.

A melody on an entry needs `step=` timing to start notes (a tap such as `step=4n`); without it the card says nothing starts notes.

```cells
&bar meter("4/4") step=&tempo
&tempo step=100bpm
&tune step=4n 0 2 4 5
&pad loop=220
&synth map=midi [&tune * &pad]
```

In the graph a MIDI card is drawn as the sound card is, a node at the top, and its entries go into it as note buses: gate and pitch at once ([../notes/nets.md](https://github.com/yggi/cells/blob/main/docs/notes/nets.md)), drawn as a solid line broken by a gate's gaps rather than as sound.

## Guides

A frontend can play its own **guides** beside the score it is given: lines that state what the score already knows, on MIDI cards of their own, so hardware outside follows the band ([decision 112](https://github.com/yggi/cells/blob/main/docs/decisions/112-guides-a-frontends-own-lines.md)).
`withGuides(score, guides)` is the score with each guide's lines after it, compiled locally and never sent: a fragment of the facet `guide` taken over the cell of the score the frontend names (`{ name: 'tonic', id: 'tonic_guide', over: 'key' }` writes `&tonicLine=guide from tonic_guide &key`), a voice at C4, and a card named as the guide is, on channel 15 unless it names another.
The library's guides are `tonic_guide` (the key's tonic, one note a bar, held the bar), `chord_guide` (the chord in force, its triad, each step of the harmony), `root_guide` (its root, each step of the harmony) and `phrase_guide` (the tonic on a phrase's first bar, four bars where it is passed no length; `args: { bars: 8 }` passes eight).
A guide's note is a pitch class, from C4 up; the frontend's output places the octave its device reads.
A guide never changes what the piece sounds like: a score that writes no card of its own keeps its built-in card, written out beside the guides'.
`guideOf(note, guides)` reads a played note back by its card, so a guide is told apart from the band's parts on any channel.
A guide strikes at each step, as its line is written, unless it holds (`hold: true`): then `holdGuides(plan, notes, guides)` gives a chord it strikes again on the next step as one note, held until the chord changes (struck again each whole minute), the same however the windows are cut; for an arpeggiator, which restarts at every note-on.

## Held notes in

A host turns the keys a player holds into a line of the piece ([decision 128](https://github.com/yggi/cells/blob/main/docs/decisions/128-held-notes-in.md)): `withHeldNotes(source, keys)` (`@yggi/cells/edit`) writes them as `&held`, the line an import of the same notes writes (decision 119), a stack in the order struck as semitones from C4 (`[67, 60, 64]` writes `&held [7,0,4]`), or `&held ~` where none is held, replacing the `&held` line the text writes or adding one at its end.
The host writes it at each key struck or let go and loads it; the player swaps it in at the next window (43 ms at 48 kHz), the beat kept.
A host may hold them into a cell of another name, `withHeldNotes(source, keys, velocities, { into: 'in' })` writing `&in` and `&inLevel` (#1219): the input a processor reads a score's harmony by, so one text plays over either ([processors.md](processors.md)). A harmony a figure reads, loaded with other notes, is struck anew where the load takes over, so a figure over the keys starts again from its first note on the next step, as over a score's chords (#1222); a host that plans its windows itself marks it with `struckAnew(plan, cells, at)`, and takes a load over as the player does with `takeover` (#1273).
A line reads it with `over=&held`: the library's `held_arp` is an arpeggiator, a guide over it (`{ name: 'arp', id: 'held_arp', over: 'held' }`: `&guide over=&held gaps step=16n up(1)`), the keys held up, low to high, a sixteenth each, resting where none is held.

```cells
&bar meter("4/4") step=120bpm
&arp over=&held gaps step=16n up(1)
&v s=sine loop=C4
&out map=sample [&arp * &v]
&held [0,4,7]
```

A key let go is heard from the window the load lands in, so a release written on a bar line sounds the step that starts it; a host that wants the bar exact lets go a window before. The figure counts from the start of the piece, where the live `&held` stack starts, not from the key struck.

## A MIDI file

`pieceMidi(result, shifts)` writes what MIDI out sends as a Standard MIDI File (`writeMidi`), a track a channel, on the main meter's steps, or the steps of the finest level its swing leans where that is finer (`meter("4/4") swing=8n:2/3` on eighths, #558): the file's quarter note is the meter's beat, and the tempo each step's length, so a swing is tempos that alternate and a note on a step is on the grid.
- **How much:** the span every render takes (`spanOf`, #315): the piece whole if it ends, one cycle of a loop, a minute of a piece that never comes round, an hour at most; or the seconds a caller gives (`pieceMidi(result, shifts, muted, name, { seconds })`).
- **Its signature:** the main meter's, where its beat is a quarter note (2/4, 3/4, 4/4, 5/4, a scan counted in quarters). A meter whose beat is another value (6/8's dotted quarter, alla breve's half, 7/8's beats of three and two eighths) is written without one: its beat is the file's quarter, so its signature would draw the wrong bars.
- What MIDI out sends beside the notes, the file holds on their channel's track: a voice's bank and program, then its controllers ([Programs and controllers](#programs-and-controllers)).

MIDI out from the app (the default output, the clock, the devices and their drum maps) is [../ui/midi.md](https://github.com/yggi/cell-studio/blob/main/docs/ui/midi.md).
