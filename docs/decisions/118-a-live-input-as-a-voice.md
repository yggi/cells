# 118 · A live input as a voice: `s=input(EP-133)`, heard a ring's depth later, kept as a recording

**Date:** 2026-12-16 · **Status:** proposed (the spelling was left to cells on #1060: "choose it and name it"), built · Issues: #1060 (rung 4 of #1054, and of #1074), yggi/cell-universe's request on #1060 (an insert in a setup)

*Read with [115](115-audio-in-a-recording-as-a-voice.md) (a recording, `s=sound(…)`), [117](117-a-strip-of-recordings.md) (a tape's strip), [124](124-the-host-shell.md) (the shell and its ring), [122](122-controls-and-takes.md) and [126](126-a-take-written.md) (a performance is its take written, L27).*

## Context

#1060 asked for a tape written live from an audio input, `&in write=free(input "EP-133") length=8`, its take kept as a recording.
cell-universe then asked for the same input as a voice's source, so that a device's audio plays live through an effect written as a fragment (`&f from lowpass(cutoff=.2) [&in]`): a head takes a voice's processors (decision 116), but a fragment's module plays only after a voice.
The two share their real-time path: the input's frames into the worker, the latency, a late block played as silence and said.
Since #1074, that path is the shell's (decision 124): a worker renders a ring ahead of a worklet, with no SharedArrayBuffer.

## Decision

1. **A live input is a voice's source, `s=input(EP-133)`**, the live twin of `s=sound(…)`. The name is the host's for one of its inputs, spelled as a recording's name is (a letter or `_`, then letters, digits, `_`, `.`, `-`).
   A voice alone is a drone (decision 028), so `&ep s=input(EP-133)` plays the input for as long as the piece plays; a line's notes gate it as they gate any voice.
   It plays the frame heard now, whatever a note's pitch; at level 1 the input leaves its voice as it came, on two channels, as a stereo recording is: a mono source is the same on both sides, each as it came, and one that turns stereo keeps its right side from there (#1285). Everything a voice has acts on it: its envelope (none: it opens at once), filters, grit, the compressor, sends, and the instruments it plays through.
2. **A tape records it as it records any voice**: through a mix, `&m [&ep]`, `&t write=&m length=8`, its heads where they read. No form of the tape's is new.
3. **The host writes the input's frames on the player's frames** (`Player.input(name, at, channels)`, `Inputs` beside it): one channel or two, each frame placed where it is to be heard. The renderer reads them a frame at a time, so a scripted input renders the same in chunks of any size as whole.
4. **The shell hears an input a ring's depth after it was played.** The worklet keeps each quantum's input on the player's frames it played it over and sends it a block at a time, on its channel to the worker, before it asks for the next block, to be heard as far ahead as the worker renders (the blocks it asks for first: `latency`). A host names its inputs (`inputs: ['EP-133']`) and connects a source to each (`connect`); the fallback takes each input as one channel, mono.
   So nothing waits on a head's distance: the latency is the ring's, and `at=` keeps its meaning, a distance from the write head.
5. **A late input is silence, counted**: a frame rendered before it was written is heard as silence (`stats().inputLate`), never invented (decision 085 §8's rule). A quantum the worklet played late has no frame of the player's, and the input it heard is dropped with it.
6. **Offline, an input is silent, and said**: a render hears no live input. A take kept is a recording.
7. **A take is the input's frames as they came, bit for bit** (`Player.take(name, from, to)`, the shell's `take`), at the player's rate, from where the player was at `from` seconds, the last 60 s at most (`INPUT_REACH`; a host's `inputReach` keeps more). The host hashes it and keeps it in its sound store, then `withInputKept(text, name, ref)` writes `s=sound(ref)` in place of `s=input(name)`, and nothing else. A take from where the voice began (the piece's start for a drone) renders as the live input did, to the bit: L27 holds for the kept take.

## Measured

On a cloud container's Chromium, headless through Playwright (`tools/shell-browser.ts --input 30`, 2026-12-16, 4 cores shared, the fake audio device at 44.1 kHz): a click every 200 ms played into the shell's input, its context frame against the frame it is first heard at, through a voice alone and through a tape head at `at=.001`.

| ring (frames) | block | seconds | clicks heard | heard after its click, voice | through a head at .001 | late quanta | input frames late |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 3072 (the default) | 512 | 20 | 92 of 92 | 69.7 ms, every one (3072 frames) | 70.7 ms (3116 frames) | 0 of 6884 | 0 |
| 1536 (`HANDS_RING`) | 512 | 30 | 138 of 138 | 34.8 ms, every one (1536 frames) | 35.8 ms (1580 frames) | 0 of 10332 | 0 |
| 768 | 256 | 30 | 138 of 138 | 17.4 ms, every one (768 frames) | 18.4 ms (812 frames) | 0, and 0 | 0 |
| 512 | 128 | 30 | 138 of 138 | 11.6 ms, every one (512 frames) | 12.6 ms (556 frames), but one click | 0, and 2 | 0 |

The device's own input and output latencies come on top. Every click was heard exactly a ring's depth later (a head's distance more), with no jitter: the input rides the same blocks as the sound, so a late quantum, which moves the piece against the context's clock, doesn't move the input against the piece. At the smallest ring, two late quanta (in the head's run) dropped one click with what the worklet heard over them (§5); it was paired with the next click, 200 ms on. The smaller rings held here, on a quiet machine with nothing else to render, where decision 129's 16 keys needed 1536 frames: the ring a host chooses is the one its piece holds. #1060's bound of 10 ms (input to output at a head's floor) is the later low-latency mode the owner set aside on #1074 (2026-12-08: 40 to 80 ms acceptable for the shell). What sets the floor is the ring alone: 512 frames is 10.7 ms at 48 kHz, so the bound is the ring a piece can hold without late quanta, not anything of the input's.

## Why

- **A voice, not a tape's input.** A voice is where a source is in cells; a tape records sources through a mix. One form gives both of #1060's uses: a tape written from the input, and an effect played over it live. A tape's own `write=` stays one kind of thing, a cell.
- **`input(…)` beside `sound(…)`.** The same place, the same naming: one is a recording kept, the other is being played. Keeping a take turns one into the other in place.
- **Not `free()`.** `free()` holds a value a host moves and a take writes as a value (decision 122). An input's take is a recording: the text it writes is `sound(…)`, not a number, and the voice is live whether or not it is kept.
- **A ring's depth, not a floor on `at=`.** The worker renders a ring ahead of what is heard; an input placed that far ahead is there before any frame that reads it is rendered, so no head or voice needs a clamp, and the latency is one number a host already shows (`latency`).
- **On the worklet's channel.** Its messages reach the worker in the order sent, so the input of a block is always there before the blocks that hear it are asked for.

## Rejected

- **`write=free(input "EP-133")`** (#1060's sketch): a tape's `write=` would name a cell or an input, every reader of `write=` would learn a second kind, and the insert (cell-universe's request) would still need a voice.
- **A SharedArrayBuffer ring**: GitHub Pages sends no COOP/COEP (Cell studio #14).
- **The input placed where it was played, and a head clamped to the floor**: a voice has no `at=` to clamp, and the input would be late on every frame.

## Consequences

- `src/engine/inputs.ts` (`LiveInput`, `Inputs`, `withInputKept`), `inputOf` (`sounds.ts`); the parser and the voice's check read `s=input(…)`; the renderer's `inputs`; the player's `input`, `take`, `inputReach` and `stats().inputLate`; the shell's `inputs`, `connect`, `take` and `stats().inputLate`, the worklet's `input` message.
- `src/engine/inputs.test.ts`: named, read late, a gap, a take bit for bit, played alone and through a module (white noise through `lowpass(cutoff=0)`, 24 dB down above 2 kHz, cell-universe's bound), onto a tape, in chunks as whole, and a take kept rendering as the input did, to the bit. `web/shell.test.ts`: the worker plays what the worklet's input played as the player given it does, and the worklet sends its input a block at a time, before it asks for the next.
- #1053's note-for-note path (keys pressed, decision 129) is the event twin, already built; nothing of it waits on this.
- Android Chrome is not measured here, as for decision 124 (#1091).
