# 157 · A piece carries its own words

**Date:** 2027-01-01 · **Status:** accepted for building (the owner, 2027-01-01, chose "bytecode that carries its own words" among four changes), built · Issue: yggi/microcell#61

*Amends [139](139-the-core-as-bytecode.md)'s points 3, 6 and 7: a word is spelled in the piece, not numbered in a list a reader must share.*

## Context

Version 2 numbered each word by its place in one dictionary, the parser's tables, and put the dictionary's hash in the header.
A reader with another hash refused the piece.
So a word added to the language made every device refuse every piece cored after it, whether or not the piece used the word.
The list moved in v0.39.0, v0.40.0 and v0.42.0, and the ten sound parameters of #1340 move it again.
The median example uses two words that have no opcode of their own.

## Decision

1. **Each piece spells the words it uses,** once each, in the words' pool, where version 2 already put the words no table lists. An attribute is a word and its `=`, whatever the word.
2. **No dictionary in the format:** its hash leaves the header (`BytecodeHeader.dictionary`), and `WORD` and `KEY` point into the piece's pool. The opcode for a word of the piece goes, since every word is one.
3. **A reader refuses a word, not every later piece:** it names the word it doesn't play, where the piece uses it.
4. **The short words stay opcodes,** 43 of them, counted anew over the native vectors' cores by the bytes each saves. Their list belongs to the version: another list is another version.
5. **This is version 3.** A reader of version 2 refuses it by its version, once; a new word of the language no longer asks for new firmware.

## Consequences

- The median example grows from 387 to 408 bytes, 61% of its core text where it was 60%. The bound of #1174 moves from 60% to 65%.
- The hash never said whether a reader played a piece as cells does: what forms mean changed in v0.43.0, v0.44.0 and v0.45.0 under one hash. The header's cells version says which cells cored a piece.
- A frontend that read the header's `dictionary` to tell whether a device takes a piece reads the version instead, and the device's own refusal.

## Rejected

- **A dictionary that only grows,** its words never reordered: an old reader could take a piece with no newer word, but the order would be a history kept forever, where the parser's tables are ordered for reading.
- **Only the new words spelled out:** the writer would have to know which cells each reader was built from.
