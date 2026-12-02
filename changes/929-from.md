### Added

- `brown(n, step, lo..hi, start)`: a walk that starts where it is told, in its range's units, its bridged lap coming back to it (a cell or a slider too). Without a start it begins at the middle, as before. A style axis is then a walk from its preset folding at the axis's ends, as Jambot's radio walks: `bite=0..1 * &b` with `&b seed=3 step=1m/8 brown(4096, .03, 0..1, .55)` (decision 109, amended; #929).
