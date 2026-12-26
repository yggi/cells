# 151 · A value is a value: any number that moves takes any cell that has one

**Date:** 2026-12-26 · **Status:** accepted for building (the owner, 2026-12-26: "Any number takes any value, all steps"), built · Issue: #1297 (takes in #1132)

*Amends [079](079-a-sum-of-cells-and-a-window.md) (where a sum is held to 0..1) and [088](088-naming-a-number-plays-as-the-number.md) (a sum as a level); follows [078](078-every-number-may-be-free.md) and [143](143-processors-as-templates-of-lanes.md)'s point 3.*

## Context

Whether a cell could move a number depended on which number it was and on how the cell was written.
19 numbers were each given the same four values written 10 ways: of the 190, 80 played right, 79 were errors and 31 played something else and said nothing.
`lpf=&k` with `&k [&g * 2700 + 300]` held the filter at 1 Hz, a turn `&k[>>1]` was dropped by every parameter, and a range on a gate's `level=` was ignored.
Most sound parameters (`distort=`, `crush=`, `gain=`, the compressor's) took no cell at all, because they weren't on a list.

## Decision

1. **A cell's value is the same whoever reads it.** The number says only when it reads: as the sound goes on, at each note's start (`pan=`, `glide=`, `begin=`, `end=`, `legato=`), or at the bar line (`swing=`, `bend=`); and what it can hold.
2. **A sum is its sum.** What was cut to 0..1 in the sum is cut where a range reads a share of itself, `lo..hi * &k`, and where a style's axis ends. As a level a sum is held at 0 below and not at 1 above.
3. **A reference keeps its turn** wherever it is written, and a melody turned climbs its octave a lap in `pitch=` as it does in a mix.
4. **An envelope may be a term of a sum**, let go with its note, a held key's too.
5. **Levels multiplied are a level.** Plain lines multiplied alone stay notes ([087](087-a-named-product-is-its-parentheses.md)), so in a number's place they are an error that says to write `map=amp` on them.
6. **A gate's `level=` reads a plain line as its values.** It has no pitch to add, so a line there was an error or a pitch.
7. **A sound's numbers move unless they say why not.** New: `gain=`, `glide=`, `begin=`, `end=`, `distort=`, `crush=`, a ladder's `drive=`, the compressor's five, `delaytime=` over a range, `delayfeedback=`. What stays: a modulator's `ratio=`, a filter's model, `oneshot=`, a tape's and a head's threading, a clock's physics, a resonator's build, the card's `postgain=`; the error names the reason and what moves instead.

Law L33 holds it over every number and nine ways of writing: each plays as the plain line does, within −60 dB, or is an error that says what to write.

## Why

- **One rule for a table of special cases.** One check (`checkMoves`), one reading of a cell's values (`moves.ts`) and one stage per processor replace a walk for each of swing, rate, bend and gate, and three ways to set up a filter, grit and a compressor.
- **The cut belongs to the reader.** A share is 0 to 1 because the range is; hertz aren't.
- **What moves is the parameter's own fact,** so it is in the parameters' table with the reason beside it, not in a list a check keeps.

**Why not** arithmetic inside a parameter, `lpf=&a * 200 + 300`: 079's answer stands; an expression is a cell, named or not.
**Why not** let plain lines multiplied be a value in a number's place: `[&a * &b]` would be notes in a mix and a level in a parameter, two meanings for one spelling.
**Why not** read a moving `delaytime=&k` as seconds: a cell alone there is its clock already (`delaytime=&bar*2`); a range, `0..1 * &k`, reads its value.

## Consequences

- A sum of values above 1 is louder as a level, and moves a parameter past where it stopped. No example or seed writes one.
- Every example renders as it did, sample for sample.
- A voice that sounds alone reads its own `gain=`, written or moved; a written one was ignored there.
- The echo's time glides over a block and its line grows as it is asked to, one state for every card that hears it.
- The knobs a renderer turns live (decision 123) take in the grit, a ladder's drive, the compressor and the echo.
- A range, a clock's swing and a bend's depth keep their own fields in the compiled piece, each a `MovedBy`: the frontends read them there.
