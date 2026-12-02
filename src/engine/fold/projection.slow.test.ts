// Conjecture C7 (docs/language/laws.md, #632): the conversion is a projection. R(P) = Shorten(Fold(realize(P))), as the
// code builds it: the piece saved as MIDI and opened again, folded (`cellsFromMidi`, `shorten: true`). R run on its own
// output writes the same cells, up to their names and their order (decision 106's identity, `identityOf`): R(R(P)) ≡
// R(P). So a text is a fixed point of the round trip, R(P) ≡ P (the quine-form of #46), exactly where it is a text R
// writes; R(P) ≡ P for every P can't hold, since texts that play alike (L2, L11) aren't alike as cells. Each example that
// breaks it is listed by name with its issue, a list that only shrinks. Slow: two round trips of every example (95 s).
import { describe, expect, it } from 'vitest';
import { compileSource } from '../compile';
import { codeShifts } from '../program';
import { EXAMPLES } from '../examples';
import { pieceMidi } from '../midiexport';
import { readMidi, writeMidi } from '../midifile';
import { cellsFromMidi } from '../midiimport';
import { lawIn } from '../fills';
import { expand, identityOf } from '../use';
import { resolveSeed } from '../../repository/library';

/** R: a text as a MIDI file, opened and folded; null where nothing comes back (a law's notes, a text with no notes). */
function roundTrip(source: string, title: string): string | null {
  const r = compileSource(source);
  if (!r.ok || lawIn(r) !== null) return null;
  const midi = readMidi(writeMidi(pieceMidi(r, codeShifts(r)).smf));
  const folded = cellsFromMidi(midi, title, { shorten: true });
  return folded.notes ? folded.source : null;
}

/** One text's cells as another's, up to their names and their order (decision 106's identity, no interface: L19's order free). */
const sameCells = (a: string, b: string) => identityOf(a, 'free').hash === identityOf(b, 'free').hash;

/** The examples whose second round trip writes another text, each with its issue. */
const NOT_YET: Readonly<Record<string, string>> = {
  'advanced-meter': 'one pass short of its fixed point (#980)',
  aksak: 'one pass short of its fixed point (#980)',
  phase: 'one pass short of its fixed point (#980)',
  coltrane: 'one pass short of its fixed point (#980)',
  fifths: 'one pass short of its fixed point (#980)',
  ricercar: 'one pass short of its fixed point (#980)',
  tone: 'one pass short of its fixed point (#980)',
  idm: 'one pass short of its fixed point (#980)',
  metronome: 'one pass short of its fixed point (#980)',
  circle: "the round trip of R's own text loses notes (#980)",
  echotape: "the round trip of R's own text loses notes (#980)",
  just: "the round trip of R's own text loses notes (#980)",
  musicbox: "the round trip of R's own text loses notes (#980)",
  pachelbel: "the round trip of R's own text loses notes (#980)",
  bwv847: "the round trip of R's own text loses notes (#980)",
  lullaby: 'no fixed point by the third pass (#980)',
};

describe('C7: the conversion is a projection, R(R(P)) ≡ R(P) up to renaming', () => {
  it('holds for every example but those listed, and every one listed still breaks it', () => {
    const broken: string[] = [];
    for (const [key, p] of Object.entries(EXAMPLES)) {
      const once = roundTrip(expand(p.source, resolveSeed), key);
      if (once === null) continue;
      const twice = roundTrip(once, key);
      if (twice === null || !sameCells(once, twice)) broken.push(key);
    }
    expect(broken.sort()).toEqual(Object.keys(NOT_YET).sort());
  });
});
