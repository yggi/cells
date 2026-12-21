/**
 * `@yggi/cells/edit`: change a text, and the files and operators around it. Edit a line's attributes (`setAttr`,
 * `setTiming`, `setReading`, `setBraid`, `setShift`, `setOff`, `setFree`), add, rename and delete a cell, read what a text holds
 * (`attrsOf`, `usersOf`, `declLine`), patch a cable (`patch`, `unpatch`), record a take into a cell (`recordTarget`),
 * hold a `free()` still (`withHeld`), name each `free()` by an address a controller binds (`controlsOf`), read an instrument's interface and keep a piece's knobs (`instrumentOf`, `knobsOf`, `withKnobs`), keep a control's moves as a line (`withTake`), write a live input's take kept in its place (`withInputKept`), vary a fragment (`variations`, `varied`, `anchorsOf`), write a piece shorter
 * (`shorten`), canonical (`normalise`), in the core grammar (`toCore`) and as its bytecode (`encodeCore`, decision 139) or as the current version (`migrate`), and read
 * and write a piece's file (`readPiece`, `writePiece`, `readLiterate`). Nothing here is new: each name is what a frontend
 * reached by a module path (`docs/api.md` lists them), now from one place. A `Recording` here is
 * `engine/capture`'s `Take`, renamed: the root's `Take` is a score's take, a different type.
 */
export {
  addCell,
  attrValue,
  attrsOf,
  declLine,
  declWords,
  deleteCell,
  nameProblem,
  offProblem,
  renameCell,
  setAttr,
  setBraid,
  setFree,
  setOff,
  setReading,
  setShift,
  setTiming,
  spansLines,
  splitComment,
  splitToken,
  splitWords,
  usersOf,
} from './engine/edit';
export { freeIndex, freeList, withHeld } from './engine/held';
export { heldLine, heldLevelLine, withHeldNotes, MAX_HELD } from './engine/heldnotes';
export { controlAt, controlPosition, controlsOf, controlValue, type Control, type ControlScale } from './engine/addresses';
export { instrumentOf, knobLive, knobsOf, withFromArgs, withKnobs, type Instrument, type Knob, type PieceKnob, type InstrumentReference } from './engine/instrument';
export { TAKE_GRID, TAKE_GRID_RATE, withTake, type TakeMove, type TakeOptions, type Takes, type TakeWritten } from './engine/take';
export { soundsIdentical } from './engine/sameness';
export { withInputKept } from './engine/inputs';
export { recordTarget, tableReader, type RecordTarget, Take as Recording, type Written } from './engine/capture';
export { jacksOf, MOVING, patch, PatchError, unpatch, type Jack } from './engine/patch';
export {
  anchorsOf,
  drawn,
  FORM_OPERATORS,
  fixedStepsOf,
  HARMONY_OPERATORS,
  PITCHED_OPERATORS,
  readVariations,
  RHYTHM_OPERATORS,
  varied,
  variations,
  type Anchor,
  type Operator,
  type Variation,
  type VaryOptions,
} from './engine/vary';
export { linesOf, tapWhole } from './engine/vary/lines';
export { shorten, shortenAll, type ShortenOptions, type Suggestion } from './engine/shorten';
export { normalise } from './engine/normalise';
export { migrate } from './engine/migrate';
export { toCore, type Core, type CoreOptions, type Interface } from './engine/core';
export {
  encode as encodeCore,
  decode as decodeCore,
  header as coreHeader,
  profileNeeds,
  BYTECODE_VERSION,
  type BytecodeHeader,
  type InstrumentEntry,
  type ControlEntry,
  type ControlKind,
  type ParameterEntry,
  type ParameterKind,
} from './engine/core/bytecode';
export {
  isPieceFile,
  lockChanges,
  lockfileOf,
  readPiece,
  textLockfile,
  withLockfile,
  writePiece,
  type LockChange,
  type PieceFile,
  type PieceFileProblems,
  type PieceFrontmatter,
} from './engine/piecefile';
export { fileLine, readLiterate, rewrite, type CodeLine, type Layout, type Literate, type LiterateProblems } from './engine/literate';
export { outlineOf, type Outline, type OutlineNode, type OutlineOptions, type OutlinePart } from './engine/outline';
