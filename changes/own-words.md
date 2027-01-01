### Changed

- **The bytecode is version 3: a piece carries its own words** (decision 157, yggi/microcell#61). A device refuses a piece only where it uses a word the device lacks; until now any word added to cells made it refuse every new piece. A reader of version 2 refuses version 3, so each device needs new firmware once, and pieces kept on it have to be sent again. `BytecodeHeader.dictionary` is gone, as is the `dictionary` of `fixtures/native/index.json`, and the opcodes past 34 move.

### Fixed

- **A piece with `room=` loads faster:** the reverb's level is measured once a worker, not on every load and edit. Over 13 examples, the median load went from 81 ms to 11 ms, every sample the same.
