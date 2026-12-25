// The processors (decision 150, #1291): small templates that each do one thing to what comes through a voice, and bigger
// ones made of them. What each plays on a voice is through.test.ts's; here each is one of the library's, taken by `from`.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compileSource } from '../engine/compile';
import { codeShifts } from '../engine/program';
import { eventsBetween, plan } from '../engine/realize';
import { EXAMPLES } from '../engine/examples';
import { stageNotes } from '../engine/stages';
import { signatureOf } from '../engine/use';
import { resolveSeed } from './library';
import { seedFragments } from './seed';

const PROCESSORS = seedFragments('processors');
const lines = (...xs: string[]) => xs.join('\n');
const compiled = (text: string) => {
  const r = compileSource(text, undefined, { resolve: resolveSeed });
  expect(
    r.diagnostics.map((d) => `${d.severity}: ${d.message}`),
    text,
  ).toEqual([]);
  return r;
};
const keys = (text: string, seconds = 2) => {
  const r = compiled(text);
  return eventsBetween(plan(r, codeShifts(r), r.off), 0, seconds).map((e) => `${+e.at.toFixed(3)}:${Math.round(12 * Math.log2(e.freq / 440) + 9)}`);
};
const HEAD = lines('&bar meter("4/4") step=120bpm', '&chords step=1m [0,4,7] [5,9,12]', '&hits step=8n euclid(3, 8)', '&v s=saw loop=C4');
const LINES = ['chord_root', 'harmonizer', 'voice_leading', 'voicing', 'arpeggiator'];
const MIXES = ['transposer', 'scale_lock', 'tape_echo'];
const PARTS = ['first_accent', 'lap_walk'];
const MADE = ['step_sequencer', 'euclid_sequencer'];

describe('the processors', () => {
  it('are twelve, of the facet processor, each with one head and one main argument', () => {
    expect(PROCESSORS.map((f) => f.id).sort()).toEqual([...LINES, ...MIXES, ...PARTS, ...MADE].sort());
    for (const f of PROCESSORS) {
      expect(f.association).toEqual([{ point: {}, weight: 1, facet: 'processor' }]);
      const { names, main } = signatureOf(f.text)!;
      expect(names, f.id).toHaveLength(1);
      expect(main, f.id).toBe(PARTS.includes(f.id) ? '&hits' : '&in');
    }
  });

  it('are small: ten lines at most, and no card, meter or key held of their own', () => {
    for (const f of PROCESSORS) {
      const body = f.text.trim().split('\n');
      expect(body.length, f.id).toBeLessThanOrEqual(10);
      expect(f.text, f.id).not.toMatch(/map=(?:sample|midi)|meter\(|&inLevel/);
    }
  });

  it.each(LINES)('%s: a line over a harmony of the piece', (id) => {
    expect(keys(lines(HEAD, `&x from ${id} &chords`, '&out map=sample [&x * &v]')).length).toBeGreaterThan(0);
  });
  it.each([...MIXES, 'lowpass', 'amp'])('%s: a mix over what sounds', (id) => {
    expect(keys(lines(HEAD, `&x from ${id} [&chords * &v]`, '&out map=sample [&x]')).length).toBeGreaterThan(0);
  });
  it.each(MADE)('%s: plays over a harmony on a voice of its own', (id) => {
    expect(keys(lines(HEAD, `&x from ${id}(voice=&v) &chords`, '&out map=sample [&x]')).length).toBeGreaterThan(0);
  });
  it('first_accent and lap_walk read a line of hits: a level a hit, and a turn a lap', () => {
    const r = compiled(
      lines(HEAD, '&turned step=8n euclid(3, 8, &turn)', '&turn from lap_walk(amount=.5) &turned', '&acc from first_accent &turned', '&out map=sample [&turned * &acc * &v]'),
    );
    const notes = eventsBetween(plan(r, codeShifts(r), r.off), 0, 16);
    for (let bar = 0; bar < 8; bar++) expect(notes.filter((n) => Math.floor(n.at / 2 + 1e-6) === bar).map((n) => n.levels[0]!.level)).toEqual([1, 0.6, 0.6]);
    expect(new Set(notes.map((n) => +(n.at % 2).toFixed(3))).size).toBeGreaterThan(3);
  });

  it('a kept argument keeps the reading of its default: transposer(shift=5) starts no notes of its own', () => {
    expect(keys(lines(HEAD, '&x from transposer(shift=5) [&chords * &v]', '&out map=sample [&x]'), 4)).toEqual(['0:5', '0:9', '0:12', '2:10', '2:14', '2:17']);
  });

  it('the page of the language lists each', () => {
    const page = readFileSync('docs/language/processors.md', 'utf8');
    for (const f of PROCESSORS) expect(page, f.id).toContain(`| \`${f.id}\` |`);
  });
});

describe('Pipes, the example (#1291)', () => {
  it('says what each processor of its three chains gives out, the last one’s notes the voice’s own', () => {
    const r = compiled(EXAMPLES.pipes.source);
    const p = plan(r, codeShifts(r), r.off);
    const notes = stageNotes(p, 0, 5);
    const chain = (voice: string) =>
      [...new Map(notes.filter((n) => n.voice === voice).map((n) => [n.stage.index, n.stage.id])).entries()].sort((a, b) => a[0] - b[0]).map(([, id]) => id);
    expect(chain('pad')).toEqual(['harmonizer', 'voice_leading', 'voicing']);
    // (the filter and the echo after it are processors of sound: they give no notes)
    expect(chain('arp')).toEqual(['harmonizer', 'arpeggiator']);
    expect(chain('bass')).toEqual(['euclid_sequencer']);
    const at = (voice: string, index: number) => notes.filter((n) => n.voice === voice && n.stage.index === index).map((n) => `${n.at.toFixed(3)}:${n.stage.key}`);
    // one note a bar is a chord a bar, then its tones one at a time
    expect(at('arp', 0)).toEqual(['0.000:2', '0.000:5', '0.000:9', '2.500:7', '2.500:11', '2.500:14']);
    expect(at('arp', 1)).toHaveLength(32);
    const own = [
      ...new Set(
        eventsBetween(p, 0, 5)
          .filter((e) => e.voice === 'bass')
          .map((e) => e.at.toFixed(3)),
      ),
    ];
    expect(at('bass', 0).map((n) => n.split(':')[0])).toEqual(own);
  });
});
