### Added

- **A generator's argument moves at its lap** (decision 143, point 3; #51 frames 3 and 6): `euclid(&k, 8)` with `&k step=cycle(&hits) 3 5` plays each lap as the call with that lap's value written in, so a pattern mutates; a drawn cell (`seed=4 brown(16, .2, 1..7)`) moves it keyed on the seed and the lap. Before, a stepped cell there was an error ("a stepped one is not yet a form"). An argument that sets the braid's length (euclid's n) still can't move, and says so. Law L31 grows to cover it.
- **`.hit`, a line's hits counted in its lap** (decision 143): `&hits.hit` is `0 1 2` under `euclid(3, 8)`, wherever the first hit falls, a rest holding the hit before it; the lane's first hit, beside `.step`. A line whose generator moves at its lap counts each lap's own hits and entries.

### Fixed

- **A held term that alternates is one value a lap** (`<0 4>`, `[0, <2 4>]` read under a melody): it was read as a chord of every lap's values at once, so `(&tune + &d) * &lead` with `&d hold step=8n <0 4>` played two notes a step. No example played one; the event snapshots don't move.
