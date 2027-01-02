import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BYTECODE_VERSION, DICTIONARY, FORMS, OP, SHORT_WORDS, decode, encode, header, profileNeeds, type ControlEntry } from './bytecode';
import { toCore } from '.';
import { controlsOf } from '../addresses';
import { compileSource } from '../compile';
import { LIBRARY, resolveSeed } from '../../repository/library';

// Decision 139 (#1174): the bytecode is a spelling of the core. The whole sets (every example, every seed fragment) are
// checked in `core.slow.test.ts` and `corefragment.slow.test.ts`; these are cores written out, one per table.
const ECHOTAPE = `&a step=1.4 motor=1.5 mass=1 friction=.1 wow=.015 0
&b meter("*-+-") step=&c
&c step=1.4
&d 0 2 4 5 7 9 11
&e over=&d step=pulse*2 0 ~ 4 ~ 7 ~!3 11 ~ 9 ~ 7 ~!3 4 ~ 5 ~ 4 2 ~!2 0 ~!7
&f step=&a write=&e length=6 erase=.45 varispeed=1
&g read=&f at=.375
&mid read=&f at=.75
&j s=sine loop=391.99543598174927 fm=&i index=.2..1.4 * &m room=.3 env=&n
&l postgain=8.13 map=sample [&e * &j * .22, &g * &k * .12] [
                                  &e * &j * .22, &mid * &k * .12]
&m map=adsr .001 .15 .1 .1`;

const BASS = `&bass from (&cutoff, &res)
&bass s=saw loop=65.40639132514966 range=E1..G3 lpf=60..3000 * &cutoff lpq=1..12 * &res env=&a
&cutoff .4
&res .3
&a map=adsr .005 .2 .7 .05`;

const KIT = `&bd oneshot=1 distort=.2, &sd, &hh from drumkit(punch=&punch, snare=&snare)
&punch .75
&snare .4`;

const FORKS = `&a meter("*-+-") step=&b
&b step=1
&e pan=.65 body=fork loop=free(440, 434..446, unit=hz) ring=10 hard=.35 board=none 0
&f postgain=.447 map=sample [&c * .5, &e * .5]`;

const odd = '&a 0.5 1e-7 007 3.1415926 <0 1>?%2m ^$2 <<1 -3±2 #x é\n\n  &b  "a text"';

describe('the core as bytecode (decision 139)', () => {
  it.each([ECHOTAPE, BASS, KIT, FORKS, odd, '', '&a 0'])('reads back as the text it spells, byte for byte', (core) => {
    expect(decode(encode(core))).toBe(core);
  });

  it('is shorter than its text', () => {
    const size = (core: string) => encode(core).length / new TextEncoder().encode(core).length;
    expect(size(ECHOTAPE)).toBeLessThan(0.7);
    expect(size(BASS)).toBeLessThan(0.7);
  });

  it('says in its header what a reader needs before the body: version, profile, cells version', () => {
    const h = header(encode(ECHOTAPE, { cells: '0.37.1' }));
    expect(h).toMatchObject({ version: BYTECODE_VERSION, cells: '0.37.1' });
    // (the tape needs profile 4, a body's; a bare pattern profile 0)
    expect(h.profile).toBe(4);
    expect(header(encode('&a 0 2 4')).profile).toBe(0);
    expect(header(encode('&a step=pulse/2 0 2 4')).profile).toBe(1);
    expect(header(encode('&a 0 2? 4')).profile).toBe(2);
    // (microcell#61's profiles: an instrument played by hand is 0, its signature and its noise voice too)
    expect(profileNeeds(BASS)).toEqual({ profile: 0 });
    expect(profileNeeds('&k, &h from style=(&a | &b)\n&h seed=1 s=white hpf=6000 env=&(map=adsr 0 .1 0 0)')).toEqual({ profile: 0 });
    expect(profileNeeds('&n white')).toEqual({ profile: 2, why: 'white' });
    expect(profileNeeds('&a loop=ramp')).toEqual({ profile: 3, why: 'ramp' });
  });

  it('carries the instrument interface: a head’s range as MIDI notes and its oneshot (the owner, 2026-12-18)', () => {
    expect(header(encode(BASS)).instruments).toEqual([{ name: 'bass', range: [28, 55] }]);
    expect(header(encode(KIT)).instruments).toEqual([{ name: 'bd', oneshot: 1 }]);
  });

  it('carries each control a device binds, as controlsOf gives it: its address, kind, default, range and unit (#1236)', () => {
    expect(header(encode(FORKS)).controls).toEqual([{ address: 'e/loop', kind: 'number', value: 440, lo: 434, hi: 446, unit: 'hz', played: true, whole: false, log: false }]);
    // (a choice's names, a braid's steps, a note by name and a text: each written in the table, #1236's left-outs)
    const [mode, steps, tonic, text] = header(
      encode('&a over=&k step=8n figure(free(0, 0..4, "up down updown played pick"), 2)\n&b step=8n free(0 2 ~ 4)\n&k scale(major, free(D))\n&d spell(free("12"), &k, "1 2")'),
    ).controls;
    expect(mode).toMatchObject({ address: 'a/choice', kind: 'choice', value: 0, lo: 0, hi: 4, choices: ['up', 'down', 'updown', 'played', 'pick'] });
    expect(steps).toMatchObject({ address: 'b/braid', kind: 'braid', braid: '0 2 ~ 4', hi: 4 });
    expect(tonic).toMatchObject({ address: 'k/tonic', kind: 'note', value: 2 });
    expect(text).toMatchObject({ address: 'd/text', kind: 'text', text: '12' });
    // (a text that doesn't compile has none, and still reads back)
    expect(header(encode('&a free(')).controls).toEqual([]);
  });

  it('refuses an opcode it lacks, naming it, and another version', () => {
    const b = encode('&a 0');
    expect(() => decode(Uint8Array.from([...b, OP.RESERVED!]))).toThrow(/opcode 127 at byte \d+ is no form this reader knows/);
    const version = Uint8Array.from(b);
    version[4] = 9;
    expect(() => decode(version)).toThrow(/version 9/);
    expect(() => decode(Uint8Array.from([0, 1, 2, 3]))).toThrow(/CELB/);
  });

  it('names every opcode’s form', () => {
    for (let op = 0; op < 128; op++) if (op !== OP.RESERVED && !FORMS[op]) throw new Error(`opcode ${op} has no form`);
    expect(FORMS[OP.DILATE!]).toBe('`@` (dilate)');
  });

  it('gives its short words a word of the dictionary each', () => {
    for (const w of SHORT_WORDS) expect(DICTIONARY).toContain(w.replace(/=$/, ''));
    expect(new Set(SHORT_WORDS).size).toBe(SHORT_WORDS.length);
    expect(OP.SHORT_WORD! + SHORT_WORDS.length).toBe(OP.RESERVED);
  });

  // (decision 157: no word is a place in a list a reader must share, so a word of a later cells reads in this one)
  it('carries its own words: one no table here lists reads back, and so do its neighbours', () => {
    const core = '&v s=saw laterword=3 lpf=900 wave=later\n&a step=4 0 later(2) 4';
    expect(DICTIONARY).not.toContain('laterword');
    const bytes = encode(core);
    expect(decode(bytes)).toBe(core);
    const text = new TextDecoder('latin1').decode(bytes);
    expect(text).toContain('laterword');
    // (a word with an opcode of its own isn't written out)
    expect(text).not.toContain('saw');
  });

  // The short words are opcodes: another list is another version (decision 157). This fails until the version is thought about.
  it('has the short words its version was written with', () => {
    expect({ version: BYTECODE_VERSION, words: SHORT_WORDS.join(' ') }).toMatchInlineSnapshot(`
      {
        "version": 3,
        "words": "map= step= loop= adsr env= pulse s= sample over= meter lpf= free sine unit= white note= pitch= delayfeedback= hpf= square saw from seed= room= bpm tri scale tags= ramp delaytime= lpq= style= even gain= range= delay= amp oneshot= cycle distort= bite= style harm=",
      }
    `);
  });
});

/** The controls `controlsOf` gives a core: what its header must say, one for one (law L29). */
const controlsExpected = (core: string): Pick<ControlEntry, 'address' | 'value' | 'lo' | 'hi' | 'unit' | 'played'>[] =>
  controlsOf(compileSource(core), core).map((c) => ({ address: c.address, value: c.value, lo: c.lo, hi: c.hi, unit: c.unit, played: c.played }));
const controlsSaid = (core: string) => header(encode(core)).controls.map(({ address, value, lo, hi, unit, played }) => ({ address, value, lo, hi, unit, played }));

/** The processors of `docs/language/processors.md`, by their headings: each one's text (the section on the pieces they are made of shows a piece, no processor). */
const PROCESSORS = (() => {
  const page = readFileSync(join(import.meta.dirname, '../../../docs/language/processors.md'), 'utf8');
  return new Map(
    page
      .split(/^## /m)
      .slice(1)
      .flatMap((part) => {
        const code = /```cells\n([\s\S]*?)```/.exec(part)?.[1];
        return code && !part.startsWith('The pieces') ? [[part.split('\n')[0]!.trim(), code] as const] : [];
      }),
  );
})();
const O = { resolve: resolveSeed, library: LIBRARY };

// law L29
describe('the header is the interface: every control and every stand-in (decision 143)', () => {
  /** Each processor's stand-ins: a score's notes, the keys held (a harmony and its levels), or none (the Tape echo plays its audio input, `input(in)`). */
  const NOTES = [
    { name: 'inNotes', kind: 'notes' },
    { name: 'bar', kind: 'meter' },
  ];
  const KEYS = [
    { name: 'in', kind: 'harmony' },
    { name: 'inLevel', kind: 'level' },
    { name: 'bar', kind: 'meter' },
  ];
  const STANDINS: Record<string, readonly { name: string; kind: string }[]> = {
    Arpeggiator: KEYS,
    Sequencer: KEYS,
    Lanes: KEYS,
    Euclid: KEYS,
    Transpose: NOTES,
    Chords: KEYS,
    'Scale lock': NOTES,
    'Tape echo': [],
  };

  it('covers every processor of the page', () => expect([...PROCESSORS.keys()]).toEqual(Object.keys(STANDINS)));

  it.each(Object.keys(STANDINS))(
    '%s: its stand-ins by what their lines are, and its controls as controlsOf’s (#1236, #1237)',
    (name) => {
      const core = toCore(PROCESSORS.get(name)!, { ...O, interface: 'signature' }).source;
      const h = header(encode(core));
      expect(h.parameters).toEqual(STANDINS[name]);
      expect(controlsSaid(core)).toEqual(controlsExpected(core));
      expect(h.controls.length).toBeGreaterThan(0);
      // (coring Lanes' seventeen lanes takes 7 s alone, and over 20 s on a loaded runner)
    },
    60_000,
  );

  it('reads what a stand-in is from its line, never its name: renamed, it is the same kind (I10)', () => {
    const core = toCore(PROCESSORS.get('Arpeggiator')!, O).source;
    // (cored with no interface, every name is the core's own: &c, &d, &a)
    expect(core.split('\n')[0]).toMatch(/^&\w+ from \(&\w+, &\w+, &\w+\)$/);
    expect(header(encode(core)).parameters.map((p) => p.kind)).toEqual(['harmony', 'level', 'meter']);
    expect(header(encode(`&bass from (&cutoff)\n&cutoff .4\n&bass s=saw lpf=60..3000 * &cutoff`)).parameters).toEqual([{ name: 'cutoff', kind: 'value' }]);
  });
});

// law L28
describe('a profile is a join over words (decision 143, #1239)', () => {
  const profile = (core: string) => header(encode(core)).profile;
  it('profiles two texts written together as the higher of the two', () => {
    const texts = [BASS, KIT, FORKS, ECHOTAPE, '&a step=pulse/2 0 2 4', '&a 0 2? 4', '&vib hold loop=5 0 .1', '&a loop=ramp'];
    for (const a of texts) for (const b of texts) expect(profileNeeds(`${a}\n${b}`).profile).toBe(Math.max(profileNeeds(a).profile, profileNeeds(b).profile));
  });

  it('reads hold as profile 1’s, on a stepped line or anywhere (#1239)', () => {
    expect(profileNeeds('&root over=&in gaps hold step=&in 0')).toMatchObject({ profile: 2 });
    expect(profileNeeds('&shift hold step=1m 0 2')).toEqual({ profile: 1, why: 'hold' });
    expect(profileNeeds('&vib hold loop=5 0 .1')).toEqual({ profile: 1, why: 'hold' });
    expect(profile('&vib ramp loop=5 0 .1')).toBe(3);
  });
});
