# 129 · Keys pressed into an instrument: a voice, a key from C4, a velocity squared, 16 held, the oldest let go

**Date:** 2026-12-09 · **Status:** accepted (the owner, 2026-12-09: "decision 129 accepted"), built · Issues: #1104, #1074 (rung 4), #1053, yggi/cell-universe#202, yggi/cell-universe#158

*Read with [124](124-the-host-shell.md) (the shell and its ring), [123](123-the-instrument-interface.md) (an instrument's reference, its knobs), [122](122-controls-and-takes.md) (a played `free()` moved with no compile), 128 (#1053, #1107: the keys held now, as a harmony loaded at the window) and [039](039-midi-lives-in-webmidi.md) (MIDI lives in the host).*

## Context

The live player takes a whole piece. `load` swaps it, and `set` and `knob` move its values. Nothing plays a key: a host can't press a note into an instrument that is loaded and hear it on its own, note for note. Decision 128 hands a piece the keys held now as a line the host loads, heard from the next window. That suits an arpeggiator, which reads them as a harmony. It doesn't suit a piano or a drum pad. A key there must sound on its own, at the velocity it was struck, from when it was struck until it is let go, with no load and no compile.

## Decision

1. **The form: `press(voice, key?, velocity?, at?)` and `release(voice, key?, at?)`**, on the player (`createPlayer`) and the shell (`createLivePlayer`, the worker's `press` and `release` messages). `pressed()` says which keys each voice holds. The player hands its renderer one note a key (`Renderer.press(id, note)`, `release(id, at)`), made from the piece's plan by `pressedNote(plan, press)`. A host turns a key or a pad into these calls; MIDI stays the host's (decision 039).
2. **What is pressed is a voice of the loaded piece**, by its name: a voice cell, a `from` line's copy, a kit's member (`&bd, &sd, &hh from gm_kit`, pressed as `hh`). It sounds as the first line that plays that voice sounds it: the line's gain in the mix, the instruments it plays through, its envelope, the MIDI entries it goes out on. A voice no line plays sounds as it would alone, and is built at its first key: a load builds only what the piece's lines play. The line's own pitch, levels, modulation and `legato=` are the line's notes', not a key's. A head that mixes several voices is #1085's, and a key on it follows that rung.
3. **A key is numbered in semitones from C4, in concert pitch** (a MIDI key less 60). It is an absolute part's note (decision 123 item 1): key 0 sounds C4 on a bass whose `loop=` is C2, as `&bass loop=C4 from …` would play the part's 0. Left out, the key is the voice's own 0, as written. That is how a drum pad presses a kit's member.
4. **A velocity is 0 to 1** (a MIDI velocity over 127), and the note's level is its square. That is the inverse of what MIDI out sends a level as (`velocityOf`), so a key struck at velocity 100 goes out again at 100.
5. **A key held, then let go, is the note of that length.** While it is held its gate is open and its envelopes (level, filters, pitch, FM index) hold their sustain. Let go at a moment, it sounds as a note written to end there would: its gate closes, its envelopes release from there, and it rings out its release. A moving parameter that isn't an envelope (a sine, a ramp) is laid as far as the note could hold and cut where it is let go. A `oneshot=1` voice is a hit: it plays its length, and letting it go changes nothing. A voice's moving filters are the voice's own, shared by its notes as a score's are, so a key pressed takes them from its start, as a later note does.
6. **16 keys a voice** (`KEYS`). A 17th lets the oldest go at its own start, and that key's release rings on. `press` says which key it let go (`stole`). The same key pressed again while held is struck again, not held twice.
7. **A key falls on its frame.** The player lays the notes before it, then the key, then the rest (a window is cut there, as it is where a piece waiting takes over). So a scripted run of presses and releases renders the same in chunks of any size as whole, and the shell's blocks are the headless player's, to the bit. A key on a frame already laid sounds at once. A host's "now" is the player's position, heard a ring's depth later.
8. **A knob turned moves the keys held** (decision 123), from the next 32-frame block, as it moves a score's notes that ring.
9. **Through a load**, a key goes on where its voice sounds as it did (the takeover keeps that voice), and is let go at the swap where its voice changed.
10. **A ring for hands: 1536 frames in blocks of 512** (`ring: HANDS_RING`, `@yggi/cells/web`), 35 ms at 44.1 kHz, 32 ms at 48 kHz: half the default ring. It is the smallest ring that played 60 s of a 16-key texture with 0 late quanta on the machine measured (below). The target of 512 frames (11 ms) isn't met there: the worker's block takes under 2 ms on average, but now and then a block takes 17 to 26 ms. That stall, not the work, sets the ring, so a ring of 768 frames played no late quantum over 30 s and 6 over 60 s. The default stays 3072 frames, for pieces a host only loads and sets. A host that plays keys asks for the smaller ring.

## Measured

On a cloud container's Chromium, headless through Playwright (`tools/shell-browser.ts --hands --ring … --chunk …`, 2026-12-09, 4 cores shared with nothing else running, not a desktop, the fake audio device at 44.1 kHz with a 32 ms output latency). The texture holds 16 keys of a saw through a moving filter into the room, over a hi-hat line. One key is let go and another pressed every 50 ms, for the whole run.

| ring (frames) | block | seconds | late quanta | a press heard after (median, worst) | the worker's block (mean, worst) |
| --- | --- | --- | --- | --- | --- |
| 512 | 512 | 20 | 2451 of 4444 | (ring and block one: no slack) | 2.05 ms, 5.8 ms |
| 512 | 256 | 60 | 2015 of 18662 | 9.2 ms, 12.1 ms | 0.84 ms, 5.1 ms |
| 512 | 128 | 60 | 18 of 20657 | 11.9 ms, 12.3 ms | 0.42 ms, 8.8 ms |
| 640 | 128 | 60 | 5 of 20653 | 14.8 ms, 15.3 ms | 0.42 ms, 19.4 ms |
| 768 | 256 | 30 | 0 of 10338 | 17.6 ms, 18.1 ms | 0.83 ms, 6.9 ms |
| 768 | 256 | 60 | 6 of 20666 | 14.8 ms, 17.7 ms | 0.81 ms, 12.2 ms |
| 1024 | 256 | 60 | 2 of 20662 | 21.5 ms, 24.0 ms | 0.89 ms, 20.3 ms |
| 1024 | 512 | 60 | 8 of 20664 | 20.5 ms, 23.5 ms | 1.78 ms, 16.9 ms |
| 1536 | 256 | 60 | 3 of 20674 | 32.7 ms, 35.4 ms | 0.88 ms, 22.5 ms |
| **1536** | **512** | **60** | **0 of 20672** | **32.1 ms, 35.1 ms** | **1.65 ms, 26.4 ms** |

The output latency comes on top of each. The issue's bound at today's ring (2048 + 512 frames, 53 ms at 48 kHz) holds: a press is heard a ring's depth after it is made, plus at most a block. The stalls look like the worker's garbage collection (a render allocates its blocks and its maps). Fewer allocations per block would lower the ring, and that is a follow-up. A quiet desktop may also manage a smaller ring with the same harness.

**Android Chrome is not measured here**: no device can be reached from where this was built. The same harness, on a phone, is #1091's measurement.

## Why

- **A voice, not a line.** A key is played on an instrument, not inside a part. Taking the first line's sound for it means a key on an instrument page sounds as the instrument does in the piece, its level in the mix included, and the voice alone where nothing plays it.
- **Concert pitch.** A keyboard's middle C is C4 on any instrument. Decision 123 already makes an absolute part the head's `loop=`; a key is one note of such a part.
- **The note of its length, exactly.** A take of hands (cell-universe's decision 116) is replayed headless, so a key let go must render as the note it was, whichever chunks the render came in. The test is the score: a triad pressed and let go plays as the same three notes written, within −100 dB.
- **The oldest let go.** A refused key is a key that doesn't sound. A player expects the new key, as a synth's voice stealing gives it.

## Rejected

- **A key as a line the host loads** (decision 128's form): heard a window late, with a compile and a swap a key, and no release of its own.
- **MIDI numbers in the language**: the host turns a key into semitones from C4 and a share, as decision 039 keeps MIDI out.
- **Keys relative to the instrument's 0**: a piano on a bass page would play two octaves down from where the player pressed.

## Consequences

- `pressedNote` (`realize.ts`), the renderer's `press`, `release` and `pressed`, the player's `press`, `release`, `pressed` and `KEYS`, and the shell's `press` and `release` (`ShellPressed`).
- `src/engine/press.test.ts`: the triad against the score; chunks against whole; velocity and concert pitch; 16 keys and a 17th; a kit's member by name; a knob turned over 16 keys held; a key through a load. `web/shell.test.ts`: a run of hands through the worker, block for block, as the player replays it.
- Follow-ups: a take of hands written as text (the keys a performance pressed kept as a line, L27 for keys); the keys of a head of several voices (#1085).
