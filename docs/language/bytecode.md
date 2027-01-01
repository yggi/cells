# The core as bytecode

A core text (decision 068, written by `toCore`, decision 069) spelled for a native reader: `encode(core)`, and `decode(bytes)` gives the text back byte for byte (decision 139). Version 3: a piece carries its own words (decision 157). Its header is the piece's interface, its signature's parameters and every control (decision 143). The code: `src/engine/core/bytecode.ts`, exported as `encodeCore`, `decodeCore` and `coreHeader`.

## Layout

All numbers in the layout are unsigned LEB128 varints unless said otherwise; a *text* is a varint byte length and its UTF-8.

| Part | What |
| --- | --- |
| magic | `CELB` (4 bytes) |
| version | one byte, `BYTECODE_VERSION` (3) |
| profile | one byte, 0 to 4: the least a reader must play (below) |
| cells | a text, the cells version that cored it (empty when not given) |
| pools | four, each a varint count and its texts: the names (without `&`), the words and attributes with no opcode of their own (an attribute without its `=`), the numbers spelled otherwise, the texts (without quotes) |
| instruments | a varint count; each a name (pool index), a flags byte (1 a range, 2 a oneshot), the range's low and high MIDI notes (zigzag varints), the oneshot (a number) |
| parameters | a varint count; each a name (pool index) and a kind byte: what the parameter's default line is, 0 a meter, 1 a level (`map=amp`), 2 a mix of notes, 3 a harmony (a line of notes or chords), 4 a value (one number). A processor's stand-ins (`&in`, `&bar`, …) and an instrument's knobs, read from their lines, never their names (decision 143, #1237) |
| controls | a varint count; each the control as `controlsOf` gives it (#1236): its address (a text, `arp/param:legato`, `steps/braid`), a kind byte (0 a number, 1 a choice, 2 a note by name, 3 a braid left free, 4 a text), a flags byte (1 played with no compile, 2 whole, 4 turned as a log), its default, low and high (numbers; a braid's high is its length in steps), its unit (a text); then a choice's or a note's names (a varint count and its texts), a braid's steps as written (a text), or a text's value (a text). A text that doesn't compile alone has none |
| body | tokens to the end |

A *number* in the tables is a byte of fractional digits `k` and a zigzag varint `m`, the value `m / 10^k`; `k = 255` is followed by a little-endian double instead.

## The body

A token's first byte is its opcode in the low seven bits; the high bit says one space follows the token.

| Opcode | Form | Operand |
| --- | --- | --- |
| 0 | spaces (a run other than one space after a token) | varint count |
| 1 | a line end | |
| 2–30 | the marks, in order: `^$` `..` `<<` `>>` `[` `]` `(` `)` `,` `*` `+` `-` `/` `@` `!` `^` `$` `?` `\|` `<` `>` `:` `%` `~` `_` `=` `.` `±` `#` | |
| 31 | a character no form names | varint code point |
| 32 | a name, `&x` | varint index into the names |
| 33 | a word | varint index into the words |
| 34 | an attribute, a word and its `=` | varint index into the words |
| 35 | a whole number, spelled with no leading zero | varint |
| 36 | a number as spelled | varint index into the numbers |
| 37 | a text in quotes | varint index into the texts |
| 38 | a double, as JavaScript spells it | 8 bytes, little-endian |
| 39–43 | a decimal of 1 to 5 fractional digits, `.45`, `1.4` (no leading `0.`) | varint of its digits |
| 44–59 | the whole numbers 0 to 15 | |
| 60–83 | the first 24 names | |
| 84–126 | the short words (`SHORT_WORDS`: `map=`, `step=`, `loop=`, `adsr`, `env=`, `pulse`, `s=`, `sample`, `over=`, …) | |
| 127 | none in version 3: a reader refuses it | |

A reader refuses an opcode it lacks, naming its number and its byte, and refuses another version.
It refuses a word it doesn't play by that word, where the piece uses it, so a piece cored by a later cells plays on an older reader as long as it uses no new word.

## The words

A word is spelled in the piece that uses it, once, in the words' pool, but for the 43 short words, which are opcodes: those that save the most bytes over the native vectors' cores.
Another list of short words is another version, and `bytecode.test.ts` fails until that is thought about.
A word added to the language changes nothing here.
`DICTIONARY` is the words a core may write (the parser's tables' keys, then the flags and modes, `LINE_WORDS`), for a reader that numbers the words it knows; no bytecode refers to it.

## Profiles

The least a reader must play, by the first word or mark that needs it: each word has one profile, read with no context, so a piece's profile is the highest of its words' (law L28, decision 143; `hold` is how a stepped line reads its values, profile 1's, #1239): yggi/microcell#61's steps (#62 to #66). A signature (`from (&a, &b)`, `from style=…`) is the interface and its place in style space, and needs nothing. `profileNeeds(core)` gives the profile and the word or mark that set it.

| Profile | Needs |
| --- | --- |
| 0 | instruments played by hand: voices (`s=` a wave or a noise), envelopes (`map=adsr`), levels, pan, filters, the effects, FM; numbers, rests, holds, names, lists |
| 1 | stepped braids: `step=`, `over=`, `meter`, `scale`, `even`, `euclid`, `pulse`, `beat`, `laps`, `hold`, `@`, `/`, `!`, `<…>` |
| 2 | shifts, picks and sources: `free`, `chance=`, `cycle`, `stride=`, `shift=`, a noise read as a braid, `?`, `\|`, `^`, `^$`, `<<`, `>>`; the figures over the chord in force (`up` `down` `updown` `played` `pick` `figure`), `gaps` and `on=` (#1219, #1221, [processors.md](processors.md)) |
| 3 | ramps and soft time: `ramp` and its modes, `map=lin`, `bend=`, `swing=`, `wow=`, `varispeed=` |
| 4 | physics and recordings: bodies, tapes, `sound`, `input` |

Over the vectors (2026-12-18): of the 52 seed instruments, 39 need profile 0, 5 profile 1, 7 profile 3, 1 profile 4; of the 106 examples, 1, 9, 32, 54 and 10.

## Sizes

Over the 107 examples with a native vector (2027-01-01): 61% of the core text in the median (408 bytes), 72% at the 90th percentile, 3,334 bytes the largest. Over the 52 seed instruments: 61% in the median (131 bytes). `core.slow.test.ts` keeps the examples' median at most 65%.
