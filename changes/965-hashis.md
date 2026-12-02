### Added

- `hashIs` on `@yggi/cells/repository` and `@yggi/cells`, beside `fragmentHash`: whether a recorded hash (`e1:`, `e2:` or `e3:`) is a text's, as it was recorded (#965). A frontend that imported it from `@yggi/cells/engine/use` imports it from an entry point.
- `Recording` on `@yggi/cells/edit` is a value as well as a type: `new Recording(length)` starts a recording, as `engine/capture`'s `Take` did by its module path (#830).

### Fixed

- `lockChanges` names no change for a lockfile entry recorded at an earlier rung (`e1:` or `e2:`) that still checks, as compiling a piece already did (#965, decision 106).
