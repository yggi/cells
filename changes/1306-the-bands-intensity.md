### Fixed

- **The default band plays an intensity past 0 or 1 at 0 or 1 again** (#1306). Since v0.42.0 a sum isn't cut to 0…1 where it is written, so a drop in a loud song played its drums, bass and stab past full, and a breakdown in a quiet one below their floor. The band now holds the intensity it is given itself, in a line of its own, `&energy`. A frontend that wrote numbers in place of the sum to get around this can pass the sum again. The native vectors of `radio` and `song` move with it (their cores hold the line; their notes and events don't change).
- **Two numbers compared are a number:** `(&song >= .5)` with `&song .7` is 1, where it was an error that called the sum a sound.
