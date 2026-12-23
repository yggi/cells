### Added

- **What each processor on a voice's `through` gives out** (#1291): `stageNotes(plan, from, to)`, each note with its voice, its processor (`stage`: its place among the `through`s, its id, and the note's key), its start and its end; the last one's are the voice's own. As it plays, `probe('stages')` on the live player and the shell adds them to `onsets()`, each with its `stage` (`NoteOnset.stage`); `probe(true)` gives what it gave. Three voices of three processors cost about .06 ms a block of 128 frames, and nothing unless asked.
- **A tape head's filters and sends move** (`&near read=&tape lpf=200..3000 * &k`), as a mix's do, where they had to be numbers.
- **A tape head's compressor takes `compressorkey=`**, an echo ducked by what it echoes: `&near read=&tape compressor=-40:8 compressorkey=&dry`.

### Fixed

- A resonator nothing strikes, driven by a mix (`excite=`) or by another it is coupled to, moves its `lpf=`, `ring=` and sends where cells move them. It stood where they began. No example has one.
