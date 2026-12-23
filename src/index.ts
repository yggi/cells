/**
 * The cells language. Text in, events out: `compileSource` reads a piece, `plan` and `windowAt` realize it a window at a
 * time, and `createHost` answers the same as messages (in a worker, in this thread, or in node); `keepBeat` says where a recompiled piece goes on, its beat kept, and `keepBar` whether it waits for the bar line. `styleAt` reads the style a piece plays at a time. `shorten` writes a piece
 * shorter, `normalise` in the canonical spelling, `toCore` in the core grammar for a machine reader (decision 069), `migrate` a text of an earlier version as it is written now, `variations` and `varied` vary a fragment (its anchors: `anchorsOf`), `fold` and `cellsFromMidi` write cells from notes, `hints` says what repeats in them (#158), `pieceMidi` and
 * `readMidi` carry MIDI files, `pieceAudio`, `createRenderer` and `writeWav` render audio (decision 062); `createPlayer` plays a piece live, swapped and its controls moved while it plays (#1079); a host that plans its windows itself takes over the keys held as it does with `takeover` (#1273). `createRepository` holds fragments and finds them by their place in style space and by how
 * often they were used together; `LIBRARY` is every seed fragment, read
 * from the seed library's files (`fragments/`), and `catalogue` lists them as a frontend shows them (#638);
 * `readFragment` and `writeFragment` read and write a fragment as a file, Markdown with YAML frontmatter; `readPiece` and
 * `writePiece` a piece (an example, a person's) as the same kind of file, its title, tags and tier in the frontmatter,
 * and `movedCard` takes them out of a text written the old way; a file's code is the join of its cells blocks, the rest prose
 * (`readLiterate`, `fileLine`, `rewrite`).
 * `holesOf` reads what a fragment uses, defines and its clock needs and a template's signature; `useOn` takes a template
 * onto a workbench by a `from` line, and `fitsAs` says whether it fits there.
 * Every module is also reachable on its own: `@yggi/cells/engine/<module>`, `@yggi/cells/theory/<module>`,
 * `@yggi/cells/repository/<module>`.
 */
export { compileSource } from './engine/compile';
export { parse, pieceMeta, type PieceMeta } from './engine/parser';
export {
  chainMuted,
  chanceOf,
  droneEnd,
  endOf,
  eventsBetween,
  kitPickAt,
  liveGains,
  outputPlays,
  outputSounds,
  picksNow,
  plan,
  returnGains,
  struckAnew,
  swingOfBar,
  voiceFor,
  type Plan,
  type Played,
} from './engine/realize';
export { isPhysical, retime, tapeSpeeds, windowAt, type Window } from './engine/schedule';
export { lastingAt, takeover, type Takeover } from './engine/takeover';
export { createHost, emptyWindow, grabIn, planOf, type ToEngine, type FromEngine } from './engine/host';
export { BUFFER, clockSeconds, LapBuffer, type LapAsk } from './engine/buffer';
export { keepBar, keepBeat, type KeptBar } from './engine/keepbeat';
export { shorten, shortenAll, type ShortenOptions } from './engine/shorten';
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
  anchorsOf,
  FORM_OPERATORS,
  fixedStepsOf,
  HARMONY_OPERATORS,
  variationBy,
  varied,
  variations,
  type Anchor,
  type Operator,
  type Variation,
  type VaryOptions,
} from './engine/vary';
export { fold } from './engine/fold';
export { hints, MIN_NOTES, type Hint, type RepeatHint, type Span as HintSpan, type Transform } from './engine/fold/hints';
export { cellsFromMidi } from './engine/midiimport';
export { pieceMidi } from './engine/midiexport';
export { spanOf, LONGEST, TAIL, UNBOUNDED, type Span, type SpanOptions } from './engine/span';
export { readMidi, writeMidi, isMidi } from './engine/midifile';
export { pieceAudio, type AudioOptions, type PieceAudio } from './engine/audioexport';
export {
  CARD_SCALE,
  createRenderer,
  loudness,
  struckAt,
  DEFAULT_RATE,
  type Renderer,
  type RenderOptions,
  type RenderDiagnostic,
  type Rendered,
  type Tracks,
  type NoteOnset,
  type BodyHand,
} from './engine/render';
export { createPlayer, DEFAULT_WINDOW, REACH_BACK, type Player, type PlayerOptions, type LoadOptions, type Loaded, type PlayerStats, type Handed } from './engine/player';
export { stageNotes, type StageNote } from './engine/stages';
export { createTaps, MIX, TAP_HZ, voiceTap, type Taps, type TapsOptions, type TapAsk, type TapReading, type TapFrame } from './engine/taps';
export { writeWav, type WavFormat } from './engine/wavfile';
export { Inputs, LiveInput, INPUT_REACH } from './engine/inputs';
export {
  readWav,
  readSoundRef,
  soundOf,
  inputOf,
  inlineSounds,
  inlineSoundFence,
  fromBase64,
  toBase64,
  INLINE_LIMIT,
  type Sound,
  type SoundRef,
  type InlineSound,
} from './engine/sounds';
export { EXAMPLES, type Example, type ExampleKey } from './engine/examples';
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
export { jacksOf, patch, unpatch, PatchError, type Jack } from './engine/patch';
export { codeShifts, MAX_SPLICE_DEPTH, pickedUnits } from './engine/program';
export { resetPhysics } from './engine/physics';
export type { AudioTape, CompileOptions, CompileResult, Env, Locked, Origin, Output, Performer, Resolve, ResolvedCell, Shifts, Take, Unit } from './engine/program';
export { bodyOf, expand, fragmentHash, hashIs, signatureOf } from './engine/use';
export { fromLine, references, throughLines, throughText, type FromLine, type Reference, type ThroughForm, type ThroughLine } from './engine/references';
export { formOf, readsOf, type Read, type RefAtom } from './engine/reads';
export { outlineOf, type Outline, type OutlineNode, type OutlineOptions, type OutlinePart } from './engine/outline';
export { takeIn, type TakenIn } from './engine/takein';
export type { Atom, Braid, Diagnostic, FreeSpec, Pick, Token } from './engine/ast';
export {
  createRepository,
  EMPTY_LAYER,
  layerProblems,
  pointDistance,
  type Fragment,
  type Found,
  type LearnedLayer,
  type LearnedPoint,
  type Merged,
  type QueryOptions,
  type Repository,
  type StylePoint,
  type UsedPair,
  type WeightedPoint,
} from './repository/fragments';
export { canonicalText, fileFragment, sameText, usedTogether, useFragments, type Filed, type Filing, type Use } from './repository/learned';
export { ancestry, BY, familyOf, originOf, rootOf, variationMeta, VARIES } from './repository/lineage';
export { AXES, AXIS_NAMES, SLOTS, type Axis } from './engine/style';
export { styleAt } from './engine/styleat';
export {
  CONTRACT_WIDTHS,
  feelOf,
  played,
  readerOf,
  readingOf,
  type DrumRole,
  type FeelEvent,
  type FeelFrame,
  type FeelPart,
  type Reading,
  type SectionType,
  type Widths,
} from './engine/perform/feel';
export { perform, widthsOf, type Performance, type TextBar } from './engine/perform/perform';
export { meterOfFrame, swungPlace, writtenPlace } from './engine/meter';
export { nearestStyle, STYLES, within, type NearStyle, type Style } from './repository/styles';
export { bandAt, instrumentsAt, resolveBand, scoreStyle, PERFORMER_VOICES, type FoundInstrument, type VoicedPart } from './repository/band';
export { guideLines, guideOf, holdGuides, withGuides, GUIDE_CHANNEL, GUIDE_REGISTER, HOLD_SECONDS, type Guide } from './repository/guides';
export { LIBRARY, PARTS, resolveSeed, resolverOf, usesOf, type PartUse } from './repository/library';
export { catalogue, type CatalogueEntry } from './repository/catalogue';
export { RENAMED_IDS, wordOf } from './engine/renamed';
export { ALL_OPERATORS, createRecogniser, type PathStep, type Recognised, type RecogniseOptions, type Recogniser } from './repository/recognise';
export { decompose, writtenOut, type Decomposition, type DecomposeOptions, type LineNote } from './repository/decompose';
export { holesOf, type ClockNeed, type Holes } from './repository/holes';
export { coreFragment, type FragmentCore } from './repository/corefragment';
export { audition, headsOf, playedHeadsOf, type Audition, type AuditionOptions } from './repository/audition';
export { extract, type Extraction, type ExtractOptions, type NoExtraction } from './repository/extract';
export { fitsAs, useOn, type FitAs, type UseOn, type UseOnOptions } from './repository/fit';
export { readFragment, readFragments, writeFragment, type FragmentFile, type FragmentFileProblems, type LibraryFile, type Meta } from './repository/files';
