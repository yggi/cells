// A value is a value (decision 151): every number that moves × every way a value is written. Each plays as the plain line of
// the same values does, or is an error that says what to write: none is silently another sound. Finite, so all of them.
import { describe, expect, it } from 'vitest';
import { MOVING_PARAMS, SENT_PARAMS } from './attributes';
import { pieceAudio } from './audioexport';
import { compileSource } from './compile';
import { codeShifts, DEFAULT_ENV } from './program';
import type { Sound } from './sounds';

const RATE = 8000;
const ENV = { ...DEFAULT_ENV, SAMPLE_RATE: RATE };

type Heard = { readonly mix: readonly Float32Array[]; readonly says: readonly string[] } | { readonly error: string };

/** A recording a second long, each quarter of it at a pitch of its own, so where it is read is heard. */
const RECORDING: Sound = { rate: RATE, channels: [Float32Array.from({ length: RATE }, (_, i) => Math.sin((i * (300 + 200 * Math.floor((4 * i) / RATE)) * 2 * Math.PI) / RATE))] };

const cache = new Map<string, Heard>();
const play = (text: string): Heard => {
  const known = cache.get(text);
  if (known) return known;
  const r = compileSource(text, ENV);
  const bad = r.diagnostics.find((d) => d.severity === 'error');
  let heard: Heard;
  if (bad) heard = { error: bad.message };
  else {
    const a = pieceAudio(r, codeShifts(r), { sampleRate: RATE, seconds: 2, tracks: 'mix', sounds: new Map([['take', RECORDING]]) });
    heard = { mix: a.mix, says: [...r.diagnostics.map((d) => d.message), ...a.diagnostics.map((d) => d.message)] };
  }
  cache.set(text, heard);
  return heard;
};

/** How far two renders are apart, dB under the first. */
const apart = (a: Heard, b: Heard): number => {
  if (!('mix' in a) || !('mix' in b)) return Infinity;
  let [all, off] = [1e-20, 0];
  a.mix.forEach((x, ch) =>
    x.forEach((v, i) => {
      all += v * v;
      off += (v - (b.mix[ch]![i] ?? 0)) ** 2;
    }),
  );
  return 10 * Math.log10(off / all + 1e-15);
};

const f = (x: number) => String(+x.toFixed(6));
const line = (vs: readonly number[]) => vs.map(f).join(' ');

/** A way to write the four values `vs`, a step each on `step`: what stands in the number's place, and the lines it needs. `level`: map=amp, where a line's sort is what its reader takes. */
type Way = (vs: readonly number[], step: string, level: string) => readonly [string, string];
const share = (vs: readonly number[]) => {
  const [lo, hi] = [Math.min(...vs), Math.max(...vs)];
  return { lo, hi, line: line(vs.map((x) => (x - lo) / (hi - lo))) };
};
const PLAIN: Way = (vs, step, level) => ['&k', `&k ${level}hold step=${step} ${line(vs)}`];
const WAYS: Readonly<Record<string, Way>> = {
  'an unnamed line': (vs, step, level) => [`&(${level}hold step=${step} ${line(vs)})`, ''],
  'a line of a line': (vs, step, level) => ['&k', `&a ${line(vs.slice(0, 2))}\n&k ${level}hold step=${step} &a ${line(vs.slice(2))}`],
  'a range': (vs, step) => [`${f(share(vs).lo)}..${f(share(vs).hi)} * &g`, `&g hold step=${step} ${share(vs).line}`],
  'a line turned': (vs, step, level) => ['&k[>>1]', `&k ${level}hold step=${step} ${line([vs[3]!, ...vs.slice(0, 3)])}`],
  'a table read': (vs, step, level) => ['&k', `&table ${level}${line(vs)}\n&k ${level}hold over=&table step=${step} 0 1 2 3`],
  'a cell scaled': (vs, step) => ['&k', `&a hold step=${step} ${line(vs.map((x) => x * 2))}\n&k [&a * .5]`],
  'a sum': (vs, step) => ['&k', `&g hold step=${step} ${share(vs).line}\n&k [&g * ${f(share(vs).hi - share(vs).lo)} + ${f(share(vs).lo)}]`],
  'a product of levels': (vs, step) => ['&k', `&a map=amp hold step=${step} ${line(vs.map((x, i) => (i % 2 ? x : x / 2)))}\n&b map=amp hold step=${step} 2 1 2 1\n&k [&a * &b]`],
  'a product of plain lines': (vs, step) => ['&k', `&a hold step=${step} ${line(vs.map((x, i) => (i % 2 ? x : x / 2)))}\n&b hold step=${step} 2 1 2 1\n&k [&a * &b]`],
};

/** A number that moves: four values it takes, and the piece around it. */
type Place = { readonly vs: readonly number[]; readonly text: (at: string, lines: string) => string; readonly step?: string; readonly level?: true };
const voice =
  (of: string, notes = '0 7 3 5') =>
  (at: string, lines: string) =>
    `&t step=2 ${notes}\n&v ${/\b(?:s|body)=/.test(of) ? '' : 's=saw '}loop=C3 ${of}${at}\n${lines}\n&out map=sample [&t * &v * .5]`;
const PARAMS: Readonly<Record<string, Place>> = {
  lpf: { vs: [300, 3000, 1200, 2000], text: voice('lpf=') },
  lpq: { vs: [2, 12, 6, 9], text: voice('lpf=900 lpq=') },
  hpf: { vs: [300, 3000, 1200, 2000], text: voice('hpf=') },
  hpq: { vs: [2, 12, 6, 9], text: voice('hpf=900 hpq=') },
  bpf: { vs: [300, 3000, 1200, 2000], text: voice('bpf=') },
  bpq: { vs: [1, 12, 6, 9], text: voice('bpf=900 bpq=') },
  low: { vs: [0, 12, 6, 9], text: voice('lowf=600 low=') },
  lowf: { vs: [60, 800, 200, 400], text: voice('low=-12 lowf=') },
  mid: { vs: [0, 12, 6, 9], text: voice('mid=') },
  midf: { vs: [300, 3000, 1200, 2000], text: voice('mid=12 midf=') },
  midq: { vs: [0.3, 8, 2, 4], text: voice('mid=12 midq=') },
  high: { vs: [0, 12, 6, 9], text: voice('highf=1500 high=') },
  highf: { vs: [700, 8000, 2000, 4000], text: voice('high=-12 highf=') },
  drive: { vs: [0.2, 3, 1, 2], text: voice('ftype=ladder lpf=900 drive=') },
  distort: { vs: [0.1, 2, 0.5, 1], text: voice('distort=') },
  crush: { vs: [3, 12, 5, 8], text: voice('crush=') },
  compressor: { vs: [-40, -10, -20, -30], text: voice('compressor=') },
  compressorRatio: { vs: [2, 20, 4, 8], text: voice('compressor=-40 compressorRatio=') },
  compressorKnee: { vs: [1, 40, 10, 20], text: voice('compressor=-20 compressorKnee=') },
  compressorAttack: { vs: [0.001, 0.2, 0.01, 0.05], text: voice('compressor=-40 compressorAttack=') },
  compressorRelease: { vs: [0.01, 0.9, 0.1, 0.4], text: voice('compressor=-40 env=&(map=adsr 0 .1 .1 .1) compressorRelease=') },
  room: { vs: [0.1, 1, 0.5, 0.8], text: voice('room=') },
  delay: { vs: [0.1, 1, 0.5, 0.8], text: voice('delaytime=.1 delay=') },
  delaytime: { vs: [0.05, 0.3, 0.1, 0.2], text: voice('delay=.7 delaytime=') },
  delayfeedback: { vs: [0.1, 0.8, 0.3, 0.6], text: voice('delay=.7 delaytime=.1 delayfeedback=') },
  pan: { vs: [0.1, 1, 0.5, 0.8], text: voice('pan=') },
  gain: { vs: [0.2, 1.5, 0.5, 0.8], text: voice('gain=') },
  glide: { vs: [0.01, 0.3, 0.1, 0.2], text: voice('glide=') },
  begin: { vs: [0, 0.75, 0.375, 0.1875], text: voice('s=sound(take) begin=') },
  end: { vs: [0.1, 0.4, 0.2, 0.3], text: voice('s=sound(take) end=') },
  index: { vs: [1, 5, 2, 3], text: (at, lines) => voice('fm=&op index=')(at, `&op s=sine ratio=2\n${lines}`) },
  ring: { vs: [0.3, 4, 1, 2], text: voice('body=bell ring=') },
  hard: { vs: [0.1, 1, 0.3, 0.6], text: voice('body=bell hard=') },
  pitch: { vs: [2, 12, 5, 7], text: voice('pitch=') },
  legato: { vs: [0.3, 1.4, 0.6, 1], text: (at, lines) => `&t step=2 legato=${at} 0 7 3 5\n&v s=saw loop=C3\n${lines}\n&out map=sample [&t * &v * .5]` },
};
const bar = (of: string) => (at: string, lines: string) =>
  `&bar meter("4/4") step=240bpm ${of}${at}\n&t step=8n 0 7 3 5 7 3 5 0\n&v s=saw loop=C3 env=&(map=adsr 0 .05 0 0)\n${lines}\n&out map=sample [&t * &v * .5]`;
const PLACES: Readonly<Record<string, Place>> = {
  ...Object.fromEntries(Object.entries(PARAMS).map(([k, p]) => [`${k}=`, p])),
  'attack=': { vs: [0.01, 0.4, 0.1, 0.2], text: (at, lines) => voice(`env=&(map=adsr attack=${at} decay=.1 sustain=.8 release=.05)`)('', lines) },
  'release=': { vs: [0.01, 0.4, 0.1, 0.2], text: (at, lines) => voice(`env=&(map=adsr attack=0 decay=.1 sustain=.8 release=${at})`, '0 ~ 3 ~')('', lines) },
  'level=': { vs: [0.2, 1.5, 0.5, 0.8], text: (at, lines) => `&t step=2 0 7 3 5\n&v s=saw loop=C3\n&o play=&t level=${at} &v\n${lines}\n&out map=sample [&o * .3]` },
  'a gain in a mix': { vs: [0.2, 1.5, 0.5, 0.8], level: true, text: (at, lines) => `&t step=2 0 7 3 5\n&v s=saw loop=C3\n${lines}\n&out map=sample [&t * &v * ${at} * .3]` },
  'swing=': { vs: [0.5, 0.7, 0.6, 0.65], step: '1m', text: bar('swing=8n:') },
  'bend=': { vs: [0.5, 2, 1, 1.5], step: '1m', text: (at, lines) => bar('bend=4n:&(27 23 26 24):')(at, lines) },
  'x*n': {
    vs: [1, 4, 2, 3],
    text: (at, lines) => `&t step=2 0*${at} 7*${at} 3*${at} 5*${at}\n&v s=saw loop=C3 env=&(map=adsr 0 .05 0 0)\n${lines}\n&out map=sample [&t * &v * .5]`,
  },
  'chance=': { vs: [0, 1, 0, 1], text: (at, lines) => `&t step=2 seed=3 chance=${at} 0? 7? 3? 5?\n&v s=saw loop=C3\n${lines}\n&out map=sample [&t * &v * .5]` },
};

// law L33
describe('a value is a value: every number that moves × every way a value is written (decision 151)', () => {
  it('holds every parameter that moves, and says which it leaves out', () => {
    // (what MIDI sends and what a performer reads isn't in the sound: `midicontrols.test.ts`, `perform.test.ts`)
    const left = [...MOVING_PARAMS].filter((k) => !PARAMS[k] && !SENT_PARAMS.has(k));
    expect(left.sort()).toEqual(['accents', 'licence']);
  });

  const outcomes = new Map<string, string>();
  for (const [name, { vs, text, step = '2', level }] of Object.entries(PLACES))
    it(`${name}: as its plain line plays, or an error that says what to write`, () => {
      const sort = level ? 'map=amp ' : '';
      const piece = (write: Way, of = vs) => {
        const [at, lines] = write(of, step, sort);
        // (a cell alone in delaytime= is its clock: what it holds is read by a range)
        return text(name === 'delaytime=' && at.startsWith('&') ? `0..1 * ${at}` : at, lines);
      };
      const plain = play(piece(PLAIN));
      expect(plain).not.toHaveProperty('error');
      // (and it moves: the line isn't its first value held)
      expect(apart(plain, play(piece(PLAIN, [vs[0]!, vs[0]!, vs[0]!, vs[0]!])))).toBeGreaterThan(-40);
      for (const [way, write] of Object.entries(WAYS)) {
        // (in a mix a plain line is a pitch, whatever the product, decision 006: no number is read there)
        if (level && way === 'a product of plain lines') continue;
        const heard = play(piece(write));
        // (a melody turned climbs a lap where it comes round, in pitch= as in the sum it is a term of)
        const [at, lines] = write(vs, step, sort);
        const as = name === 'pitch=' && way === 'a line turned' ? play(`&t step=2 0 7 3 5\n&v s=saw loop=C3\n${lines}\n&out map=sample [(&t + ${at}) * &v * .5]`) : plain;
        if ('error' in heard) outcomes.set(`${name} ${way}`, heard.error);
        else expect(apart(as, heard), `${way}: ${heard.says.join('; ') || 'nothing said'}`).toBeLessThan(-60);
      }
    });

  it('the errors, each naming what to write', () => {
    const by = new Map<string, string[]>();
    for (const [where, said] of outcomes) {
      const kind = /write map=amp on the lines it multiplies|a product of levels \(map=amp\)/.test(said)
        ? 'plain lines multiplied are notes: map=amp'
        : /`&g \[&k \* \.6 \+ \.2\]`/.test(said)
          ? 'a range is a cell of its own: &g [&k * .6 + .2]'
          : /write &m \[/.test(said)
            ? 'named alone: &m [&k[>>1] + 0]'
            : said;
      by.set(kind, [...(by.get(kind) ?? []), where]);
    }
    expect(Object.fromEntries(by)).toMatchInlineSnapshot(`
      {
        "a range is a cell of its own: &g [&k * .6 + .2]": [
          "a gain in a mix a range",
        ],
        "level=&k: &k is a melody, read through a table or spliced from notes, not a level: write map=amp on it, and it is its values": [
          "level= a line of a line",
          "level= a table read",
        ],
        "named alone: &m [&k[>>1] + 0]": [
          "x*n an unnamed line",
          "x*n a range",
          "x*n a line turned",
          "chance= an unnamed line",
          "chance= a range",
          "chance= a line turned",
        ],
        "plain lines multiplied are notes: map=amp": [
          "lpf= a product of plain lines",
          "lpq= a product of plain lines",
          "hpf= a product of plain lines",
          "hpq= a product of plain lines",
          "bpf= a product of plain lines",
          "bpq= a product of plain lines",
          "low= a product of plain lines",
          "lowf= a product of plain lines",
          "mid= a product of plain lines",
          "midf= a product of plain lines",
          "midq= a product of plain lines",
          "high= a product of plain lines",
          "highf= a product of plain lines",
          "drive= a product of plain lines",
          "distort= a product of plain lines",
          "crush= a product of plain lines",
          "compressor= a product of plain lines",
          "compressorRatio= a product of plain lines",
          "compressorKnee= a product of plain lines",
          "compressorAttack= a product of plain lines",
          "compressorRelease= a product of plain lines",
          "room= a product of plain lines",
          "delay= a product of plain lines",
          "delaytime= a product of plain lines",
          "delayfeedback= a product of plain lines",
          "pan= a product of plain lines",
          "gain= a product of plain lines",
          "glide= a product of plain lines",
          "begin= a product of plain lines",
          "end= a product of plain lines",
          "index= a product of plain lines",
          "ring= a product of plain lines",
          "hard= a product of plain lines",
          "pitch= a product of plain lines",
          "legato= a product of plain lines",
          "attack= a product of plain lines",
          "release= a product of plain lines",
          "level= a product of plain lines",
          "swing= a product of plain lines",
          "bend= a product of plain lines",
          "x*n a product of plain lines",
          "chance= a product of plain lines",
        ],
      }
    `);
  });

  it('a voice alone sounds at its own gain=, written or moved', () => {
    const alone = (gain: string) => play(`&k .5\n&v s=saw loop=C3 ${gain}\n&out map=sample [&v * .5]`);
    expect(apart(play('&v s=saw loop=C3\n&out map=sample [&v * .25]'), alone('gain=.5'))).toBeLessThan(-60);
    expect(apart(alone('gain=.5'), alone('gain=&k'))).toBeLessThan(-60);
  });
});
