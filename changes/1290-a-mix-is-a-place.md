### Added

- **A mix is a place** (decision 149, #1290, law L32): a voice, a tape's head, a resonator, a live input and a mix all play into a mix alike, its line acts on their sum, and whatever names it hears the result. Of the 48 ways to send one into another, 19 did nothing and said nothing: a mix inside a mix onto a tape or a resonator, a head or a resonator through the filter of the mix it is in, a second distortion in series.
- **A compressor on a mix**, on its sum, and **`compressorkey=&kicks`**, which has it listen to another mix: `&duck compressor=-40:8 compressorkey=&kicks [&pad]`, a sidechain. The bytecode dictionary gains the word (326, `e2c86907`); yggi/microcell's follows at its pin.
- **`through` takes a processor of sound** (#1214): `&lead s=saw loop=C4 through chords through tapeecho`, a page whose stand-in is a live input, after the processors of notes.
- **Each sound card an output** (#1284), up to 8 on one clock: `createLivePlayer({ cards })` gives each a node (`player.cards`), `pieceAudio(…, { cards: true })` and `createRenderer(…, { cards })` its frames. Without `cards` a host hears their sum, as before.
- `pan=` on a mix is a balance of its sum, where it warned and did nothing.

### Changed

- **A tape and a resonator hear a mix at its written level once.** A mix's levels under 1 counted twice for them, so `&mix [&a * .3]` was recorded at .09. A piece that records or resonates a mix is louder there; to keep the old sound, give the reader a mix of its own, `&send [&mix * .3]` and `write=&send`. The examples soundtape, worn, sympathy, fiveto12, resonanz and testtones do, and sound as they did.
- `CompileResult.rings` replaces `returns` and `resonances`: every head, resonator and live source, with the mixes it comes through. A tape no longer lists its heads' processors.
- `motions`, `motionsOf` and the renderer's `move` replace `tunings`, `bodyTunings` and `tune`.
- A sound that goes round through no tape (a resonator driven by a mix it plays in, a compressor keyed by what it feeds) is an error on the line that closes it.

### Removed

- `ResolvedCell.inherited`: an instrument's parameters are read from the note's stages (`Played.through`) alone. An event of a voice behind an instrument no longer carries a copy of them in `params`.

### Fixed

- Two sound cards each keep their own `postgain=`: the first one's was used for both.
- A line heard two ways, dry and through a filter, was two outputs with one id, and one of them went silent where a tape recorded them.
- A module's moving parameter follows a tape's speed, as its voice's does.
