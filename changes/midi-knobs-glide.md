### Fixed

- The example `midi-knobs` opens and closes its filter over two bars, as its description says: its `&open` is `ramp loop=&bar/8 .2 .9`, a lap of eight of the bar's beats, where `loop=&bar*2` turned it twice a beat, so cc74 went 25 and 70 by turns each sixteenth. The values it sends move; its notes don't. The lfo module's prose and patchbay's note now say what `loop=&bar/16` is: four bars of 4/4, not eight.
