# 124 · The host shell: a worker, a worklet and a ring, in `web/` beside `src/`

**Date:** 2026-12-08 · **Status:** accepted (the owner, 2026-12-08, on #1074: "we start here in cells, and maybe move it out later to keep cells pure"; a latency of 40 to 80 ms "acceptable"), built · Issues: #1080, #1074, #1079

*Read with [122](122-controls-and-takes.md) (a played `free()` moves without compiling), [123](123-the-instrument-interface.md) (a knob turned live) and the live player of #1079 (`createPlayer`: windows, loads that keep the beat, sets and knobs).*

## Context

The player (#1079) renders a piece a window at a time, and a render in chunks of any size is the render whole. To be heard in a browser it needs a host: a thread that renders ahead of the sound card, and a node that plays what was rendered, on time, whatever the page is doing. Every frontend would write the same one, and cell-universe, the first that plays a piece live with nothing of its own, has none. The language is pure (`src/` typechecks with no host types), and the owner chose to write the shell here first, keeping that gate whole.

`engine/host.ts` (`createHost`) is a different thing: it hands a frontend's own synth the *events* of a window. The shell hands a sound card *frames*, from the language's own renderer.

## Decision

1. **A folder beside `src/`.** The shell is `web/`, with its own tsconfig (`tsconfig.web.json`: the DOM's types) and its own exports: `@yggi/cells/web` (the page: `createLivePlayer`) and `@yggi/cells/web/worker` (the worker: `serve`). It imports `src/`'s player; nothing in `src/` imports it, and `tsconfig.pure.json` never reads it. Moving it out of cells later moves the folder and changes nothing in `src/`. Its declarations (`types/web/`) name nothing of `src/`: its public types are its own. Its JavaScript is `dist/web/`, importing `dist/`'s player.
2. **Three parts, two channels.**
   - *The worker* runs the pure player (`createPlayer`). A host's worker file is one line, `serve(self, { resolve })`, so the host's bundler builds it as it builds any worker; a host whose pieces play recordings hands `sounds` too, a map it fills as its library changes (#1095). The worker answers the page (`load`, `set`, `knob`, `stats`) and sends blocks straight to the worklet, through a channel of their own: the page's thread is never between them.
   - *The worklet* (`processor.ts`, a source text loaded from a Blob URL, so no bundler has to know it is there) plays the blocks it has, in order. It allocates nothing in `process()`.
   - *The page* (`createLivePlayer`) makes the worklet, hands the worker and the worklet their channel, and returns promises for what the worker answers.
3. **Blocks cross as transferred buffers, never shared memory.** No SharedArrayBuffer, so a page needs no cross-origin isolation (GitHub Pages sends no COOP or COEP, Cell studio #14).
4. **The worklet's asking drives the worker.** It asks for the ring's blocks once, then for one more each time it has played one out. The worker keeps no timer, so a page throttled in the background (Android with the screen off, Cell studio #56) doesn't starve the ring. Timers are what a browser throttles, and here there are none. A block is 512 frames (`DEFAULT_CHUNK`, four render quanta).
5. **The ring's depth is the latency.** A set, a knob or a load is heard a ring's depth after it is made: 3072 frames by default (`DEFAULT_RING`, 64 ms at 48 kHz, 70 ms at 44.1 kHz), plus the device's own output latency. A host chooses it (`ring`); `latency` says it in seconds. #1060's 10 ms is a later low-latency mode.
6. **A late block is silence, counted.** A render quantum with no block to play plays nothing; `stats().late` counts it, and the piece goes on where it was when the next block comes. Nothing is invented (decision 085 §8's rule).
7. **Until a piece first loads, the worker sends nothing**, and the worklet plays silence that isn't late. So the first piece is heard from its start, and a render offline is the player's render, to the bit.
8. **Where no worklet loads** (a page not served over HTTPS or from localhost, an old browser, a worklet that fails), the same processor class runs on the page's thread through a ScriptProcessorNode. `fallback` says why, and the console says so once. The worker, the ring and the blocks are the same; only the page's own work can now delay a block.
9. **A probe says what it plays** (#1161, rung 6 of #1074). No source is started on the page, so a frontend's checks can't patch `AudioScheduledSourceNode.start` to hear onsets. Asked (`probe: true`, or `probe(true)`), the player keeps each note's onset as its renderer is handed it (`NoteOnset`: the frame its sound starts on, the frame its gate closes, its voice, its frequency, its level), and the worker sends them to the page each time the worklet asks for blocks, with the worklet's clock then. The page keeps each until the worklet has played its frame, and `onsets()` gives it with `time`, the context's second it was played at: the clock a started source's `when` is on. The end of the block an onset falls in maps it, since a late quantum only falls between blocks. Not asked, the player keeps nothing and the worker sends nothing more; asked or not, the sound is the same to the bit.

## Measured

On desktop Chromium, headless through Playwright (`tools/shell-browser.ts`, 2026-12-08, the machine's fake audio device at 44.1 kHz, its output latency 32 ms):

- **Offline**, through worker, ring and worklet in an OfflineAudioContext: `musicbox` over 5 s and `electroswing` over 10 s are the player's render to the bit (0 frames unlike), and `pieceAudio`'s (−∞ dB; the issue's bar was −100 dB).
- **A set heard after**, measured against the worklet's clock at the default ring: median 67.0 ms, worst 71.1 ms over 20 sets (the bound was 80 ms), plus the device's output latency.
- **Five minutes of `musicbox`** at the default ring: 0 late quanta of 103 364 played; the worker's block took 0.60 ms on average, 8.9 ms at worst, against a ring of 69.7 ms.
- **The fallback**, a minute of `musicbox`: 0 late quanta of 20 672. Its sets read as heard sooner (median 37.8 ms), because a ScriptProcessorNode takes its 1024 frames ahead of what the device plays, so its clock runs ahead of what is heard. Since decision 133 its clock is the context's (each buffer's `playbackTime`), and its sets read as heard after 108 ms (median, 30 s).
- **Onsets** (#1161, 2026-12-15, `--onsets 20`): 40 onsets of notes apart, each heard 1 frame after its `time` (the envelope's first frame is 0), against the context's frame where the shell's output first sounds after silence; the bound was a render quantum, 128 frames. A part of 256 notes a second: 1219 onsets over 4.76 s, 256.0 a second, each 172 or 173 frames after the one before (172.3 written).
- **Android Chrome** (#1091, 2026-12-17): a Pixel 9, Android 17, Chrome 159, at 48 kHz (Chrome reports a base latency of 5 ms and an output latency of 25 ms), measured twice with `tools/latency/` (one tap on the phone: the page, the speaker and the microphone), `electroswing` for 10 minutes a ring, the worklet, the screen on.
  - The ring at 42.7 ms (2048 frames): 5 and 18 late quanta of about 225 000 (16 of the 18 in one minute, near the start); a set heard after a median of 34.7 and 31.5 ms, worst 43.6 ms.
  - The ring at 85.3 ms (4096 frames): 0 late quanta in both runs; a set heard after a median of 75.1 and 78.1 ms, worst 84.7 ms.
  - The worker's block: 5.4 to 5.6 ms on average (about 9 times desktop Chromium's), 24.8 ms at worst, inside either ring.
  - Speaker to microphone: a click started straight on the context is heard after 237 to 240 ms (the phone's own path out and back in); a key pressed into the shell after 280 to 284 ms at 42.7 ms and 325 to 330 ms at 85.3 ms, so the shell adds 42 to 44 ms and 88 to 90 ms: the ring's depth, to within 5 ms.
  - With the screen off the shell slows, crackles and stops until the screen is turned on again, also when the page keeps every context sounding from before the screen goes off. Not pursued: the owner, 2026-12-17, "I can live with screen-on only for now". The page measures it when asked (`?screenoff`).

## Consequences

- `npm run verify` checks the folder: it typechecks (`tsconfig.web.json`, and `tsconfig.harness.json` for the harness), lints with the browser's and a worker's globals, and knip covers it. `src/` stays inside the purity gate. AGENTS.md's purity rule names the folder.
- `npm run types` writes `types/web/` and `npm run dist` writes `dist/web/`; a test fails when either is stale.
- The worker and the worklet are tested without a browser (`web/shell.test.ts`). The worker over a real MessageChannel sends the player's render to the bit, and owes the blocks asked for before the first load. The worklet's source, run against stand-ins for its globals, plays blocks in order across quanta, asks for one more per block played, and counts the quanta it played as silence.
- cell-universe takes it first; Jambot and Cell studio follow (#1074 rung 7).
