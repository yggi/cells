---
id: harmonizer
source: seed
---

```cells
&chord from (&key, &shape, &each) &in
&chord over=&key on=&in step=&in each=&each &shape
&key scale(ionian)
&shape free([0,2,4])
&each free(0, 0..1, "lowest each", label="chord on")
```

A chord of the key on the note held (`on=&in`, #1221): the degrees of `&shape` counted from it, struck at each change.

**Its arguments:** `key`, the scale it reads (C major); `shape`, the chord as degrees, a braid left free (`[0,2,4]` a triad, `[0,2,4,6]` a seventh); `each`, 0 for one chord on the lowest note held, 1 for one on every note (#1245).

It leads no voices and turns no chord: those are `voice_leading` and `voicing`, after it. A copy may lead by itself with the word on its line, `&chord lead=1 from harmonizer &in`.

**Takes a harmony**, a line of notes or chords, and gives a line: `through harmonizer` on a voice, or `&x from harmonizer &chords`, played `&x * &voice`.

The facet `processor`, with no style: taken by its name (decisions 090, 150).
