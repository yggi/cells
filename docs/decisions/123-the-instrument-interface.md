# 123 · The instrument interface: a reference, a range, a panel of live knobs

**Date:** 2026-12-08 · **Status:** accepted (the owner, 2026-12-08, on #1076: "keep the voices on their keys, as on a real instrument, but give an absolute (tuned) interface … it should just not be ugly"; on #1074: "let's try them live, without explicit free(). we can fall back to it if we run into problems"), built (items 1 to 6; 4 by #1085, 5 by #1086) · Issues: #1076, #1074, #1077, yggi/cell-universe#160

*Amended by [156](156-every-number-moves.md): a knob is also live through a curve, a depth and an offset, in an envelope's time and as a level in an instrument's mix.*

*Read with [122](122-controls-and-takes.md) (a played `free()` is a cell the host holds), [075](075-a-name-is-only-a-name.md) (an interface is declared, never inferred), [065](065-fragments-take-arguments.md) (a template's copy and its arguments) and [067](067-a-module-after-its-voices.md) (a module's knobs, shares from 0 to 1).*

## Context

A score part played on an instrument it wasn't written for lands on the right keys only by convention. A voice's `loop=` is both its register and the note its 0 plays. The import writes parts "as semitones from C4", and a frontend forces `loop=C4` on the copy it takes (cell-universe's `through.ts`). Three of the four seed scores cell-universe wants keep their tonic only in their voices (`loop=A1`), so swapping their instrument transposes the piece.

Most of the interface exists already (cell-universe, checked at v0.35.1):
- a template's optional parameter is a knob (`&synth from (&cutoff)` with `lpf=70..4800 * &cutoff`);
- a piece passing its own `free()` (`from synth(cutoff=&k)`) holds it;
- the head's `loop=` before `from` is an absolute interface: it replaces the instrument's register.

What's missing is saying so, reading it without parsing, and moving a knob without a `free()`.

## Decision

1. **An instrument's reference is the note its 0 plays**: each voice's `loop=`, or for a `sound(…)` voice the pitch it plays at. `instrumentOf(text)` reads it (its Hz, the MIDI note nearest it, the cents above that note, its name), so no frontend parses it. **A piece plays an absolute part by the head's `loop=`**: `&bass loop=C4 from tb303` plays note 0 at C4 whatever octave the instrument keeps. The voices stay on their own keys, as an instrument's do; the piece tunes the copy, as a hardware instrument's reference note does.
2. **An instrument's range** (where it sounds good) is `range=E1..G3` on its head: two note names, low to high. A frontend chooses a part's octave by it. It sounds nothing, as `part=` and `label=` don't. `instrumentOf` reads it as MIDI notes and says when it isn't two notes, low to high. It is optional, and none of the seed instruments writes it yet.
3. **An instrument's panel** is its signature's optional parameters with a number for their default (decision 075: an interface is declared, never inferred). Each one is a **knob**: on every copy a piece takes, with or without a `free()` written there.
   - **Live where it multiplies a moving filter or send** (`lpf=70..4800 * &cutoff`, the voice's or an instrument's `lpf=` … `bpq=`, `delay=`, `room=`). A renderer turns it (`knob(cell, value, at)`) as a played `free()` is set (decision 122): from the next 32-frame block after `at`, on the note that rings (its points; an envelope's peak from the next note) and on every note after it, ordered by time. What it multiplies moves by the value over the number written, so a knob is a cell holding another number, exactly.
   - **Built otherwise**: one that moves anything read as the piece is built, or one nothing moves. A knob written 0 is live like any other (#1096, the owner, 2026-12-09: "0 should stay live"): realize lays each note's track as it plays (at its range's bottom) and, beside it, the track with that knob at 1 (`unit`), which the renderer scales by the knob's value. Moving it compiles the piece again and swaps it at `keepBeat`, as a built `free()` does. `instrumentOf`'s panel and `knobsOf` say which, and why.
   - **Its address is `copy.param`** (`bass.cutoff`, #1077's twin for knobs). A compile result's `Take` names the cell that holds each (`knobs: { cutoff: 'bass_cutoff' }`).
   - **Held, then kept.** The host holds the value (`turned()`), and a load keeps it while its number is written as it was (the player, #1088); Keep writes it into the copy's `from` arguments (`withKnobs`: `from synth(cutoff=0.15)`), the argument replaced where the line gives it, else added. Revert drops it. The text stays the truth, and decision 122's law holds for knobs: a knob turned before the piece plays is the piece with it written.
   - **A parameter given by reference** (`from synth(cutoff=&k)`) is the piece's own cell: its `free()` is the control, and the copy has no knob there.
4. **An instrument of several voices** (hypercell's hook on two detuned saws) is a head that mixes them: `&hook [&sawA * .5, &sawB * .5]`. A note line times the head plays each voice, at its gain in the mix (a mix head did this already; with `map=sample` the head is a sound card). The head's `loop=` is the reference of its first voice and moves every voice by the same interval, so their intervals stay as written; `instrumentOf` reports each voice's reference. Built (#1085): no piece wrote a `loop=` on a mixing head, so no piece moves.
5. **The conformance case** is an ensemble: a score in absolute parts with a key (drums, bass, chords, lead) and an instrument for each, at three registers at least, each with a panel of 2 to 4 knobs. Every instrument plays every part of its role in tune, and each knob changes the render measurably at its two ends. Built (#1086): the example `ensemble`, D minor, on four seed instruments in `fragments/instruments/` (`ensemble_kit`, `ensemble_bass` at C2, `ensemble_keys` of two voices at C4, `ensemble_lead` at C5), each with two live knobs. They have no style point: a fragment is found by its style or taken by its name (decision 090), so no query finds them and nothing Jambot plays moves (the owner, 2026-12-09: a style is a goal for relating fragments and finding them, not a rule). `ensemble.test.ts` holds the bounds: each pitched part on each pitched instrument at the copy's `loop=` within 1 cent of a sine there, each voice at its own interval from the first; each knob at .05 and at 1 at least 2 dB apart in some octave band within two octaves of the spectral centroid (one holding −40 dB of the whole at least). The four seed scores written in this form follow it.
6. *(Replaced by [decision 143](143-processors-as-templates-of-lanes.md)'s point 7, #1264: a template's sliders are each copy's controls, kept as the copy's own lines.)* **A `free()` written inside a fragment's body** was said, as a warning on the `from` line that takes it: its span is the expanded text's, so no host can hold it and Keep would write it in the wrong place. The warning says to declare a parameter and pass the piece's own `free()`. A warning, not an error: no seed fragment writes one, and a piece that takes one still plays.

**The fallback** (the owner's): if live knobs without a `free()` run into problems (a host can't tell which knobs are live, a knob's turn and a load fight, a frontend needs a range a share doesn't give), a knob is live only where the piece passes `free()`, and item 3's knobs are built. What would make us take it is one of those, found by a frontend.

*Amended by [131](131-engine-patch-part.md) (#1129, 2026-12-10): the panel is the signature of the fragment a part takes. A patch takes an engine with its settings, and its own signature, its macros, is the panel; the engine's parameters are not.*

## Built here

- `instrumentOf(text)` (`src/engine/instrument.ts`): heads, references, range, panel (each knob live, or why not), problems. It reads all 29 instruments of the seed library (`instrument.test.ts`).
- `range=` in the attribute table: a word, read by `instrumentOf`, sounding nothing.
- `Take.knobs` (`src/engine/use.ts`); `knobsOf(result)` and `withKnobs(source, result, held)`.
- The renderer's `knobs`, `knob(cell, value, at)` and `turned()` (`src/engine/render.ts`): a note's track on a knobbed parameter is laid scaled by the knobs in force at its start; a turn lays the note in force again from the turn on, and every note laid after it. A render in chunks is the render whole.
- The warning of item 6 (`src/engine/compile.ts`).

No event changes, so no example's snapshot moves: a knob is the renderer's, on the tracks realize already lays.

## Why

- **The voice keeps its keys.** A reference read, not rewritten, keeps an instrument what it is, and the head's `loop=` already says "play this on C4". Nothing new to learn for the absolute case, only a way to read the relative one.
- **A knob is a parameter.** Decision 075 declared interfaces; decision 067 made modules' knobs shares. A template's optional number is already the knob: making it live costs no spelling.
- **Scaled, not re-realized.** A knob multiplies a range's share, so turning it scales what lies above the range's bottom by new over old. The renderer does that on the tracks it already holds: nothing is laid again by realize, nothing is compiled. A knob written 0 can't be scaled from, so its notes carry their track at 1 beside the one they play (`ParamTrack.unit`, #1096): a host that builds its own voices reads the track as before, and ignores `unit`.
- **The range sounds nothing.** It is advice for a frontend's arranging, like `part=`. A word attribute keeps it in the text, beside the instrument it describes.

## Rejected

- **Rewriting every part to C4** (the import's convention, made the rule): it would move the seed scores' sound and put the tonic in the wrong place, the part instead of the key.
- **`free()` inside the fragment as the knob:** its span is the expanded text's, so nothing can hold it, and the instrument would carry a control it can't keep.
- **A range in the frontmatter:** a piece's own instrument couldn't say it, and `instrumentOf` would need more than the text.
