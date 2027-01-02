# Index

The full hierarchy of `docs/`. Start with [MEMORY.md](MEMORY.md).

- [MEMORY.md](MEMORY.md) — entrypoint: the project, the family, the map, the cheatsheet, decisions
- [architecture.md](architecture.md) — what lives where in the engine, and how text becomes events
- [testing.md](testing.md) — what the language's tests promise
- [api.md](api.md) — the API a frontend runs and asks cells with: three layers, seven entry points, the ledger of what the frontends reach by a module path

## language/

- [language/overview.md](language/overview.md) — the map, and a whole piece
- [language/cell.md](language/cell.md) — the anatomy of a line
- [language/foundations.md](language/foundations.md) — a piece's ground: tempo, meter, tonic and key, the two wheels side by side
- [language/braid.md](language/braid.md) — generators, picks, slices, shifts
- [language/tables.md](language/tables.md) — `over=`, `shift=`, `scale()`
- [language/time.md](language/time.md) — `step=`, `loop=`, meters, laps, selectors
- [language/tuning.md](language/tuning.md) — grids and note names
- [language/free.md](language/free.md) — `free()`
- [language/mix.md](language/mix.md) — mixes and the sound card
- [language/sound.md](language/sound.md) — voices, envelopes, volumes
- [language/midi.md](language/midi.md) — MIDI cards: `map=midi`, a piece's MIDI channels
- [language/processors.md](language/processors.md) — processors of events over `&in`: the Arpeggiator, Sequencer, Transpose and Tape echo, their contract, and the profile a native reader needs to play them
- [language/physics.md](language/physics.md) — motors, belts, tape, resonators, FM
- [language/display.md](language/display.md) — titles, tags, labels, `show=`, loudness (the loudness check's `trim:`)
- [language/plugins.md](language/plugins.md) — a piece's own `show=`: a block of code in the piece
- [language/plugin-wire.md](language/plugin-wire.md) — what a plugin-fragment's code is handed for its arguments: the wire grammar, version 1
- [language/kinds.md](language/kinds.md) — what a cell is: every cell's one kind, the ordered rules that decide it, and the relations that are not kinds
- [language/laws.md](language/laws.md) — the language's laws: each property stated, its test, what it covers, its field; the invariants among them; the conjectures (decision 083)
- [language/style.md](language/style.md) — a style: `map=style`, the table of axes, a value read by name (`&x[slot]`)
- [language/use.md](language/use.md) — `use &bd, &sd from gm_kit`, `use * from …`, `use &x`: a fragment's lines taken by its id, the resolver, the lockfile
- [language/canonical.md](language/canonical.md) — the canonical spellings: what Normalise writes
- [language/reference.md](language/reference.md) — every form the parser reads, generated from it
- [language/bytecode.md](language/bytecode.md) — the core as bytecode: its layout, opcodes, words and profiles (decisions 139, 157)

## Directories

- [decisions/](decisions/) — one record per decision; the one-line list is in its README; MEMORY.md names the few that shape any change
- [notes/](notes/) — the long threads the code cites: the folder, nets, the scalogram, the disassembler, the ratchet, multiscale, conversion, the canonical table, the corpus, the groove measure, open fragments
  - [notes/README.md](notes/README.md) — what a note is, its header, when it is written and when it is deleted (lifted from Cell studio)
  - [notes/10-language-pass.md](notes/10-language-pass.md) — the language pass: the invariants, Strudel and dough, the four primitives (moved from Cell studio)
  - [notes/10-examples-pass.md](notes/10-examples-pass.md) — the examples pass: drums on a kit, no extra mixers (moved from Cell studio)
  - [notes/571-style-at-every-scale.md](notes/571-style-at-every-scale.md) — style at every scale: what counts as a step from pitch to generations, held between boring and confusing; how fast each axis moves; sections as filters on the style's LFOs; where it leads, a radio station and a century (#571, #576)
  - [notes/radio-walkers-measured.md](notes/radio-walkers-measured.md) — the radio's drift measured on E30's columns: Jambot's reflected walk against the radio as cells writes it (a stationary jitter around a home, at six octaves too), and what the choice is (#571 step 4, #576 rung 2, yggi/jambot#617)
  - [notes/539-axes.md](notes/539-axes.md) — the axes of style space measured: their correlations, the presets' spread by principal direction, and what merging articulation and energy or adding brightness does to the presets' gaps and the library (`tools/axes.ts` @ 39048157, retired with #572; #539)
  - [notes/572-axes-atlas.md](notes/572-axes-atlas.md) — an atlas of 42 genres placed by hand: what each set of axes (v0.21's, drive, bite with the mode, bite with mood: the one taken) confuses, its gaps, and each of the 16 corners' nearest genre, for #572 and #542 (`tools/atlas.ts`)
  - [notes/644-reach-in-a-query.md](notes/644-reach-in-a-query.md) — a reach in a query: what reading a point's reach would change, four ways to measure it (not read, a window, a hinge, a missing axis as the whole reach) on the forms placed by idiom, and a recommendation (`tools/coverage.ts`, #644, #371)
  - [notes/22-open-fragments.md](notes/22-open-fragments.md) — open fragments: a fragment that leaves `&bar` and `&key` to the host, four options measured on three cases, and a recommendation (`tools/open-fragments.ts`, #22)
  - [notes/gate-node.md](notes/gate-node.md) — the gate node: what a gate gates, kits and MIDI as receivers, ports and bands (moved from Cell studio)
  - [notes/95-chord-in-force.md](notes/95-chord-in-force.md) — the chord in force: how a line reads the chord sounding, four options measured on Jambot's E33 bars, a proposal (`tools/chord-in-force.ts`, #95)
  - [notes/380-what-sounds.md](notes/380-what-sounds.md) — what sounds: the six places that answer "is this heard?", what an out is, three kits, what has a spire; one model proposed, an out a card's entry on either card, and what it subtracts (#380)
  - [notes/441-compile.md](notes/441-compile.md) — the compile tool scoped: which sugar rows de-sugar mechanically, why names are not free (draws, drums), why compile's fold is not Shorten's, what it promises; decision 069 proposed (`tools/compileprobe.ts`, #441)
  - [notes/288-full-chain.md](notes/288-full-chain.md) — the full chain, fully fragmented: the repository, the workbench, what the conductor sends, the performer and the Muse, written out; three probes of `use`, three times a name is bound, named `use`, one model for every voice, what is tied to Jambot, and the rungs (#288)
  - [notes/315-score-and-rig.md](notes/315-score-and-rig.md) — the score and the rig: what the conductor sends, what each client plays it on (performers, instruments, cards, by `use * from band`), cells rendering the sound for both, Jambot solo as one host and one client, Cell studio's editable rig, the rungs and the questions (#315)
  - [notes/405-association-in-the-text.md](notes/405-association-in-the-text.md) — a fragment's association in its text: on a declaration line a copy doesn't take, `style=( … )`, derived as its signature is; every seed fragment written so, how it maps across the usages, and what the hash is for (#405)
  - [notes/1029-lap-engine.md](notes/1029-lap-engine.md) — lap ends, part 1, the engine: every rule as `value(i)`, the inner phase (between two values: hold, ramp, smooth) and the outer (beyond them: error, rest, edge, circle, mirror, helix), the recursive rules, waveforms from `0 1`, the meter as the same lookup on time, where the code answers it today (#1029, epic #1027)
  - [notes/1030-lap-sugar.md](notes/1030-lap-sugar.md) — lap ends, part 2, the syntax: what a cell declares (clock, reading, ends, turn) and what a reader sets (`over=&t%n`), every combination, the seams measured, `%n` against `$`, one piece in the proposed syntax and today (#1030, epic #1027)
  - [notes/1033-tower.md](notes/1033-tower.md) — the tower: a position as a mixed-radix number (bar.beat.pulse, h.m.s, octave.degree.alter) from one function, a dot accessor for its digits (`&bar.beat`, `&tune.degree`), positions written as digits, and where lap ends meet multiscale (#1033, #1027, #51)
  - [notes/418-core-grammar.md](notes/418-core-grammar.md) — the core grammar: every form of the reference as core (shift with carry, dilate, look up, combine), sugar (its rewrite, checked by S1 in `src/engine/core.test.ts`) or outside; the ramp as a fifth; ruled as decision 068 (#418)
  - [notes/modular.md](notes/modular.md) — modular synthesis: a patch is a piece; each module in cells today, the reference piece written flat and as a patch, what the probes found, one law (a parameter on an instrument is its voices'), the rungs to module fragments, jacks and dragged cables, and the questions
  - [notes/643-migrate-inventory.md](notes/643-migrate-inventory.md) — Migrate's and Normalise's retired forms: each of the 19 rules, the form it serves, where the compiler still reads it, what still writes it (one: the seed band), and the order to remove them in (#643)
  - [notes/648-meter-finder.md](notes/648-meter-finder.md) — a meter found from onsets, its first rung: what it finds on four benches (the examples, a synthetic one of every grouping and swing, the Groove fixtures, the MIDI library) and what it can't know (`tools/cycles.ts`, #648)
  - [notes/meter-fragment-refined.md](notes/meter-fragment-refined.md) — the meter fragment refined: named points and offsets, the common meters only with each style's meters apart (`funk_meter`, `swing_meter`), `&grouping` and `&swing` dissolved into the head; what it does to Jambot and Cell studio (a proposal)
  - [notes/groove-measure.md](notes/groove-measure.md) — swing, agogic and accent measured in the Groove MIDI Dataset, per style and level (`tools/groove.ts`, #19)
  - [notes/swing-research.md](notes/swing-research.md) — swing on several levels: the research, the drums' beat shapes, and a tree of proportions in the meter cell (#18)
