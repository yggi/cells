### Added

- **A meter's beat by name, `&bar.beat`** (decision 111, #51): the beat of the bar it is on, counted from 0 (`0 1 2 3` in 4/4, `0 1 2` in 7/8 as 3+2+2), a held value that starts no notes, so `[(&tune + &bar.beat) * &lead]` lifts the tune a step a beat. A dot after a reference reads a digit; a line named with one (`&bar.beat step=…`) is an error. Nothing a piece already writes changes: a name never held a dot. The other digits (`.pulse`, `.bar`, a cell's `.lap`, `.step`) follow one at a time.
