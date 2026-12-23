# 148 · A processor on a voice's own line: `&lead loop=C4 from synth through chords through arpeggiator`

**Date:** 2026-12-23 · **Status:** proposed, built · Issue: #1286

*Read with [143](143-processors-as-templates-of-lanes.md) (processors as templates of lanes), [065](065-fragments-take-arguments.md) (a `from` line) and [119](119-the-import-writes-a-harmony.md) (a score's harmony).*

*Amended by [149](149-a-mix-is-a-place.md): `through` takes a processor of sound too.*

## Context

A processor of events ([processors.md](../language/processors.md)) plays over `&in`, a harmony, or `&inNotes`, notes.
Over the keys or a score a frontend binds them; over one voice of a piece somebody had to write them: the voice's part as a stack at each change with its levels, the copy of the processor, and the mix with the voice taken out of its old place and the copy put in.
A frontend that lets a player drop an Arpeggiator on one part of a playing piece (yggi/cell-universe#441) would have to do that work outside the language, and undo it to take the processor off again.

## Decision

1. **`through` and a library's id end a voice's line**, with arguments in parentheses as a `from` line takes them, once for each processor, in order: `&lead loop=C4 from synth(cutoff=.4) through chords(key=scale(dorian, D)) through arpeggiator`. A voice of its own line takes it too: `&lead s=saw loop=C4 through arpeggiator`.
2. **What it hears is what the piece plays on that voice**, whatever plays it: every line, gate, sum and section, its swing in it, read over the piece's lap in steps of the main meter's pulse. A processor over `&in` is given the harmony, a stack at each change and its loudest level (decision 119); one over `&inNotes` is given each note with its own start, length and level. The next processor hears what the one before it plays.
3. **What it plays is heard where the voice was:** at its level, on its cards, through its instruments, its envelope, its filters and its sweeps as they were. No other voice moves, by a note or a level.
4. **Its controls are the piece's**, `<voice>_<processor>_<cell>/…` (`lead_arpeggiator_arp/param:legato`), and a moved one is kept on the voice's line, in the processor's parentheses.
5. **An argument may set one attribute of a cell of the copy, `cell.attribute=value`** (`arpeggiator(arp.legato=.3)`), on a `from` line as on a `through`: a slider that stands on an attribute is kept there, the rest of its line the library's.
6. **It is said, at the clause,** where there is no one answer: a voice nothing plays, a kit's drum, a mix with notes of its own, a voice that plays one line in one place and another in another, a piece with no meter, a page that is no processor.
7. **A processor's own voice is replaced by the piece's**, and with it what the page writes on that voice (the Sequencer's `cc74=`): the voice's sound is its own line's.

## Why

- **On the voice's line,** so that putting a processor on, reordering two and taking one off are each one line's change, and the text stays the source.
- **`through`,** a word after `from`: `from` is where the sound comes from, `through` what its notes go through on the way. It reads in the order it is heard.
- **The piece read, not rewritten.** What a voice plays may come from sums, gates, forms and sections; reading the notes covers them all with one rule, and nothing of the piece's own lines is touched.

**Why not** a mix's operator (`[&tune * &lead | arpeggiator]`): a voice may be played in several places, and each would have to be edited.
**Why not** the attribute `through=`: its arguments are a `from` line's, commas and all, and the order of several is the point.
**Why not** the text's own lines, written out by an edit: a second text to keep in step with the voice's part.

## Consequences

- A text with no `through` compiles as it did: no event moves.
- `through` is a word of the line only after its cells: a cell may be named `&through`.
- The core keeps the clause and says it is left (`Core.left`, `processors`): a reader with no library reads the voice without it.
- A part drawn by chance, or one that never comes round, is read over at least 16 bars and then comes round; one longer than 30 minutes is cut there, and said.
- A frontend lists the processors with `throughLines(text)`, or a voice's own as `Reference.through`; the ids are in the lockfile with the others.
- 065 · `from`: an argument may be `cell.attribute=value`.
