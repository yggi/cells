### Changed

- **`loop=` is a rate, and only a rate** (#1027's (a), the owner, 2026-12-03; option C of decision 068 §4): on k steps, `loop=r` is `step=r·k` and starts the same notes. How a line reads its values is a word of its own: bare, its steps are events; **`hold`**, a held signal that starts no notes; `ramp`, a ramped one. A voice's `loop=C4` is its frequency, and so is a wave's (a braid at 20 Hz or more: a waveform, or FM in a pitch sum); a meter's, a mix's or the sound card's `loop=` is a rate alone. None of them takes a word. Migration: a `loop=` line of steps or a generator below 20 Hz that isn't a voice, a meter, a mix or the sound card, and has no `ramp`, adds `hold` after its name (a vibrato `&vib hold loop=5 0 .1 0 -.1`, chord changes under a melody, a slow `pitch=&(hold loop=&bar*3 …)`). Without it, such a line in a product with a voice starts notes at its rate. The examples, fragments and docs are migrated, and none sounds different.

### Added

- **`hold`**, on `step=` as on `loop=`: `&changes hold step=1m 0 5` holds as a `loop=` line did. With `ramp` it is an error (one reading).
- **`setReading(source, name, 'hold' | 'ramp' | null)`** in `@yggi/cells/edit`: a line's reading, one slot, as `setTiming` sets its clock. A frontend that switched a line to `loop=` to make it a signal writes `hold` with this instead.
