---
id: phrase_guide
source: seed
---

```cells
&guide from (&bars) &key style=&(map=style sync=.5 harm=.5 bite=.5)
&guide over=&key step=1m cycle=&bars 0 ~!&rest
&rest [&bars + -1]
&bars 4
```

The first bar of each phrase of four, the key's tonic held the bar (yggi/jambot#784, #1035): a guide for hardware that starts its own pattern again with the band's phrase, a sequencer restarted on a note or a looper. It is the tonic guide (`tonic_guide`) on a phrase's first bar and silent on the rest; a phrase is `&bars` bars, four where the frontend passes none, as Jambot's sections build them, counted from where the score starts. The line is the tonic and `&bars` less one bars of rest (`~!&rest`, `&rest [&bars + -1]`, read as the piece is built, decision 105), coming round after `&bars` bars (`cycle=&bars`), so a phrase of any length from two bars is one number: `phrase_guide(bars=8)`, a guide's `args: { bars: 8 }`. A phrase of one bar is the tonic guide.

**A guide** (decision 112): a line a frontend plays beside the score it is given, on a MIDI card of its own (`withGuides`): `&phrase=guide from phrase_guide &key`, or of eight bars `&phrase=guide from phrase_guide(bars=8) &key`. Its note is a pitch class, the tonic over C4; the frontend's output places the octave.

At the centre of style space, weight 1, as the facet `guide`.

**Its signature** (decision 065): `&guide from (&bars) &key`, the key its main argument, the phrase's length in bars optional (4).
