---
id: root_guide
source: seed
---

```cells
&guide from &harm style=&(map=style sync=.5 harm=.5 bite=.5)
&guide over=&harm step=&harm 0
```

The chord's root, one note each step of the harmony, held the step (yggi/jambot#784, #1035): a guide for a transposing sequencer that follows the harmony rather than the key. It reads the chord in force at its start (`over=&harm`, degree 0) and steps at the harmony's own rate (`step=&harm`), so where the harmony changes a bar it strikes once a bar, and where it changes on the half bar, twice. A chord written for two steps (`[0,2,4]@2`), or twice, is struck on each; a frontend that wants it held until the chord changes, for an arpeggiator, passes the guide with `hold: true` and reads its notes through `holdGuides` (decision 112 §7).

**A guide** (decision 112): a line a frontend plays beside the score it is given, on a MIDI card of its own (`withGuides`): `&root=guide from root_guide &harm`. Its note is a pitch class, where the key places the root over C4; the frontend's output places the octave.

At the centre of style space, weight 1, as the facet `guide`.

**Its signature** (decision 065): `&guide from &harm`, the harmony its main argument.
