# 155 · A step is a step

**Date:** 2027-01-01 · **Status:** accepted for building (the owner, 2027-01-01: "A step is a step"), built · Issue: #1329

*Extends [097](097-a-splice-plays-what-it-splices.md) (a splice plays what it splices) to what is written on and around the splice; completes [143](143-processors-as-templates-of-lanes.md)'s point 3 (a moving ratchet) and [027](027-on-top-of-strudel.md)'s subsequences.*

## Context

A step may be a number, a rest, a chord, a bracket, a choice, an alternation, or a line or a voice by name, and it may stand in a bracket, a choice, an alternation, under a ratchet, a chance, a euclid.
A name did not go everywhere a number does.
Of 18 things a step can hold in 20 places, 360 cases, 223 played as the same notes written out did at 44f0115c; 86 were errors, and 51 played something else and said nothing: `&a?` dropped nothing, and `[7 [&a]]` left `&a` out.

## Decision

1. **A named line or voice as a step plays as its notes written there would,** wherever a step goes. Law L36.
2. **A chance on a name falls on each of its notes,** as on a bracket's: `&a?.3` is `0?.3 4?.3`. A note with a chance of its own sounds if neither drops it.
3. **A bracket of names is read by what the names are.** `[&a, &b]` is a mix where they sound (a voice times a line, a mix, a card) and a chord of voices in a groove, as before; of lines of notes or values it is steps, as `[0 4, 7]` is. `[&a|&b]` is a choice between them. With a number, a rest or a modifier beside a name it is steps too.
4. **A bracket alone on a line without `step=`, of lines on steps of their own, stays the stack** a gate plays (#287), and `[&e*2]` alone stays `&e` times 2.
5. **A moving ratchet goes through laps:** `<0 4 7>*&r` plays as many of its turns as `&r` counts, `[0 2|4]*&r` draws for each copy, both as with the count written.
6. **A mix among steps is an error at any depth,** and says what a bracket in a line of steps holds.

## Why

- **Writing notes out or naming them is the writer's choice,** and it should not change what else can be written around them.
- **Nothing new to learn:** no spelling and no bytecode word is added; one error ("not yet a form") and one rule (a choice is between numbers) go.
- **No example changes.** None wrote a form that played something else.

## Left out

- A pick, a turn, `[::-1]`, `mirror` and `base=` still count a spliced line as one unit ([069](069-compile-writes-the-core.md), [077](077-the-core-is-sound-up-to-an-interface.md)): a canon turns phrases, not notes.
- A pitched hit, `&bd:2`, is not yet a form.
