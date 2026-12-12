### Fixed

- Normalise reaches one text in any order for a piece that names several cells of one fragment inline (#1129's patches, law L15): the line that takes them, `&strike, &snap from envelopes`, lists them in the order the piece first reads them and stands before the first of those reads. It was written in the order its rewrites happened to run, so Zelluläre Aktivität, Hypercell, Cellular Brothers and 42wales each reached four or five texts. No piece's sound changes.

### Repository

- `main`'s slow tests pass again after #1135: 42wales is in the fold ratchet's baseline and Hypercell's score is recorded at 1736 (from 1573, its move onto patches); the symmetry test sets a patch's head attributes before its `from`, and lists Hypercell, Cellular Brothers and 42wales out of expand × transposition's reach (a patch's heads several to a line).
