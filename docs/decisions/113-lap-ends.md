# 113 · Lap ends: a cell owns its time, a reader owns its lookup; `%` restarts a clock and bounds a lookup; `cycle=` retires

**Date:** 2026-12-05 · **Status:** accepted (the owner on #1027, 2026-12-05: "go ahead. % as suggested, cycle retires"; B3 and D3 as recommended; loop= as a rate, #1045) · Issues: #1027, #1030, #1028, #1029, #75 · Read with [003](003-cycle-one-job.md) (cycle= one job, grids say map=edo), [008](008-tables-come-round.md) (a turning table comes round after its own length), [040](040-pulse-beat-and-laps.md) (pulse, beat and laps), [111](111-the-dot-reads-a-digit.md) (the dot reads a digit) · Amends 008 and 040; retires 003's `cycle=`

## Context

The lap-ends work (#1027) asked what lies between two values of a braid and beyond its end, and found one function,
`value(i)`, under every place the language answers it (`src/engine/lap.ts`, #1028). The note on its sugar
(`docs/notes/1030-lap-sugar.md`) measured the seams on the examples. One attribute, `cycle=`, carried three jobs:
- a tap's bars before it comes round (`&harm step=1m cycle=4`);
- a turning table's laps of its own length before its turns begin again (`&key step=cycle(&theme) stride=2 cycle=2`);
- how far a read past a table's end climbs (`&wheel cycle=1`, which wraps any reader), with `cycle=0` the first entry.

Before 003 it also gave a grid's size. The second and third jobs sat on the table, so every reader of a key got the same
bound. The note found 46 of the 99 tables read through `over=` climbing audibly: 32 keys and scales, and 14 tables of
values. A default set by the table would move those 14. Set by the reader, it moves none.

## Decision

1. **A cell declares its time; a reader owns its lookup.** A line's shape is:
   - **its clock:** `step=` or `loop=`, with `*n` and `/n`;
   - **its reading:** bare (events), `hold` (a held signal) or `ramp`;
   - **its ends:** the circle (the default), `mirror`, `edge` (a ramp held at its last value), and `helix=` to come; rest is `laps=`;
   - **its turn:** `shift=` and `stride=`;
   - **its lookup bound:** `%n`, written by whoever reads it.
2. **`%` after a clock is where it comes round** (it reads "comes round after"):
   - `step=cycle(&theme)%12` comes round after twelve of its own steps, and a turning table's turns begin again with it,
     climbing until then. `%6` on a key turned a whole tone a pass is one lap, the octave; `%12` is two.
   - On a tap it counts bars, `step=16n%2m`. The bar's own steps are bars, so `step=1m%4` and `step=1m%4m` are the same.
     A tap's `%n` without `m` is an error that writes the bars.
   - `loop=` takes none: a loop is its own lap (#1045).
   - `%0` is an error: a clock comes round after one step or more.
   - A restart on a clock that isn't a tap only begins a turning table's turns again. On a line nothing reads through, it
     warns that a line comes round on a tap.
3. **`%n` after a table read through bounds the lookup, the reader's own:**
   - `over=&key%2` climbs two laps past the end, then comes round;
   - `%1` wraps at one lap, the circle;
   - `%0` reads the first entry;
   - with none, the read walks the helix for ever, as before.

   Two readers of one key may bound it differently. A grid has no end, so a bound on one is an error. The compiler reads
   `over=&key%2` as a read through an unnamed copy of the table that carries the bound (`key%2`, a name no line can
   write), as 111's digits are made, so nothing after that pass reads a bound off a reference.
4. **`cycle=` retires as an error** that names each replacement:
   - `step=1m%4m` (or `step=1m%4`);
   - `step=cycle(&theme)%12`;
   - `over=&key%2`;
   - `map=edo(19)`.

   There is no grace release and no Migrate rule (#643, before 1.0.0). A count read from a cell still fills it
   (decision 105): `step=1m%&bars`.
5. **B3: time comes round, an index climbs.** A clock's restart begins its steps again. A table read past its end climbs
   unless its reader bounds it.
6. **D3: `shift=` stays an index operation.** It turns a table, and a turn past the end climbs as every index does. A
   shift in time, `>>d`, is named but not built.

## Deferred

- **Smooth:** an end that eases into the next lap.
- **Other between-rules,** beyond the held, the ramped and the stepped.
- **`edge` on events:** a line that starts notes holds no value between them.
- **`>>d`:** a time offset on a clock.
- **The true walk** of (c): a bare `helix` on a generator (`brown`), each lap drawn on from where the last ended. A
  generator is drawn when it is read, once, so it needs draws per lap first (#1029's fill slot).

## Built after

- **`helix=span`** (#1027's next rung): each lap of a line plays span higher than the last, held or ramped; under a
  restart it starts again at the bottom. A ramp's closing segment reaches the next lap's first value, so `ramp helix=12`
  on the twelve of a grid is the saw. The digits that grow, `.bar` and `.lap`, are held 0s on a helix of 1. `edge` and
  `helix=` together are an error (a line has one end).
- **`mirror` on `loop=`:** there and back is one lap of the loop, so a mirrored wave keeps its pitch.

## Consequences

- One sign for "comes round after": a clock's `%`, and a lookup's `%`.
- What `cycle=` said on the table now goes where it acts. A tap's bars and a turning table's restart go on its clock. A
  bound goes on its reader.
- **Lost: a lap count of turns that no step count matches.** `cycle=2` on a key turned a fifth a step wrapped its turns
  at 24, between steps. A restart counts steps, so it can say "after twelve fifths" but not "at two octaves of turn". No
  piece, fragment or frontend writes one: the corpus's turning tables step a whole tone, which `%n` says exactly. If one
  is wanted, it is a bound on the turn, not on the clock.
- Every example plays as before: the event snapshot is byte-identical. The 34 lines of the corpus that wrote `cycle=`
  are migrated, all `%n` on a clock.
- Jambot writes `cycle=` (`progressions.ts`, `rhythms.ts`) and breaks at its next pin. The changes entry gives the
  rewrite.
