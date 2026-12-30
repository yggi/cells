### Added

- **A named sum with a line of notes in it is a line of notes** (#1308, decision 153): `&c [&shape + &roots]` or `&c [&chords + 12]` plays, in a mix, as its parentheses do, and is read, turned, spliced and voiced as any line: `over=&c`, `on=&c`, `invert(&c, 1)`, `from arpeggiator &c`. It was an error. A sum of plain numbers stays a value (decision 079). For a frontend: such a cell compiles to a line whose `plus` holds what is added to each note.
