// What each processor on a voice's `through` gives out (#1291): the notes of each, read off the compiled piece and said by the
// live player as it lays them. The pieces are over docs/language/processors.md's own processors (a host's texts, so no example
// of the library's can write one).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { createPlayer } from './player';
import { codeShifts } from './program';
import { eventsBetween, plan } from './realize';
import { stageNotes } from './stages';
import { resolveSeed } from '../repository/library';
import { expand } from './use';

const PAGES = new Map<string, string>();
for (const part of readFileSync('docs/language/processors.md', 'utf8').split(/^## /m).slice(1)) {
  const code = [...part.matchAll(/```cells\n([\s\S]*?)```/g)].map((m) => m[1]!).find((c) => /map=midi/.test(c));
  // (written out: a page under a library fragment's id would take itself)
  if (code) PAGES.set(part.split('\n')[0]!.trim().toLowerCase().replace(' ', '_'), expand(code, resolveSeed));
}
PAGES.set('dull', '&fx from (&in)\n&in s=input(mic)\n&fx lpf=800 [&in]');
const resolve = (id: string, hash?: string) => PAGES.get(id) ?? resolveSeed(id, hash);
const TWO = [
  '&bar meter("4/4") step=120bpm',
  '&tune step=1m [0,4,7] [-3,0,4]',
  '&bass s=tri loop=C2',
  '&line step=2n 0 -5',
  '&lead s=saw loop=C3 through chords(key=scale(dorian, D)) through arpeggiator(arp_gate=.3)',
  '&out map=sample [&tune * &lead * .5, &line * &bass]',
].join('\n');
const planned = (text: string) => {
  const r = compileSource(text, undefined, { resolve });
  expect(r.diagnostics.map((d) => d.message)).toEqual([]);
  return plan(r, codeShifts(r));
};
const brief = (x: { at: number; freq: number }) => `${x.at.toFixed(4)} ${x.freq.toFixed(3)}`;

describe('what each processor on a voice gives out (#1291)', () => {
  it('says each stage by its place and its id, and the last one’s notes are the voice’s own', () => {
    const p = planned(TWO);
    const notes = stageNotes(p, 0, 8);
    expect([...new Set(notes.map((n) => `${n.voice} ${n.stage.index} ${n.stage.id}`))]).toEqual(['lead 0 chords', 'lead 1 arpeggiator']);
    const own = eventsBetween(p, 0, 8).filter((e) => e.voice === 'lead');
    const last = notes.filter((n) => n.stage.index === 1);
    expect(last.map(brief).sort()).toEqual(own.map(brief).sort());
    expect(last.map((n) => +(n.end - n.at).toFixed(6)).sort()).toEqual(own.map((e) => +e.dur.toFixed(6)).sort());
  });

  it('says what one processor gives as a voice with that one alone plays it, in keys from C4', () => {
    const first = stageNotes(planned(TWO), 0, 8).filter((n) => n.stage.index === 0);
    const alone = planned(TWO.replace(/ through arpeggiator.*$/m, ''));
    expect(first.map(brief).sort()).toEqual(
      eventsBetween(alone, 0, 8)
        .filter((e) => e.voice === 'lead')
        .map(brief)
        .sort(),
    );
    // (a chord a bar, each held to the next)
    expect(first.filter((n) => n.at === 0).length).toBeGreaterThan(2);
    for (const n of first) {
      expect(n.stage.key).toBeCloseTo(Math.round(n.stage.key), 4);
      expect(n.freq).toBeCloseTo(440 * 2 ** ((n.stage.key - 9) / 12), 3);
      expect(n.level).toBeGreaterThan(0);
    }
  });

  it('reads a window as the whole, and is empty where no voice goes through any', () => {
    const p = planned(TWO);
    const whole = stageNotes(p, 0, 8);
    const parts = [0, 1.3, 2, 4.71, 8].slice(1).flatMap((to, i) => stageNotes(p, [0, 1.3, 2, 4.71][i]!, to));
    expect(parts.map((n) => `${n.stage.index} ${brief(n)}`).sort()).toEqual(whole.map((n) => `${n.stage.index} ${brief(n)}`).sort());
    expect(stageNotes(planned(TWO.replace(/ through .*$/m, '')), 0, 8)).toEqual([]);
  });

  it('a processor of sound gives no notes: the last of notes is the voice’s own still', () => {
    const notes = stageNotes(planned(TWO.replace(/ through arpeggiator.*$/m, ' through dull')), 0, 4);
    expect(new Set(notes.map((n) => n.stage.id))).toEqual(new Set(['chords']));
  });

  it('the live player says them as it lays the piece, on its frames, only where asked', () => {
    const live = (probe: boolean | 'stages', chunk: number) => {
      const player = createPlayer({ probe, compile: { resolve } });
      player.load(TWO);
      const got = [];
      for (let at = 0; at < 96000; at += chunk) {
        player.render(chunk);
        got.push(...player.onsets());
      }
      return got;
    };
    const key = (o: { frame: number; end: number | null; freq: number; stage?: { index: number } }) => `${o.stage!.index} ${o.frame} ${o.end} ${o.freq.toFixed(3)}`;
    const staged = live('stages', 480).filter((o) => o.stage);
    const frame = (t: number) => Math.ceil(t * 48000 - 1e-6);
    const said = stageNotes(planned(TWO), 0, 2).map((n) => key({ frame: frame(n.at), end: frame(n.end), freq: n.freq, stage: n.stage }));
    expect(staged.map(key).sort()).toEqual(said.sort());
    expect(
      live('stages', 128 * 50)
        .filter((o) => o.stage && o.frame < 96000)
        .map(key)
        .sort(),
    ).toEqual(said.sort());
    // (the piece's own onsets are what they were, and a probe that doesn't ask hears those alone)
    const plain = live(true, 480);
    expect(plain.some((o) => o.stage)).toBe(false);
    expect(live('stages', 480).filter((o) => !o.stage)).toEqual(plain);
  });
});
