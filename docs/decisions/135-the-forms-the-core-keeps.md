# 135 · The forms the core keeps: euclids and alternation, a performer's gate, roles a form reads, a voice's pitch, a mode a cell fills, a meter scan walked as a table, a reach

**Date:** 2026-12-18 · **Status:** accepted (the owner on the project thread, 2026-12-18: "as recommended", all seven rows core), built · Issues: #1173, yggi/microcell#61

*Amends [068](068-the-core-grammar.md) §1 and §5, [069](069-compile-writes-the-core.md) and [077](077-the-core-is-sound-up-to-an-interface.md) §1; reads with [134](134-a-pieces-tap-is-core-in-its-fragment.md), which ruled a fragment's taps core the same day.*

## Context

The core is to be the fixed input of a bytecode a microcontroller runs (yggi/microcell#61), so `toCore` finishes first: no row of `Core.left` still written (#1173). After #1176's rewrites (diatonic's keys, taps that come round in bars) and decision 134, 95 of the 106 examples and 260 of the 278 fragments were wholly core. What was left was no sugar a rewrite could take out: each family already rewrites wherever the text plays the same written out (S1), and leaves the rest because written out it would play differently, or because the form reads something only the performance has.

| Row | Examples | Fragments | Why it stays |
| --- | --- | --- | --- |
| subsequences | strudel, funk, 42wales | 6 drum and clave fragments | on the line's finest grid it would play differently: the line draws (`?`), is spliced or read by its units, or has legato by level; `<a b>` is a step a lap |
| gates (a performer's) | gate | 5 performers | `licence=`, `accents=` are what a performer does to it; a fragment's gate is its interface |
| gates (read by a form, by MIDI) | radio, song, electroswing | | the roles are a table a form walks, section by section; `map=midi` reads gates as channels |
| pitch | patchbay, electroswing | 7 instruments | `pitch=` is written as a sum in each product; a voice in a filter chain, or an instrument's head, is in none |
| keys (a mode a cell fills) | daytime, fiveto12 | | `even(7, 12, &mode)` with the mode written by a law (a fill), stepped, or a parameter: its table is made as the piece is built |
| meter scans | royal | | walked as a table too (`step=cycle(&key)`): its positions are pitches and times both, which `bend=` can't say |
| reach | radio | | a window by its centre and reach where either is a slider: the ends follow both (decision 079) |

## Decision

Each is **core**, a form of its own, where its family leaves it; the families still write the sugar out wherever the piece plays the same so.

1. **A euclid and alternation:** `x(k,n,r)`, `x(even(k, n, p))`, `euclid(k, n)` and `<a b>`, and `x*n` where a finer grid would change what the line plays. A euclid is `even(k, n)`'s places as a rhythm (decision 072); alternation is a step looked up by the lap. (068 §5 listed the mini-notation's time as sugar: it is, but where the line can't be written on its grid.)
2. **A gate a performer plays:** `play=` with `licence=` or `accents=`, or a gate the interface keeps.
3. **A role and a form over roles:** a role a form's table walks (`&form over=&band step=1m/8 …`), and a gate `map=midi` reads. (077 §1 said a role goes: it goes where nothing but a performer reads it.)
4. **`pitch=` on a voice** that is in no product: a voice parameter, as `lpf=` is.
5. **A necklace whose phase is a cell** that isn't one number as the piece is built: `scale(even(k, n, &p), tonic)` with `&p` a fill, stepped or a parameter.
6. **A meter scan walked as a table** (`scan(…) step=cycle(&x)` read by `over=`).
7. **A reach with a slider** (`centre ± reach` where either is `free()`).

`Core.left` reports none of these (`LEFT` keeps taps on the text's own meter, sliders, keys by name, meters and copies). The rewrites are unchanged, so no core text and no event moves: this decision says which forms are core, not how `toCore` writes them.

## Consequences

- `Core.left` is empty for all 106 examples and all 278 fragments; `core.slow.test.ts` and `corefragment.slow.test.ts` check it.
- The bytecode (#1174) has opcodes for each form: euclid and alternation, a performer's gate, roles and a form over them, a voice's `pitch=`, `even` with a cell phase, a meter scan as a table, a reach. A device that lacks one refuses it by name (yggi/microcell#61's profiles).
- 068's count of 46 core forms grows by these; the core grammar's four primitives and the ramp hold them all (a euclid is combine over `even`'s places, alternation a look up by lap, a role a look up, `pitch=` a combine, a reach two sources combined).
