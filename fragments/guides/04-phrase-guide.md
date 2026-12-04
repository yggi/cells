---
id: phrase_guide
source: seed
---

```cells
&guide from &key style=&(map=style sync=.5 harm=.5 bite=.5)
&guide over=&key step=1m cycle=4 0 ~!3
```

The first bar of each phrase of four, the key's tonic held the bar (yggi/jambot#784, #1035): a guide for hardware that starts its own pattern again with the band's phrase, a sequencer restarted on a note or a looper. It is the tonic guide (`tonic_guide`) on the first bar of four and silent on the other three; a phrase is four bars, as Jambot's sections build them, counted from where the score starts.

**A guide** (decision 112): a line a frontend plays beside the score it is given, on a MIDI card of its own (`withGuides`): `&phrase=guide from phrase_guide &key`. Its note is a pitch class, the tonic over C4; the frontend's output places the octave.

At the centre of style space, weight 1, as the facet `guide`.

**Its signature** (decision 065): `&guide from &key`, the key its main argument.
