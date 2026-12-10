// The ensemble (decision 123 item 5, #1086): the instrument interface's conformance case. A score in absolute parts
// with a key, and an instrument for each role, each with a panel; every pitched instrument plays every pitched part in
// tune at the copy's loop=, and each knob changes the render measurably at its two ends.
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { EXAMPLES } from './examples';
import { instrumentOf } from './instrument';
import { codeShifts } from './program';
import { eventsBetween, plan } from './realize';
import { createRenderer } from './render';
import { fft } from './time/fft';
import { resolveSeed } from '../repository/library';

const RATE = 48000;
const SCORE = EXAMPLES.ensemble!.source;
const SECONDS = 9.6; // four bars at 100 bpm
const KIT = 'ensemble_kit';
const PITCHED = ['ensemble_bass', 'ensemble_keys', 'ensemble_lead'] as const;
/** Each pitched part, the copy that plays it and the line that takes it. */
const ROLES = [
  { part: 'bassline', copy: 'bass', at: 'C2' },
  { part: 'chords', copy: 'keys', at: 'C4' },
  { part: 'melody', copy: 'lead', at: 'C5' },
] as const;

const compiled = (text: string) => {
  const r = compileSource(text, undefined, { resolve: resolveSeed });
  expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  return r;
};
const fromLine = (copy: string) => new RegExp(`^&${copy}( loop=\\S+)? from \\S+$`, 'm');
/** The score with one part alone on the card, played on `copy` as given. */
const alone = (part: string, copy: string, take: string) =>
  SCORE.replace(fromLine(copy), take).replace(/^&out map=sample .*$/m, `&out map=sample [${part === 'beat' ? '&beat' : `&${part} * &${copy}`}]`);
const events = (text: string) => {
  const r = compiled(text);
  return eventsBetween(plan(r, codeShifts(r), r.off), 0, SECONDS);
};
const render = (text: string) => {
  const r = compiled(text);
  const rr = createRenderer(r, codeShifts(r));
  rr.add(eventsBetween(plan(r, codeShifts(r), r.off), 0, SECONDS + 2, true, {}));
  return rr.render(Math.round((SECONDS + 2) * RATE)).mix[0];
};
/** The power spectrum, averaged over Hann windows of 4096. */
const spectrum = (x: Float32Array) => {
  const n = 4096;
  const out = new Float64Array(n / 2);
  for (let at = 0; at + n <= x.length; at += n / 2) {
    const re = new Float64Array(n);
    const im = new Float64Array(n);
    for (let i = 0; i < n; i++) re[i] = x[at + i]! * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)));
    fft(re, im);
    for (let k = 0; k < n / 2; k++) out[k]! += re[k]! ** 2 + im[k]! ** 2;
  }
  return out;
};
const hz = (k: number) => (k * RATE) / 4096;
/**
 * How far two renders are apart around their spectral centroid: the octave bands within two octaves of it (the two
 * renders' centroid together), each the louder's at −40 dB of the whole at least, and the largest change among them, in dB.
 */
const bandApart = (a: Float32Array, b: Float32Array) => {
  const [sa, sb] = [spectrum(a), spectrum(b)];
  let w = 0;
  let m = 0;
  for (let k = 1; k < sa.length; k++) {
    w += (sa[k]! + sb[k]!) * hz(k);
    m += sa[k]! + sb[k]!;
  }
  const centroid = w / m;
  let most = 0;
  for (let i = -2; i <= 2; i++) {
    const [lo, hi] = [centroid * 2 ** (i - 0.5), centroid * 2 ** (i + 0.5)];
    let [ea, eb] = [0, 0];
    for (let k = 1; k < sa.length; k++)
      if (hz(k) >= lo && hz(k) < hi) {
        ea += sa[k]!;
        eb += sb[k]!;
      }
    if (Math.max(ea, eb) >= 1e-4 * (m / 2)) most = Math.max(most, Math.abs(10 * Math.log10(ea / eb)));
  }
  return most;
};

describe('the ensemble (decision 123 item 5, #1086)', () => {
  const instruments = [KIT, ...PITCHED].map((id) => ({ id, ...instrumentOf(resolveSeed(id)!, { resolve: resolveSeed }) }));

  it('has four instruments, each with a panel of 2 to 4 live knobs; the pitched ones a range, at three registers', () => {
    for (const i of instruments) {
      expect(i.problems, i.id).toEqual([]);
      expect(i.panel.length, i.id).toBeGreaterThanOrEqual(2);
      expect(i.panel.length, i.id).toBeLessThanOrEqual(4);
      expect(
        i.panel.filter((k) => !k.live).map((k) => k.name),
        i.id,
      ).toEqual([]);
    }
    for (const i of instruments.filter((i) => i.id !== KIT)) expect(i.range, i.id).not.toBeNull();
    const registers = new Set(instruments.filter((i) => i.id !== KIT).map((i) => i.references[0]!.note.slice(-1)));
    expect(registers.size).toBeGreaterThanOrEqual(3);
  });

  it('plays as a piece: every part sounds, in the key', () => {
    const heard = events(SCORE);
    expect(new Set(heard.map((e) => e.voice)).size).toBeGreaterThanOrEqual(6);
    // D minor: every pitched note is one of D E F G A B♭ C
    const minor = new Set([2, 4, 5, 7, 9, 10, 0]);
    for (const e of heard.filter((e) => !['kick', 'snare', 'hat'].includes(e.voice))) {
      const pc = (((Math.round(12 * Math.log2(e.freq / 261.6255653)) % 12) + 12) % 12) as number;
      expect(minor.has(pc), `${e.voice} at ${e.at}: ${e.freq} Hz`).toBe(true);
    }
  });

  // Each pitched part played on each pitched instrument at its copy's loop=, against a sine at the same loop=: every note
  // within 1 cent, each voice of the instrument at its own interval from the first.
  for (const { part, copy, at } of ROLES)
    for (const id of PITCHED)
      it(`plays the ${part} on ${id} in tune at loop=${at}`, () => {
        const refs = instruments.find((i) => i.id === id)!.references;
        const ratios = refs.map((r) => r.hz / refs[0]!.hz);
        const played = events(alone(part, copy, `&${copy} loop=${at} from ${id}`));
        const sine = events(alone(part, copy, `&${copy} s=sine loop=${at}`));
        const by = (es: readonly { at: number; freq: number }[]) => {
          const m = new Map<string, number[]>();
          for (const e of es) m.set(e.at.toFixed(6), [...(m.get(e.at.toFixed(6)) ?? []), e.freq]);
          return [...m].map(([t, fs]) => [t, fs.sort((a, b) => a - b)] as const);
        };
        const want = by(sine.flatMap((e) => ratios.map((q) => ({ at: e.at, freq: e.freq * q }))));
        const got = by(played);
        expect(got.map(([t, fs]) => [t, fs.length])).toEqual(want.map(([t, fs]) => [t, fs.length]));
        let worst = 0;
        for (let i = 0; i < got.length; i++) for (let j = 0; j < got[i]![1].length; j++) worst = Math.max(worst, Math.abs(1200 * Math.log2(got[i]![1][j]! / want[i]![1][j]!)));
        expect(worst).toBeLessThan(1);
      });

  // Each knob at .05 and at 1, its part alone: the octave around the spectral centroid moves by 2 dB at least.
  const PARTS: Record<string, { part: string; copy: string; take: (args: string) => string }> = {
    [KIT]: { part: 'beat', copy: 'kick, &snare, &hat', take: (a) => `&kick, &snare, &hat from ensemble_kit${a}` },
    ensemble_bass: { part: 'bassline', copy: 'bass', take: (a) => `&bass loop=C2 from ensemble_bass${a}` },
    ensemble_keys: { part: 'chords', copy: 'keys', take: (a) => `&keys loop=C4 from ensemble_keys${a}` },
    ensemble_lead: { part: 'melody', copy: 'lead', take: (a) => `&lead loop=C5 from ensemble_lead${a}` },
  };
  for (const id of [KIT, ...PITCHED])
    it(`turns each of ${id}'s knobs audibly, 2 dB at least around the centroid`, () => {
      const { part, copy, take } = PARTS[id]!;
      for (const k of instruments.find((i) => i.id === id)!.panel) {
        const at = (v: number) => render(alone(part, copy, take(`(${k.name}=${v})`)));
        const db = bandApart(at(0.05), at(1));
        expect(db, `${id}.${k.name}`).toBeGreaterThanOrEqual(2);
      }
    });
});
