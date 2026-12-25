### Added

- `setReading(source, name, 'ramp edge')` on `@yggi/cells/edit` (#1180): a line's reading is one slot of four, its steps as events, `hold`, `ramp` or `ramp edge` (a ramp that holds its last step). Setting another reading clears `edge`, as before.
- `collides(text, bench)` on `@yggi/cells/repository` (#879): whether `unionOf(text, bench)` would rename a name, without writing the union. Each text's declarations are read once (the last 512 texts), so 11,594 checks take about 30 ms rather than 1.6 s. Jambot's `collides` can go.
- `notesOf(plan, { to, guides })` (#1158): each note then has `guide`, the guide it comes from or null, and the guides that hold are held as `holdGuides` holds them. Without `guides` nothing changes. Jambot's `guideNotes` can go.

### Changed

- `readOf` plays the reading's own tracks alone (#1158), so reading a plan beside `notesOf` costs one window of its text, not two. What it reads is the same.
- A swing written at 1/2 stays in the compiled piece as a swing that moves nothing (#1103), so a set moves it with no compile: Metronome's swing control is one. Every piece plays as before. **What a frontend sees at its next pin:** a cell's `meter.swing` lists a level at .5, where it left it out, so a frontend that says "swung" asks for a share other than .5 (Cell studio's `cellview.ts` and `meters.ts`). A line at `step=pulse*4` under such a meter also has a clock of its own, `bar:pulse*4`, and a `rate` of 1, as under any other swing, where it had the clock `bar:pulse` and a `rate` of 4: a frontend that reads a line's steps a beat reads both (cell-universe's `sequence.ts`).
- What Strudel writes and cells doesn't read says so, with cells' own spelling (#45): `{0 1 2}%4`, `0 . 1 2`, `0 2|4` outside brackets, a bare `!`, a weight or a speed that is no whole number, and a euclid's arguments as a pattern. They were errors before, worded as an unexpected character.

### Fixed

- An instrument's moving parameters (`&vcf lpf=200..4000 * &sweep [&osc]`) are on time after a load that kept the beat (#1114): they were laid early or late by as much as the tempo had moved the piece.
