# The language's laws

A law is a property of the language, stated in one sentence and checked by a test ([decision 083](https://github.com/yggi/cells/blob/main/docs/decisions/083-the-language-has-laws.md), #632).
A law the owner rules into the definition of the language is an **invariant**, one of #26's I-numbers: a frontend may rely on it, and a change that would break it is the owner's to rule (AGENTS.md, "stop, push back").
A law not ruled yet is measured, not promised.
An invariant holds without exception. A counterexample found is a bug against it: it is filed, and its test lists it by name with its issue until it is fixed, so the list only shrinks.

Each law below names its test, tagged in the test's file as `// law L<n>`, and what the test covers: every example, every seed fragment, or texts written for it.
`src/laws.test.ts` checks that the table and the tags agree.

## Laws

| Law | Statement | Checked by | Over | Suite | Field | Status |
|---|---|---|---|---|---|---|
| L1 | **Alpha substitution:** rename every name a text defines, and it plays, says and is read as it did. | `src/engine/alpha.test.ts` | every example, written in and as written | quick | PLT: α-equivalence, nominal sets | invariant I10 |
| L2 | **Every rewrite plays the same:** the core, Shorten, Normalise and Migrate each rewrite a text into one that plays what it played (S1). | `src/engine/core/core.slow.test.ts`, `src/engine/shorten/shorten.test.ts` | every example | slow, quick | PLT: semantics-preserving transformation | law |
| L3 | **The core is a fixed point:** cored twice is cored once, and plays the same, for a piece and for a fragment up to its signature. | `src/engine/core/core.slow.test.ts`, `src/repository/corefragment.slow.test.ts` | every example, every seed template | slow | order theory: a closure operator; CT: an idempotent monad | invariant I11 |
| L4 | **Every tool is idempotent:** Normalise, Migrate and Shorten, run on their own output, find nothing more. | `src/engine/normalise/normalise.test.ts`, `src/engine/migrate/migrate.test.ts`, `src/engine/shorten/shorten.test.ts` | every example (and, for Normalise and Migrate, every seed fragment) | quick | idempotent operators | law |
| L5 | **One canonical spelling:** a text and its normal form have one core. | `src/engine/core/core.slow.test.ts` | every example | slow | PLT: normal forms | law (I2's measure) |
| L6 | **Time is local:** windows played separately are the notes played at once. | `src/engine/smallest.test.ts` | texts written for it | quick | topology: a sheaf's gluing | law |
| L7 | **Chance is reproducible:** the same seed plays the same, and each lap is new; a cell throws the same dice whatever it is labelled, tagged, shown, given as role or part, and one that writes a seed under any edit to what it carries (decision 098, #945). | `src/engine/realize.test.ts` | texts written for it | quick | determinism | law |
| L8 | **The stems sum to the mix:** the voices rendered apart add up to the mix exactly. | `src/engine/render.test.ts` | Electro swing | quick | linearity | law |
| L9 | **A copy is its template written in:** a `from` line plays what its copy written out plays. | `src/engine/from.test.ts` | texts written for it | quick | PLT: substitution | law |
| L10 | **The graph and the code agree:** what the graph sets is what the code says. | `src/engine/edit.test.ts` | Royal | quick | lenses: a round trip | law |
| L11 | **`+` and `*` commute:** a mix's products and a pitch sum written the other way round play the same. | `src/engine/commute.test.ts` | every example (the 73 it rewrites) | quick | an algebra's laws | invariant I4 |
| L12 | **Renaming commutes with the tools:** writing in, Normalise, Shorten and the core of a renamed text play as the renamed result does. | `src/engine/symmetry.slow.test.ts` | every example (the core: every third) | slow | nominal sets; CT: naturality | invariant I12 |
| L13 | **Transposition:** a text whose voices are moved by an interval plays its notes moved by it, at the same times and lengths, and Normalise, Shorten and the core commute with the move. | `src/engine/symmetry.slow.test.ts` | every example, moved a whole tone (the core: every third; writing in: 83, 15 out of reach) | slow | music theory: the T/I group | invariant I13 |
| L14 | **Time scaling:** a text whose clocks run r times faster, where no line holds a time in seconds but a sound's own length, plays every onset at its time over r, every pitch kept, every length over r or held by its sound, and Normalise, Shorten and the core commute with it. | `src/engine/symmetry.slow.test.ts` | every example, r = 5/4, but 6 that hold a time in seconds (the core: every third; writing in: all 92, since #988) | slow | metric geometry: a dilation | invariant I14 |
| L15 | **Normalise is confluent:** its rewrites, taken in any order, reach one text. | `src/engine/confluence.slow.test.ts` | every example written in, in its own order and 4 seeded others (all 74 it rewrites, since #729) | slow | PLT: Church–Rosser; critical pairs | law |
| L16 | **The measure never grows:** no step of Normalise or Shorten raises the structure measure as written (decision 049), but naming the interface, which writes the named cell. | `src/engine/confluence.slow.test.ts` | every example written in | slow | a Lyapunov function | law |
| L17 | **Naming a sub-product plays as its parentheses do:** a product's factors with no sound, named in a cell of their own, play what they play written in place (decision 087), but where decision 079 reads the cell as a weighted value (one line of plain numbers times numbers). | `src/engine/naming.test.ts` | every example (126 groups in 60 of them; 57 left to 079) | quick | PLT: let-substitution | law |
| L18 | **Naming a number plays as the number:** a plain number in a mix, given a cell of its own and named, plays what it played (decision 088). | `src/engine/numbercell.test.ts` | every example (the numbers of its own mixes) | quick | PLT: let-substitution | law |
| L19 | **The order of lines is irrelevant:** a piece's lines in any other order play what they played (decision 091). | `src/engine/lineorder.test.ts` | every example, in three seeded orders | quick | an unordered set of definitions; CT: a commutative monoid | law |
| L20 | **Every cell has one kind:** the first of the ordered rules that holds, the last holding for any cell; each rule's example is a cell of its kind (#782). | `src/engine/kinds.test.ts` | every example, every cell; each rule's example | quick | type theory: a tagged sum; a decision list | law |
| L21 | **A cell's sort is its kind's:** what a cell is in a mix follows from what it is, but for a read head (its tape's), a fill (what its fragment's code writes), a card and a meter (#782). | `src/engine/kinds.test.ts` | every example, every cell; each rule's example | quick | type theory: a function between two classifications | law |
| L22 | **The residual is S2's remainder:** two texts play the same notes (S2) exactly where the residual of one against the other is empty; it has no matcher of its own (#967). | `src/engine/sameness.test.ts` | every example against itself and against the next in the library | quick | multisets: the symmetric difference | law |
| L23 | **Coring commutes with composition:** a piece whose fragments are cored first, written in and cored, is the piece written in and cored, cell for cell (decision 106's identity: names and the order of lines free). | `src/repository/corefragment.slow.test.ts` | every example that takes a fragment with a signature (every third; all 71 held, run in full once) | slow | renormalization: a coarse-graining's semigroup law | law |
| L24 | **Inversion:** a text whose pitch terms are negated plays every frequency mirrored about its voice's own (f as v²/f), at the same times and lengths, where the action reaches its pitches. | `src/engine/inversion.slow.test.ts` | every example, but 18 out of reach | slow | music theory: the T/I group | law |
| L25 | **The S1 residual is S1's remainder:** two texts sound identical (S1) exactly where `soundResidual` of one against the other is empty; it reads and matches as S1 does (#985). | `src/engine/sameness.test.ts` | every example against itself and against the next in the library (first 20 s) | quick | multisets: the symmetric difference | law |
| L26 | **The S3 residual is S3's remainder:** two texts write the same steps in named cells (S3) exactly where `stepsResidual` of one against the other is empty, the steps matched in order as S3 reads them (#985). | `src/engine/sameness.test.ts` | every example against itself, and against the next in the library on the cells both define | quick | sequences: what an in-order match leaves | law |
| L27 | **A performance is its take written:** a text played with a list of control sets sounds as the text with each control's take written, its `free()` a range moved by a held line of the sets' shares, or, where the place reads a cell and no range (a gain in a mix), a held line of their values (decision 122); a set read as notes start is held from the first note it moves (decision 127). | `src/engine/controls.test.ts`, `src/engine/moves.test.ts`, `src/engine/player.test.ts`, `src/engine/take.test.ts`, `src/engine/take.slow.test.ts` | texts written for it (the continuous horizon: a filter, at each note and inside a note that rings); every example with a played `free()` at a note's start, each set the text with its value written, three values each (decision 127, #1081); every example with a played tempo or swing `free()`, three sets over 30 s on the live player, against its take written (decision 130, #1102, #1118, #1119; those whose take isn't written named in `problems`, #1120); every other played note-start `free()` of every example (a gain in a mix, a style's axis, a gate's accents, a line's own rate, a body's tuning), alone, three sets over 30 s, against its take written, a bend's depth named (its set is a load; #1145) | quick, slow | performance as data: a value, not a history | law (the owner, 2026-12-08) |
| L28 | **A profile is a join:** each word or mark has one profile, so two texts written together need the higher of their profiles (decision 143, #1239). | `src/engine/core/bytecode.test.ts`, `src/engine/core/core.slow.test.ts` | texts written for it; every example's core beside the next one's | quick, slow | order theory: a join-semilattice homomorphism | law |
| L29 | **The header is the interface:** a core's bytecode header carries every control `controlsOf` gives it, one for one (address, default, range, unit, played), and its signature's parameters, each kind read from its default's line, never its name (decision 143, #1236, #1237). | `src/engine/core/bytecode.test.ts`, `src/engine/core/core.slow.test.ts`, `src/repository/corefragment.slow.test.ts` | every example's core, every seed instrument standing alone, the four processors of `processors.md` | quick, slow | lenses: a round trip, as L10 | law |
| L30 | **A processor commutes with transposition:** played over keys moved by k semitones, a processor of events plays its notes moved by k, at the same times and levels (decision 143, #1238; invariant I13 carried to the processors). Exceptions, by name: Chords and the Scale lock (#1246), whose key is written in their text, so a key moved is another degree of it, or none. | `src/engine/processors.slow.test.ts` | the processors of `processors.md` over the native vectors' timeline of keys (8 s, 9 keys), moved by 5 and by −7 | slow | equivariance: the T group acting on keys and on notes alike | law |

L6 to L10 are checked over texts written for them, not every example; #632 widens each.

### Normalise's order and the measure (L15, L16)

Each example with its `from` lines written in is a text Normalise and Shorten have work on (`src/engine/confluence.slow.test.ts`, #632 rung 4).

- **Confluence (L15)** holds over every example since #729. Twelve examples reached two texts or more, by three critical pairs: a library cell named inline inside a line that is a library fragment's own (the line is now the fragment's to take whole), an argument Migrate wrote for a cell the library then gave (left out where the line plays the same), and a template taking the root meter's line before a second clock was folded and the tempo named (the template waits). Over the examples, with seeded orders: evidence, not a proof over every text.
- **The measure (L16)** never grows under a step of Normalise or Shorten, but where Normalise names the interface's tempo, writing its cell (`breve`, +2). The core is held to neither: it writes the sugar out (decision 069), and grows 70 of the 89 examples. Over the normal form, the measure decision 049 rules, Normalise is free by definition, and is one text only as L15 holds.

### The symmetries (L1, L12–L14)

Three actions act on a text, and each has its image on the events (`src/engine/symmetry.slow.test.ts`, #632 rung 3):

- **Renaming:** every name a text defines, to a fresh one; the events are the same (L1).
- **Transposition:** every voice the text writes, its frequency times the interval (an unnamed voice's in its line too); every frequency times the interval.
- **Time scaling:** every clock the text writes below audio rate (a tempo, a `loop=`, an LFO), its rate times r; every onset over r.

Five transformations are checked against each: compile (the events), writing in the `from` lines, Normalise, Shorten and the core. All fifteen hold over every example (the core's row, measured once over all 89, runs over every third: coring is its cost), with two kinds of exception, each listed by name in the test:

- **A time in seconds:** six examples hold one that no rate scales, so they are outside L14's statement, not counterexamples to it: four physical models (`musicbox`, `automaton`, `echotape`, `tape`: a motor, a mass, friction) and the law over the wall clock (`daytime`, `fiveto12`). A length the sound holds in seconds (a drum's hit, a bell's ring, a drone) is kept, not scaled.
- **Out of reach:** an action reaches the lines a text writes and what its `from` lines take: a use's heads, by the attributes it sets before `from`, and its parameters, by named arguments (decision 065 §4, §6; #988). A `from` line whose fragment writes a voice or a clock it doesn't take (a collection's, like the kit's, or a default's own default, like the band's instruments) is moved only once written in: 15 examples for transposition, none for time scaling since the vibrato and the instruments of one voice took theirs (#988). The tools' rows act on the text written in, and L13 and L14 state those rows, not writing in.
The core's test (L2, L3, L5) covers every `from` line written in too, so it checks L9 over every example as part of the core.

### Inversion (L24)

Inversion is transposition's other half of the T/I group (`src/engine/inversion.slow.test.ts`, #632). The action negates every pitch term a mix reads: `&tune * &lead` becomes `(0 - &tune) * &lead`, and `(&tune + &walk - 12)` becomes `(0 - &tune - &walk + 12)`. On the events, every frequency f becomes v²/f, mirrored about its voice's own frequency v, at the same times and lengths. A degree is negated after its scale reads it, so the inversion is chromatic. It holds over every example with its `from` lines written in, but 18 the action doesn't reach, each listed by name:

- **A voice's own `pitch=`** (10): a vibrato or a drum's sweep is the sound's, kept as L14 keeps a length the sound holds.
- **A tape's varispeed** (2): a motor's speed bends what the tape plays, and no pitch the text writes moves it.
- **A gate's `play=` line** (2) and **a pitch line in a mix with no voice** (4): the action reaches only what a mix reads, and negated in a voiceless mix, a line is no longer a line.

Whether the tools commute with inversion, as L13 states for transposition, is not checked yet.

### Coring and composition (L23)

A piece's fragments cored first (`coreFragment`, up to their signatures, #590), written in and cored, give the piece written in and cored, cell for cell. This holds over every example that takes a fragment with a signature. Cell for cell means decision 106's identity, the one a fragment's hash reads: names and the order of lines are free. Up to renaming alone, 9 of the 71 differ only in the order of their lines, which L19 says is no difference. It is the semigroup law of a coarse-graining: coring a part, then the whole, is coring the whole. #632's renormalization thread starts here.

## Conjectures

A conjecture is a statement with no test yet. It leaves this list with a test that passes, as a law, or with a counterexample, as a finding.
The renormalization thread is measured by L23 (coring commutes with composition) and C7 (the conversion is a projection, its fixed points the texts it writes).

| Conjecture | Statement | Field | Where |
|---|---|---|---|
| C7 | **The conversion is a projection:** R(P) = Shorten(Fold(realize(P))), the piece saved as MIDI, opened and folded, run on its own output writes the same cells (decision 106's identity): R(R(P)) ≡ R(P). Its fixed points, R(P) ≡ P, are the texts R writes (#46's quine-form); R(P) ≡ P for every P is false, since texts that play alike (L2, L11) aren't alike as cells. Checked by `src/engine/fold/projection.slow.test.ts` over every example the fold ratchet folds: 86 of 94 hold. The 8 others keep their notes but are one pass short of their fixed point, listed with #980. Since #980's first rung, the conversion keeps the notes of every text it writes: a unison on one key read back as two notes, a tempo map's commonest step found whatever its last digits, the grid fitting notes' ends as well as their starts, no glide read into lines that share a channel. | renormalization: a projection onto fixed points; PLT: a decompiler's round trip | #632, #980 |
