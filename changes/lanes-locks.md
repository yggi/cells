### Changed
- **Lanes carries a device's locks** (#1332): the Lanes processor (processors.md) has cutoff, resonance and send lines on its first lane's clock, a value or a rest a step, read by the voice every lane plays (`cc74=`, `cc71=`, `cc91=`), as the Sequencer's are; a rest sends nothing, so unlocked it sends no controller at all. Its vector `processor-lanes` moves; no example changes.
