# 117 · A strip of recordings: a sound tape's braid `sound(a) sound(b)` laid end to end, a head at one by `at=sound(a)`

**Date:** 2026-12-16 · **Status:** accepted (the owner, 2026-12-16, on the spelling: "Recordings in the tape's braid"), built · Issues: #1059 (rung 3 of #1054), #1162 (rung 6 of #1074)

*Read with [115](115-audio-in-a-recording-as-a-voice.md) (a recording, `sound(…)`) and [116](116-a-tape-in-three-parts.md) (a tape's transport, medium and heads).*

## Context

A sound tape starts blank: what its heads read is what its mix wrote since play began.
A real tape holds takes laid end to end before it is played, and cell-universe keeps its recordings on tape (#1054).
cells now sounds a sound tape from its own buffer (#1059), so the strip can start full.
A tape's braid was unused: its clock is `step=&reel`, and its notes, if any, said nothing.

## Decision

1. **A sound tape's braid may be recordings**, each `sound(…)` as decision 115 names one (a hash, a name, a URI): `&tape step=&reel write=&mix length=8 sound(breakbeat) sound(sha256:…)`.
   They are its whole braid: a step, a generator or a text beside them is an error, and so is a strip on any cell that isn't a sound tape (`write=` a mix).
2. **They are laid end to end, just behind the write head, when play begins.** The last ends where the write head starts; the first starts as far back as the strip is long.
   Each is laid at the render's rate: as it is where its rate is the render's, else read at the ratio (Catmull-Rom, as decision 115's sampler voice reads one); a mono recording on both channels, as recorded.
3. **A head starts at a recording by its name**: `at=sound(breakbeat)` sits as far behind the write head as that recording's start, so at speed 1 the head reads the recording from its first frame, bit for bit, then what follows it on the strip, then what was written since play began.
   A head may name only a recording on its own tape's strip.
   A head at a number reads the strip too, where its distance reaches back into it.
4. **The strip is the tape's**, with everything a tape does: its loop brings round what lies within its last `length=` seconds, through its wear; the speed moves where each head reads, as it moves any distance (Cell studio's delay, not a varispeed reader of the recording).
5. **Bounds**: a strip holds at most 180 s (`STRIP_REACH`); a longer one is said and none of it laid. A recording the host hasn't handed in is said and laid as nothing. A strip longer than its loop is said: the heads read it once, and only its last `length=` seconds come round.
6. **The bytes are the host's to hand in**, as decision 115's are: `sounds` on `createRenderer`, `pieceAudio` and the live player, by what is inside the parentheses. `AudioTape.strip` lists them, and a head's `start` names the one it starts at, for a host to fetch and for Cell studio to draw.

## Why

- **The braid** is what a cell's contents are everywhere else, and a tape had none: a strip read left to right is a braid read left to right.
- **Behind the write head**: the strip is what the tape held before play began, so every reading of a tape (a head's distance, the loop, the speed) needs no new rule.
- **A head by name** says what it plays rather than where: the strip's lengths are the recordings', which only the host knows.

## Why not the others

- **A `fill=` attribute**, `fill=[sound(a) sound(b)]`: one more spelling for what a braid already is.
- **A strip ahead of the write head**, read as the tape moves on: the write head would record over it before a head reached it.
