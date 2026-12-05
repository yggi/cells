### Added

- **`helix=span`: each lap a span higher** (decision 113, #1027). A line on a helix plays each lap span higher than the last: `&seq over=&key helix=1 step=8n%4m 0 2 4 2` climbs a degree a bar and, with the restart, starts again after four. Held, it counts (`&count hold helix=1 step=1m%4 0` is 0 1 2 3); ramped, its closing segment reaches the next lap's first value, so `ramp helix=12` on a wave is the saw. A negative span descends. `edge` and `helix=` together are an error; `helix=` on a line with no clock, or on a table read through, warns. Its span can be free (`helix=free(1, -7..7)`). The tutorial's *Helix* plays it.
- **The digits that grow:** `&bar.bar`, the bar the piece is on from 0, and `&line.lap`, the times a line has come round. Each is a held 0 on a helix of 1.
- **`mirror` on `loop=`** is no longer an error: there and back is one lap, so `&tri ramp mirror loop=C3 -1 1` is a triangle at C3.
- `CellDecl.helix` and `ResolvedCell.helix` (the span).

### Changed

- **The saw in *Waveforms* is a saw** (the owner, 2026-12-04: "the saw when the helix can be written"): written `ramp helix=12`, it rises through the cycle and falls at once, where it fell back over the last step before. Its notes and events are unchanged; its values move (the event snapshot's values hash).
- A held pitch term drawn by chance or alternation (`<a b>`, `?`) is drawn per lap where it is added to a pitch, as it is where it is read; no example sounds different.
