// What a MIDI card sends of a voice beside its notes (decision 125, #1042): its bank and program once, before its
// channel's first note; a controller from a cell's values, on its steps, quantised to 0–127, at most once a sixteenth;
// laid a window at a time as laid whole; and nothing new for a piece that writes none of them.
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { codeShifts } from './program';
import { plan } from './realize';
import { channelTable } from './midi';
import { midiControls, type MidiControl } from './midicontrols';
import { pieceMidi } from './midiexport';
import { writeMidi } from './midifile';
import { EXAMPLES } from './examples';
import { freeList } from './held';
import { movesOf } from './moves';
import { resolveSeed } from '../repository/library';

const PIECE = (lead: string) =>
  `&bar meter("4/4") step=&tempo\n&tempo step=120bpm\n&tune step=4n 0 2 4 5\n&sweep step=4n 0 .5 1 .25\n&lift ramp loop=&bar .1 .9\n&lead loop=220 ${lead}\n&synth map=midi [&tune * &lead] ~ [&tune * &lead]`;
const controls = (source: string, from = 0, to = 4) => {
  const r = compileSource(source);
  expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  const p = plan(r, codeShifts(r), r.off);
  return midiControls(p, channelTable(r), from, to);
};
const brief = (m: MidiControl) => `${m.at.toFixed(4)} ${m.channel} ${m.kind === 'program' ? `pc ${m.program}` : `cc${m.controller} ${m.value}`}`;

describe('programs and controllers (decision 125, #1042)', () => {
  it('a bank and a program, once, at the start, on each channel the voice is on: the bank first', () => {
    expect(controls(PIECE('program=12 bank=130')).map(brief)).toEqual([
      '0.0000 1 cc0 1',
      '0.0000 1 cc32 2',
      '0.0000 1 pc 12',
      '0.0000 3 cc0 1',
      '0.0000 3 cc32 2',
      '0.0000 3 pc 12',
    ]);
    expect(controls(PIECE('program=12'), 1, 3)).toEqual([]);
  });

  it('in the file, before the channel’s first note, and once', () => {
    const r = compileSource(PIECE('program=12 cc71=.4'));
    const bytes = [...writeMidi(pieceMidi(r, codeShifts(r), r.off, 'x', { seconds: 4 }).smf)];
    const first = (b: number) => bytes.findIndex((x, i) => x === b && (b !== 0xb0 || bytes[i + 1] === 71));
    expect(bytes.filter((x, i) => x === 0xc0 && bytes[i + 1] === 12)).toHaveLength(1);
    expect(first(0xc0)).toBeGreaterThan(0);
    expect(first(0xc0)).toBeLessThan(first(0x90));
    expect(first(0xb0)).toBeLessThan(first(0x90));
  });

  it('a controller follows a cell’s values on its steps, quantised to 0–127', () => {
    expect(controls(PIECE('cc74=&sweep')).map(brief)).toEqual(
      [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5].flatMap((t, i) => [1, 3].map((ch) => `${t.toFixed(4)} ${ch} cc74 ${[0, 64, 127, 32][i % 4]}`)),
    );
    // (a number, once; a range moved: its share of the range)
    expect(controls(PIECE('cc71=.4')).map(brief)).toEqual(['0.0000 1 cc71 51', '0.0000 3 cc71 51']);
    expect(
      controls(PIECE('cc74=.5..1 * &sweep'))
        .filter((m) => m.channel === 1)
        .map((m) => (m.kind === 'control' ? m.value : -1)),
    ).toEqual([64, 95, 127, 79, 64, 95, 127, 79]);
  });

  it('a ramp goes at most once a sixteenth', () => {
    const lane = controls(PIECE('cc1=&lift')).filter((m) => m.channel === 1);
    const sixteenth = 0.125;
    for (let i = 1; i < lane.length; i++) expect(lane[i]!.at - lane[i - 1]!.at).toBeGreaterThanOrEqual(sixteenth - 1e-9);
    expect(lane.length).toBeGreaterThan(20);
    expect(lane.every((m) => Math.abs(m.at / sixteenth - Math.round(m.at / sixteenth)) < 1e-9)).toBe(true);
  });

  it('laid a window at a time is laid whole', () => {
    const source = PIECE('program=3 cc74=&sweep cc1=&lift cc71=.4');
    const whole = controls(source, 0, 8);
    for (const w of [2048 / 48000, 0.1, 0.37]) {
      const parts: MidiControl[] = [];
      for (let t = 0; t < 8; t += w) parts.push(...controls(source, t, Math.min(8, t + w)));
      expect(parts.map(brief), String(w)).toEqual(whole.map(brief));
    }
  });

  it('a controller left to a slider is a control, set with no compile (decision 127)', () => {
    const source = PIECE('cc74=free(.5, 0..1)');
    const r = compileSource(source);
    const f = freeList(r)[0]!;
    expect(f.played).toBe(true);
    const m = movesOf(source, r, 0, f);
    expect('patch' in m).toBe(true);
    if (!('patch' in m)) return;
    const p = m.patch(0.25);
    expect(midiControls(plan(p, codeShifts(p), p.off), channelTable(p), 0, 1).map(brief)).toEqual(['0.0000 1 cc74 32', '0.0000 3 cc74 32']);
  });

  it('what is not a program or a controller says so', () => {
    const errors = (lead: string) =>
      compileSource(PIECE(lead))
        .diagnostics.filter((d) => d.severity === 'error')
        .map((d) => d.message);
    expect(errors('program=128')[0]).toMatch(/program= is a MIDI program, a whole number from 0 to 127/);
    expect(errors('bank=16384')[0]).toMatch(/bank= is a MIDI bank/);
    expect(errors('cc74=1.5')[0]).toMatch(/cc74= is a controller's share, from 0 to 1/);
    expect(errors('cc74=0..2 * &sweep')[0]).toMatch(/cc74= moves within a share, 0 to 1/);
    expect(errors('cc120=.5')[0]).toMatch(/Unknown attribute cc120=/);
  });

  it('a voice only on a MIDI card is told its sound isn’t sent, and not its program or its knobs', () => {
    const warnings = (lead: string) =>
      compileSource(PIECE(lead))
        .diagnostics.filter((d) => d.severity === 'warning')
        .map((d) => d.message);
    expect(warnings('program=3 cc74=&sweep').filter((m) => /isn't sent/.test(m))).toEqual([]);
    expect(warnings('program=3 lpf=900').find((m) => /isn't sent/.test(m))).toMatch(/\(lpf=\)/);
  });

  it('midi-knobs opens its filter over a bar and closes it over the next, as its description says', () => {
    // (`loop=&bar/8`: a lap of eight of the bar's beats, two bars of 4/4 at 110 bpm, 4.36 s; `&bar*2` was two laps a beat)
    const r = compileSource((EXAMPLES as Record<string, { source: string }>)['midi-knobs']!.source, undefined, { resolve: resolveSeed });
    const bar = (4 * 60) / 110;
    const cutoff = midiControls(plan(r, codeShifts(r), r.off), channelTable(r), 0, 2 * bar).filter((m) => m.kind === 'control' && m.controller === 74);
    const at = (t: number) => cutoff.filter((m) => m.at <= t + 1e-6).at(-1)!;
    expect([0, bar / 2, bar, (3 * bar) / 2].map((t) => (at(t) as { value: number }).value)).toEqual([25, 70, 114, 70]);
    expect(cutoff.length).toBeGreaterThan(24);
  });

  it('a piece that writes none sends none: every example but the one that shows them', () => {
    for (const [key, { source }] of Object.entries(EXAMPLES as Record<string, { source: string }>)) {
      if (key === 'midi-knobs') continue;
      const r = compileSource(source, undefined, { resolve: resolveSeed });
      const tracks = pieceMidi(r, codeShifts(r), r.off, key, { seconds: 8 }).smf.tracks;
      expect(
        tracks.every((t) => !t.programs.length && !t.controls?.length),
        key,
      ).toBe(true);
    }
  });
});
