import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { ATTRIBUTES, PARAMS, VOICE_PARAMS, nearestAttribute } from './attributes';
import { compileSource } from './compile';
import { parse } from './parser';

describe('the attribute table', () => {
  test('the parser reads every attribute in it', () => {
    for (const k of Object.keys(ATTRIBUTES)) {
      const ms = parse(`&a ${k}=1`).diagnostics.map((d) => d.message);
      expect(
        ms.filter((m) => m.startsWith('Unknown attribute')),
        k,
      ).toEqual([]);
    }
  });

  test('… and nothing else (the retired ones say what replaced them)', () => {
    expect(parse('&a attack=1').diagnostics[0].message).toMatch(/attack= is gone/);
    expect(parse('&a fmh=1').diagnostics[0].message).toMatch(/^Unknown attribute fmh=/);
  });

  test('every attribute is written as key= on the page that documents it', () => {
    const pages = new Map<string, string>();
    for (const [k, a] of Object.entries(ATTRIBUTES)) {
      if (!pages.has(a.doc)) pages.set(a.doc, readFileSync(`docs/language/${a.doc}`, 'utf8'));
      const name = a.family ?? k;
      expect(pages.get(a.doc), `${name}= in docs/language/${a.doc}`).toMatch(new RegExp(`(^|[^A-Za-z])${name}=`));
    }
  });

  test('sound parameters make a voice; a physical cell’s make none', () => {
    // (what MIDI sends of a voice, decision 125: its program, its bank, a controller by number, cc0= to cc119=)
    expect([...VOICE_PARAMS].filter((k) => !PARAMS[k]!.family).sort()).toEqual(
      [
        's',
        'begin',
        'end',
        'root',
        'lpf',
        'lpq',
        'hpf',
        'hpq',
        'bpf',
        'bpq',
        'lpkey',
        'hpkey',
        'bpkey',
        'low',
        'lowf',
        'mid',
        'midf',
        'midq',
        'high',
        'highf',
        'ftype',
        'room',
        'delay',
        'delaytime',
        'delayfeedback',
        'pan',
        'distort',
        'crush',
        'compressor',
        'compressorRatio',
        'compressorkey',
        'compressorKnee',
        'compressorAttack',
        'compressorRelease',
        'fm',
        'ratio',
        'index',
        'body',
        'ring',
        'hard',
        'program',
        'bank',
      ].sort(),
    );
    expect([...VOICE_PARAMS].filter((k) => PARAMS[k]!.family === 'ccN')).toHaveLength(120);
    expect(Object.keys(PARAMS).length).toBe(89 + 2 + 120);
  });

  test('a misspelling finds its nearest attribute', () => {
    expect(nearestAttribute('stpe')).toBe('step');
    expect(nearestAttribute('lpff')).toBe('lpf');
    expect(nearestAttribute('delaytme')).toBe('delaytime');
    expect(nearestAttribute('qqqqqq')).toBe(null);
    // (a controller only for a word that starts as one: cc12 for cc120, none for ac=)
    expect(nearestAttribute('cc120')).toMatch(/^cc\d+$/);
    expect(nearestAttribute('ac')).not.toMatch(/^cc/);
  });
});

describe('an attribute where it does nothing is a warning', () => {
  const tail = '\n&v s=saw\n&mix [&t * &v]\n&out loop=SAMPLE_RATE map=sample &mix &mix';
  const warnings = (source: string) => {
    const r = compileSource(source);
    expect(r.ok).toBe(true);
    return r.diagnostics.map((d) => d.message);
  };
  test.each([
    ['swing= on a voice', '&t step=4 0 1' + tail.replace('s=saw', 's=saw swing=.6'), 'swing= acts on a meter (step= a rate) or a driven cell (step=&x): on &v it does nothing'],
    ['level= off a gate', '&t step=4 level=.5 0 1' + tail, 'level= acts on a gate (play= with a braid): on &t it does nothing'],
    [
      'level= on the sound card (its level is postgain=)',
      '&t step=4 0 1' + tail.replace('&out', '&out level=-3'),
      'level= acts on a gate (play= with a braid): on &out it does nothing',
    ],
    ['postgain= takes no unit: linear, not dB', '&t step=4 0 1' + tail.replace('&out', '&out postgain=-6db'), "postgain= takes a number: '-6db' does nothing"],
    ['postgain= off the sound card', '&t step=4 postgain=.5 0 1' + tail, 'postgain= acts on the sound card (map=sample): on &t it does nothing'],
    ['wow= without a motor', '&m step=90bpm wow=.01\n&t step=&m 0 1' + tail, 'wow= acts on a meter with a motor=: on &m it does nothing'],
    ['ratio= on a voice no fm= names', '&t step=4 0 1' + tail.replace('s=saw', 's=saw ratio=2'), 'ratio= acts on a voice another’s fm= names: on &v it does nothing'],
    ['a word for a number, not on a voice', '&m step=90bpm motor=strong\n&t step=&m 0 1' + tail, "motor= takes a number: 'strong' does nothing"],
    [
      'swing= by level on a clock that is not a meter',
      '&m step=90bpm swing=8n:.6 0 1 2 3\n&t step=&m 0 1' + tail,
      'swing=8n:.6 leans levels of a meter, and &m is not one: write swing=.6 (pairs of its steps)',
    ],
    [
      'a bare swing= on a scan, whose steps are its beats',
      '&m scan(3 3 3 3) step=90bpm swing=.6\n&t step=pulse 0 1' + tail,
      "swing=.6 leans the meter cell's own steps, and they are its beats, which swing never moves: name the level it leans, swing=8n:.6",
    ],
  ])('%s', (_, source, message) => {
    expect(warnings(source)).toEqual([message]);
  });

  test('in their place, none', () => {
    expect(warnings('&m step=90bpm motor=1 wow=.01 swing=.6 0 1 2 3\n&t step=&m 0 1' + tail.replace('&out', '&out postgain=free(.8, 0..1)'))).toEqual([]);
    expect(warnings('&op s=sine ratio=2\n&t step=4 0 1' + tail.replace('s=saw', 's=sine fm=&op index=3'))).toEqual([]);
  });

  test('a clock with a sound parameter: the error says which made it a voice', () => {
    const r = compileSource('&m step=90bpm lpf=300\n&t step=&m 0 1' + tail);
    expect(r.diagnostics[0].message).toMatch(/\(lpf= makes &m a voice; a meter takes none\)$/);
  });
});
