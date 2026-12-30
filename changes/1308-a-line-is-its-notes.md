### Changed

- **A line is its notes** (#1308, decision 152): what reads a line of chords reads what it plays. `over=`, `on=`, a figure and a processor's main argument hear chords spliced by name (`&I &IV`), inverted, led and voiced, where they read other notes or none before. A piece that read such a line through the warning "aren't entries" now plays its chords.
- **`on=&line` over a melody follows it**, a note at a time, where a line with steps of its own gave its lowest number all along: `&c from harmonizer &roots` moves with the roots.
- **`lead`, `each` and `tie` go with a line** that is spliced, and `lead` and `each` hold under a finer line in a sum or a product (#1298).
- A whole number past 2, named, in a product (`&k 5`, `[&line * &k * &v]`) warns that it is a gain and how to transpose (#1301).

### Fixed

- **Processors chain by `from`** as they do by `through` (#1301): `&c from harmonizer &r`, then `&a from arpeggiator &c`.
- A turn is kept in `play=&tune[>>1]`, dropped before, and in a processor's main argument, `from arpeggiator &c[>>1]`; `on=&c[>>1]` is an error that says what to write.
