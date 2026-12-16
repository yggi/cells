# 133 · Taps: the mix and each voice, read a period at a time, at most 30 a second, heard when they sound

**Date:** 2026-12-15 · **Status:** accepted (the owner, 2026-12-15: "133 accepted"), built · Issues: #1157, #1074 (rung 5)

*Read with [124](124-the-host-shell.md) (the shell, its ring and its clock) and the live player of #1079 (`createPlayer`: a render in chunks is the render whole).*

## Context

A frontend on the host shell hears the player's blocks, but can't see them: Cell studio's wheels (a voice's spectrum, a mix's scope, the sound card's wave) and Jambot's level glyphs read `AnalyserNode`s on their own audio graphs today, and the shell has no graph to hang one on. The worker renders the frames, so it is where they can be read; the page needs what it reads at its own frame rate, no more, and when the frames are heard, not a ring earlier.

## Decision

1. **A tap reads what the player renders** (`createTaps`, `engine/taps.ts`, pure): the mix (`MIX`, `'mix'`) or a voice's stem (`voiceTap(name)`, `'voice:<name>'`). A voice is tapped where the player renders a stem a voice (`tracks: 'voices'`; the shell's `voices: true`). The player's mix is the same, to the bit, whether it renders voices or not.
2. **A reading a period, at most 30 a second** (`TAP_HZ`; `hz` from more than 0 to 30). A period is `ceil(sampleRate / hz)` frames, counted from the player's first frame, and a reading is given at the frame each ends on. Clocked by frames, not by a timer: a render fed in chunks of any size reads as the render fed whole, to the bit.
3. **A reading** has each channel's peak and RMS over the period. A source can ask besides for its **waveform**, its last `wave` frames (32 to 8192), and its **spectrum**, over its last `spectrum` frames (a power of two from 32 to 32768) in dB, half as many bins, read as an `AnalyserNode` reads one: the channels' mean, a Blackman window, `|X| / N`, `smoothing` (0 to 1) over the readings before, then dB. A frontend's views port one for one from its analysers.
4. **A voice the piece doesn't sound now reads as silence**: it is quiet, not gone, and its tap stays open through a load.
5. **The shell taps as it plays.** `tap(source, ask)` and `untap(source)` on `createLivePlayer`, answered as a set is; the worker reads each block as it renders it and sends a period's readings to the page in one message, their buffers transferred, with where the worklet last stood. No timer anywhere (decision 124 §4).
6. **Heard when they sound.** The readings come a ring ahead of what is heard. The page keeps them (64 periods at most) and `heard()` gives the newest one that ends at or before the frame the listener hears now: the worklet's clock, less the context's output latency. A host asks it on its own animation frame and draws what it gets.
7. **The fallback's clock is the context's**: a ScriptProcessorNode's processor reads each buffer's `playbackTime`, as a worklet reads `currentFrame`, so its readings are heard when they sound there too (it read its own count of frames from 0 before, which ran ahead of what was heard: decision 124's fallback measurement).

A **tape head** and a **resonator** are sources by their names, as a voice is (`voice:<name>`): the renderer gives each a stem by voice since they sound (#1059, #494). A **mix cell** is a source too, its sum (`mixTap(name)`, `'mix:<name>'`, #1165): what goes through it, Cell studio's mix wheel.
Compile gives each sound its level at every mix cell it goes through (`Output.mixes`, and a read head's and a resonator's), each way there once however often the card plays that mix.
Once asked (`tapMixes`, on the renderer and the player; the shell's `tap('mix:<name>')` asks it), each note laid from the next window on also sounds, at its level in that mix cell, in a stem of its own, `mix:<name>`, through the instruments it plays through, and drives, records and sends nothing; a read head and a resonator add their sound there at theirs.
It goes on through a takeover where the piece has that mix cell, and the mix is the same, to the bit, tapped or not.
A voice's echo and reverb (`delay=`, `room=`) aren't in it: they return to the card beside the mix, as in Cell studio.

## Measured

On a cloud container's Chromium, headless through Playwright (`tools/shell-browser.ts --live 30 --taps`, 2026-12-15, the fake audio device at 44.1 kHz with a 32 ms output latency), `musicbox` with the mix tapped (a waveform of 2048 frames, a spectrum of 8192, smoothing 0.5: what Cell studio's wheels read) and its four voices (levels):

| run | late quanta | the worker's block (mean, worst) | readings heard a second | a reading heard ended behind what is heard (least, median, most) |
| --- | --- | --- | --- | --- |
| no taps | 0 of 10 340 | 1.68 ms, 8.8 ms | | |
| taps, the worklet | 0 of 10 336 | 1.51 ms, 8.4 ms | 30.0 | 0.0, 4.7, 20.3 ms |
| taps, the fallback | 0 of 10 328 | 1.55 ms, 26.6 ms | 30.0 | −8.6, 12.0, 20.4 ms |

A period is 33.3 ms, so every reading drawn was the one that sounded last, within a period, never one not yet heard on the worklet; the fallback's can run up to one of its buffers (1024 frames, 23 ms) ahead. The taps cost nothing measurable beside the block's render (the mean moved within the runs' noise). The fallback's sets, measured against its clock now the context's, are heard after 108 ms (median), not 38.

## Consequences

- `engine/taps.test.ts`: chunks of 32 to 2048 frames read as the whole, to the bit; a sine's RMS and peak to 0.1 dB, its loudest bin within one of its frequency; a player rendering voices plays the mix it plays alone, to the bit; the bounds refused. `web/shell.test.ts`: the worker's readings are the pure taps' over the player's render, and a voice isn't tapped where the shell renders the mix alone.
- Jambot and Cell studio read their meters and wheels from `heard()` when they switch (#1074 rung 7); a frontend that taps nothing renders as it did.
