---
id: held_arp
source: seed
---

```cells
&guide from &held style=&(map=style sync=.5 harm=.5 bite=.5)
&guide over=&held gaps step=16n up(1)
```

An arpeggiator over the keys a player holds (decision 128, #1053): the notes held now, up in the order struck, a sixteenth each, round again from the first. It reads the stack in force (`over=&held`), the line a host writes at each key struck or let go (`withHeldNotes`), and rests where none is held (`gaps`), so it starts with the hands and stops with them, within a window (43 ms).
It counts from the start of the piece, not from the key struck: a stack of three struck on a step where the count stands at two starts on its third note. Restarting at the key struck is a follow-up.

**A guide** (decision 112): a line a frontend plays beside the score it is given, on a MIDI card of its own (`withGuides`), here over the score's `&held` (`{ name: 'arp', id: 'held_arp', over: 'held' }`). Its notes are where the held keys were: the guide's voice at C4 places a stack's 0 at 60.

At the centre of style space, weight 1, as the facet `guide`.

**Its signature** (decision 065): `&guide from &held`, the held notes its main argument.
