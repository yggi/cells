# Sound

Voices, waveforms, envelopes, volumes and articulation. How voices are combined is on [mix.md](mix.md).

## Voices

A voice is a cell looped at audio rate: `loop=440` plays its braid 440 times a second. Its braid is the waveform (a voice named in it is none, and a warning: to play a voice through another's filter, write the mix, `&vcf lpf=800 [&vco]`) — values hold for their step, then **`map=`** makes them sound:

- **`amp`** (default) — lerp the braid's own range onto −1…1: `0 1` is a square; a sine is the braid `sin(12)`
- **`lin`** — the same, ramping from each value to the next: `0 1` is a triangle, the default braid a saw
- **`&table`** — look each value up first, then amp

With no braid a voice holds 0…11 of the 12 grid: a 12-step saw.

**A voice alone plays its own pitch, held** ([decision 028](https://github.com/yggi/cells/blob/main/docs/decisions/028-the-smallest-piece.md)): in a product with nothing that starts notes (no pitch term, no volume with `step=` timing), the missing pitch is the pitch identity, as a missing volume is 1. So `&a loop=A4` alone, or `[&a * .5]`, is an oscillator: one note at the voice's own frequency from where play starts until it stops or the piece ends (`laps=` elsewhere), its own `env=` attacking once and holding at its sustain, its own `pitch=` bending it (a vibrato), and the levels in its product moving its volume (`[&a * &swell]` with `&swell ramp loop=.25 0 1`). It doesn't end the piece or give it a length of its own. A kit, a resonator and a tape's read head alone keep their own meaning. Or name a built-in waveform with dough's **`s=`** (sine tri saw square pulse white pink brown). Levels and stereo are the mix's job; envelopes are cells, `map=adsr`. A voice with no envelope in its product plays quick and full. cells renders it (`pieceAudio`, `npm run render`: [decision 062](https://github.com/yggi/cells/blob/main/docs/decisions/062-cells-renders-audio.md)), as each frontend does with its own voices.

Sound parameters use dough's names; any of them makes a cell a voice. Strudel's and dough's other names for them read as ours where they mean the same in the same units (`sound=`, `cutoff=`, `verb=`, `dt=` …, listed in [reference.md](reference.md#parameters); [decision 027](https://github.com/yggi/cells/blob/main/docs/decisions/027-on-top-of-strudel.md)): the text keeps what you wrote, an alias beside ours is the parameter given twice, and Shorten offers ours where it is shorter. Not read, as their meaning or scale differs here: `size=` (a reverb's size; ours is how large a cell is drawn), `dist=` (another scale than our `distort=`), `fmi=` `fmh=` (FM is a cell here: [physics.md](physics.md)), `vel=` `att=` and the envelopes (an envelope is a cell; a tie is `glide=`). Strudel's `clip=` is its `legato=`: it reads as ours, with a warning, since cells keeps one spelling, and Normalise rewrites it ([#28](https://github.com/yggi/cells/issues/28)).

| parameter | what |
|---|---|
| `lpf=` `lpq=` | low-pass cutoff (Hz) and resonance; both can move |
| `hpf=` `hpq=` | high-pass cutoff (Hz) and resonance; both can move |
| `bpf=` `bpq=` | band-pass centre (Hz) and Q, the centre over the bandwidth (1 unless given); both can move. A voice's filters are in series, low-pass, high-pass, band-pass, each one 12 dB biquad ([decision 074](https://github.com/yggi/cells/blob/main/docs/decisions/074-filters-are-superdoughs.md)): a steeper slope is two in a row, the `lowpass24` module |
| `ftype=` | its filters' model ([decision 074](https://github.com/yggi/cells/blob/main/docs/decisions/074-filters-are-superdoughs.md), superdough's word): `12db`, one biquad each, the default; `24db`, two in series at the same cutoff and Q, what a filter then an instrument's filter at the same settings play; `ladder`, a low-pass of its own whose resonance sings by itself past about 31 (`lpq=` read as its resonance, not in dB; `drive=` how hard it is pushed, .69 unless given; on an instrument, on its voices' sum). On a voice or an instrument; superdough's numbers 0, 2, 1 name the same, and Normalise writes the word |
| `lpkey=` `hpkey=` `bpkey=` | how far that filter follows the note, 0 (not at all, as without it) to 1 (an octave up, the cutoff an octave up): below |
| `low=` `lowf=` | a low shelf: dB up or down below its turn, `lowf=` (200 Hz unless given); can move |
| `mid=` `midf=` `midq=` | a peak: dB up or down at `midf=` (1000 Hz), `midq=` how narrow (.8); can move |
| `high=` `highf=` | a high shelf: dB up or down above its turn, `highf=` (4000 Hz); can move |
| `room=` | reverb send, 0–1; can move |
| `delay=` `delaytime=` `delayfeedback=` | echo send (0–1), time (any), feedback (0–1); all can move, the time gliding as a tape's head does |
| `pan=` | where it sits in stereo: 0 left, .5 centre (as without it), 1 right; the far side fades, the near one stays full. It can move, read at each note's start (`pan=&space`: below). On a voice or a line: a line's `pan=` places the notes it plays, after its voice's own. Past 0 or 1 it plays hard left or right, and warns; on a mix it is a balance of its sum; on the sound card it does nothing, and warns |
| `distort=` | distortion: 0 clean, .3 gritty, 1 and more harsh; can move |
| `crush=` | bit depth: 16 clean, 8 grainy, 3 and fewer rubble; can move |

**A filter follows its note** ([decision 156](https://github.com/yggi/cells/blob/main/docs/decisions/156-every-number-moves.md)): a cutoff is a number of Hz, so a tune played high is duller than the same tune played low.
With `lpkey=1` the cutoff moves with the note as the wave does, so each key has the same timbre; `lpkey=.5` moves it half the octaves.
The cutoff as written belongs to the voice's own pitch, its `loop=` (C4 unless given), and what the note multiplies is whatever the cutoff is by then, its envelope, line and knob included.
On an instrument it follows the note the instrument is played at, with each voice where it stands in the mix.

```cells
&bar meter("4/4") step=&tempo
&tempo step=120bpm
&tune step=8n -12 0 12 24 12 0 -12 ~
&contour map=adsr .002 .2 .3 .1
&reed s=saw loop=C3 lpf=300..1800 * &contour lpkey=1 env=&contour
&out map=sample [&tune * &reed * .4]
```

**An equalizer** has three bands, `low=`, `mid=` and `high=`, each in dB, 0 as if it weren't written, and any gain up or down.
They come after the filters and before the compressor; on an instrument, after its `distort=` too, so `distort=.4 high=-9 highf=3000` takes the fizz off.
A gain takes a sign in a range, `low=-12..12 * &tone`.

FM (`fm=` `ratio=` `index=`) and resonators (`body=` `ring=` `hard=`) are on [physics.md](physics.md). Each parameter's meaning, and what it acts on, is in one table in the code, `src/engine/attributes.ts`; on a cell where it does nothing it is a warning.

```cells
&square loop=220 0 1
&tri loop=220 ramp 0 1
&sine loop=220 sin(12)
&saw loop=C3
&lead s=saw loop=261.63 lpf=2200
```

**A stepped braid of voices plays them:** `&groove step=16n &bd ~ &hh ~ [&bd,&sd] ~ &hh &hh*2` is a drum pattern by name, mixed as it is (`[&groove * .6]`); a chord of voices sounds together, a subsequence squeezes them into a step (`&bd note=36 [&hh &hh]`, `[&hh ~ &hh, &bd]`), and repeats, ratchets, holds and chance work as on any step. A braid of voices that a groove splices is a drum motif: `&fill &sd &sd*2 ~ &hh`, then `&groove step=&bar*4 &bd ~ &fill &fill[::-1]` (spliced, reversed, sliced, nested as any braid). A line of hits that is a groove itself splices as one too, its own `step=` aside: `&ref step=16n &hat[:4] ~ &hat[5:]` plays the hats' hits as written out, a splice playing what the cell spliced is, in its step ([decision 097](https://github.com/yggi/cells/blob/main/docs/decisions/097-a-splice-plays-what-it-splices.md), [#318](https://github.com/yggi/cells/issues/318)). A cell of rests alone, spliced, is rests: `&fill step=16n &rest ~@13 &sd` plays its snare where it is written ([#342](https://github.com/yggi/cells/issues/342)); a stepped line of rests alone is no groove. It is the pattern below, read through a kit of its voices, without writing the kit; a braid of voices that something reads with `over=` stays that kit.

```cells
&bar meter("4/4") step=&tempo
&tempo step=120bpm
&bd note=36 s=sine loop=A1 pitch=0..24 * &(map=adsr 0 .05 0 0) env=&(map=adsr 0 .3 0 .05)
&sd note=38 s=white hpf=1500 env=&(map=adsr 0 .12 0 .04)
&hh note=42 s=white hpf=7000 env=&(map=adsr 0 .04 0 .02)
&groove step=8n &bd &hh [&bd,&sd] &hh &bd &bd [&hh,&sd] &hh*2
&out map=sample [&groove * .6]
```

**A noise voice's grains** (decision 098, #932, #945): a note of `s=white`, `pink` or `brown` starts at a place in its few seconds of noise, thrown per note from the voice's identity (what it plays and is heard as: no name, no label, no role, no part), or from the seed it writes, `seed=n`, alone. No edit elsewhere in the text, no line moved and no rename moves a voice's noise. Voices that are alike would sum to one louder noise: the k-th takes the identity hashed with k, so alike voices never throw alike.

A braid of voices with no `step=` (`&kit &bd &sd &hh`) is a table of voices: a pattern read through it, `&drums over=&kit step=8n 0 2 1 2`, is a signal — mix it as it is, `[&drums * 0.6]`; its numbers pick the drum. A kit read only selects: in a product with a pitch, the pitch transposes the member picked, and a clock's varispeed bends it ([mix.md](mix.md#the-algebra-of-a-mix), [decision 029](https://github.com/yggi/cells/blob/main/docs/decisions/029-kits-pass-pitch.md)). Each member brings its own `env=` (a kick's long decay, a hat's short one); an envelope in the product (`[&env * &drums]`) wins over it. Each member brings its own balance too: **`gain=` on a voice** is its own gain (dough's `gain`, linear), times every gain it is played at (1 by default), so `&bd note=36 gain=.8` and `&sd note=38 gain=.4` in one kit play as `[&kick * &bd * .8, &snare * &sd * .4]` did, a pattern a drum.

**`oneshot=1`** on a voice makes it a hit (a voice's parameter, decision 068): each note plays its envelope through (its attack and decay), whatever its step, as a drum machine's does. Without it a note lasts its step, so a kick with a .3 s decay on a grid of .125 s eighths is cut short; with it, kicks and hats can share one fine grid (`&beat step=8n &bd &hh [&bd,&cp] &hh`) and the kick still rings. It is opt-in: a voice without it plays as before.

**`glide=t`** on a voice (dough's `glide`) is the other way round: a run of single notes, each starting as the one before ends, is played as one note: its envelope once (no new attack), the pitch sliding to each next note over `t` seconds, as a bowed or blown line does. A rest or a chord ends the run, a hold (`@`) is part of it. `&lead glide=.1 s=tri …` with `&tune step=&bar*2 0 2 4 ~ 5 4 2@2` plays two phrases, each one breath. `glide=0` or none: each note its own. A voice is `oneshot=1` or gliding or neither, not both. With `legato=` (below), notes tie where they meet as they sound: a share under 1 leaves a gap, so each note is its own. (A run starts again after 256 notes: a loop with no rest is still breathed now and then.)

**`legato=`** on a line ([#94](https://github.com/yggi/cells/issues/94)) is its articulation, Strudel's `legato` (its `clip`): each note sounds its held length (its step, `@n`, `_`) times a share. `.5` is staccato, half of each note; `1` is as written, the same as no `legato=`; `1.5` sounds into the next note. The note keeps its start; nothing cuts it at the bar line or at the line's next onset, so a share over 1 on the last steps sounds past the bar line, whole, in the events and in MIDI out. Only a selector switching its part off and the line's end (`laps=`) cut it. Under a swing the share is of the note's written steps, and the swing places its end as it places its onset: Strudel's reading, whose `legato` scales a note's length before any swing ([#120](https://github.com/yggi/cells/issues/120)). Under `swing=16n:.6`, where an even sixteenth takes 1.2 steps' time and an odd one .8, a note on step 10 held 3 at `.425` ends at step 11.275 as written, 1.42 steps' time after its onset (.425 of the 3.2 steps' time it is held would be 1.36). Within one step it is the share of that step's time: a long eighth's half is longer than a short one's. Any clock that bends time (a scan's positions, a motor, a belt) places a note's end the same way, through its steps.
- **A number**, `legato=.32`, from .25 to 2.5 for the shares Jambot writes; above that plays, with no warning. A share of 0 or less is an error.
- **Left free**, `legato=free(.32, .25..2.5)`: the style's or the player's licence, a slider ([free.md](free.md)).
- **A cell of shares**, stepped on its own tap: `legato=&artic` with `&artic step=8n .5 1` sounds the notes in each first eighth at half their length, those in each second whole. The share is the one in force at the note's onset. A range scaled by cells reads as any moving parameter's: `legato=.5..1.5 * &k`.
- **The meter's default**: a line that taps a meter carrying `legato=16n:.5` (by level, [time.md](time.md#meters)) and states none sounds at the meter's share for its tap.
- It acts on the line that starts the notes (through a gate, its `play=` line), not on a voice; a `oneshot=1` voice plays its envelope through, whatever the share.

```cells
&bar meter("4/4") step=&tempo
&tempo step=100bpm
&bass step=8n legato=.5 0 0 7 0 5 0 3 2
&stab step=4n legato=1.75 ~ ~ ~ [0,4,7]
&v s=saw loop=C2 env=&(map=adsr .005 .1 .7 .05)
&out map=sample [&bass * &v * .5, &stab * &v * .2]
```

```cells
&bar meter("4/4") step=&tempo
&tempo step=120bpm
&bd note=36 oneshot=1 s=sine loop=A1 env=&(map=adsr 0 .3 0 .05)
&hh note=42 oneshot=1 s=white hpf=7000 env=&(map=adsr 0 .04 0 .02)
&beat step=8n &bd &hh &bd &hh
&out map=sample [&beat * .6]
```

**An instrument's range** ([decision 123](https://github.com/yggi/cells/blob/main/docs/decisions/123-the-instrument-interface.md)): `range=E1..G3` on an instrument's head says where it sounds good, its lowest and highest note, so a frontend can choose an octave for a part it plays on it (`instrumentOf` reads it). It changes no sound. The note its 0 plays is its `loop=`, and a piece plays an absolute part on it by writing the head's: `&bass loop=C4 from tb303`.

## Recordings: s=sound(…)

cells holds no samples and its built-in voices use none, but a voice may play a recording the host hands in ([decision 115](https://github.com/yggi/cells/blob/main/docs/decisions/115-audio-in-a-recording-as-a-voice.md), [#1054](https://github.com/yggi/cells/issues/1054)): **`s=sound(…)`**, named by its bytes' hash, `sound(sha256:…)`, by a unique name, `sound(breakbeat)`, or by a URI, `sound(https://…)`. The text names it; the bytes are the host's (its sound store, a file beside the piece, or a ```` ```sound sha256:… ```` fence in the piece file, base64, at most 1,000,000 bytes a file). One the host hasn't handed in is silent, and said.

```cells
&bar meter("4/4") step=120bpm
&brk s=sound(breakbeat) root=C3 begin=0 end=.5 oneshot=1 lpf=2500
&n step=4n 0 ~ 7 0
&out map=sample [&n * &brk]
```

- **Its pitch:** a note at **`root=`** plays it as recorded, an octave up twice as fast. `root=` is a note name in concert pitch (A4 = 440, whatever the piece's tuning) or Hz; where none, the voice's own pitch, so its note 0 plays it as recorded.
- **Its part:** **`begin=`** and **`end=`**, shares of its length from 0 to 1, as Strudel's.
- **Its length:** as long as its step, as any voice's note, its part at most; under `oneshot=1` its part played through, a hit.
- **Its level:** at level 1 it leaves its voice as recorded; mono is panned as a wave is, stereo as Web Audio's stereo panner pans it, each side as it was at the centre.
- Everything a voice has acts on it: its envelope (none: it starts at once), filters, grit, the compressor, sends, the instruments it plays through: `&f from lowpass(cutoff=.2) [&brk]`.

## Live inputs: s=input(…)

A voice may play a live input of the host's instead ([decision 118](https://github.com/yggi/cells/blob/main/docs/decisions/118-a-live-input-as-a-voice.md), [#1060](https://github.com/yggi/cells/issues/1060)): **`s=input(EP-133)`**, a device, a microphone, a line in, named as the host names it. Alone it is a drone, the input played for as long as the piece plays; a line's notes gate it as they gate any voice. It plays what is heard now, whatever a note's pitch, at level 1 as it came, and everything a voice has acts on it: an effect played over a device, live, or a tape that records it through a mix.

```cells
&ep s=input(EP-133)
&f from lowpass(cutoff=.3) [&ep]
&m [&ep]
&loop write=&m length=4 erase=.2
&back read=&loop at=2
&out map=sample [&f * .7, &back * .5]
```

- **When it is heard:** a ring's depth after it is played (the live player's `latency`, 64 ms by default), and a head's distance more on a tape. A frame that comes too late is silence, counted, never invented.
- **It is two channels** (#1285): a mono source is the same on both sides, each as it came, and one that turns stereo keeps its right side from there.
- **Offline**, an input is silent, and said: a render hears none.
- **A take kept** is its frames as they came, bit for bit; the host keeps it as a recording and writes `s=sound(sha256:…)` in place of `s=input(…)`, so the piece plays the take where it played the input.

## Parameters as cells

A sound parameter can be a range times cells, so it moves with the music: `lpf=110..3800 * &fenv * &accent * &knob` sweeps the filter from 110 to 3800 Hz by an envelope per note (`map=adsr`), accents (`map=amp`) and a slow knob (`ramp`); `lpq=&res` takes a cell too.

**A cell's value is the same whoever reads it** ([decision 151](https://github.com/yggi/cells/blob/main/docs/decisions/151-a-value-is-a-value.md), law L33): a line, a line read through a table, turned (`&k[>>1]`) or scaled, a sum and a product of levels (`map=amp`) all go in any number that moves, a swing's share and a gate's `level=` as well as `lpf=`. The number says only when it reads them: as the sound goes on, at each note's start (`pan=`, `glide=`, `begin=`, `end=`, `legato=`) or at the bar line (`swing=`, `bend=`). Plain lines multiplied alone are notes ([decision 087](https://github.com/yggi/cells/blob/main/docs/decisions/087-a-named-product-is-its-parentheses.md)), and an error there: write `map=amp` on them. A number that stays as written says why.

 A length takes any time ([time.md](time.md#taps)): `delaytime=&bar*4/3` is a dotted eighth. A voice as a factor (`&lfo s=sine loop=.5`) moves nothing and says so; write its braid, `&lfo loop=.5 sin(12)`. A factor turning 20 laps a second or faster (`CV_LAPS`, the sorts' edge between a pitch and a wave) is a warning, and one faster than 20 is read turning at 20: a sound moved at an audio rate is FM's (`fm=`).

**A range's ends may be sliders, and centre ± reach is its sugar** ([decision 079](https://github.com/yggi/cells/blob/main/docs/decisions/079-a-sum-of-cells-and-a-window.md)): `lpf=free(400, 200..800)..free(2400, 1200..4800) * &lfo` is a window a hand sets, the cell moving the filter inside it; `lpf=free(1200, 800..2000) ± free(400, 0..800) * &lfo` is the same window by its centre and its reach, `(c − r)..(c + r)`, held at 0 below (`+-` reads as `±`). Written in numbers, `1200 ± 400`, `toCore` writes the range, `800..1600`; with a slider in it, it stays as written.

**A value through a curve** ([decision 156](https://github.com/yggi/cells/blob/main/docs/decisions/156-every-number-moves.md)): `map=&curve` on a cell a parameter reads looks its value up in a table of numbers, 0 the first, 1 the last, a straight line between. A knob that turns a cutoff evenly to the ear is `lpf=20..20000 * &open` with `&open map=&curve &cutoff` and `&curve 0 .01 .1 .4 1`; with a depth and an offset, `&open map=&curve [&cutoff * .5 + .2]`. Such a knob is live, as one that multiplies the range is ([decision 123](https://github.com/yggi/cells/blob/main/docs/decisions/123-the-instrument-interface.md)).

**A rest in a line a parameter reads sets nothing there** ([decision 143](https://github.com/yggi/cells/blob/main/docs/decisions/143-processors-as-templates-of-lanes.md)'s ruling, #1252): a note that starts where a factor's line rests plays as the voice with the parameter unwritten, a lock that is off. Under `lpf=200..2000 * &cut` with `&cut step=16n 1 ~ .5 ~`, the notes on the rests are unfiltered; a send (`room=`, `delay=`) sends what the voice sends without it; `pan=` leaves the note where its voice puts it; `index=` is 1, `ring=` and `hard=` a resonator's own; `legato=&gate` the line's own share (a tap's meter's, else whole); a MIDI controller sends nothing there.  A volume in a mix is not a parameter: a rest there is silence.

**A CV sum is a sum cell** (decision 079, #431): two modulations mixed are a cell that sums them, named (`&cv [&env + &lfo]`, then `lpf=200..3000 * &cv`) or inline (`lpf=200..3000 * &([&env + &lfo])`), a share of the range, so a sum above 1 holds the parameter at the range's top; alone, `lpf=&cv`, it is its sum. Parentheses inside a parameter, `lpf=200..3000 * (&env + &lfo)`, are an error that writes it so: a parameter holds no expressions. A knob plus an attenuated CV is the range from the knob, `lpf=800..2800 * &lfo` (`lpf=800 + 0..2000 * &lfo` is an error that writes it), and a cable patched in opens at zero, `lpf=800..800 * &lfo` (decision 067 §4).

**`pan=` moves too, note by note** ([#696](https://github.com/yggi/cells/issues/696)): `pan=&space` or `pan=0..1 * &lfo` places each note where its cells stand when the note starts, and holds it there for the note; MIDI out sends no pan, fixed or moving. A sound that rings without notes (a resonator alone, a tape's read head) has nowhere to read it: it sits in the centre, and says so.

```cells
&t step=4 0 2 4 7
&space ramp edge step=4 0 .33 .67 1
&v s=tri loop=C4 pan=&space
&out map=sample [&t * &v * .4]
```

**`pan=` on a line, as `legato=` is** ([#739](https://github.com/yggi/cells/issues/739)): written on a line rather than its voice, it places the notes the line plays, fixed or moving, read at each note's start. It is a balance after the voice's own, in series, as an instrument's is after its voices': a line at 0 on a voice at .5 sits hard left, a line at .5 leaves the voice where it is. A line with `pan=` stays a line: `pan=` alone makes no cell a voice. On a cell that plays no notes (a table, a level) it does nothing, and says so.

```cells
&t step=4 pan=&space 0 2 4 7
&space ramp edge step=4 1 .67 .33 0
&v s=tri loop=C4 pan=.5
&out map=sample [&t * &v * .4]
```

**A wave is laid in the range it is read as** ([decision 067](https://github.com/yggi/cells/blob/main/docs/decisions/067-a-module-after-its-voices.md) §5, amended by #884): `sin(12)`, `saw(8)` run from −1 to 1, and a factor or a volume reads a value as written, held at 0 or above, so a wave below 0 is cut off there. Lay it within a range where it is a share, `sin(12, 0..1)` (Strudel's `sine.range(0, 1)`), so `lpf=200..3000 * &lfo` with `&lfo ramp loop=.25 sin(12, 0..1)` sweeps the whole range. Read as a pitch, a wave is semitones either way.

```cells
&bar meter("4/4") step=&tempo
&tempo step=120bpm
&accent map=amp step=16n 1 .4 .8 .4
&fenv map=adsr .003 .18 .1 .06
&knob ramp loop=cycle(&bar)/4 .2 1 .35 .2
&res ramp loop=cycle(&bar)/8 6 19 6
&tb303 note=54 s=saw loop=A2 lpf=110..3800 * &fenv * &accent * &knob lpq=&res delaytime=&bar*4/3 delay=.22 delayfeedback=.35
```

## Envelopes: env= and pitch=

Envelopes are cells. A cell with **`map=adsr`** holds attack, decay, sustain and release (seconds; sustain a level). A voice carries it with **`env=`** — a volume acting on every note it plays — and its vibrato with **`pitch=`**, added to every note:

```cells
&lead s=saw loop=C4 env=&(map=adsr .01 .3 .4 .4) pitch=&(ramp loop=5 0 .15 0 -.15 0)
```

Written in place they hang as petals of the voice; named, one envelope serves several voices (`&pluck map=adsr .005 .3 0 .2`, then `env=&pluck`). They're exactly what the same cells would be in the mix (`&tune * &env * &lead`, `(&tune + &vibrato) * &lead`) — written once, on the instrument. As a factor it shapes each note it multiplies, from the note's start through its release.

**An envelope's slots by name** ([decision 066](https://github.com/yggi/cells/blob/main/docs/decisions/066-a-wave-and-an-envelope-move.md)): `attack=`, `decay=`, `sustain=`, `release=` on a `map=adsr` cell, the same four in order. Each is a number, a range scaled by cells, or a cell alone, its values the slot's (`attack=&a`: seconds; `decay=8n`; `sustain=&s`: a level, 0 to 1), read at each note's start. A range moved by the style swells the chords where the style is paddy and cuts them short where it is stabby:

```cells
&bar meter("4/4") step=&tempo
&tempo step=120bpm
&style style=&(map=style .5 .5 .2 .5)
&chords map=adsr attack=.3..0.01 * &style[bite] decay=0 sustain=1 release=.7..0.12 * &style[bite]
&pad s=tri loop=C3 env=&chords
&line step=1m [0,4,7] [5,9,12]
&out map=sample [&line * &pad * .3]
```

**A blend of two waves**, `s=tri..square * &x`: one voice, its wave the first at 0 and the second at 1, their harmonics crossfaded at their own peaks, the share read at each note's start. MIDI out sends one note for each:

```cells
&bar meter("4/4") step=&tempo
&tempo step=120bpm
&style style=&(map=style .5 .5 .8 .5)
&lead s=tri..square * &style[bite] loop=C4 lpf=2500
&tune step=8n 0 2 4 7 4 2 0 ~
&out map=sample [&tune * &lead * .5]
```

**A pitch shape** is written the way moving parameters are (below): a range in semitones scaled by an envelope, `pitch=lo..hi * &(map=adsr …)`. Each note's pitch follows the envelope from `lo` to `hi` and back, in seconds, whatever the note's length. With no attack it starts at the top: a drop, the click of a kick drum.

```cells
&bd note=36 s=sine loop=A1 pitch=0..30 * &(map=adsr 0 .04 0 0) env=&(map=adsr 0 .3 0 .05)
```

## Dynamics: a compressor

**`compressor=`** puts a compressor on a voice: its threshold in dB below full scale, read at the voice's level as it leaves into the mix, after its filters ([decision 114](https://github.com/yggi/cells/blob/main/docs/decisions/114-a-compressor-on-a-voice.md), [#1055](https://github.com/yggi/cells/issues/1055)). A level over the threshold is cut by **`compressorRatio=`** (4 lets a quarter of the excess through), round a soft knee **`compressorKnee=`** dB wide, clamping in **`compressorAttack=`** seconds and letting go in **`compressorRelease=`**. These are the settings of superdough's compressor, Web Audio's DynamicsCompressorNode, and its defaults: ratio 12, knee 30, attack .003, release .25. What it takes away it gives back as Web Audio does, a make-up gain: the cut at full scale, to the power .6 (`compressor=-40 compressorRatio=6 compressorKnee=0`: 33 dB cut at full scale, 20 dB given back). A voice well under full scale comes out louder for it, so a piece weighs it down.

Strudel's one value says them all in its order, **`compressor=-30:6:6:.003:.25`**: the threshold, then the ratio, knee, attack and release, any left off at their defaults (`compressor=-30:6` sets the threshold and the ratio). A setting written both ways is given twice. The tutorial's [compressor](../../examples/compressor.md) hears a bass as it is, compressed at once, and after 10 ms.

```cells
&bar meter("4/4") step=120bpm
&k step=8n 0 ~ 0 0 ~ 0 ~ 0
&bassV s=saw loop=A1 lpf=900 compressor=-30:6:6
&out map=sample [&k * &bassV]
```

On a voice, each of its chains runs its own (an entry of the card a stem), so the stems still sum to the mix. On a mix, or a tape's head, it acts on the sum ([decision 149](https://github.com/yggi/cells/blob/main/docs/decisions/149-a-mix-is-a-place.md)), and **`compressorkey=&kicks`** has it listen to another mix instead: what plays in `&kicks` pushes this one down, a sidechain.

```cells
&bar meter("4/4") step=120bpm
&k step=4n 0
&kick s=sine loop=A1 env=&(map=adsr .002 .2 0 .05)
&pad s=saw loop=A2 lpf=900
&kicks [&k * &kick]
&duck compressor=-40:8:6:.003:.2 compressorkey=&kicks [&pad * .5]
&out map=sample [&kicks, &duck * .5]
```

## Volume streams

**A chord takes a level a note** ([decision 156](https://github.com/yggi/cells/blob/main/docs/decisions/156-every-number-moves.md)): a step of levels written as a chord, `&velocity map=amp step=&clock [1,.5,.3] .8`, gives the first note of the chord playing there the first, the second the second, the last any notes past it; one level is for all of them.

`map=db` takes decibels: 0 full, −6 about half. A cell with **`map=amp`** in a product is a volume, not a pitch: its values multiply the level while notes sound (1 full, 0 silent; a rest is silence). A note whose level stays below silence, −100 dB, from start to end is no note at all, whatever wrote the level: a level of 0, or a sum that comes to a hair above it (`[.9 + &bar * -.3]` on a 7/8's eighths); nothing is sent, on a MIDI card either ([#943](https://github.com/yggi/cells/issues/943), decision 070's silence). A note whose level rises from 0 sounds. `&accent map=amp step=&bar*2 1 .3 .6 .3` accents eighths; `&env map=amp loop=&theme 1 .7 .5 .3 0` is an envelope — one shape per note. With no moving pitch, a volume with `step=` starts the notes itself (a gate): `&mix [&hats * &hh]` plays a hi-hat on its steps, at their levels. (Planned: `gate(&rhythm) * …` to articulate explicitly; see [../roadmap.md](https://github.com/yggi/cell-studio/blob/main/docs/roadmap.md).)

## ramp everywhere

**`ramp`** (written `map=lin` before [#782](https://github.com/yggi/cells/issues/782); that spelling still reads for a release, with a warning, and Migrate rewrites it): values ramp to the next instead of holding: a voice's waveform (round its cycle), a volume (a fade, a swell — the last value holds until the braid starts again), a pitch (a gliding vibrato). In a product a `ramp` cell is a volume; inside a pitch sum, `(&theme + &vibrato)`, it's a pitch.

A ramp **comes round** ([#931](https://github.com/yggi/cells/issues/931), the default since [#1030](https://github.com/yggi/cells/issues/1030)): its last step ramps to the next lap's first value, as that lap draws it, so a braid that comes round glides round instead of jumping, as a wave table at audio rate always has. A triangle is two steps, `&tri ramp step=4n 0 1`; a slow wander picked afresh each lap, `&drift ramp step=1m/8 [0|.25|.5|.75|1]`, moves at most a step's span over its eight bars, never at once. Through an alternation (`ramp step=1 <.4 .1 .2>`) it passes through the value each lap plays. (`wrap`, which asked for this before, is gone: an error that says so.)

**`edge`** is the other end ([#1030](https://github.com/yggi/cells/issues/1030)): the last value holds to the end of the lap, and the next lap starts again as a step: a fade that stays faded, a riser, an envelope a note restarts (`&pluck ramp edge loop=&tune 1 .4 0`). A ramp that ends where it starts (`0 .3 0 -.3 0`) sounds the same either way. Without `ramp` it does nothing, and says so.

**`mirror`** reads the braid there and back ([#1030](https://github.com/yggi/cells/issues/1030)), each lap the other way. Held steps (and notes) reflect at the end of the braid, so each end sounds twice: `&arch mirror step=4n 0 2 4 7` plays `0 2 4 7 7 4 2 0`. Ramped values are points, reflected at the last one, coming round as a ramp does, so each end is reached once: `&arc ramp mirror step=1m 0 .5 1` rises over two bars and falls over two. Out and back takes two laps of the braid's steps; on a lap rate (`loop=`) it is one lap, there and back, so a wave mirrored keeps its pitch: `&tri ramp mirror loop=C3 -1 1` is a triangle. The tutorial's *Mirrors* plays its bass so.

A ramp on a line whose steps start notes (`&tune ramp …` read as a pitch) warns too: a line that starts notes holds its values, so the ramp is dropped (or, alone in a product, turns the melody into a volume). Notes that glide are the voice's, `glide=`.

```cells
&bar meter("4/4") step=120bpm
&drift ramp step=1m/8 [0|.25|.5|.75|1]
&pad s=saw loop=C3
&t step=1m 0
&out [&t * &pad * &drift]
```

## Articulation

Among the pitches acting on a voice, the one with `step=` timing starts notes; `loop=` terms bend them while they sound (vibrato); terms that don't move transpose. Of several with `step=` timing, the finest starts notes and the coarser ones hold under it, as a melody moves over its harmony: `(&walk + &changes) * &bass` with `&walk step=&bar` and `&changes step=&bar/4 0 0 5 0` walks a bar at a time, each bar transposed by its change. Two at the same rate are an error (which one starts the notes?). A chord held under the one that starts notes is a chord on each of its notes (#978), as Strudel's `add` is: `(&chords + &strike) * &keys` with `&chords step=1m [0,2,4]` strikes the triad on each of `&strike`'s steps, and two chords held cross (each entry of one with each of the other).

Filters are one per voice (as on a monosynth): overlapping notes share the last envelope; see [../limits.md](https://github.com/yggi/cell-studio/blob/main/docs/limits.md).
