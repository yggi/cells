---
id: metric_accent
source: seed
---

```cells
&accent from (&density, &sync, &peak, &floor, &meter)
&accent [&floor * (&weight >= &cut) + &weight * &peak * (&weight >= &cut) + &weight * &floor * -1 * (&weight >= &cut)]
&weight [&grade + &grade * &sync * -1 + &next * &sync]
&grade [1 + &meter * -.2]
&next [1 + &meter[>>1] * -.2]
&cut [1 + &density * -1]
&density 1
&sync 0
&peak .8
&floor .2
&meter meter("4/4", 16n) step=16n
```

A bar's accents from its metric weights (#799): a line of levels a role multiplies its hits by, the downbeat strongest, then the half bar, the beats and the finest steps (`&euclid * &euclidLevel`). **Plain cells** (decision 144, #1248): a sum of the meter's grades, read a sixteenth a step, as a voiceless mix writes one (decision 079), so its copy is lines like any template's, and a frontend that reads a groove's lines alone reads them written out (`answered`).

**Its weights are the bar's meter's** (#906): its grades, one a step, as the family's meter contract writes them (yggi/music-commons `contracts/meter`, version 2), the `meter` cell's levels, each weighed by how high it stands, `&grade`: the downbeat 1, a group's or the half bar's start .8, a beat between .6, an eighth .4, a sixteenth .2. So 3/4 stresses its beats, 6/8 its two dotted quarters, 7/8 its groups (3+2+2), and 5/4 its 3+2.

Its arguments: `meter`, a meter line stepped a sixteenth a step, 4/4 by default, or the piece's own, `metric_accent(meter=&grades)` with `&grades meter("7/8", 16n) step=16n`; `density`, 0 to 1, which steps play (1 every one, 0 the downbeat alone): a step plays where its weight is at least `1 - density`, a comparison, `(&weight >= &cut)` (#1258); `sync`, 0 to 1, how far each step leans toward the weight of the step after it (an anticipation), `&meter[>>1]` its next step's grade (#1257); and `peak` and `floor`, the downbeat's level and the lightest step's. A bar of 4/4 at the defaults is `.8 .32 .44 .32 .56 .32 .44 .32 .68 .32 .44 .32 .56 .32 .44 .32`.

It has no style: a bar's weights are every style's, so no query finds it, and a fragment takes it by its name (decision 090), as the funk, lo-fi and bossa grooves take their euclid's levels: `&euclidLevel from metric_accent(floor=.23, peak=.3)`.
