---
id: voice_leading
source: seed
---

```cells
&led from &in
&led step=&in lead &in
```

Each chord as it comes, each of its tones in the octave that moves the voices least from the chord before (`lead`, #1243). The first chord plays as written.

It knows no key and no shape: any chords go in, a harmony's, `harmonizer`'s or the keys held.

**Takes a harmony**, a line of notes or chords, and gives a line: `through voice_leading` on a voice, or `&x from voice_leading &chords`, played `&x * &voice`.

The facet `processor`, with no style: taken by its name (decisions 090, 150).
