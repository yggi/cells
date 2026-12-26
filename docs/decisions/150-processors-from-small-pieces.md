# 150 · Processors from small pieces: a template's main argument is what comes through

**Date:** 2026-12-25 · **Status:** the direction accepted (the owner, 2026-12-25: "I am all for making processors library fragments, but we should strive to make them small and general. unix-philosophy. combine bigger constructs from small, general-purpose components"); the rules below proposed, built · Issue: #1291

*Read with [143](143-processors-as-templates-of-lanes.md) (processors as templates of lanes), [148](148-a-processor-on-a-voices-line.md) and [149](149-a-mix-is-a-place.md) (`through`), [065](065-fragments-take-arguments.md) (a template's main argument) and [067](067-a-module-after-its-voices.md) (modules).*

## Context

The processors of events were pages of a document that each frontend kept a copy of, so no example could use one.
Each page was a whole machine: stand-ins, a level, a voice and a MIDI card around one or two lines that did the work.
The parts they shared (the root of the chord held, the accent on a lap's first hit) were written out in each, and the Chords page did three things at once: built a chord, led its voices and turned it over.

## Decision

1. **A processor in the library is a small template that does one thing** (`fragments/processors/`, the facet `processor`): `&arp from (&clock, &gate, …) &in`. What it works on is its main argument. It names no level, voice or card.
2. **`through` gives a template what comes through as its main argument.** What that stands for is read from how the template reads it, never from its name (I10): as a value (`over=&in`, `step=&in`, `invert(&in, 1)`) it is a harmony; as a term of a mix, or what a tape or a resonator hears, it is what sounds. A template over what sounds is one of notes where it moves their pitch, else one of sound.
3. **What the template leaves out, `through` puts to it:** the level of what came in, and the piece's voice where its head is a line.
4. **Modules are processors.** `lowpass`, `highpass`, `bandpass`, `lowpass24` and `amp` have a main argument that is a term of a mix, so they go on a `through` as they are.
5. **A bigger processor is a chain, or a fragment made of small ones:** `step_sequencer` is `lane` on `chord_root`; `euclid_sequencer` is one line of hits with `chord_root`, `lap_walk` and `first_accent`.
6. **The pages stay** in processors.md, for a host that plays the keys, a score or a device through one: the contract's stand-ins, a voice and a card around the pieces. A page over stand-ins is taken by `through` as before.

Three gaps the pieces met are closed for every template:

- **A figure's kind and laps, and a line's words (`gaps=&g`, `each=&e`), may be a cell that is one number,** filled as the piece is built, as a euclid's arguments are (decision 101). So they can be a template's arguments.
- **An argument keeps its default's reading** (`hold`, `ramp`) where it writes none, as it keeps its attributes: `transposer(shift=5)` stays a held line.
- **A chord held over many steps is struck once** by what `through` gives it to. It was struck again at each step of the grid its notes were read in, by any processor stepped by `&in`.

## Why

- **One thing each,** so that a chain says what happens in the order it happens, and a piece can take the one it needs.
- **The main argument,** because it is already what a fragment works on (`from walking_bass &harm`, `from lowpass [&saw]`). A pipe needs no contract beside it.
- **Read from its use:** a main argument has no default line, which is where decision 143 reads what a parameter stands for.

**Why not** the pages as fragments, as they were: each would carry a level, a voice and a card that a piece already has, and no two would share a part.
**Why not** one processor with more arguments: harmonizer, voice leading and voicing are useful apart, on a harmony that is already chords.

## Consequences

- The six processors over the keys, rebuilt from the pieces, play the same notes over the native vectors' timeline: same starts, ends, pitches and levels. Their cores name more cells and their controls have new addresses, since a control stands on a cell of its own: `arp_gate/param:value` where it was `arp/param:legato`.
- A host that keeps a page under a library fragment's id (`arpeggiator`) resolves its own first. If that page takes the fragment of the same id it takes itself, an error: keep it written out (`expand`), or under another id.
- No word is added to the bytecode's dictionary.
- A chord line that reads another (`&a from arpeggiator &chords` where `&chords` is itself `from harmonizer`) isn't read as a table yet, so two processors of a harmony are chained by `through`, not by `from`: a follow-up.
