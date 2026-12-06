### Added

- **The import writes a harmony** (decision 119, #1066): `cellsFromMidi(smf, title, { harmony: true })` adds `&held`, every note sounding, a stack at each change, in the order struck, for a line to read with `over=&held`; `levels: true` adds `&heldLevel map=amp`, each stack's loudest velocity. Nothing else the import writes changes.
