# 112 · Guides are a frontend's own lines beside the score: a `guide` fragment over the score's key or harmony, on a MIDI card of its own, read back by its card

**Date:** 2026-12-04 · **Status:** proposed (awaiting the owner) · Issues: #1035, yggi/jambot#784 · Generalizes [110](110-the-click-a-member-of-the-band.md) (the click, a member of the band) · Read with [063](063-the-score-and-the-band.md) (the score and the band, each client's band its own), [064](064-what-sounds.md) (what sounds), [065](065-fragments-take-arguments.md) (fragments take arguments) and [075](075-a-name-is-only-a-name.md) (a name is only a name)

## Context

The owner (2026-12-04, yggi/jambot#784): "a midi channel that plays just the tonic, once per bar, full length. it would serve as base for custom arpeggios or can be used to transpose a sequence", and on the variants: "I fear the variants will explode, so we should make them configurable per client."
A **guide** is a line that states what the score already knows, so hardware outside follows the band: the key's tonic for a transposing sequencer, the chord for an arpeggiator, the phrase's first bar for a looper.
Each has variants, and each player at a jam wants a different one for their own hardware.
The owner agreed (2026-12-04, on yggi/jambot#784) to the split: guides that are notes are cells lines; guides that are controls (the band's energy as a CC, a section cue as a program change) are not cells', and go to yggi/webmidi#90.

#1035 proposed that the band take a list of guide lines, of which 110's click is one.
A template takes named parameters and no list, and a line in a template reads only what its signature declares (075): a guide inside the band would need the score's key and harmony passed to it, `* from band(…, key=&key, harm=&harm)`.
That changes the text of every score that has a key: a client at an older pin, whose band declares no `key`, would be passed one it doesn't take.

## Decision

1. **A guide is a frontend's line beside the score, never in it.** A frontend compiles the score it is given with its own guides after it (`withGuides(score, guides)`), locally; the score's text is unchanged, and the guides never travel. Two clients in one session hear the same song and send different guides to their own hardware.
2. **A guide is a fragment of the facet `guide`, taken over a cell of the score the frontend names:** `{ name: 'tonic', id: 'tonic_guide', over: 'key' }` writes `&tonicLine=guide from tonic_guide &key`. The seed library's four: `tonic_guide` (`over=&key step=1m 0`, the tonic a bar, held the bar), `chord_guide` (`over=&harm step=&harm [0,1,2]`, the chord in force, its triad, each step of the harmony), `root_guide` (`over=&harm step=&harm 0`, its root each step of the harmony) and `phrase_guide` (`over=&key step=1m cycle=4 0 ~!3`, the tonic on the first bar of four). A variant is a fragment, not code in a frontend: a client's own library answers its own ids.
3. **A guide reads the chord in force:** its main argument is the harmony the score's parts read their chords from (`over=&harm`), read at the harmony's own rate (`step=&harm`), so a guide is struck where the harmony steps and held to its next step, in any meter. Which cell is the key and which the harmony is the frontend's to say (075: no name is the score's by convention); Jambot's are `&key` and `&harm`.
4. **A guide plays a pitch class, and the frontend places the octave.** Its voice sits at C4 (`GUIDE_REGISTER`), so a tonic goes out as 60 to 71 in every key, a chord's root where the key places it above the tonic, its tones stacked over it. Cells writes no octave of a device's: a transposer reads a held note against its own reference (C3 or C4, by device), so the frontend's output moves a guide's notes by whole octaves (Jambot's device profile, by port).
5. **On a MIDI card of its own, named as the guide is,** at its level (.8 where it names none, as every level), on the channel and slot the frontend names, **channel 15 where it names none** (`GUIDE_CHANNEL`). A frontend reads a guide's notes back by its card (`guideOf(note, guides)`: each played note's MIDI destinations name their card), never by its channel.
6. **110's click stays as it is:** a member of the band whose line the score passes (`clickline=&clickline`), on the band's card's channel 16. No piece moves.

## Why

- **Why beside the score, not in the band's signature:** the band's inputs are what the score passes, and a guide is what a client adds. Read from the band, a guide would need the score to pass its key and harmony, a change to every score's last line that a client at an older pin would refuse; beside the score, it reads them as any line of the score does, and nothing the score says changes. The band is each client's (063 §1), and so are the lines a client plays beside it: Jambot already plays its own reading lines so (`READING`, yggi/jambot packages/score/src/section-play.ts).
- **Why a fragment over a named cell, not a member a variant:** a member per variant in a signature decided by the host would explode, as the owner said. A fragment is data: a frontend offers the library's guides, a person picks or edits one, and a new variant is a file.
- **Why a card of its own, named as the guide is:** each guide goes where its player's hardware listens, its channel and its slot, so one card per guide. And a frontend reads its band back by channel (Jambot does: 1, 2, 3, 10, the click's 16, its reading lines' 13 and 14), which a guide on any of those would break; a note's card names it wherever it goes out, so two guides on one channel, or a guide on the click's 16, are told apart.
- **Why 15 by default:** the default band's card sends on 1, 2, 3, 10 and 16, and Jambot's reading lines on 13 and 14; 15 is the last channel none of them uses. It is only a default: a guide goes out where its device listens.
- **Why C4 and no octave setting:** the octave a transposer reads is the device's, not the score's, so it belongs to the output that knows the device. One fixed register makes a guide's note its pitch class plus 60, which an output moves by whole octaves without reading the key.
- **Why MIDI alone, as the click:** a guide is for hardware, routed apart, not the room's mix, so it goes on a MIDI card and on no sound card. As any voice on a MIDI card alone it is heard at its entry's gain (064), as the click is; a frontend that sounds its band itself leaves a guide out by its card.

## Consequences

- With no guide, `withGuides(score, [])` is the score: nothing moves, and no example passes one (the event snapshots).
- **A score with no card of its own gives way to the guides' card:** a written card replaces the built-in one (064), so a score that writes none sounds nothing but its guides once a guide is added. A score played on a band has the band's cards, as every score a frontend sends does.
- A chord written for two steps of the harmony (`[0,2,4]@2`) is struck on each by `chord_guide` and `root_guide`: a line steps at a rate, and a note held over equal steps is no reading cells has. A played table read directly, `[&harm * 1]`, holds it and sounds a seventh's four tones, but reads `&harm` as a sound, where a fragment's holes would offer it a voice. Whether a guide should hold over equal steps is open (#1035).
- Controls (a CC for the energy, a program change for a section) are not guides: cells sends no control changes and no program changes (midi.md), and those are the frontends' through yggi/webmidi#90.
