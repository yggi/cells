---
id: chord_guide
source: seed
---

```cells
&guide from &harm style=&(map=style sync=.5 harm=.5 bite=.5)
&guide over=&harm step=&harm [0,1,2]
```

The chord in force, its root, third and fifth, held each step of the harmony (yggi/jambot#784, #1035): a guide for an arpeggiator outside the band, which follows the harmony the score states. It reads the chord in force at its start (`over=&harm`, its first three tones) and steps at the harmony's own rate (`step=&harm`), so a chord that changes each bar is struck each bar and held to the next, and one that changes on the half bar, twice a bar. A chord written for two steps (`[0,2,4]@2`), or twice, is struck on each; a frontend that wants it held until the chord changes, for an arpeggiator, passes the guide with `hold: true` and reads its notes through `holdGuides` (decision 112 §7).

**A guide** (decision 112): a line a frontend plays beside the score it is given, on a MIDI card of its own (`withGuides`). Its main argument is the score's harmony, the table its parts read their chords from (`over=&harm`): `&chord=guide from chord_guide &harm`. Its notes are where the key places the chord over C4: the root above the key's tonic, the third and the fifth over it; the frontend's output places the octave its device reads.

At the centre of style space, weight 1, as the facet `guide`.

**Its signature** (decision 065): `&guide from &harm`, the harmony its main argument.
