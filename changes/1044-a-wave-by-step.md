### Changed

- **A wave written with `step=` is a wave, as with `loop=`** (#1044): a braid with no sound of its own turning 20 times a second or faster starts no notes, whichever way its rate is written. `&sq step=1046.5 0 1` in a pitch sum bends the melody at 523 Hz, as `&sq loop=523.25 0 1` does, where it started 1,047 notes a second. No example or seed writes one, so none moves. **What breaks a piece, and its migration:** a fast line that alone starts a voice's notes, `&n step=256 0`, is an error that says it is a wave. Repeat its steps so that one turn lasts longer, `&n step=256 0!16`, and it plays the same 256 notes a second.
- What makes a stepped braid a wave counts its steps as they play: `0!16` is 16 and `&phrase` as many as the phrase has, where each counted as one (#1044).
