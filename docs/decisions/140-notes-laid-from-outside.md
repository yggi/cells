# 140 · Notes laid from outside: a fed text sounds the windows another clock lays into it

**Date:** 2026-12-19 · **Status:** accepted (the owner, 2026-12-19, on yggi/cell-studio#755's switch: "cells' player plays the laid notes") · Issues: #1208, #1074 (rung 7), yggi/cell-studio#755

*Read with [124](124-the-host-shell.md) (the shell and its ring), [129](129-keys-pressed-into-an-instrument.md) (keys: a call that falls on its frame) and [138](138-hands-on-the-live-player.md) (hands, and paused as the root clock held still).*

## Context

Cell studio plays two things through its own Tone.js chain that no text loaded into the live player plays.
A followed Jambot session: each text the session states is compiled, each stretch's notes taken from its plan (`eventsBetween`), played as the host's performers play them (`perform`: each note's velocity and length with its bar's feel), and laid on the page's clock, stretched to the host's.
And a turntable turned by hand while stopped: the notes it passes (at most 32), retimed over how long the hand took.
The live player compiles a text and lays its own windows: it had no way to sound notes laid from outside, so the switch (yggi/cell-studio#755) would have left both silent.
The other ways (load each section's text and let it play its own notes; keep the own chain for sessions) lose the performers' feel and the host's clock, or keep Tone.js for one path.

## Decision

1. **`lay(window, at?, scale = 1)`** on the player (`createPlayer`) and the shell (`createLivePlayer`, a `lay` message in `web/protocol.ts`): a `Window` of a plan, plain data, its start heard at `at` seconds of the player (now where left out), its times and lengths stretched by `scale`, as `retime` puts them.
   It answers whether it took (`Laid`; the shell's `ShellHanded`): a stretch of 0 or less, a time that isn't finite and a player with nothing loaded are refused.
2. **It falls on its frame, as a hand does** (138 item 2): queued by the frame of its first note, given when the player lays that frame, so a scripted run of lays renders the same in chunks of any size as whole, and the shell's blocks are the headless player's, to the bit.
3. **The piece in force there sounds it**, fed or not, its moving tapes' speeds and its bodies' tunings with it; a voice that piece doesn't sound is silent.
   Laid while paused it sounds too: the root clock stands, what is laid plays (a turntable turned by hand).
   A window that runs past a takeover is the feed's to cut: laid notes go to the renderer in force when they are given.
4. **A note laid after its frame is heard from the frame playing**, as any note added late is, and counted (`stats().laidLate`): nothing is dropped in silence.
5. **`load(code, at, { fed: true })`: a text that lays none of its own notes.** Its voices, mixes and effects sound only what is laid; a seek strikes nothing of its own.
   It takes over at the very frame `at` asks (not the next window, not a bar line, and keeping no beat): the feed's clock is its own, and the notes laid after a switch must fall in the text that took over.

## Consequences

- Cell studio follows a session and turns a turntable through the live player, and its own chain can go (yggi/cell-studio#755's last step).
- The feed resolves what its texts read: a version 2 score read with the session's fragments needs them in the worker's resolver (the frontend's own, as Cell studio's shell worker serves its fragments).
- Jambot could play its band the same way, laying the notes its performers play into its rig, in place of a press and a release a note; that is its choice to make.
