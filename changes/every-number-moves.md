### Added

- **A number that shapes a line moves at its lap** (#1316, #1332, decision 156, law L37): a count `x!&n`, a length `x@&n`, a step's euclid `x(&k,&n,&r)`, a turn, a slice `&x[&r:]`, a generator's argument, its length included (`euclid(5, &n)`), each a cell stepped at the line's lap or a sum of such cells and numbers (`[16 + &wander * &drift]`). Each lap is as long as its numbers make it. An interpreter of its own (microcell) has to follow: a line whose laps differ in length comes as one list with `laps`, the steps in each.
- **A line swings by itself** (#1332): `swing=r` on a line or a clock that taps a meter or steps on another leans the pairs of its own steps, in place of the meter's swing. A clock's `lean` says so to a frontend that places steps. It did nothing before, and warned.
- **A chord of levels is a level a note** (#1332): `[1,.5,.3]` in a `map=amp` line over `[0,4,7]`. A `StepEvent` says which of its chord's notes it is (`tone`).
- **A braid left free holds a choice** (#1332): `free([0|4|7] ~)`.
- **The seed's `lane` has a bias** (#1315): one number over every step's chance, 0 as written; the Sequencer passes it as a control, `track_bias`.
- **Filters follow the note** (#1340): `lpkey=`, `hpkey=`, `bpkey=`, 0 to 1, on a voice or an instrument.
- **Two voices multiply** (#1340): `&a * &b` is ring modulation, `Played.ring` on its notes and `Output.ring` on its output. It was an error.
- **A three-band equalizer** (#1340, #1231): `low=` `lowf=` `mid=` `midf=` `midq=` `high=` `highf=`, on a voice or an instrument.
- **`map=&curve` on a value a parameter reads** (#1340) looks it up in a table of numbers, 0 the first and 1 the last.

### Changed

- **Knobs are live in more places** (#1340, amends decision 123): through a curve, a depth and an offset, as a level in an instrument's mix, and in an envelope's times (from the next note). The panel's reason for one that isn't is worded anew. `Output` carries `dials`, `fixed` and `keyed` for a renderer of its own.
- **`euclid(9, 8)` and `x(9,8)` strike every step** (#1316): more hits than steps were an error.
- **The Lanes processor swings by its lanes' clocks** (#1332), a slider each, and its meter's swing slider is gone: a device that set `bar` swing sets each lane's (`c1` to `c17`). The Euclid processor's steps are a slider with a drift of their own. Their vectors `processor-lanes`, `processor-euclid` and `processor-sequencer` move.
- **The bytecode's dictionary has ten new words** (#1340), the parameters above, so its hash moves and a reader of the old one refuses the new.

### Fixed

- **A level line's moving ratchet opens** (#1330): `[1 .5]*&r` in a `map=amp` line plays as with the count written. It played its bracket once whatever `&r` said, so a piece that writes one sounds different.
- **A piece's length counts a line of chords read over** (#1335), and the cells a step reads its chance or its ratchet from.
- **A filter envelope's moving times are read** (#1340): `lpf=200..4000 * &e` with `&e map=adsr attack=0..2 * &a` kept the attack as first written. A piece that writes one sounds different.
