---
title: "Telegraph: a text keyed in Morse"
tags: [tutorial, sound]
tier: 8
description: "International Morse code from the library: each letter a cell of dits and dahs, spelled at the ITU's timing, a unit one step."
---

```cells
&morseNote label="Type a text in capitals and it's keyed: a dit one step, a dah three, letters three steps apart, words seven (a / between them), over and over." about=&key
# The code is a fragment of the library (morse): &morse, a table of one cell per character,
# and &morseNames, its characters in order. spell(…) plays each character's cell at its own
# length, then a rest; step= is the speed, 10 units a second about 12 words a minute.
&morse, &morseNames from morse
&key step=free(10, 4..30) label="the text, keyed" spell(free("CQ/CQ/DE/CELLS/"), &morse, &morseNames)
&tone s=sine loop=700 env=&(map=adsr .004 .02 1 .008)
&out postgain=4.93 map=sample [&key * &tone * .3]
```
