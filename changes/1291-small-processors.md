### Added

- **Processors in the library, small ones** (decision 150): `chord_root`, `harmonizer`, `voice_leading`, `voicing`, `arpeggiator`, `transposer`, `scale_lock`, `tape_echo`, `first_accent` and `lap_walk`, each a template that does one thing, and `step_sequencer` and `euclid_sequencer`, made of them. A piece chains them with no page of a host's: `&lead s=saw loop=C4 through harmonizer through voice_leading through arpeggiator`. `ofFacet('processor')` lists them.
- **`through` takes any template with a main argument**, and gives it what comes through: the seed's modules too, `through lowpass(cutoff=.3)`.
- **Pipes**, an example of three voices on one line, each through its own chain (#1291).
- A figure's kind and laps (`figure(&order, &octaves)`, `up(&n)`) and a line's words (`gaps=&g`, `each=&e`) read a cell that is one number.

### Changed

- **The pages of processors.md are written with the library's processors.** They play the same notes over the keys, on the same MIDI card. **What a frontend that copies a page sees:** the controls of the Arpeggiator, the Euclid, the Chords and the Scale lock have new addresses, `arp_gate/param:value` where it was `arp/param:legato`, so a kept `arpeggiator(arp.legato=.3)` is `arpeggiator(arp_gate=.3)`. A page kept under a library fragment's id (`arpeggiator`) must be written out (`expand(page, resolveSeed)`) or renamed, or it takes itself. The Sequencer's lane is as it was; its root is `chord_root`'s.
- `fixtures/native/processor-*.json`: the cores and bytecode of the pages moved, their notes didn't (a voice may go by another short name). The dictionary is the same.
- An argument of a `from` line keeps its default's `hold` or `ramp` where it writes neither, as it keeps its attributes. No example or seed plays otherwise.

### Fixed

- A chord or a note held longer than a step, on a voice put through a processor that strikes at each change (Chords), was struck again at each step of the grid. It is struck once.
- A generator's argument that is itself drawn from a cell (`&r step=cycle(&hits) brown(16, &amount, 0..15)`) was an error where its line came after the line it moves.
- A voice whose own line reads the tune's time (`lpf=300..900 * &sweep`, `&sweep loop=cycle(&tune)`) was refused by `through` as a mix with notes of its own.
- `outlineOf`: a voice put through several processors is one part with the heads of all of them, and the lines the compiler adds for a `through` are that voice line's (`origins` says so), no parts of their own.
- `withTake` threw on a control of a fragment's own (one inside a processor, or a template a `from` line takes). It names it in `problems` and writes no take for it.
- `extract` said "not the same" of a line that puts a voice through a processor. It says why it can't be a fragment.
- **For a native reader:** a core keeps its `through`s (decision 148), so `fixtures/native/pipes.json` is the first example whose bytecode a reader without the library can't play whole.
