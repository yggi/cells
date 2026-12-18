# 068 · The core grammar: four primitives and the ramp; sources outside; sugar written by Normalise, the core by a compile tool

**Date:** 2026-11-04 · **Status:** accepted (the owner's answers on #435, 2026-11-04: 1 "yes, ramp as fifth primitive", 2 "yes, sources", 3 "loop: B, maybe C later", 4 "yes", 5 "yes, I think that's good", 6 Normalise "should stay on the human-readable added sugar level", the rest a compile tool) · Issues: #418, #51, #26, #27, #151, #179; follow-ups #434, #438, #439, #440, #441

*The inventory behind it is [418-core-grammar.md](../notes/418-core-grammar.md); the S1 checks are `src/engine/core.test.ts`. Read with [049](049-four-tools-over-a-piece.md) (the four tools) and [050](050-the-equalities.md) (the ladder).*

## Context

Before 1.0 freezes the language, it should be clear which forms are its **core**, which a later version must keep meaning the same, and which are **sugar**, which rewrite into the core and can be respelled freely. [multiscale.md](../notes/multiscale.md) proposed four primitives that may generate the language: shift with carry, dilate, look up and combine. #418 put each of the reference's 113 forms into one of three classes:

- **core:** 46 forms;
- **sugar:** 45 forms, 43 of them sounding identical to their rewrite by S1, in 59 rewrites (all 45, in 61, since #434 and #439 taught S1 `off` and `pitch=`);
- **outside:** 22 forms.

The note has every row.

## Decision

### 1. The core: four primitives and their terminals

- **The primitives:**
  - **shift with carry:** `n#`, `[<<n]`, `^n`, `^$n`, `shift=`, `stride=`, `cycle=`;
  - **dilate:** `@n`, `/n`, `inverse`, `step=`, `step=&x*n/d`, the rate of `loop=`;
  - **look up:** `&x`, `&x[i]`, `over=`, `map=`, a section, a role;
  - **combine:** `[a, b]`, `*`, `+`, `env=`, `laps=`, the card, with the sorts as its types.
- **The terminals:** a cell, a number, a fraction, a rest.
- **Amended again (decision 080):** a scan with a rate is the sugar of a meter bent, `meter("++++") bend=4n:&(27 23 26 24)`; `bend=` is soft time (§2).
- **Amended (decision 069, 2026-11-07):** a scan with a rate (`scan(3 3 2) step=…`, a meter of uneven steps) is dilate, and a hit (`&hh:0:.5`) is a terminal, a step whose value is which drum it plays and how hard, as a pitched step's is its pitch. Both are core: the language has no other spelling of either.
- **Amended (decision 135, 2026-12-18):** euclids and alternation where the line can't be written on its grid, a performer's gate, roles a form reads, a voice's `pitch=` in no product, a necklace whose phase is a cell, a meter scan walked as a table and a reach with a slider are core forms.
- **Amended (decision 136, 2026-12-18):** the compact generators are core forms (`meter`, `pulse`, `beat`, `even`, `scale`, `scan` with a rate, the noises, `degree`, `inverse`, the dot, `cycle(&x)`, the figures); §5's "every generator" is now the short tables alone (a wave, a spell of a written text, `map=db`, `map=ed`, `map=edo`).
- A later version keeps what each of these 46 forms means. A change to one is a major version after 1.0.

### 2. The ramp is the fifth primitive

A value or a time moved continuously between steps. No rewrite into steps makes it exact. It holds:

- `map=lin` and `map=adsr`;
- soft time: `swing=`, `wow=`, `varispeed=`, a belt (`belt=`, `damping=`, `slip=`), and a read head's `at=` and `wander=`;
- a `loop=` line's reading (§4).

It is core, as §1's forms are.

### 3. Sources and inert data are outside the grammar

- **Sources** are border cells, like `&bar` and `&key`: `free()` (a performer's hand) and chance (`[a|b]`, `x?`, `chance=`, `seed=`, a seeded stream). What reads them is core: a choice is a look up by a chance index, and `x?` is a product with a chance gate. As text, a `free()` plays its value.
- **Inert data** is the graph's and the style's: a note, `label=`, `show=`, `size=`, `tags=`, `about=`, `map=style`, `style=`. It is kept, and passes through every tool unchanged.

### 4. `loop=` on a line: dilate, then a held ramp

A `loop=` line has the rate of `step=r·k`, and reads its braid as a signal that holds each value and starts no notes: a bend, a waveform, a voice's frequency. The reference's "`loop=r` is `step=r·k`" is narrowed to say so (#438). Nothing plays differently.

Splitting the rate from the reading, with `loop=` as pure sugar of `step=` and the signal given a spelling of its own, may follow if the ramp gets its own spelling. That is a meaning change with a migration: before 1.0, or 2.0.

### 5. The sugar

The 45 forms marked sugar in the note:
- the mini-notation's time, which is `@` and `/` on a finer step;
- every generator;
- every unit and tap (`bpm` … `k`, `16n`, `pulse`, `&m:8n`);
- `map=db`, `edo`, `ed(r)`, `midi(c)`;
- `base=`, `=`, gates, `( … )`, `from`, `off`, comments.

`pitch=&x` is sugar of a sum in the mix. S1 learns to read a voice's `pitch=` as the bends it already plays (#439), and to plan with `off` (#434). Each exact rewrite stays in `core.test.ts`, so a change that breaks one fails there.

### 6. Normalise writes sugar; a compile tool writes the core

- **Normalise stays at the human-readable sugar level** (049, unchanged). It writes one spelling per sugar family (#27's table) and never de-sugars.
- **A compile tool** writes the core: it de-sugars, minifies the names, and folds to the most compact form in the core grammar. It is scoped on #441, with its own decision. Its renaming leaves the interface names (059, 060) and names a text uses but doesn't define as they are, and renames the rest freely: S1 reads a voice by its sound (057), and a renamed text is rung E2 (050).

### 7. `oneshot` retires as a line word

A line holds names, attributes and a braid. `oneshot`, a voice's value, becomes a parameter of the voice. Its spelling is named on #440, and Migrate writes it before 1.0.

## The core today (2026-12-18, after 069, 077, 080, 113, 121, 134, 135 and 136)

The four primitives and the ramp still hold every form; the later decisions added forms inside them and moved some sugar into the core where writing it out would change what plays or lose what it reads. `toCore` writes this grammar, and `Core.left` reports nothing for any example or seed fragment (#1173). The count is 64 forms and five sources, against 46 forms when this decision was taken.

```text
piece    := cell*                                  order irrelevant (L19), names free (L1)
cell     := &name attribute* braid
braid    := step*
step     := terminal
          | shift(step)     n#  ^n  ^$n  [<<n]  degree(&x, n)  shift=  stride=  helix=
          | dilate(step)    @n  /n  x!n  inverse  step=r  step=&x  step=&x*n/d  step=cycle(&x)  %n  %nm  loop=
          | lookup(step)    &x  &x[i]  &x.digit  over=  map=  a role  a form over roles  <a b>
          | combine(step*)  [a, b]  a * b  a + b  env=  laps=  pitch=  the card  a euclid  a performer's gate
          | ramp(step)      map=lin  map=adsr  ramp  edge  mirror  hold  bend=  swing=  wow=  varispeed=  belt=  at=  wander=
terminal := number | n/d | ~ | &name | a hit &bd:0:.5
table    := even(k, n, p)  meter("levels")  scale(mode, tonic)  scan(…) with a rate  white | pink | brown(…)  up | down | updown | played | pick(n)
clock    := pulse  beat  a tap of a note value on a piece's meter (in a fragment)
source   := free(v, lo..hi, unit=)  x?  [a|b]  chance=  seed=  fill(…)
```

| Primitive | Forms | Ruled by |
| --- | --- | --- |
| Terminals (5) | a number, `n/d`, `~`, a cell, a hit | 068 §1, 069 |
| Shift with carry (8) | `n#`, `^n`, `^$n`, `[<<n]`, `degree(&x, n)`, `shift=`, `stride=`, `helix=` | 068 §1, 113, 136 |
| Dilate (12) | `@n`, `/n`, `x!n`, `inverse`, `step=r`, `step=&x`, `step=&x*n/d`, `step=cycle(&x)`, `%n`, `%nm`, `loop=`'s rate, `[a b]` where no finer tap plays | 068 §1, 069 §4, 077 §3, 113, 121, 136 |
| Look up (8) | `&x`, `&x[i]`, the dot `&x.beat`, `over=`, `map=` (`amp`, `ratios`, a table), a role, a form over roles, `<a b>` | 068 §1, 111, 135 |
| Combine (9) | `[a, b]`, `*`, `+`, `env=`, `laps=`, the card (`map=sample`, `map=midi`), `pitch=` on a voice in no product, a euclid, a performer's gate | 068 §1, 135 |
| Ramp (12) | `map=lin`, `map=adsr`, `ramp`, `edge`, `mirror`, `hold`, `bend=`, `swing=`, `wow=`, `varispeed=`, a belt, a read head's `at=` and `wander=` | §2, 080, 113 |
| Tables (6) | `even`, `meter("levels")`, `scale(mode, tonic)` (a mode its necklace where it is one, else a table), `scan` with a rate (a meter scan walked as a table too), the noises, the figures | 072, 080, 109, 120, 135, 136 |
| Clocks (3) | `pulse`, `beat`, a note-value tap on a piece's meter | 134, 136 |
| A reach (1) | `centre ± reach` with a slider | 079, 135 |
| Sources (5, outside) | `free()`, `x?`, `[a\|b]`, `chance=` and `seed=`, a fill | §3, 085 |

What stays sugar, written out by `toCore`: the mini-notation's time where a grid holds it (`[a b]`, `x*n`, `_`), note values and units where the text writes its meter, `meter("sig")`, a key's mode by name, `base=` and `=`, a gate that is a product, `pitch=` in a product, `from` and `( … )`, a slider's unit inline, a tempo marking, and the short tables (a wave, a spell of a written text, `map=db`, `map=ed`, `map=edo`).

A voice's parameters (`s=`, filters, effects, `fm=`, `body=`, a tape's, a meter's physics) are a voice's values, not forms over steps; this grammar doesn't class them.

## Consequences

- #27's table has its rows: the 45 sugar forms, each with one tested rewrite. #151's canonical forms are the pairs among them.
- #179's grid of shifts is one primitive's seven forms. Its missing cells (`$` on a rotation, an accidental on a reference) are gaps in it, not new forms.
- What changes a written piece: `oneshot` (#440, migrated). The rest changes wording (#438) or what S1 reports (#434, #439), not how a piece sounds.
