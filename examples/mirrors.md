---
title: "Mirrors: backwards, upside down, in pieces"
tags: [tutorial, motifs, counterpoint]
tier: 5
description: One motif heard forwards, backwards, higher, upside down, and taken apart, over a bass that goes there and back.
---

```cells
&sliceNote label="&m[::-1] is the motif backwards (its retrograde); &m[0:4] its first four steps; &m[-1] its last; &m^$7 all of it seven steps of the grid up (on the twelve, a fifth)." about=&tune
&inverseNote label="inverse(&m) mirrors it within the scale, round its first degree: up becomes down. Played against the tune from the start: a mirror for the motif, and degree(…, 4) for its reverse." about=&answer
&mirrorNote label="mirror plays a line there and back: &arch is four half notes written once, heard up and then down, each end twice (-7 -5 -3 0 0 -3 -5 -7), four bars round." about=&arch
&bar from bar &tempo
&swell from envelopes
&tempo step=free(andante)
&key scale(dorian, &tonic) label="{mode} on {tonic}"
&tonic D

&m 0 1 2 4 3 1 2@2
&tune over=&key step=8n &m &m[::-1] &m^$7 &m[0:4]!2 &m[-1]@4
&arch mirror over=&key step=2n -7 -5 -3 0
&answer over=&key step=8n inverse(&m) degree(inverse(&m), 4) inverse(&m) degree(inverse(&m), 4) 0@8

&flute s=tri loop=C4 env=&swell
&cello s=saw loop=C3 lpf=1200 env=&swell
&bass s=tri loop=C3 env=&swell
&out map=sample postgain=4.22 [&tune * &flute * .35, &answer * &cello * .25, &arch * &bass * .3]
```
