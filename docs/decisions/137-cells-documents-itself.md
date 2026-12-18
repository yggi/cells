# 137 · Cells documents itself: the repository's Markdown rendered as a site whose cells blocks play, in `site/`, published on each tag

**Date:** 2026-12-18 · **Status:** accepted (the owner, 2026-12-18, on the proposal: "1-3 as proposed. for 4, we start by exposing the tutorial pieces. no new prose neeeded for this plan."), rungs 1 and 2 built (the owner, 2026-12-18, on rung 2: "split, menu, examples and fragments") · Issues: #1181

*Read with [051](051-literate-cells.md) (a file's code is its cells blocks; a docs page a page of samples) and [124](124-the-host-shell.md) (the host shell, which plays here).*

## Context

The owner, 2026-12-18: "cells documenting itself on gh-pages with documentation, reference, tutorial, example pieces, fragments as interactive, edittable, listen-able sections. silverbullet approach, a smart renderer for a cells-codeblocks."

Everything a page needs to play is already in cells: the host shell plays the language's own renderer in a browser with no samples, no Tone.js and no cross-origin isolation (124); `audition` gives a text the tempo, key, voice and card it lacks (#640); `resolveSeed` reads a `from` line's fragment from the seed library. A prototype over v0.37.1 played every language page, two examples and a fragment in Chromium with no late quantum. Of the 89 blocks of the language pages and the README, 72 sound alone and 16 through `audition`; all 106 examples sound; 236 of the 258 fragments sound through `audition`.

## Decision

1. **The Markdown in the repository is the site's only content.** A page is a file rendered; the site writes no text of its own beyond its navigation. The one smart thing is the renderer for a ```` ```cells ```` fence: a block that can be edited, seen (its notes, what the compiler said) and heard. So a page can't drift from the language it documents, and `docs.test.ts` already keeps its every fence compiling.
2. **A block's reading is its file's (051).** On a language page, the README or a decision a fence is a sample, heard alone (051 §7), or through `audition` where alone it plays nothing, said under the block; one that plays nothing either way shows its form with ▶ off. In an example the fences are one piece (051 §1): ▶ on any plays the whole, and an edit in one is heard in it, each block's diagnostics on its own lines.
3. **A block** is an editor (a textarea over a mirror painted by Cell studio's highlighter, lifted), ▶ and ■ (Ctrl/⌘-Enter), reset, what the compiler said on the line it said it of, and a roll of the notes of its first 8 s with a playhead. An edit is the reader's: nothing is written back (Edit on GitHub is how the text changes).
4. **One player, the host shell, one block at a time.** ▶ on another block takes over from its start; an edit while playing is swapped in on the beat. The ring is 8192 frames (171 ms at 48 kHz), not the shell's 3072: an edited piece compiled in the worker made the default ring go late on a loaded machine, and a page of samples can afford the wait. The context is held while the worker compiles a block's start, so the start is never late.
5. **`site/`, beside `web/`, a host folder as 124's is:** its own tsconfig (the DOM's types and Vite's), reading `src/` and `web/`; neither reads it, the purity gate whole. It isn't in the package's `files`: a frontend installs none of it. Vite builds it (`npm run site:build`, into `.site/`); `npm run site` serves it while writing.
6. **Routes are the URL's hash** (`#/language/time#swing`, `#/piece/oscillator`, `#/tutorial`, `#/pieces?tag=rhythm`, `#/fragments`, `#/fragment/harmony/01-tonic-vamp`), so the site is static files served from any folder. A link to a file the site renders goes to its page; any other link in the repository goes to the file on GitHub; a heading's anchor is GitHub's, so the files' own `#…` links land.
7. **Published to GitHub Pages on each release tag** (`.github/workflows/pages.yml`), and by hand from any branch: the site says what the version the frontends pin means.
8. **The tutorial is its pieces as they are**: the tiers (`TIERS`, with what each introduces) and each tier's pieces in the library's order (`ORDER`), each a page with its title, description and the blocks of its file, and a step to the one before and after. No new prose.
9. **The library is its files as they are.** Every example is a page, and the pieces' list filters by a tag, the tags by their kind (genre, artist, tutorial, topic). Every seed fragment is a page, listed by its folder (its facet) with its prose's first sentence; its block is heard through `audition`, its `from` lines read from the seed library, the holes the host stood in for said under it.
10. **The prose comes first, the language after it.** The page's shell (the navigation, the routes, Markdown) is its own chunk; each language page another, loaded when it is opened; the language, the examples and the seed library one more, loaded as the first page is shown, which fills its blocks in. On a phone the navigation is a menu.

## Measured

`tools/site-browser.ts` (2026-12-18, headless Chromium, the built site from localhost): every page of the site, the README, the tutorial, its 54 pieces and the 21 language pages, each page's first block that plays played for 2 s and edited while it played: 77 pages, every first block heard, 0 late quanta (with the ring of §4; at the shell's default ring, 7 pages went late, by 1 to 41 quanta, both at ▶ and at the edit). One block shows its form and plays nothing (in style.md).

Rung 2 (§9, §10), the same check over every page of the site (2026-12-18): 389 pages (the README, the four lists, 106 pieces, 258 fragments, 21 language pages), 0 failed, 0 late quanta; one block plays nothing, the fragment `band` (its host has no voice to stand in for its `&sound`). With their `from` lines read from the library, 257 of the 258 fragments sound, and every block of the language pages. The bundle, split: the shell 83 kB (27 kB gzipped), a language page 2 to 19 kB gzipped, the language with the examples and the seed library 980 kB (294 kB gzipped); it was one chunk of 1.39 MB (433 kB gzipped). The worker is 1.04 MB: the player's library reads the examples (`repository/library.ts` imports `EXAMPLES` for their parts), so they are in it too; parting them is the language's change, not the site's.

## Consequences

- `npm run verify` checks the folder: it typechecks (`tsconfig.site.json`), lints with a page's and a worker's globals, knip covers it, and `site/pages.test.ts` is a quick test: what a block plays, every tutorial piece listed once in its tier and sounding, every link routed, and at most one block of the language pages silent (a ceiling that only falls).
- The site is a check of the docs nothing else made: a block that plays nothing, or a link that goes nowhere, shows.
- Pages must deploy from Actions (Settings → Pages → Source: GitHub Actions), set once by the owner.
- Next (#1181): `free()` sliders and knobs, a link carrying an edited text, open in Cell studio; the reference playable form by form.
