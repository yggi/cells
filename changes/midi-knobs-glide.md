### Fixed

- The example `midi-knobs` opens and closes its filter over two bars, as its description says: its `&open` is `ramp loop=cycle(&bar)/2 .2 .9`, a lap per two laps of the bar, where `loop=&bar*2` turned it twice a beat (a lap per step of `&bar`, its beats), so cc74 went 25 and 70 by turns each sixteenth. The values it sends move; its notes don't. The modules' prose (`lfo`, `lowpass`, `osc`) writes a rate per bar as `loop=cycle(&bar)/n` too, which holds in any meter, and patchbay's note now says its `&sweep` comes round every four bars, not eight.
