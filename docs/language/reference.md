# Syntax reference

Every form the parser reads, what it means and an example: generated from the parser's own tables (`src/engine/parser/`, with `src/engine/attributes.ts`), so it says what the parser does. The topic pages explain at length; each entry links its page. Don't edit this page: change the tables and record it with `npm run reference`. Every example here is parsed by that test.

[Lines](#lines) · [Steps](#steps) · [Modifiers](#modifiers) · [References](#references) · [Generators](#generators) · [free(): left to the performer](#free-left-to-the-performer) · [step= and loop=](#step--and-loop-) · [map=](#map-) · [Attributes](#attributes) · [Parameters](#parameters) · [Sorts: what a cell is in a mix](#sorts-what-a-cell-is-in-a-mix) · [Mixes](#mixes) · [Gates: a product with a name](#gates-a-product-with-a-name)

## Lines

- `&name …`: A cell: one per line, its name first, then its attributes (key=value) and its braid, in any order. [→](cell.md) `&theme over=&major step=&bar 0 2 4 5`
- `&name label="…"`: A note: a cell with only a label= (and tags=, about=) explains, in the graph; it does nothing. [→](display.md) `&why label="The bass walks down a fifth each bar."`
- `ramp`: Values ramp from each to the next instead of holding: a glide, a fade, a triangle (#782; map=lin before). In a mix it is plain: a volume in a product, a pitch in a sum. [→](sound.md) `&swell ramp loop=&bar/8 .2 1` · `&fade ramp step=1m/4 1 0`
- `wrap`: A ramp that wraps: its last step ramps to the next lap's first, as that lap draws it (a chance-drawn line: the next draw; a table: its first value), where without it the last value holds and the next lap starts as a step (#931). A one-step chance cell ramped so is a smooth random value. [→](sound.md) `&w ramp wrap step=1m/8 [0|.25|.5|.75|1]` · `&tri ramp wrap step=4n 0 1`
- `off`: Switched off: it, and everything that reads through it or plays it, is silent (and hidden from the graph). [→](cell.md) `&drums off over=&kit step=&bar 0 1`
- `# …` · `// …`: A comment, to the end of the line: # at the start of a line or after a space (a # glued to a number is a sharp), // anywhere. [→](cell.md) `&tune step=2 0 2 4  # the opening`
- `… +` · `… *` · `… ,` · `… [`: A line ending in +, *, a comma or [ continues on the next one (a long mix). [→](cell.md)
- `&x from id(name=…) …` · `&a, &b from id` · `* from id`: Where a line's cells come from (decision 065): a fragment by its id, the id a word or in double quotes, the host's resolver finding it. A template (a fragment with a signature) gives a copy, its head named as the line names it, its named arguments in parentheses and its main one the rest of the line; attributes before `from` are the head's, each head's after its name where the line takes several (#684). A collection gives the cells it names by their names, or every line (`*`). `&new=old` takes the fragment's `old` under the piece's name, a collection's cell or one of a template's heads (decision 075). With no id, a fragment's signature: its head, its optional parameters in parentheses, its main one after them. `use &a, &b from id` is retired: an error, which Migrate rewrites (#387). [→](use.md) `&key from harmonic_minor D` · `&bar swing=8n:.64 from bar 120bpm` · `&drums, &drumsOut show=mix from drums_performer &drumlines` · `&bd, &sd from gm_kit` · `&kick=bd, &snare=sd from gm_kit` · `* from gm_kit` · `&bar from (&swing) &tempo`
- `&sections step=&bar &a &b`: Sections of an arrangement (decision 016): a stepped table of names declares them, each stepped as the table is. What a section steps plays while a selector reading the table picks it (`over=&sections`), from its top each time. [→](time.md) `&sections step=&bar &verseBar &chorusBar`

## Steps

- `n`: A number: an index into the table it reads (over=), or a value (a volume, a waveform's level). Negative and decimal numbers work. A note by name (C, F#, Bb3; octave 4 left out) is a pitch instead: a place on the grid at the root of its tables, whatever they are. [→](cell.md) `&tune step=2 0 2 4 -1 .5` · `&tune step=2 C E G C5`
- `n#` · `nb` · `ns` · `nf`: A number with accidentals: one step up (# or s) or down (b or f) on the grid below the table it reads — 6# over a scale is its 7th degree raised a semitone; s and f are Strudel’s spelling of the same, mixed and repeated as it allows (6s, 2sb). [→](tables.md) `&tune over=&major step=2 0 4 6# 7 3b` · `&tune over=&major step=2 0 4 6s 7 3f`
- `n/d`: A fraction: 9/8, 3/2 (the ratios of a map=ratios grid). [→](tuning.md) `&just map=ratios 1 9/8 5/4 3/2 2`
- `~`: A rest: a step that plays nothing. [→](cell.md) `&tune step=2 0 ~ 4 ~`
- `_`: The step before it, one step longer, as Strudel's elongation: 0 _ _ is 0@3 (inside brackets too: [0 _ 2]). [→](cell.md) `&tune step=2 0 _ _ 2 4 _`
- `=`: In a cell with base=: the base's step here, as it is there (=@2: its pitch, held 2; =!n: n of them). A value in its place changes that step. [→](braid.md) `&answer base=&subject^$7 =!3 12@2`
- `[a, b, c]`: A chord: the numbers sound together, in one step, commas between them. Its notes can be names, pitches whatever the tables: [C, E, G]. [→](time.md) `&chords step=1 [0,2,4] [3, 5, 7]` · `&chords step=1 [C, E, G] [F, A, C5]`
- `[a b c]` · `[a b, c]`: A subsequence, as in Strudel's mini-notation: its steps squeezed into the one step it takes, each as long as its modifiers say ([0 2@2]: a third, then two thirds), nested as deep as you like. A modifier on the bracket acts on all of it ([0 2]*2: twice in the step). Commas stack them, each spanning the step: [0 2, 4]. A cell spliced inside lasts its slot, its steps squeezed into it. [→](cell.md) `&tune step=1 0 [2 4] [5 [7 9]] [0 2@2]` · `&tune step=1 [0 ~ 4]!2 [0 2]*2 [0 2, 7]` · `&groove step=2 &bd [&hh &hh] &sd [&hh ~ &hh]`
- `[a|b|c]` · `[a b|c]`: A choice: one of them, chosen afresh each time round (the same every time it is played). As in Strudel, what goes between the bars can be sequences, each spanning the step: [0 2|4] plays 0 2 or a 4. [→](braid.md) `&tune step=2 0 [2|4|7] 4` · `&tune step=2 0 [2 4|7] [5 ~ 4|2]`
- `<a b c>`: An alternation, as Strudel's <…>: one of its steps each lap of the cell, in turn (<0 2 4> is Strudel's [0 2 4]/3: a step held @n lasts n laps). It nests with brackets, <0 [2 4]>, [0 <2 4>]; commas stack alternations, <0 2, 4 5 7>; modifiers work on it as on any step (<0 2>*2: both in one lap). [→](cell.md) `&tune step=2 0 <2 4 7> 4 <5 [7 9]>` · `&tune step=2 <0 <2 4>> <0 2>!2 <0 2>*2`
- `&x`: A cell, spliced in: its braid plays in this one's step (as long as its own steps). Picks, shifts and transposing are under References. [→](braid.md) `&theme step=2 &motif &motif^$7 0`
- `&voice (stepped)`: In a stepped braid of voices (and rests), each step plays its voice: a drum pattern by name. Chords of voices sound together, [&bd, &hh]; a subsequence squeezes them into one step, [&hh &hh]; modifiers work as on any step. Unstepped, a braid of voices is a kit, read by number. [→](sound.md) `&groove step=4 &bd ~ &hh [&bd, &sd] &hh*2 ~`

## Modifiers

- `x!n`: Repeat: n copies of the step, each as long as one. [→](cell.md) `&beat step=4 0!4 2!2`
- `x*n`: Ratchet: the step played n times within its own length. [→](cell.md) `&hats step=2 0 0*2 0 0*3`
- `x@n`: Hold: the step lasts n steps. [→](cell.md) `&tune step=2 0@2 2 4@3`
- `x/n`: Slow, as Strudel's x/n: the step plays its part of what it holds stretched over n laps — [0 2]/2 is 0 on one lap and 2 the next; a lone note, [0]/2, sounds every other lap, held as long as n steps (a number's own n/d is a fraction). [→](cell.md) `&tune step=2 [0 2]/2 4 [5 7 9]/3` · `&tune step=2 [0]/2 2 <4 5>/2`
- `x(k,n,r)`: A euclid on a step, as Strudel's bd(3,8,2): k hits spread evenly over n parts of the step, turned right by r as euclid(k, n, r) is, each hit 1/n long, playing what the step holds as it begins. Straight after the step, before its other modifiers. x(even(k, n, p)) strikes even(k, n)'s places at its phase p instead, its mode (decision 093): &claves(even(5,16,2))@16 on sixteenths is the bossa nova clave. [→](cell.md) `&groove step=1 &bd(3,8) &hh(5,8,2)` · `&tune step=1 0(3,8) <0 2>(3,8,2) <0 [2 4]>(5,8)` · `&clave step=16n &rim(even(5,16,2))@16`
- `x?` · `x?p`: Chance, as Strudel's degradeBy: the step is dropped with probability p (x? alone: the cell's chance=, ½ unless set). Reproducible: the same every time the piece is played; seed= gives another sequence. [→](cell.md) `&hats step=4 0 0? 0?.3 0` · `&ghost chance=.8 step=4 0? 0? 0? 0?`
- `&x:0:gain`: A hit's own gain, as Strudel spells a sound's fields (s("hh:0:.4")): its number in its table (0; a pitched hit is not yet), then its gain, linear (1 as it is). In a groove, and in its chords: [&bd, &hh:0:.4]. [→](cell.md) `&beat step=8 [&bd,&hh] &hh:0:.4 [&sd,&hh] &hh:0:.4`

## References

- `&name`: A cell, by name: in a braid (spliced in), after an attribute (over=&scale), in a mix. [→](cell.md) `&theme step=2 &motif 0`
- `&name[i]`: One entry of its braid as it is turned now (a fixed reader: it follows shift=), counted from 0; negative from the end (&x[-1] the last). &name[$i]: as written. [→](braid.md) `&tune step=2 &motif[0] &motif[-1] &key[$0]`
- `&name[a:b]` · `&name[a:b:s]`: A slice, Python-style: from a up to b (either may be left out), every s-th; [::-1] backwards (retrograde). As turned; [$a:b] as written. [→](braid.md) `&tune step=2 &motif[1:3] &motif[:-1] &motif[::-1] &motif[::2]`
- `&name[slot]`: One slot by its name, as its map names them (decision 063): an envelope's attack, decay, sustain, release (map=adsr); a style's axes (map=style). The slot's fixed position, as written: &env[sustain] is &env[$2]. [→](style.md) `&held step=4n &level[sustain] &level[attack]` · `&leaning ramp step=1m &funk[bite] &swing[bite]`
- `&name.beat` · `&name.pulse`: A digit of where a meter is (decision 111), counted from 0: .beat, the beat of the bar (0 on the downbeat; 7/8's are 0 1 2, its first the longest); .pulse, the pulse of that beat, the next digit down (6/8's are 0 1 2 0 1 2, 4/4's always 0). A cell, held: it starts no note, and it comes round with the bar; read as any cell is, in a mix, a sum, an attribute. [→](time.md) `&mix [(&tune + &bar.beat) * &lead]` · `&mix [(&tune + &bar.pulse) * &lead]`
- `&name.step`: A line's own digit (decision 111): which of its entries is playing, counted from 0, on its clock (a repeat x!n is n entries, a subsequence one; each as long as it is). A cell, held, so a second line can follow the first one's place: &tune.step reads 0 1 2 3 under &tune step=8n 0 2 4 2. [→](time.md) `&mix [(&bass + &tune.step) * &low]`
- `&name[<<n]` · `&name[>>n]`: Shifted back or forward n places (1 if left out), on top of its own shift=: rotating it, climbing the helix. [→](braid.md) `&canon step=2 &theme[>>4]` · `&mode over=&scale[<<] 0 2 4`
- `&name^n` · `degree(&name, n)`: In a braid, moved n steps of the table it is read through (degrees, in a scale; relative): its values plus n, before the table reads them. n may be negative. &name^n is the short form. [→](braid.md) `&tune over=&major step=2 &motif &motif^1 &motif^-2` · `&tune over=&major step=2 degree(inverse(&motif), 4)`
- `&name^$n`: In a braid, transposed: what it plays, n grid steps up (^$-n down) after its tables (absolute: semitones on the 12). [→](braid.md) `&answer step=2 &subject^$7 &subject^$-12`
- `inverse(&name)`: In a braid, mirrored: its values negated before the table reads them (inversion within the scale, round its first degree). Operations nest: degree(inverse(&x), 4) mirrors round the third degree. [→](braid.md) `&tune over=&major step=2 &motif inverse(&motif) degree(inverse(&motif), 4)`
- `&( … )`: An unnamed cell, written where it is used, with attributes and a braid of its own. [→](cell.md) `&lead s=saw loop=C4 env=&(map=adsr .01 .3 .5 .4)`

## Generators

- `scan(i …)`: Running totals of intervals: a scale or a meter. An interval can repeat (`1!4`), be geometric (`geo(r, n, k …)`: r^(k/n) for each k) or be `free(…)`. [→](braid.md) `&major scan(2 2 1 2 2 2 1)` · `&bar scan(27 23 26 24) step=84bpm` · `&tempo scan(1!4 .5!2)` · `&series scan(geo(5, 25, 0 10 5))` · `&mode scan(2 2 free(1, 1..2) 2 2 2 1)`
- `euclid(k, n)` · `euclid(k, n, shift)`: k hits spread as evenly as they go over n steps (the Euclidean rhythms), turned right by shift steps, as Strudel's (k, n, r). [→](braid.md) `&tresillo euclid(3, 8)` · `&clave euclid(5, 16, 2)`
- `even(k, n)` · `even(k, n, phase)`: k places spread as evenly as they go over n: a table (the scan of its intervals), its phase its mode, 0 to k − 1, each one place moved; each argument a number or a cell that is one (`even(7, 12, &mode)`, filled as the piece is built: decision 093), a mode's name the phase only of even(7, 12). The one generator under the diatonic (even(7, 12), its phases the seven modes), the pentatonic, the standard bell, the tresillo and a meter's groups (decision 072); euclid(k, n, r) is its places as a rhythm of n steps, turned as Strudel's. [→](tables.md) `&ionian even(7, 12, 5)` · `&pentatonic even(5, 12)` · `&minorPentatonic even(5, 12, 3)` · `&tresillo even(3, 8, 2)`
- `sin(n)` · `saw(n)` · `tri(n)` · `square(n)` · `sin(n, lo..hi)`: One cycle of a waveform in n steps, from −1 to 1, as Strudel's bipolar signals (sine2, saw2, tri2, square2) at each step: a sine from 0, a saw rising from −1, a triangle rising from −1 to 1 at the half and falling back, a square −1 then 1. A waveform, or a slow swell. A range after the steps lays the wave within it, `sin(12, 0..1)` (Strudel's `sine.range(0, 1)`): a share a factor reads, as a wave below 0 is cut off at 0. [→](braid.md) `&sine loop=220 sin(12)` · `&ramp loop=220 saw(8)` · `&swell ramp loop=.25 tri(4)` · `&pulse loop=110 square(2)` · `&lfo ramp loop=.5 sin(12, 0..1)`
- `white(n)` · `pink(n)` · `brown(n, step)` · `brown(n, step, lo..hi)` · `brown(n, step, lo..hi, start)`: n values of a noise, drawn from the cell's seed= (0 where it writes none), from −1 to 1 or laid within a range after the arguments, as a wave is: white(n) each value its own draw; pink(n) the mean of draws held for runs of 1, 2, 4 … values (Voss and McCartney), so slow and fast move alike; brown(n, step) a walk from the middle by uniform steps of ±step, a share of its range, folded back at its ends and bridged so the lap's end meets its start (decision 109); a start after the range, brown(n, step, lo..hi, start), begins it there instead, in the range's units. The control-rate twins of s=white, s=pink, s=brown: a drift, a wander, a radio's walk. [→](braid.md) `&jitter ramp step=16n seed=1 white(16, 0..1)` · `&drift ramp step=1m seed=2 pink(64, 0..1)` · `&station ramp step=1m seed=3 brown(4096, .06, 0..1)`
- `scale(name)` · `scale(name, tonic)` · `scale("tonic:name")`: A scale by name over the 12, turned to its tonic (a note name, a number, a cell holding one, or free(…); C if left out): the scan of its steps over a key of its own. Its name may be a cell holding a diatonic mode (&mode dorian, its phase from the darkest: locrian 0 … lydian 6), or a table: even(k, n, phase) or scan(…), its arguments numbers or cells that are one (decision 093), so any necklace is a key and the names its sugar (scale(dorian) is scale(even(7, 12, 3))). Its shift= walks its modes; the tonic transposes. The names: major minor ionian dorian phrygian lydian mixolydian aeolian locrian harmonic melodic pentatonic minorpentatonic blues wholetone. Strudel's spelling reads the same: scale("D:minor"), its words after colons (scale("F#:harmonic:minor")), with every scale tonal knows (131 names: whole:tone, diminished, bebop:major, chromatic …); the octave is the voice's, not the scale's. [→](tables.md) `&scale scale(minor, D)` · `&blues scale(blues)` · `&scale scale(dorian, free(2, 0..11))` · `&key scale(dorian, &tonic)` · `&key scale(&mode, &tonic)` · `&key scale(even(7, 12, &mode), &tonic)` · `&key scale(even(5, 12, 3), A)` · `&scale scale("F#:harmonic:minor")`
- `fifths()` · `fifths(n)` · `fifths(note)`: The circle of fifths: the twelve pitch classes a fifth apart, C G D A E B F# C# Ab Eb Bb F, as written from C; turned n fifths round, or to start on a note (its shift=: [0] is where it starts, [$0] is C). Drawn round its wheel in its own order. [→](tables.md) `&circle fifths()` · `&circleG fifths(1)` · `&circleG fifths(G)`
- `meter("sig")` · `meter("sig in n")` · `meter("sig", step)` · `meter("2+2+3")` · `meter("2+2+3/4")` · `meter("levels")`: A bar as levels, one per step, its numbers its tiers from the ends: 0 the downbeat, 1 a beat, 2 a half's beat (and any tier between), 3 the eighth, 4 finer. A time signature by rule (contracts/meter v2, decision 072): x/8 and x/16 grouped as the canonical even set of ⌈x/3⌉ groups (7/8 is 3+2+2, 8/8 3+3+2), x/4 and x/2 in beats of the denominator, or in threes where x is a multiple of 3 from 6 (6/4). Its step is a number a pulse or a note value (meter("6/8", 16n)). Groups written as sizes, of eighths or of the denominator after a slash (2+2+3, 2+2+3/4), each 2, 3, 4 or 6. Or levels written out (* the bar, + - : ; beats, . the eighth, , finer), with their step's note value. Of four groups or more, each half's start is the stronger: 4/4 is *.-.+.-. (#17). Its bpm counts beats, its groups. Each argument can be free(…). [→](time.md) `&bar meter("4/4", 2) step=100bpm` · `&bar meter("6/8") step=60bpm` · `&bar meter("2+2+3") step=90bpm` · `&bar meter("2/2", 2) step=60bpm` · `&bar meter("*.+.+..") step=90bpm`
- `spell("text", &table, "names")`: A text spelled through a table: each character that is one of the names plays that entry of the table, then a pause; anything else rests as long. The text can be free("…"), a field to type in. [→](braid.md) `&dial spell("867 5309", &keys, "1 2 3 A 4 5 6 B 7 8 9 C * 0 # D")` · `&dial spell(free("867 5309"), &keys, "1 2 3 A 4 5 6 B 7 8 9 C * 0 # D")`

## free(): left to the performer

- `free(v, lo..hi)`: A number left to the performer: a slider from lo to hi, starting at v. Wherever a number is written (decision 078): an attribute (a rate with its units: free(90bpm, 60..240)), a scan, a gain in a mix, a step, a count, a pick; its range within the place’s. [→](free.md) `&bar meter("4/4") step=free(90bpm, 60..240)` · `&lead s=saw loop=C4 lpf=free(1200, 200..5000)` · `&key step=cycle(&theme) shift=free(0, 0..11)`
- `free(v, lo..hi, unit=bpm)`: A rate’s slider in the core’s numbers, a second, its unit an argument: free(2, 1.5..2.5, unit=bpm) is free(120bpm, 90..150), the same slider shown in bpm. The core writes a slider so (decision 069); written after the number, the unit is its sugar. [→](free.md) `&tempo step=free(2, 1.5..2.5, unit=bpm)`
- `free(marking)`: A rate as a tempo marking, a slider over its range: largo 40–60, larghetto 60–66, adagio 66–76, andante 76–108, moderato 108–120, allegro 120–156, vivace 156–176, presto 168–200 (bpm). [→](free.md) `&bar meter("4/4") step=free(andante)`
- `free(v, lo..hi, "names")`: Named choices: the names spread evenly over the range (one per value, or every 2nd …), shown instead of the numbers. [→](free.md) `&bar meter(free(2, 0..3, "2/4 3/4 4/4 6/8")) step=90bpm`
- `free(0 2 4 ~ …)`: A braid left to the performer: it plays as written until a take recorded from the keys (MIDI in, the computer's, the on-screen ones) is held in its place; Keep writes the take. Only as a cell's whole braid; its length in steps is the frame a take fills. Steps are numbers, rests and chords, held (@n) or repeated (!n). [→](free.md) `&riff over=&key step=16n free(0 2 4 ~ 4 2 0 ~)`
- `free("text")`: A text left to the performer: a field to type in (for spell(…)). [→](free.md) `&dial spell(free("867 5309"), &keys, "1 2 3 4 5 6 7 8 9 0")`

## step= and loop=

- `step=r` · `loop=r`: step= moves a cell a step at a time, r steps a second, each step a note; loop= turns its whole braid r times a second (the rate of step=r·k for k steps) and reads it as a signal, each value held, no note started each step: a bend, a waveform, a voice's frequency (a voice alone sounds as one held note, &a loop=A4) (decision 068: dilate, then a held ramp). One of the two. [→](time.md) `&tune step=2 0 2 4` · `&lead loop=261.63 0 1`
- `loop=NAME`: A value from the environment: SAMPLE_RATE, A4, or a note name (C4, F#3, Bb2) as its frequency. [→](time.md) `&lead s=saw loop=C4` · `&out loop=SAMPLE_RATE map=sample &mix`
- `step=&x` · `loop=&x`: Driven by another cell: a step (or a whole turn) per step of &x. [→](time.md) `&tune step=&bar 0 2 4`
- `step=cycle(&x)`: A step per cycle of &x (each time its braid comes round). [→](time.md) `&key step=cycle(&theme) stride=7`
- `step=&x*n` · `step=&x/n` · `step=&x*n/d`: A chain read left to right, as Strudel's fast and slow: *n n steps per step of &x, /n one per n steps; *3/2 is three per two (triplets). [→](time.md) `&fast step=&clock*2 0 1` · `&trip step=&clock*3/2 0 2 4`
- `step=pulse` · `step=beat` · `step=pulse*k` · `step=beat*k`: A tap of the piece's main meter (decision 040): each pulse (the numerator: 7/8 has seven), each beat (what is counted: 6/8 has two, 7/8 three unequal), or each in k equal steps; it comes round at the bar. [→](time.md) `&tune step=pulse 0 2 4` · `&hats step=pulse*2 0!8` · `&chords step=beat [0,2,4]`
- `step=16n` · `step=8t` · `step=4n.` · `step=1m`: A tap by note value: 1n 2n 4n 8n 16n 32n, triplets (4t 8t 16t), dotted (2n. 4n. 8n.), the bar (1m); one longer than what is left of the bar is cut at the bar line. cycle=n runs it n bars before it comes round. [→](time.md) `&drums step=16n 0 ~ 1 ~` · `&tresillo step=4n. 0 0 0` · `&roots step=1n cycle=4 0 5 7`
- `step=&m:16n`: A tap of another meter than the main one: step=&m:pulse, &m:beat*3, &m:8n. [→](time.md) `&comp step=&bar2:8n 0 2`
- `step=free(r, lo..hi)` · `step=free(marking)`: A rate left free: a slider, with units (free(90bpm, 60..240)), or a tempo marking (free(adagio)). [→](free.md) `&bar meter("4/4") step=free(90bpm, 60..240)` · `&bar meter("4/4") step=free(adagio)`
- `nbpm`: n a minute: beats on a meter (a scan’s entries; meter(…)’s beats, by its signature or levels: 6/8 two, 7/8 three unequal). [→](time.md) `&bar meter("4/4") step=84bpm`
- `nhz`: n a second (a plain number says the same). [→](time.md) `&a loop=440hz`
- `nmin`: n a minute (wall-clock time: loop=1min turns once a minute). [→](time.md) `&tick scan(1!60) loop=1min`
- `nh`: n an hour. [→](time.md) `&hour scan(1!60) loop=1h`
- `nd`: n a day: a day meter, loop=1d (anchor= where it stands when play starts). [→](time.md) `&day scan(1!24) loop=1d anchor=11.55`
- `nwk`: n a week. [→](time.md) `&week scan(1!7) loop=1wk`
- `nk`: n thousand a second: a sample rate. [→](mix.md) `&out loop=44.1k map=sample &mix`

## map=

- `map=amp`: A volume: its values multiply the level (on a voice, the braid as a waveform, its range onto −1…1; the default). [→](sound.md) `&accent map=amp step=16n 1 .4 .8 .4`
- `map=lin`: The old spelling of ramp (#782): it reads for a release, with a warning, and Migrate rewrites it. [→](sound.md)
- `map=db`: A volume in decibels (0 as it is, −6 about half). [→](sound.md) `&fade map=db step=&bar 0 -6 -12`
- `map=adsr a d s r`: An envelope: attack, decay, release in seconds, sustain a level; one per note. [→](sound.md) `&pluck map=adsr .01 .3 .5 .4`
- `map=sample`: The sound card: its entries are channels, one (mono) or two (left, right). [→](mix.md) `&out loop=SAMPLE_RATE map=sample &left &right`
- `map=midi`: A MIDI card: its entries are MIDI channels, in order (~ skips one); a voice only here is sent and heard, at its entry's gain. [→](midi.md) `&synth map=midi [&theme * &reed] [&bass * &sub] ~!7 &groove`
- `map=edo`: A grid: n equal steps to the octave, written map=edo(n). [→](tuning.md) `&edo19 map=edo(19)`
- `map=ratios`: A grid of ratios: one period's tones, then the period (the last). [→](tuning.md) `&just map=ratios 1 9/8 5/4 4/3 3/2 5/3 15/8 2`
- `map=style`: A style: a point in style space, one value an axis in the table's order (sync harm bite mood, each 0 to 1), or each by its name (sync=.3); it doesn't sound. A pick reads an axis by name: &funk[bite]. [→](style.md) `&funk map=style .3 .45 .55 .5` · `&funk map=style sync=.3 harm=.45 bite=.55 mood=.5`
- `map=role`: A role: its name is the role, its entries the gates that play it (two entries, two players); a gate no role names plays as written. [→](mix.md) `&comp map=role &violin2 &viola`
- `map=ed(r)`: A grid: n equal steps to the ratio r (a number or a fraction), written map=ed(n, r): ed(12, 2) the octave, ed(7, 3/2) the fifth. [→](tuning.md) `&bp map=ed(13, 3)` · `&fifths map=ed(7, 3/2)`
- `map=midi(c)` · `map=midi(c, p)`: A MIDI card on one channel c (1–16), and on output slot p (1–16; the nth output of the MIDI page, 1 the first). [→](midi.md) `&drums map=midi(10) &groove` · `&keys map=midi(1, 2) [&theme * &reed]`
- `map=&table`: Each value looked up in a table cell first, then sounded as amp. [→](sound.md) `&shaped loop=220 map=&curve 0 1 2 3`

## Attributes

An attribute is `key=value`, anywhere on a cell's line, each at most once (`step=` and `loop=` are one setting). What the values of `step=`, `loop=` and `map=` can be is above. `show=` takes a word, what a frontend draws the cell as, and a convention after a colon (`show=notes:german`), or a plugin the piece carries ([plugins.md](plugins.md)): the text keeps the word and gives it no meaning, and which words a frontend draws, and how, is its own (decision 086; Cell studio's words and what each draws: [its `layout/show.ts`](https://github.com/yggi/cell-studio/blob/main/src/layout/show.ts)).

- `over=&table` · `over=&table[<<n]` · `over=scale(name, tonic)`: The table its numbers read. [→](tables.md) `&tune over=&major step=2 0 2 4` · `&mode over=&major[<<2] 0 2 4` · `&tune over=scale(minor, A) step=2 0 2 4` · `&bass over=&key step=16n 0 4 7`
- `base=&cell` · `base=&cell^$n` · `base=&cell^n`: The cell it is a copy of, changed where it says: its braid step by step over the base’s (= keeps a step), its attributes where it sets none. [→](braid.md) `&answer base=&subject^$7 =!3 12@2` · `&last base=&subject =!21 3@2`
- `step=…`: What moves it, step by step. [→](time.md) `&tune step=4n 0 2 4` · `&tune step=&clock 0 2 4`
- `loop=…`: What moves it, the whole braid at a time, read as a signal: each value held, no note started each step (a voice alone sounds as one held note, &a loop=A4) [→](time.md) `&lead s=saw loop=C4`
- `shift=n` · `shift=free(n, lo..hi)`: How far it is turned. [→](tables.md) `&mode over=&major shift=5 0 2 4` · `&key shift=free(0, 0..11)`
- `stride=n` · `stride=free(n, lo..hi)`: How far each step turns it. [→](time.md) `&key step=cycle(&theme) stride=7`
- `map=…`: How its values sound. [→](sound.md) `&accent map=amp step=&bar 1 .5`
- `show=kind` · `show=notes:convention` · `show=do:convention` · `show=mix:&grid`: How it’s shown: notes, do, scale, pattern … (and everything below it) [→](display.md) `&tune show=notes step=2 0 2 4` · `&tune show=notes:german step=2 0 2 4` · `&tune show=do:movable step=2 0 2 4` · `&band show=mix:&edo19 [&a, &b]`
- `label="text"`: A name to show, in quotes — alone on a cell, a note in the graph. [→](display.md) `&theme label="the King's theme" step=2 0 2 4` · `&note label="A note in the graph: alone on its cell."`
- `env=&envelope`: A voice’s own volume on every note: an envelope — on a voice. [→](sound.md) `&lead s=saw loop=C4 env=&(map=adsr .01 .3 .5 .4)`
- `pitch=&vibrato` · `pitch=lo..hi * &shape`: A voice’s own pitch on every note: a vibrato, or a shape in semitones (pitch=0..30 * &(map=adsr 0 .04 0 0): a drop) — on a voice. [→](sound.md) `&lead s=saw loop=C4 pitch=&(loop=5 0 .1 -.1)` · `&bd s=sine loop=A1 pitch=0..30 * &(map=adsr 0 .04 0 0)`
- `cycle=n`: Laps before it comes round: a turning table’s, an index read through it, a tap’s bars; 0 holds the first entry (a grid’s size is its map’s, map=edo(19)) [→](tables.md) `&key step=cycle(&theme) stride=2 cycle=2` · `&wheel cycle=1 0 4 7` · `&drone cycle=0 0 4 7`
- `size=x`: How large it’s drawn, against the others: 2 twice, .5 half. [→](display.md) `&theme size=2 step=2 0 2 4`
- `laps=n`: How many laps it plays, then it ends. [→](time.md) `&bar meter("4/4") step=84bpm laps=30`
- `chance=p` · `chance=free(p, 0..1)`: What a bare x? means here: the probability it is dropped, or free() for a slider. [→](cell.md) `&ghost chance=.8 step=4 0? 0? 0? 0?` · `&ghost chance=free(.7, 0..1) step=4 0? 0?`
- `seed=n`: The seed a cell's chance is thrown from, which no edit to the cell moves. [→](cell.md) `&ghost seed=7 step=4 0? 0? 0? 0?`
- `tags="tag, tag"`: On a cell: its clusters in the graph, comma-separated. [→](display.md) `&lead tags="melody" s=saw loop=C4` · `&beam tags="metal" map=ratios 1 2.756 5.404`
- `about=&cell` · `about=(&a &b …)`: On a note: the cells it explains — on a note (a label= and nothing else) [→](display.md) `&fenvNote label="The filter opens on every note." about=&fenv` · `&why label="Two cells at once." about=(&fenv &accent)`
- `style=&s` · `style=[&a * w, &b * w]` · `style=a..b` · `style=a..b * &curve`: Its style: a map=style cell, &(map=style …), or a mix of them by weight; or a range from one to another over its scope (style=&funk..&bossa). On the note &style, the section’s, read by axis (&style[bite]) [→](style.md) `&style label="Funk" style=&funk` · `&style label="close to Funk, then Bossa nova" style=[&funk * .8, &bossa * .2]..&bossa`

## Parameters

Parameters belong to voices (the sound ones keep dough's names) and to physical cells. A word where a number belongs, or a parameter on a cell where it does nothing, is a warning. Strudel's and dough's other names for a parameter that means the same here read as ours (`sound` → `s`, `cutoff` → `lpf`, `ctf` → `lpf`, `lp` → `lpf`, `resonance` → `lpq`, `hcutoff` → `hpf`, `hp` → `hpf`, `hresonance` → `hpq`, `bandf` → `bpf`, `bp` → `bpf`, `bandq` → `bpq`, `verb` → `room`, `reverb` → `room`, `delayt` → `delaytime`, `dt` → `delaytime`, `delayfb` → `delayfeedback`, `dfb` → `delayfeedback`, `clip` → `legato`): the text keeps what is written, and an alias beside ours is the parameter given twice ([decision 027](https://github.com/yggi/cells/blob/main/docs/decisions/027-on-top-of-strudel.md)).

- `s=sine|tri|triangle|saw|sawtooth|square|pulse|white|pink|brown`: Sound source: sine tri saw square pulse white pink brown; or a blend of two waves, the share of the second moved by cells: s=tri..square * &style[bite] — on a voice; it makes the cell a voice. [→](sound.md)
- `lpf=n` · `lpf=free(n, lo..hi)` · `lpf=&x` · `lpf=lo..hi * &a * &b`: Low-pass cutoff, Hz — on a voice; it makes the cell a voice. [→](sound.md)
- `lpq=n` · `lpq=free(n, lo..hi)` · `lpq=&x` · `lpq=lo..hi * &a * &b`: Low-pass resonance — on a voice; it makes the cell a voice. [→](sound.md)
- `hpf=n` · `hpf=free(n, lo..hi)` · `hpf=&x` · `hpf=lo..hi * &a * &b`: High-pass cutoff, Hz — on a voice; it makes the cell a voice. [→](sound.md)
- `hpq=n` · `hpq=free(n, lo..hi)` · `hpq=&x` · `hpq=lo..hi * &a * &b`: High-pass resonance — on a voice; it makes the cell a voice. [→](sound.md)
- `bpf=n` · `bpf=free(n, lo..hi)` · `bpf=&x` · `bpf=lo..hi * &a * &b`: Band-pass centre, Hz (decision 074) — on a voice; it makes the cell a voice. [→](sound.md)
- `bpq=n` · `bpq=free(n, lo..hi)` · `bpq=&x` · `bpq=lo..hi * &a * &b`: Band-pass Q: the centre over the bandwidth, 1 unless given (decision 074) — on a voice; it makes the cell a voice. [→](sound.md)
- `ftype=word`: Its filters' model (decision 074): 12db (the default, one biquad each), 24db (two in series), ladder (its low-pass a ladder, lpq= its resonance, drive= its drive); or superdough's numbers 0, 2, 1 — on a voice; it makes the cell a voice. [→](sound.md)
- `room=n` · `room=free(n, lo..hi)` · `room=&x` · `room=lo..hi * &a * &b`: Reverb send 0–1 — on a voice; it makes the cell a voice. [→](sound.md)
- `delay=n` · `delay=free(n, lo..hi)` · `delay=&x` · `delay=lo..hi * &a * &b`: Delay send 0–1 — on a voice; it makes the cell a voice. [→](sound.md)
- `delaytime=n` · `delaytime=free(n, lo..hi)` · `delaytime=&clock/n`: Echo time, seconds — or a clock: &bar*2 (an eighth at the tempo) — or a tap: 8n, 4n. — on a voice; it makes the cell a voice. [→](sound.md)
- `delayfeedback=n` · `delayfeedback=free(n, lo..hi)`: Echo feedback 0–1 — on a voice; it makes the cell a voice. [→](sound.md)
- `glide=n` · `glide=free(n, lo..hi)`: Tied notes (each starting as the one before ends) play as one: its envelope once, each next a slide there over this many seconds (dough’s glide; 0 or none: each note its own) — on a voice. [→](sound.md)
- `oneshot=n` · `oneshot=free(n, lo..hi)`: On a voice: 1 plays each note’s envelope through (its attack and decay), whatever its step, a drum hit on any grid; 0, the default, as long as its step (decision 068: the bare word oneshot, the old way) — on a voice. [→](sound.md)
- `note=n (a whole number 0–127)`: On a kit’s member: its MIDI note on the kit’s channel (36 a kick, 38 a snare, General MIDI’s drums: `gm_kit` writes each), a whole number 0–127; its name gives none (decision 075). A member with none takes the next free note from 36 — on a voice. [→](midi.md)
- `legato=n` · `legato=free(n, lo..hi)` · `legato=&x` · `legato=lo..hi * &a * &b` · `on a meter, its lines’ default by level: legato=16n:r,4n:r`: On a line: each note sounds its written length (@n, _) times this share, its end swung as its onset is, Strudel’s legato (.5 staccato, 1 as written, 1.5 into the next): a number, free(), or a cell of shares read at each onset (legato=&artic); nothing cuts a note at the bar line — on a meter (step= a rate) or a driven cell (step=&x) [→](sound.md)
- `pan=n` · `pan=free(n, lo..hi)` · `pan=&x` · `pan=lo..hi * &a * &b`: Where it sits in stereo: 0 left, .5 centre (as without it), 1 right — the far side fades; it can move, read at each note’s start (pan=&space, pan=0..1 * &lfo); on a line, as legato= is: the place of the notes it plays, after its voice’s own (#739) — on a voice, a meter (step= a rate) or a driven cell (step=&x); it makes the cell a voice. [→](sound.md)
- `distort=n` · `distort=free(n, lo..hi)`: Distortion: 0 clean, .3 gritty, 1 and more harsh — on a voice; it makes the cell a voice. [→](sound.md)
- `crush=n` · `crush=free(n, lo..hi)`: Bit depth: 16 clean, 8 grainy, 3 and fewer: rubble — on a voice; it makes the cell a voice. [→](sound.md)
- `fm=&cell`: Frequency modulation: the voice that modulates this one (fm=&op); it may have its own fm= — on a voice; it makes the cell a voice. [→](physics.md)
- `ratio=n` · `ratio=free(n, lo..hi)`: As a modulator: its frequency against its carrier’s (1 the same, 3.5 a bell) — on a voice another’s fm= names; it makes the cell a voice. [→](physics.md)
- `index=n` · `index=free(n, lo..hi)` · `index=&x` · `index=lo..hi * &a * &b`: FM depth: how far the modulator swings the frequency (0 none … 10 bright); it can move — on a voice with fm=; it makes the cell a voice. [→](physics.md)
- `body=fork|bell|bar|plate|box|tine|pipe|wire|spring`: A resonator: what its exciters are — fork, bell, bar, plate, box, tine, pipe, wire, spring; its braid lists them (semitones; the twelve by default), a note plucks the nearest — on a voice; it makes the cell a voice. [→](physics.md)
- `ring=n` · `ring=free(n, lo..hi)`: A resonator: how long it rings, in seconds — on a voice; it makes the cell a voice. [→](physics.md)
- `hard=n` · `hard=free(n, lo..hi)`: A resonator: the mallet — 0 felt (dark), 1 steel (bright) — on a voice; it makes the cell a voice. [→](physics.md)
- `board=none|fork|bell|bar|plate|box|tine|pipe|wire|spring`: A resonator: the body its exciters share (box by default, an octave below; none: no board) — on a resonator (body=) [→](physics.md)
- `couple=&cell`: A resonator: another it shares a table with (couple=&other) — each sets the other ringing — on a resonator (body=) [→](physics.md)
- `coupling=n` · `coupling=free(n, lo..hi)`: A resonator: how strongly it is coupled (.01 faint, .05 strong) — on a resonator (body=) [→](physics.md)
- `excite=&cell`: A resonator: sound that drives it (excite=&mix) — it answers where the sound meets its modes — on a resonator (body=) [→](physics.md)
- `postgain=n` · `postgain=free(n, lo..hi)`: On the sound card: its master, a linear gain after everything (Strudel’s postgain: 1 as it is, .5 half, a negative one inverts the phase; free(.8, 0..1) a slider) — on the sound card (map=sample) [→](mix.md)
- `pulse=word`: On a scan: the note value of its entries (pulse=16n: sixteenths) — its beats then count quarters, and its taps read note values by it — on a meter (step= a rate) or a driven cell (step=&x) [→](time.md)
- `swing=8n:r` · `swing=8n:r,16n:r` · `swing=8n:free(r, lo..hi)` · `swing=r`: On a meter: a level of its bar leans, named by note value — of each pair of its eighths (swing=8n:.67), the second comes this far through their beat (.5 straight, .67 triplet swing), its pairs lean, a group of three straight (decision 071); every beat and bar line stays. Bare (swing=.6), on a list at a rate: pairs of its steps (on a meter, an error that names the level) — on a meter (step= a rate) [→](time.md)
- `bend=4n:&table`: On a meter: a level’s nodes played at the lengths a table gives, named by note value — bend=4n:&rubato with &rubato 27 23 26 24 plays the beats 27:23:26:24 of the bar (decision 080); finer levels within each, swung as they would be; a table longer than the bar spans as many bars as it takes, a tempo map. A scan(…) with a rate is its sugar — on a meter (step= a rate) [→](time.md)
- `motor=n` · `motor=free(n, lo..hi)`: On a meter: it turns physically — a motor this strong pulls it to its tempo (from rest) — on a meter (step= a rate) [→](physics.md)
- `mass=n` · `mass=free(n, lo..hi)`: Physics: how heavy it turns (inertia); on a cell a meter drives, load — on a meter (step= a rate) or a driven cell (step=&x) [→](physics.md)
- `friction=n` · `friction=free(n, lo..hi)`: Physics: drag — the meter sags below its tempo, more with more load — on a meter (step= a rate) or a driven cell (step=&x) [→](physics.md)
- `wind=n` · `wind=free(n, lo..hi)`: On a meter with a motor: its spring runs down over this many seconds, and it coasts to a stop — on a meter with a motor=. [→](physics.md)
- `wow=n` · `wow=free(n, lo..hi)`: On a meter with a motor: its speed swings slowly by this fraction (.01: a tape machine’s wow) — on a meter with a motor=. [→](physics.md)
- `varispeed=n` · `varispeed=free(n, lo..hi)`: On a clock: its notes’ pitch follows its speed, as tape does (1 fully, 0 not) — on a meter (step= a rate) or a driven cell (step=&x) [→](physics.md)
- `belt=n` · `belt=free(n, lo..hi)`: On a driven cell (step=&x): it follows through a belt this stiff (200 taut, 20 slack) — it lags, swings, catches up — on a driven cell (step=&x) [→](physics.md)
- `damping=n` · `damping=free(n, lo..hi)`: A belt’s damping: how soon its swinging dies (0 rings on, high creeps) — on a driven cell (step=&x) [→](physics.md)
- `slip=n` · `slip=free(n, lo..hi)`: A belt’s grip: past this pull it slips, and the cell falls behind for good — on a driven cell (step=&x) [→](physics.md)
- `write=&cell`: A tape: what its write head records (write=&melody); it moves with its step= — on a tape (write=) [→](physics.md)
- `length=n` · `length=free(n, lo..hi)` · `length=&clock/n`: A tape: how long its loop is, in seconds of tape (or a clock: length=&bar/4, or a tap: length=1m); none, an open reel — on a tape (write=) [→](physics.md)
- `erase=n` · `erase=free(n, lo..hi)`: A tape: how much of what was there each pass under the write head wipes (1 all, .3 leaves ghosts) — on a tape (write=) [→](physics.md)
- `tone=n` · `tone=free(n, lo..hi)`: A sound tape: its loss — each pass through the loop darker (Hz: 7000 bright, 1500 worn) — on a tape (write=) [→](physics.md)
- `drive=n` · `drive=free(n, lo..hi)`: How hard it saturates: a sound tape, each pass (0 clean, .5 warm, 1 crushed); a ladder (ftype=ladder, decision 074), its input pushed by e^drive into its stages, .69 unless given (superdough's) — on a tape (write=) or a voice. [→](physics.md)
- `hiss=n` · `hiss=free(n, lo..hi)`: A sound tape: its noise floor (0 none, .02 a cassette) — on a tape (write=) [→](physics.md)
- `print=n` · `print=free(n, lo..hi)`: A sound tape: print-through — a faint pre-echo before each head (.03 a whisper) — on a tape (write=) [→](physics.md)
- `printgap=n` · `printgap=free(n, lo..hi)`: A sound tape: how far before each head the print-through sits (tape-seconds, .6) — on a tape (write=) [→](physics.md)
- `dropout=n` · `dropout=free(n, lo..hi)`: A sound tape: brief gaps in the playback, about this many a second — on a tape (write=) [→](physics.md)
- `play=&cell`: A gate: the notes it plays on the voices in its braid (play=&tune); on a read head, the old spelling of read= (it warns, and Migrate rewrites it: #782) — on a gate (play= with a braid) or a read head (play=) [→](physics.md)
- `read=&cell`: A read head: the tape it reads (read=&tape), at= tape-seconds after the write head; the twin of a tape’s write= — on a read head (play=) [→](physics.md)
- `at=n` · `at=free(n, lo..hi)` · `at=&clock/n`: A read head: how far after the write head it sits, in seconds of tape (or a clock: at=&bar, or a tap: at=4n) — on a read head (play=) [→](physics.md)
- `wander=n` · `wander=free(n, lo..hi)`: A read head: how far it wanders either way (tape-seconds) — a flying head — on a read head (play=) [→](physics.md)
- `wanderhz=n` · `wanderhz=free(n, lo..hi)`: A read head: how fast it wanders (times a second) — on a read head (play=) [→](physics.md)
- `level=n` · `level=free(n, lo..hi)`: On a gate: how loud, a product of level cells and a gain (level=&accent*&duck*.4) — on a gate (play= with a braid) [→](mix.md)
- `licence=n` · `licence=free(n, lo..hi)`: On a gate: its performer’s licence, how far it loosens velocity and length, a share of the feel’s (1 as the contract plays; 0 exactly as written) — on a gate (play= with a braid) [→](mix.md)
- `accents=n` · `accents=free(n, lo..hi)`: On a gate: its performer’s own accents, a share of the feel’s (1 as the contract plays; 0 none) — on a gate (play= with a braid) [→](mix.md)
- `part=bass (bass, pad, stab, lead or drums)`: The part the default performer plays a line as (feel v3, decision 075): on a role cell, its performer’s part (&low map=role part=bass &lowOut), or on a line (&low part=bass …): bass, pad, stab, lead or drums; a name gives none. [→](mix.md)
- `role=kick (kick, backbeat, ghost, hat, pedal, euclid, ostinato, clave or fill)`: A drum line’s role, as the default performer plays it (feel v3, decision 075): kick, backbeat, ghost, hat, pedal, euclid, ostinato, clave or fill (&k role=kick step=16n &bd!4); a name gives none. [→](mix.md)
- `gain=n` · `gain=free(n, lo..hi)`: On a voice: its own gain, dough’s, times every gain it is played at (1 by default, a negative one inverts the phase; a kit member’s balance); not on a gate, whose level is level= (#782) — on a voice. [→](sound.md)
- `scope=word`: A scope: stack, split, xy (in time) — spectrum, waterfall (in frequency, or value); its braid lists its channels — on a scope (scope=) [→](display.md)
- `fold=n` · `fold=free(n, lo..hi)`: A spectrum or waterfall: pitches folded by this stride into as many bins (12: by pitch class, the default) — on a scope (scope=) [→](display.md)
- `bins=n` · `bins=free(n, lo..hi)`: A spectrum or waterfall without a fold: this many bands, low to high (1 a meter, 3 low-mid-high, 20 an equaliser) — on a scope (scope=) [→](display.md)
- `channels=word`: A spectrum or waterfall: sum (one, the default) or split (each channel its own) — on a scope (scope=) [→](display.md)
- `restart=word`: What switching a part on does to its time (on a selector: for all its sections) — restart (from its top, the default), resume (where it stopped), free (its time runs on, only its sound is switched; a performer’s default) — on a section (a name a stepped table of names declares), a performer (a gate or a role a band names) or a selector (over= a table of sections, or a band) [→](time.md)
- `anchor=n` · `anchor=free(n, lo..hi)`: A clock (a day meter, loop=1d): the time of day it stands at when play starts (hours.minutes — 11.55); play begins where the clock stands — on a meter (step= a rate) [→](time.md)

## Sorts: what a cell is in a mix

Every cell has a sort, decided by its own line, never by where it is written in a mix; the first rule that holds decides (`src/engine/compiler/sorts.ts`). How the sorts combine with `+` and `*` is on [mix.md](mix.md#the-algebra-of-a-mix).

- `signal`: A sound parameter (s=, lpf= …): a voice. [→](mix.md) `&lead s=saw loop=C4`
- `pitch`: A product with no sound in it and a pitch: notes with their levels (decision 087). In a product with a sound it is its own product, as written in parentheses: [&cycle * &glass] plays [(&notes * &level) * &glass]. [→](mix.md) `&cycle [&notes * &level]`
- `signal`: A mix: an instrument. [→](mix.md) `&organ [&a, &b]`
- `signal`: A pattern read through a kit (a table of voices). [→](mix.md) `&drums over=&kit step=4 0 1 0 1`
- `signal`: A read head of a sound tape (a tape that records a mix). [→](mix.md) `&head read=&tape at=1`
- `wave`: A braid turning at an audio rate (20 Hz and up) with no sound of its own. Alone in a product it is the sound (a waveform); in a pitch sum, or beside a sound, a pitch that moves at audio rate (FM). One that plays as a voice in the piece is a sound everywhere. [→](mix.md) `&square loop=220 0 1`
- `volume`: map=amp, map=db or map=adsr (an envelope). [→](mix.md) `&accent map=amp step=2 1 .5`
- `plain`: A cell that is one number and nothing else (decision 088): named in a mix it is that number, a gain in a product, semitones in a sum. [→](mix.md) `&vol .5`
- `plain`: A sum of values (decision 079): in a product a level, its weighted sum held to 0…1 (decision 088). [→](mix.md) `&fade [&a * .7 + &b * .3]`
- `plain`: ramp: as a number, it takes its operator's sort — a volume in a product, a pitch in a sum. [→](mix.md) `&swell ramp loop=.25 .2 1`
- `pitch`: Anything else: a melody, a cell reading a table, a loop below hearing (a vibrato). In semitones. [→](mix.md) `&vibrato loop=5 0 .1 -.1`

## Mixes

- `[a, b, …]`: A mix: one chord of sounds, each a product or a sum. On the sound card (map=sample), one chord is mono, two are left and right. [→](mix.md) `&mix [&theme * &lead, &bass * 0.5]`
- `p * s` · `v * s`: A pitch or a volume acting on a sound: the voice is the factor that is a sound, wherever it is written. `*` is commutative and associative; two pitches multiplied add. [→](mix.md) `&mix [&theme * &lead]` · `&mix [&lead * &accent * &theme]`
- `a + b` · `a - b`: Pitches add (subtract) in semitones; sounds mix (they can't be subtracted). [→](mix.md) `&mix [(&theme + &vibrato - 12) * &lead]` · `&mix [&a * &lead + &b * &organ]`
- `n`: A number takes its operator's sort: semitones in a sum (0 changes nothing), a gain in a product (1 changes nothing; a negative gain inverts the phase: * -.5 is half the level, upside down). [→](mix.md) `&mix [(&pedal + 12) * &bass * 0.8]`
- `free(v, lo..hi)`: A gain left to the performer. [→](free.md) `&mix [&theme * &lead * free(.8, 0..1)]`
- `( … )`: Grouping. By the laws, grouping and order don't change what plays. [→](mix.md) `&mix [&theme * (&lead + &organ) * 0.5]`

## Gates: a product with a name

- `play=&x`: A gate: it plays the notes of &x on the voices in its braid (one voice, a kit, or several), as the product [&x * &voice] does, moved as a braid moves it (&x^$-12). On a cell with no braid, play= is a read head. [→](mix.md) `&leadOut play=&tune &lead`
- `level=&a*&b*n`: How loud a gate plays: the product of its level cells and a gain (level=.4 a gain alone). [→](mix.md) `&leadOut play=&tune level=&accent*&duck*.4 &lead`
- `[&a, &b]`: A gate plays a chord of voices all at once; several bare voices (&a &b) are a kit, its notes picking one. [→](mix.md) `&leadOut play=&tune [&lead, &bell]`
