### Added

- **A sound head takes a voice's processors** (decision 116, #1058): `lpf=` `lpq=` `hpf=` `hpq=` `bpf=` `bpq=` `ftype=`, `distort=` `crush=`, the compressor (`compressor=` and its four settings), `room=` `delay=` `delaytime=` `delayfeedback=` on a read head of a tape that records a mix. They are carried on `AudioTape.heads[i].processors` (as written, e.g. `{ lpf: 900, distort: .3 }`); the head stays a head, not a voice. A frontend that plays tapes (Cell studio's `src/audio/voice/tape.ts`) plays them after the head's read and before its output, as a voice's after its source; until then they are silent there, and no piece writes them yet.

### Changed

- A tape of notes (`write=&melody`) warns where it is given a sound tape's wear (`tone=` `drive=` `hiss=` `print=` `printgap=` `dropout=`), and its heads where given `wander=`, `wanderhz=` or a processor: each did nothing, silently. No piece changes how it sounds.
