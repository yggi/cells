# Mixes and the sound card

Output is cells too. A chord of sounds is a mix, and a cell with `map=sample` is the sound card. Its sibling, a cell with `map=midi`, is a MIDI card, whose entries are MIDI channels: [midi.md](midi.md).

```cells
&theme step=1 0 2 4 5
&vibrato hold loop=5 0 .1 .15 .1 0 -.1 -.15 -.1
&lead s=saw loop=261.63 lpf=2200
&pedal step=4 0
&bass s=saw loop=65.4
&mix [(&theme + &vibrato) * &lead * 1.2,
      &pedal * &bass * 0.8]
&out loop=SAMPLE_RATE map=sample &mix &mix      # the sound card: two channels, the same mix
```

## The algebra of a mix

A mix is written with `+` and `*`, and these sorts of things meet in it ([decision 006](https://github.com/yggi/cells/blob/main/docs/decisions/006-mix-algebra.md); the exact rules, in the order they decide, are in the [reference](reference.md#sorts-what-a-cell-is-in-a-mix)):

- **pitches**: semitone streams, such as a melody, a cell reading a table, or a vibrato
- **volumes**: cells with `map=amp`, `map=db` or `map=adsr` (an envelope)
- **signals**: sound. A cell is a signal by what it is, not where it is written: it has a sound parameter (`s=`, `lpf=` …), or it is a mix (an instrument), a pattern read through a kit, or a read head of a sound tape.
- **waves**: a braid turning at an audio rate (`loop=440`, `loop=C4`, or `step=880` on two steps: 20 turns a second and up) with no sound parameter of its own; it starts no notes. Alone in a product it is the sound (a waveform voice: `&tune * &square`); in a pitch sum, or beside another sound, it is a pitch that moves at audio rate: a fast vibrato, which is FM (`(&tune + &op) * &lead`). One that plays as a voice in the piece stays a sound everywhere.

A **plain value** has no sort of its own. It takes its operator's: semitones in a sum, where 0 changes nothing, and a volume (a gain) in a product, where 1 changes nothing. The plain values are a number, a cell that is one number and nothing else (`&vol .5`), a `ramp` cell, and in a product a sum of values (below). **Naming a number plays as the number** ([decision 088](https://github.com/yggi/cells/blob/main/docs/decisions/088-naming-a-number-plays-as-the-number.md), law L18): `&vol .5` then `&theme * &vol * &lead` is `&theme * .5 * &lead`, and `&oct 12` then `(&pedal + &oct)` is `(&pedal + 12)`. A note by name (`&tonic D`), a table of several numbers and a line with a clock are not plain: each is a pitch, as it was. `(&pedal + 12)` is an octave up; `12 * &lead` and `&lead * 12` are twelve times louder. A gain's sign is its **polarity**: a negative gain is phase inversion, `* -.5` half the level upside down, so `* -1 * -1` is `* 1`, and a voice mixed with its inversion at equal gains cancels (`[&t * &lead * .5, &t * &lead * -.5]` is silent). The same holds for a voice's `gain=-1` and the card's `postgain=` below 0; a gate's `level=` is how far it opens, not a gain, and a negative one still warns. MIDI has no phase: a note's velocity is the size of the gain, and the sign is dropped.

| | `+` | `*` |
|---|---|---|
| pitch, pitch | a pitch: semitones add | the same: transposing twice adds |
| volume, volume | — | a volume: they multiply |
| pitch or volume, signal | — | the signal at that pitch and volume |
| signal, signal | a mix | the two multiplied, sample by sample (ring modulation) |

`-` subtracts pitches only. Parentheses group, 32 deep at most. A dash (—) is an error that names the sorts.

**Laws.** These hold wherever both sides mean something; `algebra.test.ts` checks each one on what plays:

- `a + b = b + a` and `a * b = b * a`. Order doesn't matter: the voice is whichever factor is a signal, so `&lead * &theme` is `&theme * &lead`.
- `(a + b) + c = a + (b + c)` and `(a * b) * c = a * (b * c)`. Grouping doesn't matter.
- `x * (s + t) = x * s + x * t`. A pitch or volume acting on a mix acts on each voice in it (an instrument, below).
- `(p + q) * s = p * (q * s) = (p * q) * s` for pitches `p`, `q`: transposing twice adds.

The law is about pitches, so it doesn't apply to `12` in `12 * &lead`, which is a gain. To transpose by a constant in a product, write the sum: `(&theme + 12) * &lead`.

**Two voices multiplied** ([decision 156](https://github.com/yggi/cells/blob/main/docs/decisions/156-every-number-moves.md)) are ring modulation: `&a * &b` plays the sums and the differences of their frequencies and neither of them, so a sine at 400 Hz times one at 300 is 100 and 700 Hz.
Both follow the note, and the order doesn't matter.
Each is a wave, a noise or FM, with its `loop=`, `pitch=`, `fm=`, `ratio=` and `index=`; what acts on a sound (a filter, an envelope, grit, a send) goes on the mix they are in, or multiplies them.
Two voices multiply, not three, and not a mix, a recording or a live input.
A braid turning at an audio rate with no `s=` of its own multiplies another such; beside a voice that has one it is a pitch, as it was (waves, above).
Each wave keeps its harmonics under a quarter of the sample rate, so no sum folds back.

```cells
&bar meter("4/4") step=&tempo
&tempo step=100bpm
&tune step=4n 0 3 7 5
&strike map=adsr .001 .6 0 .3
&a s=sine loop=C4
&b s=sine loop=373
&bell lpf=4000 [&strike * &a * &b, &strike * &a * .2]
&out map=sample [&tune * &bell * .5]
```

**A kit read only selects** ([decision 029](https://github.com/yggi/cells/blob/main/docs/decisions/029-kits-pass-pitch.md)). A pattern read through a kit picks a member by its number and adds no pitch; the rest of the product acts on the member picked as on any voice: its pitch terms transpose it, its volumes scale it, a clock's varispeed bends it. With no other pitch term (plain drums) each member plays at its own pitch. Of the terms that step, the finest starts notes, as in any product: a melody over a slower kit read plays on the voice the read picks, held while it lasts (orchestration):

```cells
&bar meter("4/4") step=&tempo
&tempo step=120bpm
&lead s=saw loop=C4 env=&(map=adsr .01 .2 .4 .2)
&organ s=square loop=C3 lpf=1500
&band &lead &organ
&orch over=&band step=1m 0 1                    # a bar on the lead, a bar on the organ
&theme step=4n 0 2 4 7
&out loop=SAMPLE_RATE map=sample [&theme * &orch * .3]
```

## A sum of values: a mix with no voice

A mix of cells with no voice in it, no sound to sum, is the sum of their values ([decision 079](https://github.com/yggi/cells/blob/main/docs/decisions/079-a-sum-of-cells-and-a-window.md)): each cell's value at each moment, times its gain, its weight, and any number added. A term may be a generated table that steps, a noise or a wave (`&w seed=3 step=1m/8 brown(4096, .03, 0..1)`, then `[&w + -.2]`); one that turns at audio rate, `loop=`, is an oscillator, a sound (#929).
It is a line like any other, read wherever a number moves, a style's axis or a pick reads a cell, and is its sum: a range reads it as a share, 0 to 1, and an axis holds it to the axis ([decision 151](https://github.com/yggi/cells/blob/main/docs/decisions/151-a-value-is-a-value.md)). A term may be an envelope (`map=adsr`) or a turned line (`&k[>>1]`).
Lines at several rates, summed, drift as music's slow fluctuations do, the weights how much they move at each:

```cells
&bar meter("4/4") step=120bpm
&section step=1m/8 [0|.25|.5|.75|1]
&song step=1m/32 [0|.25|.5|.75|1]
&drift [&section * .7 + &song * .3]
&line step=8n 0 2 4 7
&pad s=saw loop=C3 lpf=300..2400 * &drift
&out map=sample [&line * &pad * .3]
```

A mix with a voice is a sound, as it was: which a mix sums, sounds or values, is told by whether a voice is in it.

In a product with a voice, a sum of values is a level (decision 088): its weighted sum at each moment, held at 0 below. So two level lines crossfade, which a product alone can't write (volumes don't add):

```cells
&bar meter("4/4") step=120bpm
&line step=8n 0 2 4 7
&accent map=amp step=8n 1 .4 .7 .4
&swell ramp edge step=1m 0 1
&shape [&accent * .6 + &swell * .4]
&pad s=saw loop=C3
&out map=sample [&line * &shape * &pad * .3]
```

In a pitch sum it is an error that says what it is.

### A term shifted, and a threshold

**A term may be shifted** (#1257): `&x[>>1]` in a sum reads each step's next value, `&x[<<1]` its previous one, as the same shift reads a line anywhere; past the line's end it comes round to its start, the value as it is (a shifted pitch line climbs a lap, a value doesn't). So a step leans toward the weight of the step after it:

```cells
&bar meter("4/4") step=120bpm
&weight step=16n 1 .2 .4 .2 .6 .2 .4 .2 .8 .2 .4 .2 .6 .2 .4 .2
&lean [&weight * .8 + &weight[>>1] * .2]
&hat s=white loop=C6
&hats step=16n &hat!16
&out map=sample [&hats * &lean * .3]
```

**A comparison is 1 where it holds and 0 where it doesn't** (#1258): `(&w >= .25)`, with `>`, `>=`, `<` and `<=`, one side a cell and the other a number or a cell that is one; between two numbers, or cells that are one, it is the number 1 or 0. As a factor of a term it keeps the term where it holds, so a step plays only where its weight passes a threshold (`metric_accent`'s density):

```cells
&bar meter("4/4") step=120bpm
&weight step=16n 1 .2 .4 .2 .6 .2 .4 .2 .8 .2 .4 .2 .6 .2 .4 .2
&cut .3
&kept [&weight * (&weight >= &cut)]
&hat s=white loop=C6
&hats step=16n &hat!16
&out map=sample [&hats * &kept * .3]
```

It is read at each step, a value, never a sound: beside a voice it is an error that says so.

### A value spliced

**A splice plays what the cell spliced is, in its step, whatever its sort** ([decision 097](https://github.com/yggi/cells/blob/main/docs/decisions/097-a-splice-plays-what-it-splices.md)). A melody spliced plays its notes, as it always has. A cell that carries a value plays its value:
- a cell that is one number plays its number (law L18);
- a level (`map=amp`, `db`, `lin`) plays its levels;
- a sum of values plays its sum, read while the step lasts, so a term that moves moves it there.

A line of values may splice such cells and is a line of values still. Every reader of a value reads it alike: a level, a moving parameter, a style's axis, a term of a sum. So a plan names what each section holds and lists them, one step a section:

```cells
&bar meter("4/4") step=120bpm
&song .55
&rise step=1m 0 .143 .286 .429 .571 .714 .857 1
&groove [&song + 0]
&breakdown [&song + -.45]
&build [&song + -.15 + &rise * .45]
&drop [&song + .3]
&intensity step=1m/8 &groove &breakdown &build &drop
&line step=8n 0 2 4 7
&pad s=saw loop=C3 lpf=300..2400 * &intensity
&out map=sample [&line * &pad * .3]
```

A plain line of numbers carries no sort of its own: what reads it decides, degrees or values. So a line that splices plain lines alone stays what it was, a pattern its reader reads (a melody of phrases). A line that splices a sum of values has no notes to play: as a melody or in a pitch sum it says so.

## Notes with their levels: a product with no voice, named

A product with no voice in it and a pitch, given a cell of its own, is **notes with their levels** ([decision 087](https://github.com/yggi/cells/blob/main/docs/decisions/087-a-named-product-is-its-parentheses.md)): what a voice plays, named. In a product with a voice it plays as its parentheses (law L17):

```cells
&notes step=4 0 2 4 7
&accent map=amp step=4 1 .5 .8 .5
&phrase [&notes * &accent]            # notes with their levels: no voice yet
&glass s=tri loop=C4
&out map=sample [&phrase * &glass * .3]   # plays [(&notes * &accent) * &glass * .3]
```

A level may be a cell that is one number or a sum of values (`&level [&base + .1]`, decision 088).

**A sum with a line of notes in it, named, is a line of notes** ([decision 153](https://github.com/yggi/cells/blob/main/docs/decisions/153-a-named-sum-of-notes-is-a-line.md)): `&c [&shape + &roots]` plays in a mix as its parentheses, and `over=&c`, `on=&c` or a processor reads it as a line, on its finest term's steps. A sum of plain numbers stays a value.

A named product is named whole (`&phrase[<<]` or `&phrase^2` is an error, for now), and it is no value: read as a parameter's factor, or played with no voice, it says what it is. One line of plain numbers times numbers stays a weighted value, as above (079).

## A gate: a product with a name

A product that plays a voice can be written as a cell of its own, a **gate** ([decision 023](https://github.com/yggi/cells/blob/main/docs/decisions/023-gate-spelling.md)):
`play=` names the notes it plays, its braid what it plays them on, and `level=` how loud: a product of level cells and
a gain, each as in a product. It is
read as the product it stands for, one for each voice it plays, so it sounds as the product does:

```cells
&bar meter("4/4") step=&tempo
&tempo step=120bpm
&tune step=4n 0 2 4 7
&accent map=amp step=4n 1 .5 .8 .5
&solo map=amp step=1m 1 .3                                       # open, then ducked
&lead s=tri loop=C4 env=&(map=adsr .01 .2 .4 .2)
&leadOut play=&tune level=&accent*&solo*.5 &lead       # is [&tune * &accent * &solo * &lead * .5]
&out loop=SAMPLE_RATE map=sample [&leadOut]
```

Its braid reads as any braid of voices does. A **chord of voices** plays all of them: `[&lead, &bell]` doubles the
line. A **kit** (a table of voices, `&kit &bd &sd &hh`: [sound.md](sound.md)) is played as a pattern read through it:
the notes' numbers pick the member, 0 the first. So `&drums play=&beat &kit` plays what `&beat over=&kit` plays; notes
that read the kit already play it as well. Several bare voices (`&lead &bell`) are a kit of them, the notes picking one:

```cells
&bar meter("4/4") step=&tempo
&tempo step=120bpm
&bd note=36 s=sine loop=A1 env=&(map=adsr 0 .3 0 .1)
&sd note=38 s=white env=&(map=adsr 0 .15 0 .05)
&hh note=42 s=white hpf=7000 env=&(map=adsr 0 .04 0 .02)
&kit &bd &sd &hh
&beat step=8n 0 2 1 2
&drums play=&beat level=.6 &kit                 # the drummer: 0 the kick, 1 the snare, 2 the hat
&out loop=SAMPLE_RATE map=sample [&drums]
```

**A gate's performer plays with a feel** ([decision 063](https://github.com/yggi/cells/blob/main/docs/decisions/063-the-score-and-the-band.md) §2): the default performer (`perform`, `src/engine/perform/`) loosens each note's velocity and gates its length by keyed draws, and adds accents of its own, as far as the bar's feel goes (its swing, its entropy, its articulation: the family's feel contract).
**The part it plays as is declared, never a name** (the feel's version 3, [decision 075](https://github.com/yggi/cells/blob/main/docs/decisions/075-a-name-is-only-a-name.md), #560): `part=` on a performer's role cell (`&low map=role part=bass &lowOut`) or on a line (`&low part=bass …`), one of `bass`, `pad`, `stab`, `lead` or `drums`; `role=` on a drum line a kit plays (`&k role=kick step=16n &bd!4`), one of `kick`, `backbeat`, `ghost`, `hat`, `pedal`, `euclid`, `ostinato` (a pitched figure repeated on toms or congas), `clave` or `fill`. A line that declares none plays as written, whatever its name (`&bass` alone is no bass).
Two attributes on the gate set how far: `licence=` (velocity and length) and `accents=` (its own accents), each a share of the feel's, 1 where unwritten (as the contract plays) and 0 exactly as written; either may be `free(…)`, or a range moved by cells, read at each note's start (#1145): `accents=0..1 * &(ramp step=8m 0 1)`, accents that build over eight bars.

```cells
&bar meter("4/4") step=&tempo
&tempo step=120bpm
&tune step=8n 0 2 4 7
&v s=saw loop=C4
&leadOut play=&tune licence=.5 accents=free(0, 0..1) &v
&out map=sample &leadOut
```

**A gate's part is a performer's** ([decision 063](https://github.com/yggi/cells/blob/main/docs/decisions/063-the-score-and-the-band.md) §4).
A part that rests is written as a rest (`&leadline step=1m ~`, a tacet), and nothing is said of it.
A part a gate plays that no line writes rests too, and an info says so (`&lead2 plays &lead2line, which no line writes: it rests`): a band's own player the score has no part for.
In a piece with performers, a line that steps and that nothing plays or reads is silent, as it always was, and an info says so: a part with no performer for it, or a harmony nothing reads. It is said of what the line is, whatever its name (decision 075). A score that offers its band a line the band may leave unread says so, by a signature of heads alone, and the info leaves it unsaid:

```cells
&harm, &key from
&bar meter("4/4") step=120bpm
&key scale(dorian, D)
&harm over=&key step=1m [0,2,4] [3,5,7]
&tune over=&key step=4n 0 2 4 2
&v s=saw loop=C4
&tuneOut play=&tune &v
&out map=sample [&tuneOut]
```
An info is said, never an error: a name read anywhere else and declared nowhere is still `Unknown cell`.

A gate also plays a **stack of lines**: `play=&drumlines`, where `&drumlines [&kick, &backbeat, &euclid * &euclidLevel]`
is a chord of lines, each times its levels if it has any (level cells and numbers, as in a mix; a sound beside a line
is refused). The line is the factor that isn't a level by its own line (`map=amp`, `map=db`, `ramp`, or a number), wherever it is written: `&euclidLevel * &euclid` is `&euclid * &euclidLevel` (I4, #687); two plain lines read the first as the line. It plays each line as it would play that line alone, on each of its voices at its level, so each keeps its
own name in what sounds: a hit of `&kick` is still the kick's ([#287](https://github.com/yggi/cells/issues/287)), the
drum role the feel reads. A line may name its own voices, a hit with its own gain as Strudel writes it (`&hh:0:.4`,
`s("hh:0:.4")`); played on a kit, it strikes only the kit's voices. A stack a gate plays is that gate's part, not a
sound: mix or send the gate.

```cells
&bar meter("4/4") step=&tempo
&tempo step=120bpm
&bd note=36 s=sine loop=A1 env=&(map=adsr 0 .3 0 .1)
&sd note=38 s=white env=&(map=adsr 0 .15 0 .05)
&hh note=42 s=white hpf=7000 env=&(map=adsr 0 .04 0 .02)
&kit &bd &sd &hh
&kick note=36 step=8n &bd ~ ~ &bd ~ ~ &bd ~
&backbeat step=4n ~ &sd ~ &sd
&hat step=8n &hh:0:.5 &hh:0:.3
&rim note=37 step=1m &sd(3,8)
&rimLevel map=amp step=8n .4 0 0 .3 0 0 .5 0
&drumlines [&kick, &backbeat, &hat, &rim * &rimLevel]
&drummer play=&drumlines level=.6 &kit          # the drummer: each hit its line's, kick, backbeat or hat
&out loop=SAMPLE_RATE map=sample [&drummer]
```

A gate moves what it plays as a braid moves a cell (`play=&tune^$-12`, `^2`). A gate is a performer ([decision 058](https://github.com/yggi/cells/blob/main/docs/decisions/058-the-performer-is-a-gate.md)),
named anything, and a **role** says what its gates play as ([decision 061](https://github.com/yggi/cells/blob/main/docs/decisions/061-the-band.md)):
a cell with `map=role`, its name the role and its entries the gates that play it, two entries two players of it.
Nothing is read off a gate's name, and cells holds no list of roles: the names are the reader's (the feel plays `drums`,
`bass`, `pad`, `stab` and `lead`), and a gate no role names plays as written.

```cells
&bar meter("4/4") step=&tempo
&tempo step=96bpm
&key scale(major, G)
&violinV s=saw loop=G4 env=&(map=adsr .05 .2 .7 .3)
&melody over=&key step=8n 0 2 4 5 4 2 0 ~
&harmony over=&key step=4n -3 0 -1 0
&violin play=&melody level=.6 &violinV
&violin2 play=&harmony^$-12 level=.4 &violinV   # a violin too, but it comps
&lead map=role &violin
&comp map=role &violin2
&out loop=SAMPLE_RATE map=sample [&violin, &violin2]
```

A role is no sound: it is not mixed, sent or played (`[&lead]` says so; mix or send its gates), its entries are gates
as written, and a gate plays one role.
A band, a table of performers a selector reads, switches who plays when, each part keeping its time ([time.md](time.md)).

`play=` on a cell with no braid is a tape's read head ([physics.md](physics.md)); with a braid, a gate. Several bare voices
after it are a kit its notes pick from; a chord of voices, `[&lead, &bell]`, plays them all.
A gate times nothing itself: `over=`, `step=` and the like on it do nothing, and warn
(they go on its notes). Its `level=` is 0 or more (a negative one warns), and its notes and level cells aren't sounds:
`level=&otherGate` says so.

A gate is where notes become sound, named: the graph draws it as a level meter, a bar per note in its colour, as tall as
its level, its notes going out to the voices it plays and their sound on from them ([graph.md](https://github.com/yggi/cell-studio/blob/main/docs/ui/graph.md),
[decision 022](https://github.com/yggi/cell-studio/blob/main/docs/decisions/022-gates-send-notes.md)). On a MIDI card a gate is an entry as any mix is (`&synth map=midi &leadOut ~!8 &drums`: all its voices on that channel, a kit's by drum note, [midi.md](midi.md)); without a card, MIDI out sends each gate as one part. The anonymous product,
`[&tune * &accent * &solo * &lead * .5]`, stays its short form, drawn as a small gate meter.

## The sound card

**`map=sample`** makes a cell the sound card. It can hold its mix directly: `&mix loop=SAMPLE_RATE map=sample [&tune * &lead, &bass * 0.5]` — one chord is mono, two chords `[…] [left] […] [right]` are stereo. `loop=SAMPLE_RATE` turns its braid once per sample (`SAMPLE_RATE` is provided by the environment: the audio device's rate, 48000 until audio starts; plain numbers like `44.1k` work too), and its entries are the channels — one (mono) or two (left, right). Different mixes per channel are stereo; or one chord, and each voice placed with its own **`pan=`** (0 left, .5 centre, 1 right: [sound.md](sound.md)), which plays exactly what two chords with the voice's gains scaled play ([decision 007](https://github.com/yggi/cells/blob/main/docs/decisions/007-pan-is-back.md)):

```cells
&theme step=1 0 2 4 5
&reed s=square loop=220 pan=.3
&cello s=saw loop=110 pan=.8
&out loop=SAMPLE_RATE map=sample [&theme * &reed, &theme * &cello * 0.4]
```

Two mixes, one for each channel:

```cells
&theme step=1 0 2 4 5
&reed s=square loop=220
&cello s=saw loop=110
&alto step=1 0 4
&left  [&theme * &reed, &alto[<<] * &cello * 0.4]
&right [&theme * &reed * 0.6, &alto[<<] * &cello]
&out loop=SAMPLE_RATE map=sample &left &right
```

**`postgain=`** is the card's master: Strudel's `postgain`, a linear gain on everything the card plays, after the mix (1 by default, .5 about −6 dB, 2 about +6 dB). It is a number, so `postgain=free(.8, 0..1)` makes it a slider: the master fader. It takes no unit (`postgain=-6db` is not read: −6 dB is `10^(-6/20)`, about .5). It is the piece's choice: how loud a piece is beside the library's others is the loudness check's `trim:`, in its file ([display.md](display.md#loudness-the-loudness-checks-trim)). Each voice's own level is its `gain=` ([sound.md](sound.md)), a gate's is its `level=` (above); a card has neither.

```cells
&theme step=1 0 2 4 5
&reed s=square loop=220
&out map=sample postgain=free(.8, 0..1) [&theme * &reed * .5]
```

**No card written: the built-in card** ([decision 028](https://github.com/yggi/cells/blob/main/docs/decisions/028-the-smallest-piece.md)). A piece that writes no card (neither `map=sample` nor a MIDI card) is heard through one of its own: every sound that nothing else reads (a voice, a waveform, a mix, a gate, a pattern read through a kit, a tape's read head that no mix, splice, `over=`, `env=`, `pitch=`, `fm=`, `play=`, `write=`, `excite=` … names; a note's `about=` is not a read) goes to it, a fader each (at 1, on both sides), and its master, its `postgain=`, is **0.32**: at the card's scale ([display.md](display.md#loudness-the-loudness-checks-trim)), Strudel's default gain, .8. It is in no line and the graph draws no node for it; a piece that writes its card keeps exactly that card, and one that writes only MIDI cards sends what they name and sounds nothing else ([midi.md](midi.md)). So two voices alone are both heard, each held at its own pitch ([sound.md](sound.md)), and a mix nothing reads is heard as it is:

```cells
&tune step=2 0 2 4 7
&lead s=tri loop=C4 env=&(map=adsr .01 .2 .4 .2)
&drone s=sine loop=C3
&melody [&tune * &lead * .5]
```

Here `&melody` (and `&lead` through it) and `&drone` go to the built-in card, each on a fader at 1 (`&melody`'s voice at .5), all of it through the master at .32. A note that explains its oscillator (`&oscNote label="…" about=&a`) leaves it heard: `about=` is annotation.

## Instruments

A mix can be used like a voice — an instrument: the pitches, volumes and gain acting on it act on each of its voices (`a * (s + t) = a * s + a * t`):

```cells-fragment
&bass [&(map=adsr .04 .3 .6 .5) * &saw, &sub * 0.6]   # an instrument with its envelope
&mix loop=SAMPLE_RATE map=sample [&tune * &lead, &roots * &bass]
```

**An instrument with sound parameters is a module after its voices** ([decision 067](https://github.com/yggi/cells/blob/main/docs/decisions/067-a-module-after-its-voices.md)): `lpf=` `lpq=` `hpf=` `hpq=` `pan=` `room=` `delay=` `delaytime=` `delayfeedback=` on it, fixed or moving, act on what its voices play, so one filter follows two oscillators, a VCF after a mixer. They are linear, so filtering the sum is the sum of the filtered: the patch below plays exactly what the filter written on each oscillator plays. It nests (a VCA, an instrument with an envelope, after a VCF after a mix), and reaches a kit read through it and a gate playing it.

```cells
&bar meter("4/4") step=&tempo
&tempo step=120bpm
&tune step=8n 0 3 7 10 12 10 7 3
&contour map=adsr .002 .2 .1 .1
&sweep ramp edge loop=&bar/2 sin(12, 0..1)
&saw s=saw loop=C2
&sub s=square loop=C1
&vcf lpf=70..4800 * &contour * &sweep lpq=8 [&saw, &sub * .5]
&vca [&(map=adsr .01 .1 .6 .1) * &vcf]
&out map=sample [&tune * &vca * .4]
```

**In series:** a parameter on both an instrument and its voice is two filters, the voice's and then the instrument's (`&saw lpf=3000` in `&vcf lpf=800 [&saw]` plays as `&bright lpf=3000 [&saw]` in `&vcf lpf=800 [&bright]`), and two instruments one after the other are two stages. A voice played through the instrument and without it plays each way as written. `pan=` on an instrument is a balance after its voices' own (`pan=.25` through `pan=.75` is the centre, each side at half). `distort=` and `crush=` on an instrument act on what its voices play together; cells' renderer sounds them from stage R2, as on a voice ([decision 062](https://github.com/yggi/cells/blob/main/docs/decisions/062-cells-renders-audio.md)). A voice's own sound (`s=`, `fm=` …) on an instrument is an error.

**A mix is a place** ([decision 149](https://github.com/yggi/cells/blob/main/docs/decisions/149-a-mix-is-a-place.md), law L32): what plays into it is summed there once, its line acts on that sum, and whatever names it (a card, a mix, a tape's `write=`, a resonator's `excite=`) hears the result, at the levels written, once. A voice, a tape's head, a resonator, a live input and another mix all play into one alike. A reader that should hear it quieter reads a mix of its own (`&send [&dry * .3]`). Sound that goes round comes back through a tape; round through none it is an error.

**Several cards:** each `map=sample` cell is an output, with its own master, echo and reverb, up to 8 on one clock. A host plays their sum, or each on a node of its own (`createLivePlayer({ cards })`, `pieceAudio(…, { cards: true })`).

```cells
&bar meter("4/4") step=120bpm
&beat step=8n 0 ~ 0 ~
&bass s=saw loop=A1
&low lpf=200 [&beat * &bass]
&high hpf=200 [&beat * &bass]
&woofer map=sample [&low]
&tweeter map=sample [&high]
```

Voices, envelopes and volume streams are on [sound.md](sound.md).
