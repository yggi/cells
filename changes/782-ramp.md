### Changed
- A level that ramps from each value to the next is written `ramp`, a word of its own as `wrap` is, where it was `map=lin` (#782's rung 4): `&swell ramp loop=.25 .2 1`, `&tri ramp wrap step=4n 0 1`. It compiles as `map=lin` did (`map.kind` is still `'lin'`, so a frontend reading it is unchanged), and `map=` keeps its other jobs. The old spelling still reads for this release, with a warning naming `ramp`; Migrate rewrites it (rule `ramp`), inline cells too, and the next minor version makes it an error. **Migrate:** run Migrate, or write `ramp` for each `map=lin`. Nothing plays otherwise. `ramp` with another `map=` (`map=db ramp`) is an error for now.

### Added
- An example, *Ramps* (`ramps`): one pad moved four ways by ramps, a swell, a filter sweep, a vibrato and a slow random drift that wraps round its lap.
