# 116 · A tape in three parts: transport, a medium with its wear, heads that take a voice's processors

**Date:** 2026-12-06 · **Status:** accepted (the owner, 2026-12-06, through cell-universe: "check what can be generalized and shared with kit and if we can split something out from tape, it seems to gather very different features in one place"; on the split, "do it … minimal backwards compatibility before cells 1.0.0"; on its revision, below, "good finding, rewrite and implement as proposed") · Issues: #1058 (rung 2 of #1054) · Extends [062](062-cells-renders-audio.md) and [114](114-a-compressor-on-a-voice.md)

*Amended by [149](149-a-mix-is-a-place.md): a head is a source like any other: its sound goes through every mix it plays into.*

## Context

A tape gathers a transport (the clock and motor that move it), a medium (the strip, written, erased and worn) and its heads.
The first version of #1058 moved `tone=`, `drive=` and `hiss=` to the heads as colouring, but in Cell studio's `src/audio/voice/tape.ts` they are the medium's wear. `tone=` (a low-pass) and `drive=` (a tanh) sit inside the loop, delay → loss → saturation → erase → back, so each pass is a generation darker. `hiss=` is noise recorded onto the tape. Moving them would make every repeat equally bright.
Two things were wrong: `lpf=` on a head made it a voice, silently; and the wear (and a head's `wander=`) on a tape of notes did nothing, silently.

## Decision

1. **Transport** is the clock's and the motor's, as it was: `step=&reel`, `varispeed=`, a motor's `wow=`, `belt=`.
2. **The medium keeps its wear**: `tone=`, `drive=`, `hiss=`, `print=`, `printgap=` and `dropout=` stay on the tape, each pass a generation more. No piece changes.
3. **A sound head takes a voice's processors** (`HEAD_PROCESSORS`): filters (`lpf=` `lpq=` `hpf=` `hpq=` `bpf=` `bpq=` `ftype=`), grit (`distort=` `crush=`), the compressor (114) and sends (`room=` `delay=` `delaytime=` `delayfeedback=`). They colour that head's read after the tape and leave the tape alone. They don't make the head a voice (`makesVoice`). They are carried, as written, on the program's `AudioTape` heads (`processors`), for a frontend to play, and are said and left out by cells' renderer, which sounds the tapes (#1059). A number each, for now: moved by cells, an error.
4. **A tape of notes says what it ignores**: the wear on the tape, and `wander=`, `wanderhz=` or a processor on its heads, each a warning.

## Why

- **Wear is the medium's** because it compounds: a tape echo's repeats darken one generation at a time, and only the loop can do that.
- **A head's colouring is its own**: two heads of one tape, one bright and one dubbed, is what a head's processors give, without a mix written around each.
- **Warnings, not errors**, for a tape of notes: what was silent is now said, and no piece stops compiling.

## Why not the others

- **The wear on the heads** (#1058's first version): it changes how `echotape` and every sound tape sounds; the repeats stop darkening.
- **A head made a voice by its processors** (as it was): a voice is a source, and a head plays a tape.

## Consequences

- `src/engine/tapesplit.test.ts`: a sound head's processors carried and the head still a head, none as before, a moving one an error, a tape of notes' ignored attributes said.
- `docs/language/physics.md`: the tape's three parts, and an example of two heads coloured apart; its earlier example lost a `wander=` that did nothing on a tape of notes.
- Cell studio plays a head's processors after its read, before its output (`changes/a-tape-in-three-parts.md`).
