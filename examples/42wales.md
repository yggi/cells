---
title: 42 Wales
tags: [genre:electronic, artist:Aphex Twin, chromatic, arrangement]
description: "Drill'n'bass, an original in the manner of Aphex Twin's 54 Cymru Beats: a break that chops and stutters, an acid line, bleeps with echoes, about two minutes forty, then it ends."
---

In the manner of Aphex Twin's *54 Cymru Beats*, an original. Everything plays on the seed's engines and their patches (decision 131): the kit crushed and driven (`wales_kit`), the acid engine as it is, the lead engine as a plucked triangle (`wales_bleep`), the pad, the stab and the riser engines turned by their knobs on the copy's line. Each part's head writes its `loop=` alone. D minor, at 168.

```cells
&breakNote label="A break that chops: a bar, the bar backwards, ratchets that roll into a stutter, some hits drawn by chance." about=(&break &b1 &b2)
&acidNote label="An acid line in D, moved a fourth up and a tone down." about=(&acid &riff)
&bleepNote label="Bleeps in triplets, a long echo behind them." about=(&bleeps &tune)
&padNote label="Under it, Dm7 – Cmaj7 – Fmaj7 – B♭maj7, two bars each." about=&held
&songNote label="Fourteen sections of eight bars: two minutes forty, then it ends." about=&song
# 42 Wales — everything in semitones from D.
&bar from bar &tempo
&tempo step=free(168bpm, 140..190)

# ---- the break: a bar of sixteenths, a second that rolls into a stutter, its chance hits drawn anew each lap
&b1 tags="break" &bd ~ &hh &hh*3? &sd ~ &bd &hh*3 ~ &bd &sd &cp? ~ &bd*2 &sd*4 &hh
&b2 tags="break" &bd &bd ~ &sd*3 ~ &hh &bd? ~ &sd ~ &bd*2 &tick? &sd*2 ~ &sd*8 &sd*8
&break tags="break" seed=42 step=&breakBar*4 label="the break: a bar, backwards, again, the roll" &b1 &b1[::-1] &b1 &b2
&ticks tags="break" step=&breakBar*3 &tick ~ &tick &tick ~ ~        # triplet ticks over the sixteenths

# ---- the acid: a riff, a fourth up, a tone down
&riff tags="acid" 0 0 12 0 3 ~ 0 7 0 10 ~ 0 15 3 0 5
&acid tags="acid" step=&acidBar*4 label="the acid" &riff!2 &riff^$5 &riff^$-2
&accent tags="acid" map=amp step=16n 1 .5 .8 .5 0 .5 1 0 .6 .5 .9 0 .7 .5 0 1

# ---- the bleeps, in triplets, and the chords under them
&tune tags="bleeps" 12 ~ 15 19 ~ 22 ~ 19 ~ 24 ~ 17
&bleeps tags="bleeps" step=&bleepBar*3 label="bleeps" &tune &tune^$-2 &tune^$3 &tune^$-4
&bleepEcho tags="bleeps" step=pulse*4/3 0
&held tags="pad" step=&padBar/8 label="Dm7 – Cmaj7 – Fmaj7 – B♭maj7" [0,3,7,10] [-2,2,5,9] [3,7,10,14] [-4,0,3,7]
&stabs tags="stabs" step=&stabBar*4 [0,7,12] ~ ~ [0,7,12] ~ ~ [3,10,15] ~ ~ ~ [0,7,12] ~ [5,12,17] ~ ~ ~

# ---- the rise into each drop
&lift tags="rise" step=&riseBar/32 0
&up tags="rise" ramp loop=cycle(&bar)/8 0 .3 1 0

# ---- the instruments: patches and engines, each part's head its loop= alone
&bd tags="break", &sd tags="break", &hh tags="break", &cp tags="break", &tick tags="break" from wales_kit
&acidV tags="acid" loop=D2 from acidbass(accent=&accent, cutoff=.8, res=.7)
&bleepV tags="bleeps" loop=D5 from wales_bleep(time=&bleepEcho)
&padV tags="pad" loop=D4 from synthpad(cutoff=.15, space=.6, attack=.3)
&stabV tags="stabs" loop=D3 from synthstab(cutoff=.55, res=.3, space=.3)
&riser tags="rise" from synthfx(rise=&up)

# ---- the form: eight bars a step
&sections step=4n &breakBar &acidBar &bleepBar &padBar &stabBar &riseBar
&song over=&sections step=1m/8 laps=1 label="pad · bleeps · break · acid · stabs · breakdown · rise · drop · drop · acid · break · rise · all · out" [
      3] [2,3] [0,2,3] [0,1,2] [0,1,4] [2,3] [0,5] [0,1,2,4] [0,1,2,3,4] [0,1] [0,3] [0,5] [0,1,2,3,4] [3]

&out postgain=1.35 map=sample [&break * .7, &ticks * .6,
                       &acid * &accent * &acidV * .4,
                       &bleeps * &bleepV * .75,
                       &held * &padV * .22,
                       &stabs * &stabV * .35,
                       &lift * &riser * .17]
```

The break draws its chance hits anew each lap (`&hh*3?`, `&bd?`, `&cp?`), from the seed `&break` writes (the outer braid's, which the throws are keyed on: #1134): it never repeats exactly, and it plays the same every time.
