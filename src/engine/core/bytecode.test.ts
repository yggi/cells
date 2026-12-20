import { describe, expect, it } from 'vitest';
import { BYTECODE_VERSION, DICTIONARY, FORMS, OP, SHORT_WORDS, decode, dictionaryHash, encode, header, profileNeeds } from './bytecode';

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
    expect(size(ECHOTAPE)).toBeLessThan(0.6);
    expect(size(BASS)).toBeLessThan(0.7);
  });

  it('says in its header what a reader needs before the body: version, dictionary, profile, cells version', () => {
    const h = header(encode(ECHOTAPE, { cells: '0.37.1' }));
    expect(h).toMatchObject({ version: BYTECODE_VERSION, dictionary: dictionaryHash(), cells: '0.37.1' });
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

  it('carries each free() a device binds to a knob: its cell, default, range and unit', () => {
    expect(header(encode(FORKS)).frees).toEqual([{ name: 'e', value: 440, lo: 434, hi: 446, unit: 'hz' }]);
    expect(header(encode('&a step=free(0.4, 0.2..0.8, unit=bpm)')).frees).toEqual([{ name: 'a', value: 0.4, lo: 0.2, hi: 0.8, unit: 'bpm' }]);
  });

  it('refuses an opcode it lacks, naming it, and another dictionary or version', () => {
    const b = encode('&a 0');
    expect(() => decode(Uint8Array.from([...b, OP.RESERVED!]))).toThrow(/opcode 127 at byte \d+ is no form this reader knows/);
    const version = Uint8Array.from(b);
    version[4] = 9;
    expect(() => decode(version)).toThrow(/version 9/);
    const dictionary = Uint8Array.from(b);
    dictionary[5] = dictionary[5]! ^ 1;
    expect(() => decode(dictionary)).toThrow(/dictionary/);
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

  // A form added to the parser's tables changes the dictionary, so the bytecode's version must be thought about: this
  // snapshot fails until it is (decision 139).
  it('has the dictionary it was written for', () => {
    expect({ version: BYTECODE_VERSION, words: DICTIONARY.length, hash: dictionaryHash().toString(16) }).toMatchInlineSnapshot(`
      {
        "hash": "51ed8322",
        "version": 1,
        "words": 319,
      }
    `);
  });
});
