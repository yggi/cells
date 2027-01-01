// A time is a time (decision 154, #1312): every way a length or a rate is written × every number that asks for one. Each
// plays as the plain number does, or is an error that says what to write: none is silently another. Finite, so all of them.
// Then what moves: a length under a tempo cells move, and a lap's rate.
import { describe, expect, it } from 'vitest';
import { CLOCKED_PARAMS, TIME_PARAMS, TIME_SLOTS } from './attributes';
import { pieceAudio } from './audioexport';
import { compileSource } from './compile';
import { decode, encode } from './core/bytecode';
import { toCore } from './core';
import { codeShifts, DEFAULT_ENV } from './program';
import { createPlayer } from './player';
import { eventsBetween, plan } from './realize';
import { withTake } from './take';

const RATE = 8000;
const ENV = { ...DEFAULT_ENV, SAMPLE_RATE: RATE };
type Heard = { readonly mix: readonly Float32Array[]; readonly says: readonly string[] } | { readonly error: string };
const cache = new Map<string, Heard>();
const play = (text: string, seconds = 4): Heard => {
  const known = cache.get(text);
  if (known) return known;
  const r = compileSource(text, ENV);
  const bad = r.diagnostics.find((d) => d.severity === 'error');
  const heard: Heard = bad
    ? { error: bad.message }
    : { mix: pieceAudio(r, codeShifts(r), { sampleRate: RATE, seconds, tracks: 'mix', sounds: new Map() }).mix, says: r.diagnostics.map((d) => d.message) };
  cache.set(text, heard);
  return heard;
};
/** How far two renders are apart, dB under the first. */
const apart = (a: Heard, b: Heard): number => {
  if (!('mix' in a) || !('mix' in b)) throw new Error('error' in a ? a.error : 'error' in b ? b.error : '');
  let [all, off] = [1e-20, 0];
  a.mix.forEach((x, ch) =>
    x.forEach((v, i) => {
      all += v * v;
      off += (v - (b.mix[ch]![i] ?? 0)) ** 2;
    }),
  );
  return 10 * Math.log10(off / all + 1e-15);
};

const BAR = '&bar meter("4/4") step=120bpm\n';
/** A quarter at 120 bpm, twice a second, half a second: what stands in the number's place, and the lines it needs. */
const WAYS: Readonly<Record<string, readonly [string, string]>> = {
  '4n': ['4n', ''],
  pulse: ['pulse', ''],
  '8n/2': ['8n/2', ''],
  '&bar:4n': ['&bar:4n', ''],
  '&bar': ['&bar', ''],
  '&bar*2/2': ['&bar*2/2', ''],
  'cycle(&two)': ['cycle(&two)', '&two step=8n 0 0\n'],
  'a rate alone': ['&q', '&q step=120bpm\n'],
  'a tap alone': ['&q', '&q step=4n\n'],
  'a line on a tap': ['&q', '&q step=4n 0 0 0 0\n'],
  'a line at a rate': ['&q', '&q step=2 0 0\n'],
  '120bpm': ['120bpm', ''],
  '2hz': ['2hz', ''],
  '.5s': ['.5s', ''],
  '500ms': ['500ms', ''],
  '4n*free(1, .5..2)': ['4n*free(1, .5..2)', ''],
};
const voice =
  (of: string, notes = '0 7 3 5') =>
  (x: string) =>
    `&t step=1 ${notes}\n&v ${of.includes('body=') ? '' : 's=saw '}loop=C3 ${of.replace('?', x)}\n&out map=sample [&t * &v * .5]`;
const wave = (of: string) => (x: string) => `&l ${of} loop=${x} 0 1 .5 .2\n&t step=1 0 7 3 5\n&v s=saw loop=C3 lpf=300..3000 * &l\n&out map=sample [&t * &v]`;
const tape = (of: string) => (x: string) => `&t step=1 0 7 3 5\n&v s=saw loop=C3\n&dry [&t * &v]\n&tape write=&dry erase=0 ${of.replace('?', x)}\n&out map=sample [&h]`;
const PLACES: Readonly<Record<string, (x: string) => string>> = {
  'step=': (x) => `&t step=${x} 0 7 3 5\n&v s=saw loop=C3\n&out map=sample [&t * &v]`,
  'loop=': (x) => `&t loop=${x} 0 7 3 5\n&v s=saw loop=C3\n&out map=sample [&t * &v]`,
  'hold loop=': wave('hold'),
  'ramp loop=': wave('ramp'),
  'delaytime=': voice('delay=.5 delaytime=?'),
  'glide=': voice('glide=?'),
  'attack=': voice('env=&(map=adsr attack=? decay=.01 sustain=1 release=.1)'),
  'decay=': voice('env=&(map=adsr attack=.01 decay=? sustain=0 release=.1)'),
  'release=': voice('env=&(map=adsr attack=.01 decay=.01 sustain=1 release=?)', '0 ~ 3 ~'),
  'an attack in order': voice('env=&(map=adsr ? .01 1 .1)'),
  'a decay in order': voice('env=&(map=adsr .01 ? 0 .1)'),
  'a release in order': voice('env=&(map=adsr .01 .01 1 ?)', '0 ~ 3 ~'),
  'compressorAttack=': voice('compressor=-40:8 compressorAttack=?'),
  'compressorRelease=': voice('compressor=-40:8 env=&(map=adsr 0 .1 .1 .1) compressorRelease=?'),
  'ring=': voice('body=bell ring=?'),
  'length=': tape('length=?\n&h read=&tape at=.25'),
  'at=': tape('\n&h read=&tape at=?'),
};
const rate = (place: string) => /step=|loop=/.test(place);

// law L35
describe('a time is a time: every way it is written × every number that asks for one (decision 154)', () => {
  it('holds every length', () => {
    const slots = [...TIME_SLOTS].map((k) => `${k}=`);
    expect(
      Object.keys(PLACES)
        .filter((p) => p.endsWith('=') && !rate(p))
        .sort(),
    ).toEqual([...[...TIME_PARAMS].map((k) => `${k}=`), ...slots].sort());
  });

  const errors: Record<string, string[]> = {};
  for (const [place, text] of Object.entries(PLACES))
    it(`${place}: as the plain number plays, or an error that says what to write`, () => {
      const key = place.replace(/=$/, '');
      const plain = play(BAR + text(rate(place) ? '2' : '.5'));
      // (and it is heard: another number isn't the same sound)
      expect(apart(plain, play(BAR + text(rate(place) ? '3' : '.25')))).toBeGreaterThan(-45);
      for (const [way, [at, lines]] of Object.entries(WAYS)) {
        const heard = play(BAR + lines + text(at));
        if ('error' in heard) (errors[way] ??= []).push(place);
        // (a cell that holds values is those, decision 151, but where a cell alone is its clock)
        else if (way.startsWith('a line') && !rate(place) && !CLOCKED_PARAMS.has(key)) expect(apart(plain, heard), way).toBeGreaterThan(-45);
        else expect(apart(plain, heard), `${way}: ${heard.says.join('; ') || 'nothing said'}`).toBeLessThan(-60);
      }
    });

  it('the errors: a length where a rate is asked, a meter’s own steps, milliseconds, a line in an envelope’s order', () => {
    expect(errors).toMatchInlineSnapshot(`
      {
        "&bar": [
          "step=",
          "an attack in order",
          "a decay in order",
          "a release in order",
        ],
        "&bar*2/2": [
          "step=",
        ],
        ".5s": [
          "step=",
          "loop=",
          "hold loop=",
          "ramp loop=",
        ],
        "500ms": [
          "step=",
          "loop=",
          "hold loop=",
          "ramp loop=",
          "delaytime=",
          "glide=",
          "attack=",
          "decay=",
          "release=",
          "an attack in order",
          "a decay in order",
          "a release in order",
          "compressorAttack=",
          "compressorRelease=",
          "ring=",
          "length=",
          "at=",
        ],
        "a line at a rate": [
          "an attack in order",
          "a decay in order",
          "a release in order",
        ],
        "a line on a tap": [
          "an attack in order",
          "a decay in order",
          "a release in order",
        ],
        "a rate alone": [
          "an attack in order",
          "a decay in order",
          "a release in order",
        ],
        "a tap alone": [
          "an attack in order",
          "a decay in order",
          "a release in order",
        ],
      }
    `);
  });

  it('says what to write', () => {
    const said = (text: string) => (play(BAR + text) as { error: string }).error;
    expect(said(PLACES['step=']!('.5s'))).toBe('step=.5s is a length, and step= is how often: step=2, times a second');
    expect(said(PLACES['loop=']!('500ms'))).toBe('loop=500ms is a length, and loop= is how often: loop=2, times a second');
    expect(said(PLACES['glide=']!('500ms'))).toBe("glide=500ms is no length: seconds (glide=0.5), a note value (glide=8n) or a rate's turn (glide=120bpm)");
  });
});

/** Each note's start and pitch, to the tenth of a millisecond. */
const notes = (text: string, seconds = 8) => {
  const r = compileSource(text);
  expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  return eventsBetween(plan(r, codeShifts(r)), 0, seconds, true).map((e) => [+e.at.toFixed(4), Math.round(12 * Math.log2(e.freq / 261.6256))]);
};

describe('a lap of the bar', () => {
  const line = (of: string, meter = 'meter("4/4") step=120bpm') => `&bar ${meter}\n&t ${of}\n&v s=saw loop=C4\n&out map=sample [&t * &v]`;
  it('is the line’s steps in it: loop=1m on eight is step=1m*8, swung alike', () => {
    for (const meter of ['meter("4/4") step=120bpm', 'meter("3/4") step=100bpm', 'meter("4/4") step=120bpm swing=8n:2/3', 'meter("7/8") step=90bpm'])
      expect(notes(line('loop=1m 0 1 2 3 4 5 6 7', meter))).toEqual(notes(line('step=1m*8 0 1 2 3 4 5 6 7', meter)));
    expect(notes(line('loop=1m/2 0 1 2 3'))).toEqual(notes(line('step=2n 0 1 2 3')));
  });
  it('meets loop=cycle(&bar) where the bar is straight', () => {
    expect(notes(line('loop=1m 0 1 2'))).toEqual(notes(line('loop=cycle(&bar) 0 1 2')));
  });
});

describe('a lap’s rate moved by cells', () => {
  it('is its steps’ rate moved', () => {
    const at = (of: string) => `&k hold step=1 0 1\n&t ${of} 0 2 4 5\n&v s=saw loop=C4\n&out map=sample [&t * &v]`;
    expect(notes(at('loop=.5..1 * &k'))).toEqual(notes(at('step=2..4 * &k')));
    expect(notes(at('loop=.5..1 * &k'))).not.toEqual(notes(at('loop=.5')));
  });
});

describe('a length follows a tempo cells move', () => {
  const MOVING = '&bar meter("4/4") step=60..120bpm * &k\n&k hold step=1m 0 1\n';
  // (the first bar at 60, four seconds; the second at 120)
  it('is read at the tempo in force', () => {
    const r = compileSource(`${MOVING}&t step=1m 0 7\n&v s=saw loop=C4 env=&(map=adsr .01 8n 0 16n) compressor=-20 compressorRelease=16n\n&out map=sample [&t * &v]`);
    expect(r.diagnostics.map((d) => d.message)).toEqual([]);
    const [a, b] = eventsBetween(plan(r, codeShifts(r)), 0, 8, true);
    expect(a!.env).toEqual({ attack: 0.01, decay: 0.5, sustain: 0, release: 0.25 });
    expect(b!.env).toEqual({ attack: 0.01, decay: 0.25, sustain: 0, release: 0.125 });
    expect([a, b].map((e) => e!.params!.compressorRelease)).toEqual([
      { kind: 'points', points: [{ at: 0, value: 0.25 }] },
      { kind: 'points', points: [{ at: 4, value: 0.125 }] },
    ]);
  });
  it('moves inside a note where the tempo does', () => {
    const r = compileSource(`${MOVING}&t step=1m/2 0\n&v s=saw loop=C4 delay=.5 delaytime=8n\n&out map=sample [&t * &v]`);
    const [e] = eventsBetween(plan(r, codeShifts(r)), 0, 4, true);
    expect(e!.params!.delaytime).toEqual({
      kind: 'points',
      points: [
        { at: 0, value: 0.5 },
        { at: 4, value: 0.25 },
        { at: 6, value: 0.5 },
      ],
    });
  });
  it('a run of slides is placed at the tempo its first note starts in, its slides too (#1118)', () => {
    const r = compileSource(`${MOVING}&t step=1m 0 7\n&v s=saw loop=C4 glide=4n\n&out map=sample [&t * &v]`);
    const [e] = eventsBetween(plan(r, codeShifts(r)), 0, 8, true);
    expect(e!.bends.slice(0, 4)).toEqual([
      { at: 4, cents: 0 },
      { at: 5, cents: 700, ramp: true },
      { at: 8, cents: 700 },
      { at: 9, cents: 0, ramp: true },
    ]);
  });
  it('sounds as the seconds do bar by bar', () => {
    const text = (x: string) => `${MOVING}&s hold step=1m .5 .25\n&t step=1m 0 7\n&v s=saw loop=C3 env=&(map=adsr .01 .1 0 .02) delay=.6 delaytime=${x}\n&out map=sample [&t * &v]`;
    expect(apart(play(text('0..1 * &s'), 6), play(text('8n'), 6))).toBeLessThan(-60);
    expect(apart(play(text('.5'), 6), play(text('8n'), 6))).toBeGreaterThan(-40);
  });
  it('follows a tempo cell, a line’s own rate and a derived meter', () => {
    const decays = (lines: string, of: string) => {
      const r = compileSource(`${lines}\n&t step=1 0 0 0 0 0 0\n&v s=saw loop=C4 env=&(map=adsr 0 ${of} 0 0)\n&out map=sample [&t * &v]`);
      expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
      return eventsBetween(plan(r, codeShifts(r)), 0, 6, true).map((e) => +e.env!.decay.toFixed(4));
    };
    const k = '&k hold step=.25 0 1';
    const slow = [0.5, 0.5, 0.5, 0.5, 0.25, 0.25];
    expect(decays(`&bar meter("4/4") step=&tempo\n&tempo step=60..120bpm * &k\n${k}`, '8n')).toEqual(slow);
    expect(decays(`&bar meter("4/4") step=&tempo\n&tempo step=60..120bpm * &k\n${k}`, '&tempo*2')).toEqual(slow);
    expect(decays(`&line step=2..4 * &k 0 0\n${k}`, 'cycle(&line)*2')).toEqual(slow);
    expect(decays(`&bar meter("4/4") step=60..120bpm * &k\n&waltz meter("3/4") step=beat\n&w step=&waltz:4n 0\n${k}`, '&waltz:8n')).toEqual(slow);
  });
  it('a take of a tempo keeps a slide and an envelope in note values, and says an echo isn’t written (#1120)', () => {
    const text = (of: string) => `&bar meter("4/4") step=free(120bpm, 60..180)\n&t step=8n 0 3 7 5\n&v s=saw loop=C3 ${of}\n&out map=sample [&t * &v * .5]`;
    const at = (2048 * 12) / RATE;
    const taken = (of: string) => withTake(text(of), compileSource(text(of), ENV), { frees: new Map([[0, [{ at, value: 84 }]]]) }, { seconds: 6 });
    for (const of of ['glide=16n', 'env=&(map=adsr .01 8n 0 16n)']) {
      const take = taken(of);
      expect(take.problems, of).toEqual([]);
      const performed = (source: string, set: boolean) => {
        const p = createPlayer({ env: ENV });
        expect(p.load(source, 0).ok).toBe(true);
        const before = p.render(at * RATE).mix;
        if (set) expect(p.set(0, 84, at)).toBeTruthy();
        const after = p.render(3 * RATE).mix;
        return { mix: before.map((x, ch) => Float32Array.from([...x, ...after[ch]!])), says: [] };
      };
      expect(apart(performed(text(of), true), performed(take.text, false)), of).toBeLessThan(-80);
    }
    expect(taken('delay=.5 delaytime=8n').problems).toEqual([expect.stringMatching(/moves delaytime= on &v too/)]);
  });
  it('says what stays: a tape and its heads', () => {
    const r = compileSource(`${MOVING}&t step=1 0\n&v s=saw loop=C3\n&dry [&t * &v]\n&tape write=&dry\n&h read=&tape at=8n\n&out map=sample [&h]`);
    expect(r.diagnostics.map((d) => d.message)).toEqual([expect.stringMatching(/^at= is a time of a tempo that cells move, and stays as long as it is at the start/)]);
  });
});

describe('the core and its bytecode keep every time', () => {
  // (a case a place: all in one took 23 s on a slow machine, past a test's 20, 2027-01-01)
  it.each(Object.entries(PLACES))('each text plays as it did, decoded: %s', (place, text) => {
    const cored = (source: string) => play(decode(encode(toCore(source).source)));
    const plain = cored(BAR + text(rate(place) ? '2' : '.5'));
    for (const way of ['8n/2', '&bar:4n', 'cycle(&two)', 'a rate alone', '120bpm']) {
      const [at, lines] = WAYS[way]!;
      const source = BAR + lines + text(at);
      if ('error' in play(source)) continue;
      expect(apart(plain, cored(source)), `${place} ${way}`).toBeLessThan(-60);
    }
  });
});
