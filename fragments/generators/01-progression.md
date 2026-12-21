---
id: progression
runtime: builtin
source: seed
lifted: yggi/jambot packages/engine/src/themes.ts @ 7ad2f5d
---

```cells
&harm from (&mode, &kind, &harmony, &entropy, &seed, &section, &avoid) &key
&harm over=&key step=1m%8 fill()
&mode aeolian
&kind 0
&harmony .5
&entropy 0
&seed 0
&section 0
&avoid -1
```

The harmony facet's default generator (#1217, decision 144): eight bars of `&harm` written from a style's harmony and entropy, a mode, the kind of section and a seed. **A built-in plugin-fragment** (decision 085, 090): its one fill is a braid, answered once when a `from` line takes it, so the piece's copy holds the chords as written (`src/engine/themes.ts`, `runtime: builtin`). It is what plays where no harmony fragment lies near the style: a frontend that finds none takes this one by its name, `&harm from progression(mode=dorian, harmony=.6, seed=3) &key`, and plays no table of its own.

**What it writes** is Jambot's theme, lifted draw for draw from `buildTheme` (yggi/jambot `themes.ts`): the same arguments lay the chords Jambot's band laid there.

- Under `harmony` .33, a vamp: one of the mode's vamps, drawn (the ones `tonic_vamp` and its siblings were lifted from); under .15 its first chord four bars and its second four, from .15 two bars each, twice over.
- From .33, a progression of four bars walked through the mode's table of which degree follows which, flattened by `entropy`; more motion by fifths as `harmony` rises past .4; the fourth bar a cadence to the mode's dominant (mixolydian's ♭VII, phrygian's and locrian's ♭II).
- Past .7, a bar may lead into the next through its secondary dominant on its second half (`[[0,2,4] [1,3#,5#,7]]` in aeolian), or the fourth bar become a ii–V. The second four bars repeat the first, their last drawn again with a chance that grows with entropy.

Its arguments: `mode`, one of the seven church modes, the key's (aeolian by default); `kind`, the section's, by its name or its place: `a` (0, the default) its groove's own, `b` (1) a contrast that starts away from the tonic, `build` (2) one that starts on the fourth degree; `harmony` and `entropy`, the style's harmony axis and its reach, 0 to 1; `seed` and `section`, a whole number each, which key its draws, so a frontend's song and section draw their own lap and draw it again alike; `avoid`, a vamp a contrast moves off (its A theme's, by its place among the mode's), −1 for none.

It has no style: it is every style's last resort, found by rule where a query misses (decision 144), never by distance (decision 090). Its fuel is 64 draws.

**Its signature** (decision 065): `&harm from (&mode, &kind, &harmony, &entropy, &seed, &section, &avoid) &key`. `&harm from progression &key` takes it at its defaults, `&key` its main argument.
