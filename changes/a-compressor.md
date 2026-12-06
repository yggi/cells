### Added

- **A compressor on a voice** (decision 114, #1055): `compressor=` its threshold (dB), `compratio=`, `compknee=`, `compattack=`, `comprelease=`, Web Audio's DynamicsCompressorNode's settings and defaults, superdough's compressor. cells' renderer plays it after the voice's filters, each chain its own, with no make-up gain. A frontend that builds its own voices (Cell studio's Tone.js chain) plays it once it adds one: a DynamicsCompressorNode after the filters, at the same settings, sounds within a make-up gain of cells' render. No piece writes it yet, and none sounds different.
