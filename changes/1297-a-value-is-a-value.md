### Added

- **A value is a value** (decision 151, #1297, law L33): a number that moves takes any cell that has a value, however it is written. A line turned (`lpf=&k[>>1]`), read through a table or scaled, a sum (`&cut [&g * 2700 + 300]`, `lpf=&cut`), an envelope in a sum and a product of levels (`map=amp`) play as the same values in a plain line, or are an error that says what to write. Of 190 combinations measured, 31 played something else and said nothing, and 79 were errors.
- **More of a sound moves:** `gain=`, `glide=`, `begin=`, `end=`, `distort=`, `crush=`, a ladder's `drive=`, `compressor=` and its four settings, `delayfeedback=`, and `delaytime=` over a range, `delaytime=.1..0.3 * &k`, which glides as a tape's head does (#1132). A knob on the grit, the drive, the compressor or the echo is live (`LIVE_KNOBS`). A number that stays as written says why, and what moves instead.

### Changed

- **A sum of values isn't held at 1** as a level or as a parameter's value; a range still reads it as a share, 0 to 1. **What breaks a piece, and its migration:** `&pad * &fade` with a `&fade` summing past 1 is louder there. Scale its terms so they sum to 1. No example or seed has one.
- **A gate's `level=` reads a plain line as its values** (`level=&k`, `&k step=2 .2 .8`), where it was an error or a pitch, and takes a range, `level=.2..0.6 * &g`, which it ignored.
- Plain lines multiplied alone (`&k [&a * &b]`) in a number's place are an error where `pitch=` and `swing=` played something else: write `map=amp` on them.
- **What a frontend sees at its next pin:** a factor of `paramCells`, of a swing or a bend may be a name the compiler gives a turned or offset line, not one the text declares, so a frontend that looks a factor up in the text allows for none; `MOVING_PARAMS` and `LIVE_KNOBS` are longer. The bytecode's dictionary is the same.

### Fixed

- `lpf=&k` with `&k [&g * 2700 + 300]` held the filter at 1 Hz; `&k[>>1]` as a parameter's value played unturned; a turned level in a mix climbed by 12 a lap.
- A voice that sounds alone (`[&v * .5]`, no notes) plays at its own `gain=`, where it was at 1. No example has one; five kits of the seed (`drumkit`, `brothers_kit`, `ensemble_kit`, `hypercell_kit`, `wales_kit`) do, when a member sounds with nothing played on it, and their native vectors moved.
