# 125 · Programs and controllers: what a voice says to the device it is sent to

**Date:** 2026-12-09 · **Status:** accepted (the owner, 2026-12-09: "can you do 1042 and 1053 in one round?"; the spelling #1042 left to the language, named on #1042 before it was written), built · Issues: #1042, #1074, yggi/cell-universe#157, yggi/cell-universe#160

*Read with [019](019-midi-card.md) (a MIDI card, its entries channels), [064](064-what-sounds.md) (what sounds and what is sent), [122](122-controls-and-takes.md) (a played `free()` is a control) and [127](127-a-set-read-as-notes-start.md) (a set read as notes start).*

## Context

A MIDI card sends notes, velocities and bends. A voice's sound parameters are not sent, because the device makes the sound ([midi.md](../language/midi.md)). So until now nothing went out to recall the device's patch (a program change, with a bank select) or to move its knobs (a control change).

cell-universe keeps cells fragments as patches and sequencers for hardware, and plays performances whose knobs move. Its own engine already sends a device's program before a performance and its knobs as shares of 0 to 1, at most once per voice and knob a sixteenth (cell-universe decisions 117 and 119). For a cells part it waits on the form here: it would read the messages from what cells gives and pass them through the same gate.

## Decision

1. **A voice says it, as parameters the device reads.**
   - `program=` is the program the device recalls, 0 to 127, as sent.
   - `bank=` is the bank it comes from, 0 to 16383, sent as bank select (controllers 0 and 32).
   - `cc0=` to `cc119=` (`ccN=`) is controller N, a share from 0 to 1, sent as round(127 · share). Controllers 120 to 127 are MIDI's channel mode messages, so they are not offered.

   These are voice parameters (`SENT_PARAMS`): they make a cell a voice and are never heard. A voice only on a MIDI card isn't warned about them, as it is about `lpf=`.
2. **Sent where the voice's notes go.** On each channel the voice is on, and each output slot: a card's entries, or with no card the channel it is routed to. A kit's members and a gate's receivers send none, because their channel is the kit's or the gate's.
3. **A program at the start.** The bank and then the program go out once, at the piece's start, before the channel's first note.
4. **A controller is a moving parameter.**
   - A number is sent once, at the start.
   - It moves as `lpf=` moves: `cc74=&open`, `cc74=.2...9 * &k`, a `free()` played, which a set moves with no compile (decision 127).
   - It is read on the sixteenths at the tempo (the main meter's, its swing included; 120 bpm where there is none). It is sent on a sixteenth where its value as sent differs from the sixteenth before.

   So it goes at most once a sixteenth, as #1042's comment and cell-universe ask: a step on a sixteenth at its time, a step between sixteenths (a triplet's) on the next one, a ramp each sixteenth it moves.
5. **One function lays them for any window: `midiControls(plan, table, from, to)`.**
   - Each sixteenth is read against the one before alone, so a window at a time gives what the whole does, as notes do.
   - At one moment the order is the bank, the program, then the controllers by number. A host sends them before the notes at that moment.
   - `pieceMidi` writes them on their channel's track, and a live MIDI out sends them with the notes.

## Why

- **On the voice:** a program and a knob are the device's sound, which the voice stands for on a MIDI card. The voice already decides which channel; now it also decides which patch and how its knobs stand. Every channel the voice is on gets the same thing, which is what a doubled part on two synths needs.
- **A share from 0 to 1:** it is the scale every other moving parameter's cells write and every slider gives. It is also cell-universe's scale for a knob. 127 is the wire's business.
- **Numbered controllers:** a device's manual names its knobs by number, and no two devices agree. A name per knob (`cutoff=`) would be the device's, kept by its driver (cell-universe), not by the language.
- **The sixteenth grid:** it bounds the traffic as webmidi decision 014 does, follows the tempo, and keeps a lane chunk-invariant without carrying state between windows.

## Why not the others

- **Attributes on the card's entries** (`[&tune * &lead] program=12`): an entry is a mix written in place, with no attribute of its own to hang them on. A voice on two entries would also say it twice.
- **A card of controllers, its entries lanes** (`&knobs map=cc(74) &open`): a second kind of card, for what a voice's parameter already says, and nothing ties the lane to the voice's channel.
- **One controller per voice, Strudel's `ccn=` and `ccv=`:** a device has several knobs, and a part moves more than one.
- **Sending a controller at each of its steps, unthinned:** a ramp or a fast line floods a device's input. The sixteenth is the family's interval.

## Not built (named)

- A program at a section, or as a cell changes (`program=&patches`): a program is sent once, at the start. A load that changes it is heard from the next piece's start, which the player doesn't send.
- 14-bit controllers (an MSB and its LSB, 0 to 31 with 32 to 63) and NRPN: a rung of their own.
- A kit's members' and a gate's receivers' controllers: their channel is shared, and whose knob it is is a question for a rung that needs it.

## Consequences

- No event or audio snapshot moves, and no example's MIDI moves: a piece that writes none of these sends exactly what it sent (`midicontrols.test.ts` checks every example). A voice's own tracks over a note leave them out, so the events are as they were.
- `@yggi/cells/midi` exports `midiControls` and `MidiControl`. `SmfTrack.controls` holds a file's control changes as written; reading a file still skips them.
- The tutorial's tier 9 has `midi-knobs`. The reference lists the family once, as `ccN=`.
