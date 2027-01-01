### Added

- **A tutorial piece, *Filters that follow, and an equalizer*** (`equalizer`, tier 2, #1342): `lpkey=` and its siblings, the three bands, and two voices multiplied.

### Fixed

- **A count read from a cell plays alone in its brackets** (#1344): `[[7*&r] 5]` and `[7*&r|4]` strike 7 as often as `&r` says; they struck it once. A whole line in brackets, `&l step=4 [7*&r]`, is a value (7 times `&r`) and starts no notes: a warning says so now, where it was silent without one. An interpreter of its own (microcell) has to follow.
- **`<2 0*&r>` reads as `<2 0*&r >`** (#1345), and so do `/`, `!`, `@` and `?` before a `>`. It was an error.
- **A count read at a half rounds up on every lap** (#1348): a ramp from 1 to 2 read half way gave 1 or 2 by a float's last digit. Such a piece may strike differently; an interpreter of its own rounds `v + 1e-9`.
- **A ratchet a cell counts opens in a line of chords read through** (#1341): `over=&ch`, `on=&ch` and a chord held in a sum follow `&ch [[0,4,7] [5,9,12]]*&r` at each bar's count, where they read the chords as struck once.
- **A level under a section that starts again starts again under a note held across it** (#1346): the first level of each section after the note's own was the one before it. An interpreter of its own has to follow.
- **A ramp passes through an alternation's values** (#1347): `ramp step=1 <.4 .1 .2>` read 0 on each lap but the one its last option plays on. **A piece that writes one sounds different**, and an interpreter of its own has to follow.
- **A note held across a plan's step is as long however far is asked for** (#1349): under `restart=resume` and `restart=free`, a window ending inside the plan's step cut the note at that step's end. A live player, which asks for a little at a time, played it cut.
- **Of two voices multiplied, the lower carries the note** (#1340), in whatever order their lines and the product are written. The sound is the same; a `Played`'s `voice` and `ring` may be the other way round, and so a MIDI card's note.
