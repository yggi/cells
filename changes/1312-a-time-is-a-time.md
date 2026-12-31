### Added

- **A time is a time** (#1312, decision 154): every number that asks how long takes a note value, a clock's step or its lap, a rate or seconds, where most took seconds alone: `glide=8n`, `map=adsr .01 8n 0 4n`, `decay=&tempo`, `compressorRelease=16n`, `ring=1m`, `delaytime=120bpm`. A cell alone that holds values is still its values.
- **`loop=` takes a tap,** `loop=1m`: the whole line in a bar, its steps where `step=1m*k` puts them. And it moves: `loop=1..2 * &k`, as `step=` does; a take of a lap's `free()` is written so.

### Changed

- **A length in note values follows a tempo that cells move** (`delaytime=8n` under `step=60..120bpm * &k`), where it kept the first bar's. A take of a tempo is still not written in a piece with such a delay (#1120). A piece whose tempo doesn't move plays as before.
- For a frontend: `TIME_PARAMS` holds `glide`, `compressorAttack`, `compressorRelease` and `ring` too, and an attribute's `clock` is `'alone'` or `'counted'`; a `paramCells` entry may have a `length` (its clock, its seconds at the tempo written) and no factors; `paramClocks` may name an envelope's slots.

### Fixed

- A length that names an unknown cell (`delaytime=&nope`) or a unit that is no length (`length=500ms`) is an error; it was silently ignored, or a warning.
- **A line's digits count on its own time** (`&hit.hit`, `&hit.step`) where the line steps at a rate or on another cell (`step=4`, `step=&clk`): the count went round once a step. No example's notes move; the value the count of *Pipes*' bass shows does.
