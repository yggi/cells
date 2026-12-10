# 131 · Engine, patch, part: an instrument's sound is its patch, its panel the patch's signature, a part's head its `loop=` alone

**Date:** 2026-12-10 · **Status:** accepted (the owner, 2026-12-10, on #1129: "engine-patch-macro is just the right perspective"; "engine/patch/part as proposed. this might also be useful for Jambot"; "up to 8 (macro) knobs per patch as a guideline, no hard artificial limit") · Issues: #1129, #1131, #1132, #1133, yggi/cell-universe#160

*Amends [123](123-the-instrument-interface.md) item 3 (the panel) and [090](090-found-by-style-or-taken-by-name.md) (an instrument with no point). Read with [065](065-fragments-take-arguments.md) (a template's copy and its arguments), [067](067-a-module-after-its-voices.md) (a module's knobs) and [070](070-s1-hears-as-a-listener.md) §5 (a parameter knobs alone hold).*

## Context

#1129 asks for the seed pieces as a score plus instruments, and for a small set of broad instruments that cover several pieces at different knob settings. Two things got in the way.

- **The signature did two jobs.** Decision 065 made a template's optional parameters what a copy can set. Decision 123 item 3 made the same parameters a performer's panel. An instrument broad enough to cover four pieces needs many parameters, and a performer sees them all as knobs.
- **A piece's own patch had nowhere to live but the copy's head.** `&bass s=square loop=A1 from bass(cutoff=.1)` puts the part's tuning and an edit to the sound on one line. cell-universe rebuilds a performance's line from the instrument's id, `loop=C4` and the knob values (its decision 105 item 3, `fromLine`), so the edit is lost: zell's square bass comes back a saw.

A synth has three layers: an **engine**, its **patches** (every setting fixed), and the **macros** a patch puts on its panel. cells had two: the instrument and the copy. The patch layer is expressible already: a fragment can take another with arguments, and pass its own parameters into them.

```
# an engine: its signature is its parameter set
&bass from (&cutoff, &res)
&bass s=saw loop=C2 range=E1..G3 lpf=0..6000 * &cutoff lpq=0..20 * &res env=&(map=adsr .005 .15 .5 .05)
&cutoff .4
&res .2
```

```
# a patch: its settings fixed, its own signature its panel
&bass from (&tone)
&bass s=square from engine(cutoff=&tone, res=0)
&tone .1
```

`&bass loop=A1 from patch` sounds identical to the voice written out (S1, with #1131). `instrumentOf(patch)` gives a panel of one live knob, `bass.tone`, and `from patch(tone=.2)` moves it.

## Decision

1. **An engine** is an instrument fragment whose head it writes itself: a voice, or a head mixing voices (decision 123 item 4). Its signature is its **parameter set**: each optional number is a parameter a patch sets. It carries its reference and its `range=` (decision 123 items 1 and 2). It has no style point.
2. **A patch** is a fragment whose head is a copy of an engine (`&bass s=square from engine(cutoff=&tone, res=0)`).
   - Its settings are written on that head and in the arguments: the settings that make it this sound, fixed.
   - Its own signature is its **panel**: its **macros**, each a knob from 0 to 1. A macro passed to several of the engine's parameters turns them together, each over its own range (`cutoff=&tone, res=&tone`).
   - **Up to 8 macros** as a guideline (a Circuit Tracks patch has 8, and so does a controller's row of knobs), not a limit.
   - A patch may carry a **style point** (amends decision 090): patches are what a style query finds, and a fragment of the library found by style is a patch of an engine.
3. **The panel is the signature of the fragment a part takes** (amends decision 123 item 3, which read it off "an instrument's" signature). A patch's macros are its panel; the parameters of the engine it takes are not. Taken directly, an engine's parameters are its panel. This is how it already compiles: a parameter given by reference is the patch's own cell, so the copy has no knob there (decision 123 item 3, last point).
4. **A part** is a piece's or a performance's copy of a patch, or of an engine where its parameters are enough.
   - Its head writes `loop=` (decision 123 item 1) and what no listener hears, nothing else.
   - It gives its macros' values as arguments (`from zell_bass(tone=.15)`); Keep writes them there (`withKnobs`).
   - Its level and pan are the mix's (`&out map=sample [&line * &bass * .5]`), as a performer's mixer holds them.
   - A sound setting written on a part's head (decision 065 allows it) edits the patch, where a performer that rebuilds the line from its id, `loop=` and the knobs won't keep it. The compiler can't tell an instrument from a module, whose head takes its waveform by design (`&saw s=saw loop=C2 from osc`, decision 067), so nothing warns: a test holds the seed's pieces to it.
5. **`instrumentOf` names a patch's engine** (`engine`: the fragment its first head is a copy of; null for an engine), so a frontend lists patches by engine.
6. **The broad set.** The seed's engines cover the core roles, one or two each: drums, bass, lead, pad, stab, fx. Each piece of #1129 takes a patch of them for each part. Small differences between pieces' sounds may be unified so that they fit one engine (the owner, #1129); the pull request names each one that moves a piece.

**Not yet:**
- a macro's depth of its own in a patch: an argument scaled, or a moving parameter on a copy's head (#1133);
- a drive or crush macro: `distort=` and `crush=` take no range (#1132).

Until then, those are a patch's fixed settings.

**For the frontends.**
- cell-universe needs no change: its `fromLine` takes a patch by id with `loop=C4` and the knobs. Its picker can list patches by engine (`instrumentOf(…).engine`), and its own seed instruments can become patches of cells' engines.
- Jambot finds instruments by style: it finds patches, as decision 090 now has it, and plays them as it did.

## Why

- **The text keeps every layer where it belongs.** An engine says how a sound is made, a patch says which sound, a part says where it plays and how its knobs stand. None of them needs a host's model to be heard as it is.
- **No new spelling.** A fragment taking another with arguments, and a parameter passed by reference, already compile this way, and their knobs are already live (#1131's tests, the scratch patch above).
- **A performer's knob is chosen, not every parameter.** A patch puts its few macros on the panel, as a synth does, however many parameters its engine has.
- **Pieces become presets.** One engine and a patch per sound replace near-duplicate instruments: the library's style-found instruments (`tb303`, `rave_lead`, `square_bass`, `moog` …) are patches of the broad engines in waiting.

## Rejected

- **Every setting a knob** (a waveform as `s=saw..square * &wave`, an envelope as slots): a performer would see a panel of a dozen knobs, and a blend at its end isn't the plain wave to S1. The waveform is a patch's setting.
- **A universe that keeps a part's head attributes:** the patch's identity would live in a line no library holds, and a part moved to another instrument would carry another instrument's settings.
- **A flag that marks which parameters are macros:** two layers in one signature again. A patch is a fragment, and fragments are what the library holds, finds and versions.
- **A hard limit on macros:** 8 is a guideline (the owner).
