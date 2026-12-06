### Changed

- **A rest between stacks keeps the chord in force** (#1052): a braid whose steps are stacks and rests (`[0,2,4] ~ [5,7,9] ~`, as `cellsFromMidi` writes chords held short of their step) is read through as a braid of stacks. At a rest, a line `over=` it reads the chord struck before it, round the braid's end where a lap opens on a rest. Before, such a braid read as a plain table, its chords' tones in order. No example, fragment or doc reads over such a braid, and none sounds different (the event snapshot is unchanged).
