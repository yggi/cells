### Changed

- A long line is read by its step: a moving parameter, a level or a style axis read from a table of thousands of values (a `brown(4096, …)` station) visits only the steps near the moment read, by binary search, where it scanned every step. A second of a 4,096-value table reads in about 0.003 ms (0.19 ms before; 0.69 ms with `map=lin`), and of 50,000 in about 0.003 ms (7.6 ms before with `map=lin`) (#929). Nothing a piece plays changes.

### Fixed

- `white(n)`, `pink(n)` and `brown(n, step)` take n up to 50,000, the most a cell holds; decision 109 said 65,536, so a longer table parsed and then failed to compile (#929).
