/**
 * `@yggi/cells/repository`: fragments found by their place in style space, and how a fragment is read. Hold and query
 * them (`createRepository`, `fragmentDistance`, `pointDistance`), learn from a player's filing (`fileFragment`,
 * `useFragments`), fit a template onto a text (`fitsAs`, `useOn`, `cachedFit`), read what a fragment
 * uses and defines (`holesOf`, `partsOf`, `signatureOf`), read it as cells means it (the chords, the voice, the style
 * and the point of a text: `readHarm`, `readVoice`, `readStyle`, `readPoint`), read a hand's phrases as meant
 * (`readHeard`, `withoutMissteps`, lifted from Jambot's Muse), take it apart and recognise it
 * (`decompose`, `createRecogniser`), and write a score's `from` lines (`fromLine`, `takeIn`). Nothing here is new: each
 * name is what a frontend reached by a module path (`docs/api.md` lists them), now from one place.
 */
export {
  byId,
  CO_USE_PULL,
  createRepository,
  EMPTY_LAYER,
  fragmentDistance,
  layerProblems,
  pointDistance,
  type Found,
  type Fragment,
  type LearnedLayer,
  type LearnedPoint,
  type Merged,
  type QueryOptions,
  type RepositoryOptions,
  type Repository,
  type StylePoint,
  type UsedPair,
  type WeightedPoint,
} from './repository/fragments';
export { canonicalText, fileFragment, sameText, usedTogether, useFragments, type Filed, type Filing, type Use } from './repository/learned';
export { ancestry, BY, familyOf, originOf, rootOf, variationMeta, VARIES } from './repository/lineage';
export { cachedFit, collides, declarations, fitsAs, unionOf, useOn, type FitAs, type FragmentRef, type Union, type UseOn, type UseOnOptions } from './repository/fit';
export { holesOf, type ClockNeed, type Holes } from './repository/holes';
export { answered } from './repository/answered';
export {
  readFragment,
  readFragments,
  styleAreasIn,
  styleNamesIn,
  writeFragment,
  type FragmentFile,
  type FragmentFileProblems,
  type LibraryFile,
  type Meta,
} from './repository/files';
export { placeOf } from './repository/declarations';
export { hitsOf, type Hit, type HitLine, type HitsOptions, type HitsRead } from './repository/hits';
export { decompose, writtenOut, type DecomposeOptions, type Decomposition, type LineNote } from './repository/decompose';
export { ALL_OPERATORS, createRecogniser, type PathStep, type Recognised, type RecogniseOptions, type Recogniser } from './repository/recognise';
export { extract, type ExtractOptions, type Extraction, type NoExtraction } from './repository/extract';
export { audition, headsOf, playedHeadsOf, type Audition, type AuditionOptions } from './repository/audition';
export { catalogue, type CatalogueEntry } from './repository/catalogue';
export { coreFragment, type FragmentCore } from './repository/corefragment';
export { bodyOf, expand, expansion, fragmentHash, hashIs, hasFrom, partOf, partsOf, signatureOf } from './engine/use';
export { readFrom } from './engine/parser/use';
export { fromLine, references, type FromLine, type Reference } from './engine/references';
export { takeIn, type TakenIn } from './engine/takein';
export { RENAMED_IDS, wordOf } from './engine/renamed';
export { chordOf, QUALITY_STACKS, readChords, readHarm, type HarmReading, type ReadChord } from './engine/reading/chords';
export { readPoint } from './engine/reading/point';
export { BAR_4_4, readStyle, readTiming, type Bar, type StyleReading, type TimingReading } from './engine/reading/style';
export { partDistance, readVoice, VOICES, voiceOf, type Voice, type VoiceLandmark, type VoiceReading } from './engine/reading/voice';
export { LOOSENESS_FLOOR, MERGE_LIMIT, VALUES, leastCost, snapToValues, valueOf } from './engine/reading/lattice';
export {
  A_HAND,
  ARTICULATION_CEILING,
  BEAT_EVIDENCE,
  CLOCK_4_4,
  clockOf,
  EARLIEST,
  EMPTY_BAR,
  LATENCY_MEAN,
  LATENCY_SPREAD,
  LATEST,
  offsetOf,
  PHASED_FEWEST,
  PHASES,
  phaseReadings,
  phrasesOf,
  readHeard,
  readHeardWithMargins,
  readPhrase,
  readPhraseWithMargins,
  REST_MARGIN,
  REST_VALUES,
  type Clock,
  type HandPrior,
  type HeardNote,
  type PhaseReading,
  type PhraseReading,
} from './engine/reading/phrase';
export { CORRECTION_REACH, CORRECTION_STEPS, inClasses, withoutMissteps, type PitchClassesAt } from './engine/reading/missteps';
