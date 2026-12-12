### Added

- Three places the live player sets now take a range moved by cells, so their take is written and law L27 holds for them (#1145, decisions 127 and 130 amended):
  - **A gate's performer widths, `accents=0..1 * &k` and `licence=0..1 * &k`**, read at each note's start. `widthsOf(result, plan?)` returns `(output, at?) => Widths`, and `perform` passes each note's start.
  - **A line's own rate, `&key step=4..30 * &k`**, on a line no meter reads: read at each of its own steps and held to the next. A set on such a line, where it is the piece's beat clock, waits for its next step, as a meter's tempo waits for the next 64n.
  - **A body's fundamental, `body=fork loop=434..446hz * &k`**, read as it rings. The compiled cell carries it as `tuneMoves` (its range in hertz and its cells) for the host that rings resonators; cells' renderer doesn't sound stage R3 yet.
- `withTake` writes all three. Over every example, only a bend's depth is left in `problems`, because a set on it is a load.

### Changed

- `loop=lo..hi * &k` on a line (a lap's rate) and on a voice that isn't a body are errors that say what moves instead (`step=`, `pitch=`). Before, the parser refused them, saying "is no rate".
