# 110 · The click is a member of the default band: its own line and level, outside the table and the feel, on MIDI channel 16

**Date:** 2026-12-02 · **Status:** accepted (the owner on yggi/jambot's work package for #540, #643, #644 and #646, 2026-11-24, and on #964, 2026-12-02) · Issues: #964, #720, #904, yggi/jambot#765 · Read with [063](063-the-score-and-the-band.md) (the score and the band), [061](061-the-band.md) (the band, a table of performers), [075](075-a-name-is-only-a-name.md) (a part by its values) and [087](087-a-named-product-is-its-parentheses.md) (a product of notes needs a voice)

## Context

The counts are click tracks already (`click`, `stick_count`, `hat_count`, `clave_count`, facet `count`, #720, #904): a click on every beat at the meter's accents, on the sound a style counts on. A count-in is their first bar; a click through a piece is the line alone.
Jambot counts in with them. A click through the song had no member to play it: the band's parts were five, each a performer the form arranges.
The owner (2026-11-24): "a dedicated click-track using the countin, internal synth and midi, off by default, as a part/drum track, that can be toggled and volume controlled in the mixer. goal: avoid special-cases, its just another minimal and usually silent band member."

## Decision

1. **The default band takes a click line and a level, as every part:** `&clickline`, a tacet by default (`&clickline step=1m ~`), and `&clickLevel`, .8 by default, optional parameters of its signature. A score passes the count it takes, `&clickline=count from click &bar`, as `clickline=&clickline` (`bandLine`).
2. **Its gate is the line at its level:** `&clickOut [&clickline * &clickLevel]`, a head of the band beside the performers' gates.
3. **Outside `&band`'s table:** a form arranges the band by that table (an intro plays `[0,1,2,3]`), and a click sounds through every section, whoever plays; its own line places it.
4. **Outside the feel:** no part of `FEEL_PARTS`, so the hub's feel contract (yggi/music-commons `contracts/feel`, version 3) is unchanged; the click plays as written, as an event no part declares does.
5. **On the MIDI card alone, channel 16**, which no other part uses (`… ~!6 &drumsOut ~!5 &clickOut`); not on the sound card.

## Why

- **Why a member, not a host's metronome:** the owner's goal, no special case. A host that lays a click beside the score keeps a second clock; a line in the score plays on the score's, swing and bends included, and goes where every part goes.
- **Why the same defaults as every part:** a tacet and .8 are what every part has, so the click is silent until a score passes a line, and loud as a part is once it does. A host keeps it off by its own mixer (Jambot's row, off by default, yggi/jambot#765), as it can any part.
- **Why outside the table:** a click in it would be silenced by every form that didn't name it, and every song form's who-plays lists would need a sixth entry.
- **Why outside the feel:** a metronome is the time, not a player of it; its velocity loosened or its length gated would be a click that isn't one. A sixth feel part would change the hub's contract and every frontend's tables for a part that should never be felt.
- **Why MIDI alone:** a click is the players', routed apart, to their headphones, not the room's mix. A host that sounds it itself reads channel 16, as Jambot does each part by its channel. And the sound card can't take a tacet with no voice ([087](087-a-named-product-is-its-parentheses.md)), which the click's default is.
- **Why channel 16:** the band's MIDI card is Jambot's channels (1, 2, 3 and 10); 16 is the last, apart from the kit's 10, where a click would be buried among the drums.
