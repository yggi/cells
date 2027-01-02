// What a synth patch can do (decision 156, #1340, #1231): a filter that follows its note, two voices multiplied, a
// three-band equalizer and the knobs that turn live, each measured on the sound it renders.
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { instrumentOf } from './instrument';
import { codeShifts } from './program';
import { eventsBetween, plan } from './realize';
import { createRenderer } from './render';

const RATE = 48000;
const TAIL = '&out map=sample [&n * &x]';
const compiled = (text: string) => {
  const r = compileSource(text);
  expect(
    r.diagnostics.filter((d) => d.severity !== 'info').map((d) => d.message),
    text,
  ).toEqual([]);
  return r;
};
const errors = (text: string) =>
  compileSource(text)
    .diagnostics.filter((d) => d.severity === 'error')
    .map((d) => d.message)
    .join(' ');
/** A text's left channel, knobs turned on it (cell, value, second), rendered in chunks of the sizes given. */
const rendered = (text: string, seconds = 1, turns: readonly (readonly [string, number, number])[] = [], sizes: readonly number[] = [RATE]) => {
  const r = compiled(text);
  const rr = createRenderer(r, codeShifts(r), { sampleRate: RATE });
  rr.add(eventsBetween(plan(r, codeShifts(r)), 0, seconds, true, { until: seconds }));
  for (const [cell, value, at] of turns) expect(rr.knob(cell, value, at), cell).toBe(true);
  const out = new Float32Array(Math.round(seconds * RATE));
  for (let at = 0, i = 0; at < out.length; i++) {
    const n = Math.min(out.length - at, sizes[i % sizes.length]!);
    out.set(rr.render(n).mix[0], at);
    at += n;
  }
  return out;
};
const alike = (a: Float32Array, b: Float32Array) => a.length === b.length && a.every((v, i) => v === b[i]);
const db = (a: number, b: number) => 20 * Math.log10(a / b);
/** How far apart two sounds are at their worst sample, dB under the louder's peak. */
const apart = (a: Float32Array, b: Float32Array) => {
  let [worst, peak] = [0, 0];
  for (let i = 0; i < a.length; i++) {
    worst = Math.max(worst, Math.abs(a[i]! - b[i]!));
    peak = Math.max(peak, Math.abs(a[i]!), Math.abs(b[i]!));
  }
  return worst === 0 ? -Infinity : db(worst, peak);
};
/** The amplitude of a frequency in a sound, over a Hann window of its frames [from, to). */
const level = (x: Float32Array, hz: number, from = RATE * 0.25, to = RATE * 0.75) => {
  let [re, im, sum] = [0, 0, 0];
  for (let i = from; i < to; i++) {
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * (i - from)) / (to - from));
    re += x[i]! * w * Math.cos((2 * Math.PI * hz * i) / RATE);
    im += x[i]! * w * Math.sin((2 * Math.PI * hz * i) / RATE);
    sum += w;
  }
  return (2 * Math.hypot(re, im)) / sum;
};
const text = (...lines: string[]) => [...lines, TAIL].join('\n');

describe('a filter follows its note (lpkey=, hpkey=, bpkey=)', () => {
  const FILTERS = [
    ['lpf', 'lpkey'],
    ['hpf', 'hpkey'],
    ['bpf', 'bpkey'],
  ] as const;
  const voice = (note: number, attrs: string) => text('&x s=saw loop=C4 ' + attrs, `&n step=1 ${note}`);
  const mix = (note: number, attrs: string) => text('&v s=saw loop=C4', '&w s=square loop=97.5hz', `&x ${attrs} [&v, &w * .5]`, `&n step=1 ${note}`);

  it.each(FILTERS)('%s: by all of it, twice as high an octave up and half as high an octave down, the written cutoff at the voice’s own pitch', (f, key) => {
    for (const of of [voice, mix])
      for (const [note, hz] of [
        [12, 1400],
        [0, 700],
        [-12, 350],
      ] as const)
        expect(apart(rendered(of(note, `${f}=700 ${key}=1`)), rendered(of(note, `${f}=${hz}`))), `${note}`).toBeLessThan(-100);
  });
  it.each(FILTERS)('%s: by a share of it, that share of the octaves; by none, as today', (f, key) => {
    for (const of of [voice, mix]) {
      expect(apart(rendered(of(12, `${f}=700 ${key}=.5`)), rendered(of(12, `${f}=${700 * Math.SQRT2}`)))).toBeLessThan(-80);
      expect(alike(rendered(of(12, `${f}=700 ${key}=0`)), rendered(of(12, `${f}=700`)))).toBe(true);
    }
  });
  it('multiplies what else moves the cutoff: a line, an envelope, a knob', () => {
    const moved = (range: string, key = '') => text(`&x s=saw lpf=${range} * &e ${key}`, `&y s=saw`, '&e map=adsr .1 .2 .3 .1', '&n step=1 12').replace('\n&y s=saw', '');
    expect(apart(rendered(moved('200..3000', 'lpkey=1')), rendered(moved('400..6000')))).toBeLessThan(-100);
    const knob = (range: string, key = '') => text(`&x s=saw lpf=${range} * &k ${key}`, '&k .5', '&n step=1 12');
    expect(apart(rendered(knob('200..3000', 'lpkey=1'), 1, [['k', 0.8, 0.4]]), rendered(knob('400..6000'), 1, [['k', 0.8, 0.4]]))).toBeLessThan(-100);
  });
  it('each note moves it from where it starts, a live free() from where it is set; in chunks as whole', () => {
    const line = (attrs: string) => text('&x s=saw env=&(map=adsr 0 0 1 .001) ' + attrs, '&n step=4 0 12 -12 7');
    const keyed = rendered(line('lpf=700 lpkey=1'));
    const stepped = rendered(text('&x s=saw env=&(map=adsr 0 0 1 .001) lpf=&c', '&c step=4 700 1400 350 1048.79', '&n step=4 0 12 -12 7'));
    expect(apart(keyed, stepped)).toBeLessThan(-80);
    expect(alike(rendered(line('lpf=700 lpkey=1'), 1, [], [1, 31, 777]), keyed)).toBe(true);
    const set = (attrs: string, value: number) => {
      const r = compiled(text('&x s=saw ' + attrs, '&n step=1 12'));
      const rr = createRenderer(r, codeShifts(r), { sampleRate: RATE });
      rr.add(eventsBetween(plan(r, codeShifts(r)), 0, 1, true, { until: 1 }));
      expect(rr.set(rr.live[0]!, value, 0.5)).toBe(true);
      return rr.render(RATE).mix[0];
    };
    expect(apart(set('lpf=free(700, 20..20000) lpkey=1', 1000), set('lpf=free(1400, 20..20000)', 2000))).toBeLessThan(-100);
  });
});

describe('a three-band equalizer (low=, mid=, high=)', () => {
  const sine = (attrs: string, hz: number, where = '') => text(`&v s=sine loop=${hz}hz ${attrs}`, `&x ${where} [&v]`, '&n step=1 0');
  const gain = (attrs: string, hz: number, at: 'voice' | 'mix') =>
    db(level(rendered(at === 'voice' ? sine(attrs, hz) : sine('', hz, attrs)), hz), level(rendered(sine('', hz)), hz));
  it('raises and cuts by what it says, where it says: a shelf its whole side and half at its turn, a peak its centre', () => {
    for (const at of ['voice', 'mix'] as const)
      for (const by of [-15, 12]) {
        for (const lowf of [140, 880]) {
          expect(gain(`low=${by} lowf=${lowf}`, lowf / 10, at)).toBeCloseTo(by, 0);
          expect(gain(`low=${by} lowf=${lowf}`, lowf, at)).toBeCloseTo(by / 2, 1);
          expect(gain(`low=${by} lowf=${lowf}`, lowf * 12, at)).toBeCloseTo(0, 1);
        }
        for (const midf of [200, 2200, 8000]) {
          expect(gain(`mid=${by} midf=${midf} midq=2`, midf, at)).toBeCloseTo(by, 1);
          expect(gain(`mid=${by} midf=${midf} midq=8`, midf / 4, at)).toBeCloseTo(0, 0);
        }
        for (const highf of [650, 4400]) {
          expect(gain(`high=${by} highf=${highf}`, highf, at)).toBeCloseTo(by / 2, 1);
          expect(gain(`high=${by} highf=${highf}`, highf / 12, at)).toBeCloseTo(0, 1);
        }
        expect(gain(`high=${by} highf=650`, 9000, at)).toBeCloseTo(by, 0);
      }
  });
  it('at 0 dB it is not there, to the ear', () => {
    expect(apart(rendered(text('&x s=saw low=0 mid=0 high=0', '&n step=1 0')), rendered(text('&x s=saw', '&n step=1 0')))).toBeLessThan(-120);
  });
  it('on an instrument’s mix it comes after its distort=: what the grit adds is in it', () => {
    // (a 200 Hz tone distorted has a third harmonic, 600 Hz: a peak there raises it and leaves the grit as it was)
    const made = (eq: string) => rendered(sine('', 200, `distort=.5 ${eq}`));
    expect(db(level(made('mid=12 midf=600 midq=4'), 600), level(made(''), 600))).toBeCloseTo(12, 1);
  });
  it('its gains take a sign and move, by a line and by a knob', () => {
    const at = (attrs: string, turns: readonly (readonly [string, number, number])[] = []) =>
      level(rendered(text(`&x s=sine loop=100hz ${attrs}`, '&n step=1 0', '&g -6'), 1, turns), 100);
    expect(db(at('low=&g lowf=1000'), at(''))).toBeCloseTo(-6, 1);
    expect(db(at('low=&g lowf=1000', [['g', 9, 0]]), at(''))).toBeCloseTo(9, 1);
    expect(db(at('low=-12..12 * &g lowf=1000', [['g', 0.25, 0]]), at(''))).toBeCloseTo(-6, 1);
  });
});

describe('two voices multiplied (&a * &b)', () => {
  const two = (product: string, a = 's=sine loop=400hz', b = 's=sine loop=300hz', note = '0') =>
    text(`&a ${a}`, `&b ${b}`, '&e map=adsr 0 0 1 .01', `&x [&e * ${product}]`, `&n step=1 ${note}`);
  it('two sines give their sum and their difference, themselves at least 60 dB under', () => {
    const x = rendered(two('&a * &b'));
    expect(db(level(x, 700), level(x, 100))).toBeCloseTo(0, 1);
    for (const hz of [300, 400]) expect(db(level(x, hz), level(x, 100))).toBeLessThan(-60);
  });
  it('&a * &b and &b * &a are one sound, to the bit; in chunks as whole', () => {
    for (const [a, b] of [
      ['s=saw loop=C4', 's=square loop=G4'],
      ['s=white', 's=tri loop=C5'],
      ['s=saw loop=C4 pitch=0..12 * &(map=adsr 0 .2 0 0)', 's=sine loop=F4 fm=&(s=sine ratio=2) index=3'],
    ] as const) {
      expect(alike(rendered(two('&a * &b', a, b)), rendered(two('&b * &a', a, b)))).toBe(true);
      expect(alike(rendered(two('&a * &b', a, b), 1, [], [1, 31, 777]), rendered(two('&a * &b', a, b)))).toBe(true);
    }
  });
  it('the lower voice carries the note, in whatever order the lines and the product are written (L19)', () => {
    const heard = (lines: readonly string[]) => {
      const r = compiled(text(...lines, '&n step=1 12'));
      return eventsBetween(plan(r, codeShifts(r)), 0, 0.9).map((e) => [e.voice, +e.freq.toFixed(3), e.ring?.voice, +e.ring!.ratio.toFixed(6)]);
    };
    const [a, b] = ['&a s=sine loop=400hz', '&b s=sine loop=300hz'];
    for (const lines of [
      [a, b, '&x [&a * &b]'],
      [b, a, '&x [&a * &b]'],
      [a, b, '&x [&b * &a]'],
      [b, a, '&x [&b * &a]'],
    ])
      expect(heard(lines)).toEqual([['b', 600, 'a', 1.333333]]);
  });
  it('both follow the note', () => {
    const x = rendered(two('&a * &b', undefined, undefined, '12'));
    expect(db(level(x, 1400), level(x, 200))).toBeCloseTo(0, 1);
    expect(db(level(x, 700), level(x, 200))).toBeLessThan(-60);
  });
  it('a level of its own in a mix, beside the two alone', () => {
    const x = rendered(two('(&a * &b * .5 + &a * .25)'));
    const alone = rendered(two('&a * &b'));
    expect(level(x, 700) / level(alone, 700)).toBeCloseTo(0.5, 2);
    expect(level(x, 400)).toBeGreaterThan(0.01);
  });
  it('nothing folds back: two bright waves high up hold only the sums and differences of their harmonics', () => {
    const [f, g] = [2793.826, 3520];
    const x = rendered(two('&a * &b', `s=saw loop=${f}hz`, `s=square loop=${g}hz`));
    const real: number[] = [];
    for (let k = -60; k <= 60; k++) for (let m = -60; m <= 60; m++) real.push(Math.abs(k * f + m * g));
    for (let hz = 110; hz < 23900; hz += 101) if (!real.some((r) => Math.abs(r - hz) < 25)) expect(db(level(x, hz), level(x, g - f)), `${hz} Hz`).toBeLessThan(-70);
  });
  it('what acts on the sound is on the mix it is in, and a third voice, a mix or a processed voice in the product says so', () => {
    expect(errors(two('&a * &b', 's=saw lpf=800'))).toMatch(/&a has lpf=: write it on the mix they are in/);
    expect(errors(two('&a * &b', 's=saw env=&e'))).toMatch(/&a has an env=: multiply the two by it/);
    expect(errors(two('&a * &b * &c').replace('&e map', '&c s=saw\n&e map'))).toMatch(/Two sounds multiply, not three/);
    expect(errors(two('&a * &m').replace('&e map', '&m [&b * .5, &a * .2]\n&e map'))).toMatch(/&m is a mix/);
  });
});

describe('knobs turned live beyond a plain product (decision 123)', () => {
  const KNOBS = {
    'through a curve': ['&v s=saw lpf=20..20000 * &oct', '&oct map=&curve &k', '&curve 0 .01 .1 .4 1', '&x [&v]'],
    'with a depth and an offset': ['&v s=saw lpf=100..9000 * &amount', '&amount [&k * .5 + .2]', '&x [&v]'],
    'through a curve, with a depth and an offset': ['&v s=saw', '&x lpf=20..20000 * &oct [&v]', '&oct map=&curve [&k * .5 + .2]', '&curve 0 .01 .1 .4 1'],
    'alone, no range': ['&v s=saw lpf=&hz', '&hz [&k * 4000]', '&x [&v]'],
    'a voice’s level in an instrument’s mix': ['&v s=saw', '&w s=square loop=G4', '&x [&v * .4, &w * &k]'],
    'that level into a mix that distorts': ['&v s=saw', '&w s=square loop=G4', '&x distort=.4 lpf=3000 [&v * .4, &w * &k]'],
    'that level after the voice’s own grit': ['&v s=saw', '&w s=square distort=.5 compressor=-20', '&x [&v * .4, &w * &k]'],
    'an instrument’s own level, past its distort=': ['&v s=saw', '&inst distort=.4 [&v]', '&x [&inst * &k]'],
  };
  const piece = (lines: readonly string[], k: number) => text(...lines, `&k ${k}`, '&n step=2 0 7');
  it.each(Object.entries(KNOBS))('%s: turned from the start, the piece with it written; on a note that rings, heard from the next block; in chunks as whole', (_, lines) => {
    const still = rendered(piece(lines, 0.5));
    expect(apart(rendered(piece(lines, 0.5), 1, [['k', 0.8, 0]]), rendered(piece(lines, 0.8)))).toBeLessThan(-100);
    const turned = rendered(piece(lines, 0.5), 1, [['k', 0.8, 0.3]]);
    const at = Math.ceil((0.3 * RATE) / 32) * 32;
    expect(alike(turned.subarray(0, 0.3 * RATE), still.subarray(0, 0.3 * RATE))).toBe(true);
    expect(apart(turned.subarray(at, at + 480), still.subarray(at, at + 480))).toBeGreaterThan(-40);
    // (and it arrives where the piece with it written is)
    const [a, b] = [0.42 * RATE, 0.45 * RATE];
    expect(apart(turned.subarray(a, b), rendered(piece(lines, 0.8)).subarray(a, b))).toBeLessThan(-45);
    for (const sizes of [[32], [1, 31, 5000]]) expect(alike(rendered(piece(lines, 0.5), 1, [['k', 0.8, 0.3]], sizes), turned)).toBe(true);
  });
  it('an envelope’s time, a voice’s or a filter’s: heard from the next note', () => {
    for (const lines of [
      ['&v s=saw env=&e', '&x [&v]', '&e map=adsr attack=0..1*&k decay=.1 sustain=.5 release=.05'],
      ['&v s=saw lpf=200..6000 * &e', '&x [&v]', '&e map=adsr attack=0..1*&k decay=.1 sustain=.5 release=.05'],
    ]) {
      const still = rendered(piece(lines, 0.02));
      const other = rendered(piece(lines, 0.3));
      expect(apart(rendered(piece(lines, 0.02), 1, [['k', 0.3, 0]]), other)).toBeLessThan(-100);
      const turned = rendered(piece(lines, 0.02), 1, [['k', 0.3, 0.2]]);
      const next = RATE / 2;
      expect(alike(turned.subarray(0, next), still.subarray(0, next))).toBe(true);
      expect(apart(turned.subarray(next + 4800), other.subarray(next + 4800))).toBeLessThan(-60);
    }
  });
  it('carried by a takeover: a level turned stays turned', () => {
    const r = compiled(piece(KNOBS['that level into a mix that distorts'], 0.5));
    const events = eventsBetween(plan(r, codeShifts(r)), 0, 1, true, { until: 1 });
    const whole = createRenderer(r, codeShifts(r), { sampleRate: RATE });
    whole.add(events);
    whole.knob('k', 0.9, 0.1);
    const first = createRenderer(r, codeShifts(r), { sampleRate: RATE });
    first.add(events.filter((e) => e.at < 0.25));
    first.knob('k', 0.9, 0.1);
    first.render(RATE / 4);
    const second = createRenderer(r, codeShifts(r), { sampleRate: RATE, from: first });
    second.add(events.filter((e) => e.at >= 0.25));
    expect(apart(second.render((3 * RATE) / 4).mix[0], whole.render(RATE).mix[0].subarray(RATE / 4))).toBeLessThan(-100);
  });
  it('an instrument’s panel says which, and why not', () => {
    const panel = (...lines: string[]) => instrumentOf(['&x from (&k)', ...lines, '&k .5'].join('\n')).panel[0]!;
    for (const lines of Object.values(KNOBS)) expect(panel(...lines), lines.join(' | ')).toEqual({ name: 'k', value: 0.5, live: true });
    expect(panel('&x s=saw env=&e', '&e map=adsr attack=0..2*&k decay=.1 sustain=.5 release=.05')).toMatchObject({ live: true });
    expect(panel('&x s=saw lpf=200..4000 * &m', '&l ramp step=1 0 1', '&m [&l * .5 + &k]')).toMatchObject({
      live: false,
      why: expect.stringMatching(/together with a line that moves \(&m\)/) as string,
    });
    expect(panel('&x s=saw index=0..4 * &k fm=&o', '&o s=sine')).toMatchObject({ live: false, why: expect.stringMatching(/it moves index=/) as string });
    const zero = instrumentOf('&x from (&k)\n&x [&v, &w * &k]\n&v s=saw\n&w s=saw\n&k 0').panel[0]!;
    expect(zero).toMatchObject({ live: false, why: expect.stringMatching(/a level written 0/) as string });
  });
});
