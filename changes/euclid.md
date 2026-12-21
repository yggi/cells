### Added

- **The extended Sequencer and the Euclid** (#1240, decision 143) in `processors.md`, with a table of fifth's sequencer features, each spelled or refused. The Sequencer is now a lane over the chord in force, each step's note, velocity, gate, chance and ratchet a braid left free, with swing and cutoff, resonance and send locks a step; the Euclid's rotation drifts at its lap, its first hit is accented, and two braids flip it. Both are profile 3's for their swing.
- **A level read through a table of levels** (#1261): a `map=amp` line `over=&table` reads the table's entry at its index, held at the table's edge (it read the index itself before); with `.hit`, a lane's first-hit accent.

### Fixed

- **A generator call that reads a cell keeps its own sliders** (#1240): in `euclid(free(5, 0..16), 16, &rotation)` the `free(…)` was no control.
