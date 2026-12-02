---
id: morse
source: seed
---

```cells
* from
&morse &morseA &morseB &morseC &morseD &morseE &morseF &morseG &morseH &morseI &morseJ &morseK &morseL &morseM &morseN &morseO &morseP &morseQ &morseR &morseS &morseT &morseU &morseV &morseW &morseX &morseY &morseZ &morse1 &morse2 &morse3 &morse4 &morse5 &morse6 &morse7 &morse8 &morse9 &morse0 &morseWord
&morseNames "A B C D E F G H I J K L M N O P Q R S T U V W X Y Z 1 2 3 4 5 6 7 8 9 0 /"
&morseA 0 ~ 0@3 ~ ~
&morseB 0@3 ~ 0 ~ 0 ~ 0 ~ ~
&morseC 0@3 ~ 0 ~ 0@3 ~ 0 ~ ~
&morseD 0@3 ~ 0 ~ 0 ~ ~
&morseE 0 ~ ~
&morseF 0 ~ 0 ~ 0@3 ~ 0 ~ ~
&morseG 0@3 ~ 0@3 ~ 0 ~ ~
&morseH 0 ~ 0 ~ 0 ~ 0 ~ ~
&morseI 0 ~ 0 ~ ~
&morseJ 0 ~ 0@3 ~ 0@3 ~ 0@3 ~ ~
&morseK 0@3 ~ 0 ~ 0@3 ~ ~
&morseL 0 ~ 0@3 ~ 0 ~ 0 ~ ~
&morseM 0@3 ~ 0@3 ~ ~
&morseN 0@3 ~ 0 ~ ~
&morseO 0@3 ~ 0@3 ~ 0@3 ~ ~
&morseP 0 ~ 0@3 ~ 0@3 ~ 0 ~ ~
&morseQ 0@3 ~ 0@3 ~ 0 ~ 0@3 ~ ~
&morseR 0 ~ 0@3 ~ 0 ~ ~
&morseS 0 ~ 0 ~ 0 ~ ~
&morseT 0@3 ~ ~
&morseU 0 ~ 0 ~ 0@3 ~ ~
&morseV 0 ~ 0 ~ 0 ~ 0@3 ~ ~
&morseW 0 ~ 0@3 ~ 0@3 ~ ~
&morseX 0@3 ~ 0 ~ 0 ~ 0@3 ~ ~
&morseY 0@3 ~ 0 ~ 0@3 ~ 0@3 ~ ~
&morseZ 0@3 ~ 0@3 ~ 0 ~ 0 ~ ~
&morse1 0 ~ 0@3 ~ 0@3 ~ 0@3 ~ 0@3 ~ ~
&morse2 0 ~ 0 ~ 0@3 ~ 0@3 ~ 0@3 ~ ~
&morse3 0 ~ 0 ~ 0 ~ 0@3 ~ 0@3 ~ ~
&morse4 0 ~ 0 ~ 0 ~ 0 ~ 0@3 ~ ~
&morse5 0 ~ 0 ~ 0 ~ 0 ~ 0 ~ ~
&morse6 0@3 ~ 0 ~ 0 ~ 0 ~ 0 ~ ~
&morse7 0@3 ~ 0@3 ~ 0 ~ 0 ~ 0 ~ ~
&morse8 0@3 ~ 0@3 ~ 0@3 ~ 0 ~ 0 ~ ~
&morse9 0@3 ~ 0@3 ~ 0@3 ~ 0@3 ~ 0 ~ ~
&morse0 0@3 ~ 0@3 ~ 0@3 ~ 0@3 ~ 0@3 ~ ~
&morseWord ~ ~ ~
```

International Morse code (ITU-R M.1677-1) as a table `spell(…)` reads (#968): `&morse`, a table of one cell per character, A to Z, 1 to 0, and `/` a word's gap, and `&morseNames`, the characters in the table's order, a text cell (decision 101). A piece takes both and spells a text: `&morse, &morseNames from morse`, then `&sos step=16n spell("SOS/SOS", &morse, &morseNames)`.

Each character is a cell of its marks, a dit `0` one step and a dah `0@3` three, a step's gap between them, and two rests after, so with the rest `spell` adds after each character letters are three steps apart; `&morseWord` is three rests, so a word's gap is seven: the ITU's 1, 3 and 7, a unit being one step of the line that spells. A spliced cell plays at that line's step (#968, #973), so `step=` sets the speed: at 60 bpm, `16n` is a unit of 250 ms, about 5 words a minute. The text is spelled as written, so its letters are capitals; a character not among the names (a space, a lower-case letter) rests two steps.

It plays 0, the note the line's voice plays: a tone at one pitch, as a telegraph's. Its kind is `code`, with no style, taken by its name (decision 090).
