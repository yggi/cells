### Fixed

- A style axis may move by a generated table, a noise or a wave, read as the numbers it plays: `bite=.55 ± .35 * &station` with `&station seed=3 step=1m/8 brown(4096, .04, 0..1)`, or an LFO `sin(8, 0..1)`. It was refused ("an axis moves by a line of numbers") (#929).
- A sum of values may sum a generated table that steps: `[&w + -.2]` over a `brown(…)` line. It was read as a mix of sounds ("has no voice"); a wave turning at audio rate (`loop=`) is a sound, as before (#929).

### Repository

- `npm run radio` measures two stations written with `brown` beside Jambot's walk, and draws every run its own walk: with the same seeds at each preset, its 40 runs were 5 walks (#929).
