---
id: tape_echo
source: seed
---

```cells
&echo from (&time, &wet) &in
&echo [&in, &back * &wet]
&time step=free(150bpm, 40..600) 0
&wet ramp free(.5, 0..1)
&tape write=&in length=&time erase=free(.5, .1..1) tone=4500 drive=.3 hiss=.002
&back read=&tape at=&time wander=.0005 wanderhz=.7
```

What sounds, and after it an echo of it from a loop of tape: `time` how long after (a rate, `time=step=8n.`; .4 s by default), `wet` how loud. Each pass under the head erases half of what is there (`erase`), so an echo comes back softer each time, and the tape wears it as it goes.

**Takes what sounds**, a mix, and gives a mix: `through tape_echo` on a voice, or `&x from tape_echo [&tune * &voice]`.

The facet `processor`, with no style: taken by its name (decisions 090, 150).
