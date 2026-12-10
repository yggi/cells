### Changed

- S1 (`soundsIdentical`, `soundResidual`) hears a voice's parameter that knobs alone hold as the number they hold it at (decision 070 §5, #1129): `lpf=0..6000 * &cutoff` with `&cutoff .1` sounds identical to `lpf=600`, so a copy of an instrument with knobs (`&bass loop=D2 from ensemble_bass(cutoff=.1)`) sounds identical to its voice written out. An instrument's `range=` and what no listener hears are no longer read in a voice's sound. Texts S1 called different can now be identical; none it called identical becomes different. No piece's sound or events change.
