---
id: arpeggiator
source: seed
---

```cells
&arp from (&clock, &gate, &order, &octaves, &gaps) &in
&arp over=&in gaps=&gaps step=&clock legato=&gate figure(&order, &octaves)
&clock step=4n*free(4, 1..8, label="rate") 0
&gate free(.5, .1..1, label="gate")
&order free(0, 0..4, "up down updown played pick", label="order")
&octaves free(2, 1..4, label="octaves")
&gaps free(1, 0..1, "latch gaps", label="latch")
```

The chord in force played a note at a time.

**Its arguments:** `clock`, a line it steps by (`clock=step=16n`; four a beat by default, the rate left free); `gate`, each note's share of its step; `order`, 0 up, 1 down, 2 up and down, 3 as played, 4 drawn (`figure`, #1219); `octaves`, how many it climbs, 1 to 8; `gaps`, 1 to rest where nothing is held, 0 to play on over the last chord.

**Takes a harmony**, a line of notes or chords, and gives a line: `through arpeggiator` on a voice, or `&x from arpeggiator &chords`, played `&x * &voice`.

The facet `processor`, with no style: taken by its name (decisions 090, 150).
