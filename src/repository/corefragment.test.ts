import { describe, expect, it } from 'vitest';
import { coreFragment } from './corefragment';
import { LIBRARY, resolveSeed } from './library';
import { FAMILIES } from '../engine/core';
import { soundsIdentical } from '../engine/sameness';
import { signatureOf } from '../engine/use';

// #590: a fragment cored up to its signature, heard through a host; the sweep over the seed and the examples is
// corefragment.slow.test.ts's.
const O = { resolve: resolveSeed, library: LIBRARY };
const written = FAMILIES.find((f) => f.key === 'from')!.rewrite;

describe('a fragment cored up to its signature (#590)', () => {
  it('its signature line as written, its heads and parameters by name, its own lines cored', () => {
    const text = resolveSeed('bar')!;
    const { source, why } = coreFragment(text, O);
    expect(why).toBeUndefined();
    expect(source.split('\n')[0]).toBe(text.split('\n')[0]);
    expect(signatureOf(source)).toEqual(signatureOf(text));
    // (a parameter stays read by name: the text cell &meter is not written into the call, decision 101)
    expect(source).toMatch(/^&bar meter\(&meter\) /m);
    expect(source).toMatch(/^&meter "4\/4"$/m);
  });
  it('what it takes from another fragment stays a from line: a piece may give its own', () => {
    const text = resolveSeed('bass_performer')!;
    const { source } = coreFragment(text, O);
    expect(source).toMatch(/^&bassV from bass\(style=&style\)$/m);
  });
  it('standalone, what it takes is written in: no from line but its signature, and it plays with no library (#1201)', () => {
    const text = resolveSeed('zell_bass')!;
    const { source } = coreFragment(text, { ...O, standalone: true });
    expect(source.split('\n').filter((l) => /\bfrom\b/.test(l))).toEqual([text.split('\n')[0]!.trim()]);
    expect(source).toMatch(/^&bass .*s=square/m);
    const host = (core: string) => `${core}\n&n step=1 0 4 7\n&out map=sample [&n * &bass]`;
    expect(soundsIdentical(host(source), host(coreFragment(text, O).source), undefined, O)).toBe(true);
  });
  it('a tap under a meter it doesn’t define stays as written: the meter is its piece’s', () => {
    const { source } = coreFragment(resolveSeed('dark_cadence')!, O);
    expect(source).toMatch(/step=1m/);
  });
  it('used in its place, a piece plays the same', () => {
    const src = '&bar from bar &tempo\n&tempo step=2\n&key scale(minor, 2)\n&harm from dark_cadence &key\n&v s=sine loop=C4\n&out map=sample [&harm * &v]';
    const cored = coreFragment(resolveSeed('bar')!, O).source;
    const resolve = (id: string) => (id === 'bar' ? cored : resolveSeed(id));
    expect(soundsIdentical(written(src, O), written(src, { ...O, resolve }), undefined, O)).toBe(true);
  });
  it('a text with no signature is cored as a piece: as written, and says so', () => {
    expect(coreFragment('&a 0 2', O)).toEqual({ source: '&a 0 2', why: 'no signature: a collection is cored as a piece' });
  });
});
