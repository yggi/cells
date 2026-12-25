---
id: transposer
source: seed
---

```cells
&moved from (&shift) &in
&moved [&in * &shift]
&shift hold step=1 free(0, -48..48)
```

What sounds, moved by `shift` semitones: the pitch held on the mix moves every voice in it (decision 006), each note keeping its start, its length and its level.

A line may move it, `transposer(shift=&steps)`, with `hold` on it so that it starts no notes: `&steps hold step=1m 0 5`.

**Takes what sounds**, a mix, and gives a mix: `through transposer` on a voice, or `&x from transposer [&tune * &voice]`.

The facet `processor`, with no style: taken by its name (decisions 090, 150).
