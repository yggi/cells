---
id: voicing
source: seed
---

```cells
&voiced from (&turn, &open) &in
&voiced step=&in spread(invert(&in, &turn), &open)
&turn free(1, -3..3, label="inversion")
&open free(0, 0..2, label="spread")
```

A chord's tones moved by octaves (#1247): turned over `turn` times (`invert`: its lowest tone up an octave each time, or below 0 its highest down), then opened by `open` octaves (`spread`: every other tone up).

**Takes a harmony**, a line of notes or chords, and gives a line: `through voicing` on a voice, or `&x from voicing &chords`, played `&x * &voice`.

The facet `processor`, with no style: taken by its name (decisions 090, 150).
