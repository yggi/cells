// An instrument's sound parameters (decision 067, #423): a mix used like a voice is a module after its voices, and a filter
// after a mix plays what the filter written on each voice plays.
import { describe, expect, it } from 'vitest';
import { compileSource } from '../compile';
import { codeShifts } from '../program';
import { eventsBetween, plan, type Played } from '../realize';
import { writtenGraph } from '../graph';
import { pieceAudio } from '../audioexport';

const lines = (...xs: string[]) => xs.join('\n');
const BASE = lines('&bar meter("4/4") step=120bpm', '&tune step=8n 0 3 7 10 12 10 7 3', '&eg map=adsr .002 .2 .1 .1', '&lfo loop=&bar/2 sin(12)');
const FILTER = 'lpf=70..4800 * &eg * &lfo lpq=8 delay=.3 delaytime=&bar*3/16';
/** The patch written flat: the filter and the echo on each oscillator. */
const FLAT = lines(BASE, `&saw s=saw loop=C2 ${FILTER}`, `&sub s=square loop=C1 ${FILTER}`, '&out map=sample [&tune * &saw * .4, &tune * &sub * .2]');
/** The same, a filter after the mix. */
const PATCH = lines(BASE, '&saw s=saw loop=C2', '&sub s=square loop=C1', `&vcf ${FILTER} [&saw, &sub * .5]`, '&out map=sample [&tune * &vcf * .4]');

const compiled = (text: string) => compileSource(text);
const messages = (text: string) => compiled(text).diagnostics.map((d) => `${d.severity}: ${d.message}`);
/** What plays in the first four seconds, as it sounds: onset, length, voice, pitch, gains, levels, moving parameters (its voice's and its instruments'). */
const sounded = (text: string) => {
  const r = compiled(text);
  expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  return eventsBetween(plan(r, codeShifts(r), r.off), 0, 4).map((e) => JSON.stringify([e.at, e.dur, e.voice, e.freq, e.gains, e.levels, moving(e)]));
};
/** A cell's fixed sound parameters: what its own line writes. */
const voice = (text: string, name: string) => ({ params: compiled(text).cells.get(name)!.params });
/** A note's moving parameters, its voice's and those of the instruments it plays through. */
const moving = (e: Played) => Object.assign({}, e.params, ...(e.through ?? []).map((x) => x.params));

describe("an instrument's sound parameters are its voices' (decision 067)", () => {
  it('a filter after a mix plays what the filter on each voice plays', () => {
    expect(messages(PATCH)).toEqual([]);
    expect(sounded(PATCH)).toEqual(sounded(FLAT));
    // (the voice's cell stays as its line writes it: what the instrument does is the instrument's)
    expect(voice(PATCH, 'saw').params).toEqual({ s: 'saw' });
  });

  it('renders as the flat text, its filter a stage after each voice, its echo one echo of their sum', () => {
    const [flat, patch] = [audio(FLAT), audio(PATCH)];
    expect(patch.diagnostics).toEqual([]);
    // (the filters sample for sample; the echo of the sum is the sum of the echoes but for its rounding: within 1e-7, -140 dB)
    for (const c of [0, 1])
      for (let i = 0; i < flat.mix[c]!.length; i++) if (Math.abs(patch.mix[c]![i]! - flat.mix[c]![i]!) > 1e-7) expect([c, i, patch.mix[c]![i]]).toEqual([c, i, flat.mix[c]![i]]);
    const dry = (t: string) => audio(t.replaceAll(' delay=.3 delaytime=&bar*3/16', ''));
    for (const c of [0, 1]) expect(dry(PATCH).mix[c]).toEqual(dry(FLAT).mix[c]);
  });

  it('nests: a VCA after a VCF after a mix', () => {
    const nested = lines(PATCH.replace('&out map=sample [&tune * &vcf * .4]', ''), '&amp [&(map=adsr .01 .1 .6 .1) * &vcf]', '&out map=sample [&tune * &amp * .4]');
    expect(messages(nested)).toEqual([]);
    expect(eventsBetween(plan(compiled(nested), codeShifts(compiled(nested))), 0, 4).map((e) => JSON.stringify(moving(e)))).toEqual(
      eventsBetween(plan(compiled(FLAT), codeShifts(compiled(FLAT))), 0, 4).map((e) => JSON.stringify(moving(e))),
    );
  });

  it('a filter on an instrument whose line carries fixed sound parameters too is played, not dropped (#424)', () => {
    const text = lines(BASE, '&saw s=saw loop=C2', '&vcf delay=.3 lpf=70..4800 * &eg lpq=8 [&saw]', '&out map=sample [&tune * &vcf * .4]');
    expect(messages(text)).toEqual([]);
    const notes = eventsBetween(plan(compiled(text), codeShifts(compiled(text))), 0, 1);
    expect(notes.length).toBeGreaterThan(0);
    for (const n of notes) expect(Object.keys(moving(n))).toContain('lpf');
    expect(apart(audio(text), audio(text.replace('delay=.3 ', '').replace('s=saw', 's=saw delay=.3')))).toBeLessThan(1e-6);
  });

  it('reaches a kit read through it, a gate playing it and the built-in card', () => {
    const kit = lines(
      BASE,
      '&bd note=36 s=sine loop=A1 env=&(map=adsr 0 .3 0 .1)',
      '&hh note=42 s=square loop=A5 env=&(map=adsr 0 .04 0 .02)',
      '&kit &bd &hh',
      '&beat over=&kit step=8n 0 1',
      '&bus hpf=300 [&beat * .5]',
      '&out map=sample [&bus]',
    );
    expect(messages(kit).filter((m) => !m.includes('&tune') && !m.includes('&eg') && !m.includes('&lfo'))).toEqual([]);
    /** Moved from the instrument's line to its voices', the filter does the same; left out, not. */
    const alike = (text: string, key: string, onto: RegExp) => {
      const bare = text.replace(` ${key}`, '');
      expect(apart(audio(text), audio(bare.replace(onto, (x) => `${x} ${key}`)))).toBeLessThan(1e-6);
      expect(apart(audio(text), audio(bare))).toBeGreaterThan(1e-3);
    };
    alike(kit, 'hpf=300', /s=(sine|square)/g);
    const gate = lines(BASE, '&saw s=saw loop=C2', '&vcf lpf=900 [&saw]', '&p play=&tune level=.4 &vcf');
    alike(gate, 'lpf=900', /s=saw/);
    const builtin = lines('&saw s=saw loop=C2', '&vcf lpf=900 [&saw]');
    expect(messages(builtin)).toEqual([]);
    alike(builtin, 'lpf=900', /s=saw/);
  });

  it('the graph draws an instrument’s parameter wires into the instrument, where they are written', () => {
    const g = writtenGraph(compiled(PATCH));
    const into = (port: string) => g.edges.filter((e) => e.port === port).map((e) => e.to);
    expect(into('lpf').every((t) => t === 'cell:vcf')).toBe(true);
    expect(into('lpf').length).toBeGreaterThan(0);
  });
});

/** A text rendered for its first second. */
const audio = (text: string, seconds = 1) => {
  const r = compiled(text);
  expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  return pieceAudio(r, codeShifts(r), { seconds });
};
/** The largest difference between two renders' mixes. */
const apart = (a: ReturnType<typeof audio>, b: ReturnType<typeof audio>) => {
  let d = 0;
  for (const c of [0, 1] as const) for (let i = 0; i < a.mix[c].length; i++) d = Math.max(d, Math.abs(a.mix[c][i]! - (b.mix[c][i] ?? 0)));
  return d;
};

describe('an instrument is a module after its voices, with its own stage (#432)', () => {
  it('a note says the instruments it plays through, the innermost first, with their moving parameters', () => {
    const nested = lines(PATCH.replace('&out map=sample [&tune * &vcf * .4]', ''), '&amp pan=.3 [&(map=adsr .01 .1 .6 .1) * &vcf]', '&out map=sample [&tune * &amp * .4]');
    const [n] = eventsBetween(plan(compiled(nested), codeShifts(compiled(nested))), 0, 0.1);
    expect(n!.through?.map((x) => x.instrument)).toEqual(['vcf', 'amp']);
    expect(Object.keys(n!.through![0]!.params ?? {}).sort()).toEqual(['lpf']);
    // (a mix with no sound parameter of its own is no stage)
    expect(eventsBetween(plan(compiled(FLAT), codeShifts(compiled(FLAT))), 0, 0.1)[0]!.through).toBeUndefined();
  });

  it('a parameter on both the voice and its instrument: the two in series, as two instruments one after the other', () => {
    const both = lines(BASE, '&saw s=saw loop=C2 lpf=3000', '&vcf lpf=800 [&saw]', '&out map=sample [&tune * &vcf * .4]');
    const chain = lines(BASE, '&saw s=saw loop=C2', '&bright lpf=3000 [&saw]', '&vcf lpf=800 [&bright]', '&out map=sample [&tune * &vcf * .4]');
    expect(messages(both)).toEqual([]);
    expect(messages(chain)).toEqual([]);
    expect(voice(both, 'saw').params.lpf).toBe(3000);
    expect(apart(audio(both), audio(chain))).toBeLessThan(1e-6);
    const one = lines(BASE, '&saw s=saw loop=C2 lpf=800', '&out map=sample [&tune * &saw * .4]');
    expect(apart(audio(both), audio(one))).toBeGreaterThan(1e-3);
  });

  it('a voice played through the instrument and without it: each way as written', () => {
    const text = lines(BASE, '&saw s=saw loop=C2', '&vcf lpf=900 [&saw]', '&out map=sample [&tune * &vcf * .4, &tune * &saw * .1]');
    const two = lines(BASE, '&saw s=saw loop=C2', '&dark s=saw loop=C2 lpf=900', '&out map=sample [&tune * &dark * .4, &tune * &saw * .1]');
    expect(messages(text)).toEqual([]);
    expect(apart(audio(text), audio(two))).toBeLessThan(1e-6);
  });

  it('pan= on an instrument is a balance after the voice’s, in the notes’ gains', () => {
    const gains = (text: string) => eventsBetween(plan(compiled(text), codeShifts(compiled(text))), 0, 0.1)[0]!.gains;
    expect(gains(lines(BASE, '&saw s=saw loop=C2', '&ins pan=.1 [&saw]', '&out map=sample [&tune * &ins]'))).toEqual(
      gains(lines(BASE, '&saw s=saw loop=C2 pan=.1', '&out map=sample [&tune * &saw]')),
    );
    const [l, r] = gains(lines(BASE, '&saw s=saw loop=C2 pan=.25', '&ins pan=.75 [&saw]', '&out map=sample [&tune * &ins]'));
    expect([l, r]).toEqual([0.5, 0.5]);
  });

  it("grit on an instrument is on its voices' sum, and rendered: nothing said by the compiler or the render", () => {
    const text = lines(BASE, '&saw s=saw loop=C2', '&vcf distort=.5 lpf=900 [&saw]', '&out map=sample [&tune * &vcf * .4]');
    expect(messages(text)).toEqual([]);
    expect(audio(text).diagnostics).toEqual([]);
  });

  it('what isn’t a processor is a voice’s: an error on an instrument', () => {
    const text = lines(BASE, '&saw s=saw loop=C2', '&vcf crush=8 s=tri [&saw]', '&out map=sample [&tune * &vcf * .4]');
    expect(messages(text)).toContain("error: s= is a voice's: an instrument (&vcf) processes what its voices play, with lpf= hpf= distort= compressor= …; put s= on a voice");
  });
});
