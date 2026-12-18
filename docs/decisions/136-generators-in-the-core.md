# 136 · Generators in the core: the compact ones are forms, the short tables are written out, and a key's mode is its necklace

**Date:** 2026-12-18 · **Status:** accepted (the owner on the project thread, 2026-12-18: "1-3 as suggested", on [the core syntax overview](https://claude.ai/artifact/QhDrBbTehveNH8PRxuK1pS)), built · Issues: #1173, #1174, yggi/microcell#61

*Amends [068](068-the-core-grammar.md) §5 (every generator sugar) and [069](069-compile-writes-the-core.md)'s keys (a); reads with [072](072-even-is-the-foundation.md) (a meter is `even` twice), [093](093-a-generator-reads-a-cell-that-is-one-number.md), [109](109-noise-as-a-table.md) and [135](135-the-forms-the-core-keeps.md).*

## Context

After 135, `Core.left` was empty for every example and fragment, but the cores still held generators 068 §5 calls sugar, with no row of `LEFT` to say so: `meter("…")` in 95 of the 106 examples, `scale(&table, tonic)` in 40, `cycle(&x)` in 19, `even`, the noises, the waves, `spell`, `map=ed`, `map=edo`, `map=db`. A bytecode (#1174) needs each either as an opcode or written out, and a form that passes as core with no ruling is one that fails silently (I3).

The overview also found the helix written two ways: a meter as its levels, a key's mode as a table (`&_m1 0 2 3 5 7 8 10`), though both are `even`'s places (072, 093; #51's frame 5).

## Decision

1. **The compact generators are core forms:** `meter("levels")`, `pulse` and `beat`, `even(k, n, p)`, `scale(mode, tonic)`, `scan(…)` with a rate, the noises (`white`, `pink`, `brown`: seeded, their tables long), `degree(…)` and `inverse(…)`, the dot (`&bar.beat`, decision 111), `cycle(&x)` (a step a lap of `&x`: the lap digit of #51's tower, not `&x/k` where `&x`'s length is read as the piece is built), and the figures `up`, `down`, `updown`, `played`, `pick` (a figure over the chord in force, decision 120, no fixed table). Each is shorter as an opcode than as its table, and each is read by other forms.
2. **The short tables are written out** (the `short tables` family): a wave (`sin(n)`, `saw`, `tri`, `square`) as its n values, a spell of a written text as its picks and rests, `map=db` as `map=amp` (10^(v/20)), a grid (`map=ed(r)`, `map=edo(n)`) as `map=ratios` (r^(k/n), the period last). Each line is checked by S1 on its own. A spell of a `free()` text is core: its text is the performer's. What stays is reported (`LEFT`'s `short tables` row).
3. **A key's mode is its necklace where it is one:** the keys family writes a mode that is a phase of `even(7, 12)` or `even(5, 12)` as that necklace, `scale(even(7, 12, 2), &tonic)` for minor, as a meter is written by its levels over `even`; any other mode (harmonic minor, blues) stays a table of its own (`&_m1 0 2 3 5 7 8 11`). A necklace of numbers is core as it is written.

## Consequences

- `Core.left` is empty for all 106 examples and all 278 fragments, and now means what it says: what is still written is either core by a ruling (134, 135, 136) or reported.
- Every core that holds a diatonic or pentatonic key changes text (the table cell gone, the necklace in its place): a hash of such a core changes. Nothing plays differently, and each step is S1-checked.
- The bytecode's generator opcodes are the list in 1, and no others: a wave, a spell of a text, a dB level and a grid reach it as numbers.
