# 143 · Processors as templates of lanes: stand-ins in a signature, a moving amount read where it acts, the header as the interface

**Date:** 2026-12-21 · **Status:** accepted (the owner, 2026-12-21, in the plan for #1236–1240: every choice as recommended, "no arbitrary bounds", one decision) · Issues: #1236, #1237, #1238, #1239, #1240; #26 (a moving amount), #51 (frames 1, 3, 6), #632 (laws)

*Read with [065](065-fragments-take-arguments.md) (templates and their arguments), [075](075-a-name-is-only-a-name.md) (I10), [122](122-controls-and-takes.md) (controls), [139](139-the-core-as-bytecode.md) (the bytecode).*

## Context

The processors of events (#1219, `docs/language/processors.md`) are to be played on a device (yggi/microcell's fifth) as well as in the frontends, and fifth's sequencer and Euclid lanes are to be written in cells (#1240).
The asks filed for that (#1236 to #1240) each read as a special case: a header table, a rule on names, a profile by context, a bound of 6 controls.
Five general rules answer all of them, and two are already open lines of the language's epics.

## Decision

1. **A processor is a template.** Its stand-ins (`&in`, `&inLevel`, `&inNotes`, `&bar`) are its signature's optional parameters, `&keys from (&in, &inLevel, &bar)`, and each one's line is its default, so it plays alone. What a stand-in stands for is read from its default's own line (I4): a meter, a level (`map=amp`), a mix of notes, one number (a value), or else a harmony (a line of notes or chords). It is never read from its name (I10). A host binds them by keyword as any template is bound, or replaces a default's line (`withHeldNotes(…, { into })`).
2. **A lane is the unit.** A lane is one clock line and the lines it steps, one per thing that varies by step (notes, velocity, gate, chance, ratchet, each lock), each a braid left free. A sequencer track is a lane, a Euclid lane is a lane whose clock line is a generator, and a drum track is copies of one lane. **No bound** is set on how many controls a lane or a processor has: the header counts them in a varint.
3. **A moving amount is read where it acts.** Any number an operator reads may be a stepped cell: a step's modifier (`x*&r`, `x?&p`, `chance=&p`) reads it at that step; a generator's argument (`euclid(&p, n, r)`) reads it at the generator's lap, so it moves only where its lap ends (#51 frame 3, nesting), drawn per lap where it is chance (frame 6). A constant cell plays as the literal.
4. **The header is the interface.** The bytecode's header carries the signature's parameters with their kinds, and every control as `controlsOf` gives it: address, kind (number, choice, note, braid, text), default, range, unit, whether it is played, whole or turns as a log, a choice's names, a braid's steps, a text. One source (`controlsOf`), no second reader of the text. `BYTECODE_VERSION` is 2.
5. **A profile is a join over words.** Each word has one profile, and a piece's is the highest of its words', read with no context. `hold` is how a stepped line reads its values, no ramp in it, so it is profile 1's.
6. **Every word on a line may be written `word=n`**, as `gaps=n` is (#1222): `word=1` is the word, `word=0` the line without it, and `free(…)` a choice between the two, read as the piece is built (`off`, `ramp`, `hold`, `mirror`, `gaps`, `edge`). No word needs a choice form of its own: `lead=`, `tie=` and `each=` (#1243 to #1245) are choices by this rule when they come.
7. **A template's sliders are each copy's controls** (#1264, the owner's option 1, 2026-12-21). A `free()` written in a template's body is a control of every copy, by the copy's name (`kick_notes/braid`). Kept, a moved one is written on the copy's `from` line as a keyword, `&kick from lane(clock=&tick, voice=&bd, notes=free(0 ~ 0 ~))` (an attribute of the copy's head, before `from`, §4), the owner's choice over writing the copy's line into the piece: so a `from` line may pass any cell of its template but its heads by name, not only its optional parameters. The text stays what plays, and the copy stays one line; a kit is a lane a sound, `&kick from lane(clock=&tick, voice=&bd)`. This replaces decision 123's point 6 (a `free()` in a fragment's body said as a warning).

The rulings that go with it, each as recommended: a rest in a line an attribute reads means "not set here" (the voice's own value: a lock that is off, the parameter as if unwritten, a MIDI controller not sent, #1252; for a moving amount, the step as if the amount weren't written; measured before it was built, no example or seed fragment writes a rest in a stepped line an attribute reads, 0 of 372 texts and 156 reads, 2026-12-21); a lane's first hit is read by a digit that counts a line's hits within its lap (`.hit`, beside `.step`); manual flips are two braids left free, a mask of levels and the hits added, with no new operator (an XOR, and logic gates generally, are a discussion of their own); mutation is a generator's argument moving at its lap.

A chord's voicings (#1247) are operations on a stack beside `degree(…)` and `inverse(…)`, not one `voicing=` choice: `invert(&x, n)`, `drop(&x, k)` and `spread(&x, n)` move a stack's tones by octaves of the table it is read through (a lap of it), counted from the lowest at each onset, so they hold over any table and compose, and a voice leading can choose the inversion ([braid.md](../language/braid.md#voicings-a-stacks-tones-by-octaves)).

## Why not

- **A rule on names** for the stand-ins (`&in` is the keys): it breaks I10, under which a renamed text is the same text.
- **A table only in the header:** the header would say what the text doesn't (I1).
- **A profile read by context** (`hold` on a stepped line 2, on a ramp 3): a reader would have to parse a line to know what it needs, and the profile would stop being a join.
- **A bound on controls** (#1219's 6): a drum track of 16 lanes needs more, and a device's limit is the device's to state.

## Consequences

- The laws grow: L28 (a profile is a join), L29 (the header is the interface); the moving amount, the processors' symmetries and a lane written in follow with their rungs.
- A reader of version 1 refuses a version 2 bytecode by its version; yggi/microcell reads the new tables, and its profile 1 plays `hold`.
- The dictionary grows by `invert`, `drop` and `spread` (profile 2, as `degree` and `inverse`); yggi/microcell's reader learns them.
- Each processor's header names its stand-ins whatever the core calls them: cored with no interface, `&in` is a letter and still a harmony.
- A generator's argument moves at its lap as the alternation of the calls it gives, one a lap (`<[euclid(3,8)] [euclid(5,8)]>@8`), over the least common multiple of its moving cells' lengths; an argument that sets the braid's length (euclid's n) can't move at its lap, since a lap is that length. A drawn cell (`seed=4 brown(16, .2, 1..7)`) is a pattern that mutates, keyed on its seed and the lap.
- A held term that alternates is one value a lap, never a chord of its laps' values (`<0 4>` read under a melody was both at once before): the `.hit` of a line whose laps differ needed it, and no example played one.
- The Sequencer is a lane over the chord in force, the Euclid a lane on a generator, a kit a lane a sound, each lane's lines written in; a lane is a template since point 7 (#1264), the seed's `lane` (`fragments/modules/10-lane.md`). Each of fifth's features is spelled or refused in processors.md's table (#1240).
- A level line over a table of levels reads its entries, held at the table's edge (#1261, the owner's option 1): `&(map=amp over=&accent hold step=&hits &hits.hit)` with `&accent map=amp 1 .6` accents a lap's first hit.
