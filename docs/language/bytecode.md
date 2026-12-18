# The core as bytecode

A core text (decision 068, written by `toCore`, decision 069) spelled for a native reader: `encode(core)`, and `decode(bytes)` gives the text back byte for byte (decision 138). Version 1. The code: `src/engine/core/bytecode.ts`, exported as `encodeCore`, `decodeCore` and `coreHeader`.

## Layout

All numbers in the layout are unsigned LEB128 varints unless said otherwise; a *text* is a varint byte length and its UTF-8.

| Part | What |
| --- | --- |
| magic | `CELB` (4 bytes) |
| version | one byte, `BYTECODE_VERSION` (1) |
| dictionary | a varint, the FNV-1a hash of the dictionary's words, each ended by a zero byte |
| profile | one byte, 0 to 4: the least a reader must play (below) |
| cells | a text, the cells version that cored it (empty when not given) |
| pools | four, each a varint count and its texts: the names (without `&`), the words no table lists, the numbers spelled otherwise, the texts (without quotes) |
| instruments | a varint count; each a name (pool index), a flags byte (1 a range, 2 a oneshot), the range's low and high MIDI notes (zigzag varints), the oneshot (a number) |
| frees | a varint count; each a name (pool index), its default, low and high (numbers), its unit (a text) |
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
| 33 | a word of the dictionary | varint index |
| 34 | an attribute, a word of the dictionary and its `=` | varint index |
| 35 | a word of the piece | varint index into the words |
| 36 | a whole number, spelled with no leading zero | varint |
| 37 | a number as spelled | varint index into the numbers |
| 38 | a text in quotes | varint index into the texts |
| 39 | a double, as JavaScript spells it | 8 bytes, little-endian |
| 40–44 | a decimal of 1 to 5 fractional digits, `.45`, `1.4` (no leading `0.`) | varint of its digits |
| 45–60 | the whole numbers 0 to 15 | |
| 61–84 | the first 24 names | |
| 85–126 | the short words (`SHORT_WORDS`: `step=`, `map=`, `adsr`, `s=`, `env=`, `loop=`, `from`, `over=`, `pulse`, …) | |
| 127 | none in version 1: a reader refuses it | |

A reader refuses an opcode it lacks, naming its number and its byte, and refuses another version or another dictionary.

## The dictionary

The keys of the parser's tables in their order: the attributes (`CORE`, then `PARAMS`), the generators, the map kinds, the sources, the bodies, the rate units; then the flags and modes a core writes (`LINE_WORDS`); each once. 317 words in version 1, hash `5d7afcdd`. A form added to any table changes the hash, and `bytecode.test.ts` fails until the snapshot is updated.

## Profiles

The least a reader must play, by the first word or mark that needs it (yggi/microcell#61):

| Profile | Needs |
| --- | --- |
| 0 | patterns: numbers, rests, holds, names, lists |
| 1 | time: `step=`, `over=`, `meter`, `scale`, `even`, `euclid`, `pulse`, `@`, `/`, `!` |
| 2 | chance and moves: `free`, `seed=`, the noises, `?`, `\|`, `^`, `^$`, `<<`, `>>`, `<…>` |
| 3 | ramps and envelopes: `ramp`, `adsr`, `bend=`, `swing=` |
| 4 | bodies and sources: physical bodies, tape, `sound`, `input` |

## Sizes

Over the 106 examples (2026-12-18): 58% of the core text in the median (391 bytes), 66% at the 90th percentile, 3,306 bytes the largest. Over the 278 seed fragments: 70% in the median (96 bytes). `core.slow.test.ts` keeps the median at most 60%.
