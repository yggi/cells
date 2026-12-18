### Changed

- The bytecode's profile byte follows yggi/microcell#61's steps (#62 to #66). Profile 0 is an instrument played by hand: its voice, envelopes, filters and effects. Profile 1 adds stepped braids, 2 shifts, picks and sources, 3 ramps and soft time, and 4 physics and recordings. A signature needs no profile, and a voice's own noise (`s=white`) needs profile 0. 39 of the 52 seed instruments now need profile 0 (none did before). `profileNeeds(core)` gives the profile and the word that set it. Every vector's bytecode in `fixtures/native/` moves by its header's profile byte.
