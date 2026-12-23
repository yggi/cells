# 149 · A mix is a place: what plays into it is summed there once, its line acts on that sum, and whatever names it hears the result

**Date:** 2026-12-23 · **Status:** accepted for building (the owner, 2026-12-23: "A mix is a place, all five steps"), built; the level a named mix is heard at (point 3) is proposed · Issue: #1290 (takes in #1214 and #1284)

*Amends [067](067-a-module-after-its-voices.md) (an instrument is a module after its voices), [116](116-a-tape-in-three-parts.md) (a head's processors), [114](114-a-compressor-on-a-voice.md) (a compressor) and [148](148-a-processor-on-a-voices-line.md) (`through`).*

## Context

Sound comes from five kinds of cell (a voice, a tape's head, a resonator, a live input, a mix) and is used in eight ways (played on the card, through a filter, grit or a compressor, sent to the room, recorded by a tape, driving a resonator, panned).
Each pair had been built when somebody asked for it.
Of the 48 pairs, 19 failed, and all of them silently: a mix inside a mix never reached a tape, a head's sound skipped the filter of the mix it was in, a second distortion in series was dropped.
A mix's written level counted twice where a tape or a resonator read the mix.

## Decision

1. **A mix is a place.** What plays into it is summed there once; what its line writes (filters, grit, a compressor, `pan=`) acts on that sum; and whatever names it (a card, another mix, `write=`, `excite=`, `compressorkey=`) hears the result.
2. **Every source goes everywhere.** A voice, a head, a resonator, a live input and a mix are all sources, and every reader takes any of them. The table of the 48 pairs is law L32.
3. **A level written in a mix counts once**, for whoever reads it. A tape or a resonator that should hear a mix quieter than the card does reads a mix of its own: `&send [&dry * .3]`, `write=&send`.
4. **A compressor on a mix** acts on its sum, and **`compressorkey=&kicks`** has it listen to another mix: what plays in `&kicks` pushes this one down, a sidechain.
5. **`through` takes a processor of sound**, a page whose stand-in is a live input: `&lead s=saw through tapeecho`. The voice's sound goes in where the input's did, and what the page plays is heard where the voice was. Processors of notes come first, those of sound after.
6. **A card is an output.** Each `map=sample` cell is one, up to 8, all rendered on one clock; a host asks for them apart (`cards`), and gets their sum as before when it doesn't. A card has its own master and its own echo and reverb.
7. **A loop of sound goes round through a tape**, which delays it, and is an echo. Round through none it is an error, on the line that closes it.

What stays as it was: a note's pitch, level and envelope are the note's, read at its start, so a level that moves through a mix with grit is each note's own and not the sum's.
A send's return (`room=`, `delay=`) sounds beside the mix, on the card, so a filter on the mix doesn't act on it.

## Why

- **One rule for a table of special cases.** `places.ts` says what reads what in under a hundred lines, and the renderer sums, processes and passes on, the same for every source.
- **Linear things stay where they are cheapest.** A filter on a sum is the sum of the filtered, so it runs on each sound's own chain and the stems still sum to the mix. Only what isn't linear (grit, a ladder, a compressor) makes the sounds meet first.
- **The compressor's key is a mix,** not a voice: a mix is the one thing that can hold any of them.

**Why not** keep the level counting twice: it was nobody's intent, a mix read by a card and by a tape were two different sums, and no text could say the plain one. It is one line to go back: write the quieter mix.
**Why not** an error for each pair that failed: every one of them reads as what it should do.

## Consequences

- A tape that records a mix, and a resonator driven by one, hear it at its written level, so louder than before wherever that level is under 1. The six examples that did carry a `&send` mix and sound as they did, within −200 dB.
- `ResolvedCell.inherited`, `CompileResult.returns` and `.resonances` and a head's own processor list are gone: `CompileResult.rings` lists every head, resonator and live source with the places it comes through, `Played.own` a note's own moving parameters.
- `tunings`, `bodyTunings` and `tune` are `motions`, `motionsOf` and `move`: whatever moves on a place or a ring, not a tuning alone.
- Two cards each keep their own `postgain=`; the first one's was used for both.
- Outputs have ids of their own: one term heard two ways (dry, and through a filter) was two outputs with one id.
