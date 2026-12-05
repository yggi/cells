### Changed

- **`cycle=` is retired; `%` says where a thing comes round** (decision 113, #1027). Writing `cycle=` is now an error that names what replaces it. **A frontend that writes `cycle=` breaks at this pin:** Jambot does, in `packages/engine/src/progressions.ts` and `rhythms.ts`. Rewrite each use by what it did:
  - **On a tap, its bars:** `step=1m cycle=8` → `step=1m%8`, since the bar's own steps are bars. `step=16n cycle=2` → `step=16n%2m`. A count from a cell works the same way: `step=1m cycle=&bars` → `step=1m%&bars`.
  - **On a turning table, its laps:** `step=cycle(&theme) stride=2 cycle=2` → `step=cycle(&theme)%12 stride=2`. The `%` counts the clock's own steps: laps × table length ÷ stride.
  - **On a table read through, a bound on the lookup:** `&wheel cycle=1 0 4 7` read by `over=&wheel` → `over=&wheel%1` on each reader. `cycle=0` → `%0`, the first entry.
  - **On a grid, its size:** `&g cycle=19` → `&g map=edo(19)`.

  The examples, fragments and docs are migrated, and none sounds different (the event snapshot is unchanged).

### Added

- **`%n` after a clock** comes round after n of its own steps (`step=cycle(&theme)%12`), or on a tap after n bars (`step=16n%2m`). A turning table's turns begin again with it.
- **`over=&t%n` bounds a read past a table's end, per reader:** it climbs n laps, then comes round. `%1` is the circle, `%0` the first entry.
- `ResolvedCell` loses `wrap` and gains `bound` (the reader's lookup bound, on the unnamed copy `t%n` that a bounded reader reads through) and `restart` (the clock's `%n`). `CellDecl.cycle` is now `bound`, and a clock's `%n` is `StepSpec.restart`.
