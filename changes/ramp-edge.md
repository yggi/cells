### Changed

- **A ramp comes round** (#1030, the owner on #1039): its last step ramps to the next lap's first, as a wave table at audio rate always did, where it held its last value and jumped. **`wrap`, which asked for that, is gone**: an error that says so. **`edge`** is the new word for the hold: a fade that stays, a riser, an envelope a note restarts. Migration: a ramp line written with `wrap` drops it; one whose last value isn't its first, and that should keep holding (a one-way fade, a per-note envelope `ramp loop=&tune …`), adds `edge` after `ramp`. A ramp that ends where it starts (a vibrato `0 .3 0 -.3 0`) sounds the same either way. The examples, fragments and docs are migrated, and none sounds different.

### Added

- **A ramp on a line that starts notes warns** (refinement 4 of #1030): the ramp is dropped there (or, alone in a product, a melody becomes a volume); notes that glide take `glide=` on their voice.
