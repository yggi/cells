# 115 · Audio in: a recording as a voice's source, `s=sound(…)`, named by hash, name or URI, kept beside the piece or inline

**Date:** 2026-12-06 · **Status:** accepted (the owner, 2026-12-06, through cell-universe: "sound(sha256), maybe also sound(uri)"; "writing a hash should write the recording and keep it accessible for the cells-file … inlining it into the file as base64 as last resort or for core. otherwise accessible via reference, either hash or a unique name"; on the signature, below; the bound "accepted, compressed later optional"; "go ahead") · Issues: #1054 (rung 1 of 4: #1058, #1059, #1060), yggi/cell-universe#56 · Amends [027](027-on-top-of-strudel.md)'s "no samples" and [062](062-cells-renders-audio.md)'s "events in, samples out"; extends [068](068-the-core-grammar.md) and [085](085-plugin-fragments.md)

## Context

cells had no audio in: a voice was a built-in wave, a noise or its braid, and the overview said "no samples" (027's row).
cell-universe keeps its audio effects as cells fragments, modules over `&in`, and needs them to act on its recordings (#1054).

## Decision

1. **cells' signature.** The owner: "cells holds no samples by itself and does not use samples for its builtin voices, but it does allow audio input and processing. its signature expands to audio and/or events (or nothing) in, audio (and/or events) out."
2. **A recording is a voice's source**, `s=sound(ref)`: a sampler voice. Everything a voice has applies: envelopes, filters, grit, the compressor (114), sends, an instrument's stages. A kit of such voices is a kit of recordings (a kit only selects, 029).
3. **It is named three ways**, inside the parentheses:
   - **by its bytes' hash**, `sound(sha256:<64 hex digits>)`: the hash is its identity; bytes that don't match play nothing, and a host says so; never another sound;
   - **by a unique name**, `sound(breakbeat)`: a sound fragment's, its hash pinned in the piece's lockfile; a changed one warns and plays its current version, as a plugin does (085);
   - **by a URI**, `sound(https://…)`: the host fetches it and pins its hash in the lockfile on the first fetch; unpinned, a live reference that can't be reproduced.
4. **The bytes are the host's to hand in**: `createRenderer` and `pieceAudio` take `sounds`, a map from what is inside the parentheses to a `Sound` (one or two Float32Array channels at its own rate). One not handed in is silent, and the render says so. Core reads a WAV file (`readWav`: PCM of 8 to 32 bits or 32-bit float, the first two channels) and never computes a hash: the host does (WebCrypto, Node's crypto), and core compares them as text.
5. **Writing a hash writes the recording**: keeping a take or dropping a file into a piece stores its bytes in the host's sound store first, so the piece can reach them. A sound fragment, like a plugin's (085), is a Markdown file whose frontmatter names the recording beside it and its hash, its `cells` block the voice and its regions; its reading is the next step of this rung.
6. **Inline, as a last resort and for core**: a fenced block in the piece file, ```` ```sound sha256:… name.wav ````, its WAV base64 (`inlineSounds`, `inlineSoundFence`). **At most 1,000,000 bytes of inline sound a file**; beyond it, a reference. A WAV of PCM now; a compressed form (FLAC) may come later, optional. 085's "no inline code" stands: this is data, not code.
7. **How it plays**:
   - **its pitch**: a note at `root=` plays it as recorded, a note an octave up twice as fast. `root=` is a note name in concert pitch (A4 = 440, whatever the piece's tuning: the recording was made at a pitch, not the piece's), or Hz; where none, the voice's own pitch (`loop=`, C4 by default), so its note 0 plays it as recorded;
   - **its part**: `begin=` and `end=`, shares of its length from 0 to 1 (Strudel's words);
   - **its length**: as long as its step, as any voice's note, its part at most; under `oneshot=1` its part played through, a hit (068);
   - **its level**: at level 1 it leaves its voice as recorded (its peak per unit of level is `1 / VOICE_GAIN`), so a recording played through a voice and nothing else is itself in the mix; its envelope where it gives none starts at once (attack 0, sustain 1, release .05);
   - **its channels**: mono is panned as a wave is (−3 dB a side at the centre); stereo through Web Audio's stereo panner, each side as it was at the centre;
   - **its reading**: cubic (Catmull-Rom) through the four nearest frames, at the ratio of the note's pitch to its root times its rate over the render's: a recording at another rate is read at that ratio, not resampled first, and keeps its length within a frame.

## Why

- **A recording as a voice, not a new kind**: every processor and every rule a voice has (stems, chunks, sends, kits, oneshot) holds for it with no new machinery; #1059's tape reads a strip with the same reader.
- **Hash, name and URI** are what a person, a library and the web each hold; the lockfile turns the last two into the first, as it does for fragments.
- **Inline is bounded** so a piece file stays text a person reads and a diff shows.
- **The step, unless oneshot**: a recording follows cells' rule for a note (068), not superdough's (a sample to its end); a kit of hits writes `oneshot=1`, as `gm_kit`'s drums do.
- **Concert pitch for `root=`**: the recording's pitch is a fact about it; a piece retuned to 432 plays it relatively, as it does every note.

## Why not the others

- **Samples by name from a bank** (`s("bd")`): a bank is samples cells would hold; the person's recordings are named by them.
- **Reading before compiling**: compiling needs only the name; the bytes join at render, as a plugin's stream fills do (085).
- **Resampling at load** (a separate step): reading at the combined ratio is one interpolation, not two, and as deterministic.

## Consequences

- `src/engine/sounds.ts`: `readSoundRef`, `soundOf`, `readWav`, `inlineSounds`, `inlineSoundFence`, base64, `INLINE_LIMIT`; `src/engine/sounds.test.ts`: the references, WAV both ways, a fence and its bound, a stereo recording itself in the mix, a step and oneshot, begin=/end=, pitch and root=, 48 kHz in a 44.1 kHz render within a frame, noise through `lowpass` down 24 dB above 2 kHz, chunks and stems, a missing one silent and said.
- `begin=`, `end=` and `root=` wait on no tier (`PENDING`): a tutorial piece can't carry a recording, cells holding none.
- Still to come on this rung: sound fragments read by name and pinned in the lockfile, and a URI fetched and pinned (the host's, then a lockfile key).
- S1 (070) hears a recording's voice by its settings, its reference among them: two recordings are two sounds.
- Cell studio plays it once it hands in sounds and its voice plays a buffer (`changes/a-recording-as-a-voice.md`).
