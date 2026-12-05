---
id: tonic_guide
source: seed
---

```cells
&guide from &key style=&(map=style sync=.5 harm=.5 bite=.5)
&guide over=&key step=1m 0
```

The key's tonic, one note a bar, held the bar (yggi/jambot#784, #1035): a guide for a transposing sequencer or an arpeggiator outside the band, which follows the key the score states. Its degree 0 over the key, struck on each bar's first step and held to the next, in any meter the score writes, swing and bends included: the bar is the meter's (`step=1m`).

**A guide** (decision 112): a line a frontend plays beside the score it is given, never in it, on a MIDI card of its own (`withGuides`, `src/repository/guides.ts`). The frontend says which cell of the score it reads, its main argument: `&tonic=guide from tonic_guide &key`. Its note is a pitch class: `withGuides` plays it on a voice at C4, so the tonic goes out as 60 to 71, and the frontend's output places the octave its device reads.

At the centre of style space, weight 1, as the facet `guide`: a guide is a player's choice, not a style's, so every style finds each guide alike.

**Its signature** (decision 065): `&guide from &key`, the key its main argument.
