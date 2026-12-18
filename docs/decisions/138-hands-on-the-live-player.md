# 138 · Hands on the live player: strike, damp, bow, grab and scrub fall on their frame, and a paused piece is its root clock held still

**Date:** 2026-12-18 · **Status:** accepted (the owner, 2026-12-18: "Accept 138 as written") · Issues: #1168, #1074 (rung 4), yggi/cell-studio#755 (rung 7), #1113, #1171

*Read with [129](129-keys-pressed-into-an-instrument.md) (keys: a call that falls on its frame), [124](124-the-host-shell.md) (the shell and its ring), [095](095-one-root-meter.md) (one root meter a piece), [130](130-a-tempo-moved-by-cells.md) (a body retuned in place) and [133](133-taps.md) (taps).*

## Context

Cell studio plays five gestures besides a key, each straight into its own Tone.js graph around its look-ahead: a resonator **struck** where the finger lands, **damped** by a finger held still on it, **bowed** by a finger dragged across it; a physical clock (a motor's disc, a belt) **grabbed**; a sound tape **scrubbed** by a hand on its reel.
Its switch to cells' live player (yggi/cell-studio#755) would drop all five, since the player and the shell take keys (decision 129) and nothing else.
Every hand also takes a stopped transport to paused, so a resonator struck while stopped rings and a tape held while stopped plays its lap.
The shell has no stop at all: it renders the loaded piece from its position until the next load.

The owner, 2026-12-17, on #1168: hands work while stopped, and "play state is just if the tempo/bar is stepping or not".

## Decision

1. **Five calls, beside `press` and `release`,** on the player (`createPlayer`) and the shell (`createLivePlayer`, a worker message each in `web/protocol.ts`):
   `strike(resonator, x?, exciter?, at?)`, `damp(resonator, on, at?)`, `bow(resonator, amount | null, at?)`, `grab(cell, speed | null, at?)` and `scrub(tape, u | null, at?)`.
   Each answers whether it took and why not, as `press` does (`Handed`: `ok`, `why`).
   A name that isn't a resonator, a physical clock or a sound tape of the piece playing is refused with its reason.
   `null` lets go.
2. **Each falls on its frame,** as a key does (129 item 7): the player lays what comes before it, then the hand, then the rest.
   A scripted run of hands renders the same in chunks of any size as whole, and the shell's blocks are the headless player's, to the bit.
   So a take of hands replays headless (L27; cell-universe's decision 116).
3. **The units and time constants are Cell studio's,** written as constants in cells:
   `x` from 0 (the rim) to 1, .5 the centre, where a note strikes; `exciter` by its index in the braid, the first where left out (as Cell studio's pad strikes);
   damping moves each mode's Q to `min(q, 2)` and a spring's feedback to 0.1, as one-poles of 20 ms on and 50 ms off, the board too;
   a bow's `amount` from 0 to .6, a noise keyed by the cell's seed and the frame into the resonator's input, its gain moving at 30 ms;
   a grab's `speed` 1 on tempo, 0 held still, −1 backwards, held for 0.35 s unless renewed (the hand vouches for no more, as `physics.ts` reads it);
   a scrub's `u` in tape seconds, each head reaching `now − real(u − at)` in 15 ms and growing with time after, so a still hand is silence; let go, a head plays on until fresh tape reaches it and splices back in 20 ms.
   Each is computed per 32-frame block from frame 0, as moving filters are.
4. **Paused is the root clock held still, not a player that stops rendering.**
   `pause(at?)` and `play(at?)` on the player and the shell set whether the piece's root meter (095) steps.
   Paused, its nominal time stands at the second it was paused, and every clock it drives stands with it: no window lays a note, and a tape's motion, which follows its clock, stands, so a scrub turns its lap (Cell studio's `HeldTapes`).
   The renderer runs on: resonators ring and take hands, notes already sounding are let go at the pause and ring out their release, and keys still sound.
   `play` goes on from where the clock stands, a scrubbed tape from where its reel was left (yggi/cell-studio#228).
   A piece starts playing where it is loaded unless `load` says `paused`.
   The wall clocks (095 item 5) are the environment's and keep running.
5. **A player owns its physics.** The warps a grab moves belong to the player, not to the `CompileResult`, so an offline render beside the live one on the same result can't be moved by a hand on it.
   A load starts them clean, as `resetPhysics` does today; a grab is not kept through a load (a hand renews itself every 30 ms, so it takes the new piece within one renewal).
6. **Resonator hands keep the voice they hold through a load** where the resonator sounds as it did, as a key does (129 item 9): a bow goes on, a damp stays down.
   Where the resonator changed, the hand is let go at the swap.
7. **The take of hands** is a script here: the calls with their seconds, replayed.
   Written as text is a follow-up beside #1113: a strike is a note on the resonator's line, damp, bow, grab and scrub are held lines, as a set's take is.

## Why

- **One shape for every hand.** Keys already fall on their frame and answer whether they took; five more calls of that shape add nothing a host must learn anew, and chunks equal whole for all of them by the same test.
- **Paused as a clock, not a gate on rendering.** The owner's rule makes a hand while stopped the same thing as a hand while playing: the renderer never stops, only the root clock's steps do.
  Holding the clock still, rather than running it with no notes laid, keeps the position where the piece was paused, so play goes on from there and a scrubbed tape from where its reel stands.
  It is a contraction too: a grab at speed 0 already stops a motor's clock and every clock it drives; pause is that on the root, held until play rather than for 0.35 s.
- **Cell studio's numbers.** The gestures already sound right there; taking its constants means the switch changes the engine under a hand, not what the hand does.
- **A player's own physics.** A warp in a `WeakMap` on the result is shared by anything holding that result, so a hand on the live player could move an export rendering beside it.

## Rejected

- **Pause as a hand at speed 0 on the root clock.** It eases to a stop over the hand's 13 ms, as a braked disc does, but a hand lapses after 0.35 s unless renewed, so the host would renew a pause forever.
- **Pause as no notes laid while the clock runs.** Play would then go on from where the clock ran to, not from where it was paused, and a tape would keep moving under a still reel.
- **Stopping the renderer.** Resonators would stop ringing and hands while stopped wouldn't sound, against the owner's rule.
- **Hands as lines the host loads** (128's form for held keys): a window late, a compile and a swap a gesture, at a grab every 30 ms.

## Consequences

- The renderer: `Resonator.damp(frame, on)`, `Resonator.bow(frame, amount)`, `strike` reached from the player, `SoundTape.scrub(frame, u)`.
- The player and the shell: `strike`, `damp`, `bow`, `grab`, `scrub`, `pause`, `play`, and `load`'s `paused`; the player's own warps.
- `src/engine/hands.test.ts`: a scripted run with every hand (a strike, a damp of 0.5 s, a bow swell of 1 s, a grab braking a disc for 2 s, a scrub back 1 s and let go, a pause of 1 s struck and scrubbed) renders the same at blocks of 32 to 2048 frames, within −100 dB; each hand alone against its bound (#1168's bounds); a name that isn't one refused.
  `web/shell.test.ts`: the same run through the worker, block for block.
- No event or audio snapshot of an existing example moves: with no hands, nothing here sounds.
- The player lays a window no further than the frames asked of it (a render call), so a hand made between two calls, a grab or a pause, falls before anything it moves is laid, in chunks of any size as whole.
- A pause holds each sound tape's reel where its clock stopped it, as `scrub` holds it, and play lets it go.
- Cell studio routes its hands to the shell as part of its switch (yggi/cell-studio#755), and `HeldTapes` goes there.

## Open

- The latency and cost of a grab renewed every 30 ms at `HANDS_RING`, on the shell in a browser, are not measured yet (#1187).
- While paused, a tape's loop still goes round, losing what `erase=` and its wear take, where Cell studio's `HeldTapes` freezes it losslessly. Whether a paused loop freezes is open (#1186).
- A scrub after a pause reaches back over what was written before it on the player's seconds, not the piece's: a reel scrubbed back past the pause hears the pause's length later than the tape stood.
- Several pieces in one file, each with a play state of its own, is #1171; this decision gives one piece one.
