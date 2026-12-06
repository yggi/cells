# 114 · A compressor on a voice: superdough's, Web Audio's DynamicsCompressorNode's settings, after the voice's filters, no make-up gain

**Date:** 2026-12-06 · **Status:** accepted (the owner, 2026-12-06, through cell-universe: "go for 1052 first, then 1055 in a separate pr"; on the draft's two questions: "take strudel spelling", and on no make-up gain: "yes, keep it like that for now") · Issues: #1055, yggi/cell-universe#56 · Extends [062](062-cells-renders-audio.md) (what a parameter means) and [074](074-filters-are-superdoughs.md) (a processor joins as superdough has it)

## Context

cells has no dynamics: `compressor=` was "Unknown attribute", and no envelope follower could build one (#1055).
Superdough, the reference sound (062), has a compressor on each sound: Web Audio's DynamicsCompressorNode, its threshold, ratio, knee, attack and release.
cell-universe wants one for its seed's instruments, and for effects on recordings once a recording can be a voice (#1054).

## Decision

1. **`compressor=` is a compressor's threshold**, in dB below full scale, read at the voice's level as it leaves into the mix; writing it turns the compressor on.
2. **Its other settings are Strudel's words** (decision 027: a spelling shared with Strudel keeps its meaning), camel case as Strudel registers them: `compressorRatio=` (1 to 20, 12), `compressorKnee=` (0 to 40 dB, 30), `compressorAttack=` (0 to 1 s, .003), `compressorRelease=` (0 to 1 s, .25). The defaults and ranges are the DynamicsCompressorNode's.
3. **It is a voice's, after its filters**, before the instruments it plays through: each chain of the voice (one a stem) runs its own, so the stems still sum to the mix (L8). On an instrument it is an error, as every non-linear processor but grit is.
4. **The design is the textbook's** (Giannoulis, Massberg and Reiss, JAES 2012): a smooth decoupled peak detector, a static curve with a soft knee, stereo-linked. Each sample in turn, so a render in chunks is the render whole.
5. **No make-up gain, for now.** Web Audio adds one, computed from the curve; cells doesn't, so a compressor only ever takes level away and a piece sets the level after it. A make-up gain, if it comes, is a setting of its own, `0` as now.

## Why

- **A parameter means what superdough says** (062 §4), and filters joined the same way (074): a Strudel piece's compressor plays here.
- **On a voice, the invariants hold**: the stems sum to the mix; a render in chunks is the render whole; attack and release in seconds are the kind of time L14 already names as held, not scaled.
- **No make-up gain** keeps a compressor below its threshold the voice as it was, sample for sample, and its effect one-sided, which a reader of the text can predict.

## Why not the others

- **cells' own one lower-case word** (`compratio=`, as `delaytime=`): a Strudel piece's compressor would need aliases to play here; Strudel's names need none, and cells' parser reads a capital in a parameter's name.
- **Only Strudel's one colon-separated value** (`compressor="-20:20:10:.002:.02"`): a number per setting moves and takes `free()` as every parameter does. Reading that value as its five settings is a rung of its own.
- **On the master**: a stem set would no longer sum to the mix (062 §3: no limiter there either).
- **A sidechain**: a voice's gain read from another's level couples their stems; a rung of its own if asked.

## Consequences

- `src/engine/compressor.test.ts`: the curve, a loud voice cut by its ratio, a quiet one unchanged sample for sample, a render in chunks the render whole, the stems summing to the mix, an error on an instrument.
- S1 (decision 070) hears a compressor by its settings, as it hears a voice's other parameters: two thresholds above everything the voice plays sound alike but differ under S1, a finer reading its own rung.
- Cell studio plays it once its voice chain adds a DynamicsCompressorNode after the filters (`changes/a-compressor.md`).
