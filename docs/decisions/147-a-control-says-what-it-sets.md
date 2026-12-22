# 147 · A control says exactly what it sets, and a text may name it: `free(0, -3..3, label="inversion")`

**Date:** 2026-12-22 · **Status:** proposed, built (#1282 leaves the spelling to cells) · Issues: #1282, #1077

*Read with [078](078-every-number-may-be-free.md) (every number may be `free()`), [122](122-controls-and-takes.md) (controls) and [143](143-processors-as-templates-of-lanes.md) (a processor's controls).*

## Context

A frontend shows a processor's `free()`s as controls, labelled from `controlsOf`.
Every line word, `snap=`, a figure's kind and a meter's signature came back as `choice` / `choose`, and `invert`, `drop` and `spread` all as `voicing`, so a host could tell them apart only by reading order.
And some places are named for what they are, not for what a performer calls them: a figure's laps are octaves, a necklace's phase is a mode.

## Decision

1. **`key` says exactly what the control sets:** the line's word (`gaps`, `each`, `tie` …), `snap`, `figure`, `meter`, and a voicing's own name (`invert`, `drop`, `spread`). `FreeSpec.sets` carries it.
2. **`label=` is a `free()`'s last argument, the control's own name:** `free(0, -3..3, label="inversion")`, after the range, the choices and the unit; on a marking, a note and a text too. `controlsOf` returns it as `label`; with none, `label` is what the control sets (`tempo` for a rate in bpm).
3. **The address stays** (`chord/param:voicing#1`, `arp/choice`): bindings and saved values keep working, and a label may change without losing them.
4. **It is shown, never read.** Keep writes it back with the value; the core leaves it out, as it does a cell's `label=`, so the bytecode is the same.
5. **A braid left free has none:** it is its cell's whole braid, so the cell's `label=` names it.

## Why

- **`label=`, not `name=`:** a name in cells is what a text refers by (075), and `label=` is already the word for what is shown in its place.
- **Beside `unit=`**, the argument a `free()` already takes by keyword.

**Why not** change the address to the exact word: every saved binding to a choice or a voicing would be lost.

## Consequences

- No event moves, and no address.
- A frontend that matched `key: 'choice'` or `label: 'choose'` reads the word instead; that a control is a choice is its `scale`, as before.
- The processors of [processors.md](../language/processors.md) name their controls so.
- A label holds no parentheses and no quotes.
