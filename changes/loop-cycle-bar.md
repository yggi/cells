### Changed

- A line that turns once a bar or slower writes its lap per lap of the bar, `loop=cycle(&bar)/n` (#27's F2, ruled; #1123): `loop=&bar/n` is a lap per n of the bar's beats, two bars of 4/4 at `/8` but 2⅔ of 3/4. The examples, the docs and the reference's examples are respelt so (`&bar/16` → `cycle(&bar)/4`, `&bar/4` → `cycle(&bar)`); a lap faster than a bar still counts beats (`loop=&bar*2`), and nothing they play moves; `loop=&bar/n` still reads as it did.
