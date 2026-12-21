import { describe, expect, it } from 'vitest';
import { coreFragment } from './corefragment';
import { LIBRARY, ofFacet, resolveSeed } from './library';
import { FAMILIES, LEFT, stillWritten, toCore } from '../engine/core';
import { decode, encode, header } from '../engine/core/bytecode';
import { controlsOf } from '../engine/addresses';
import { compileSource } from '../engine/compile';
import { EXAMPLES } from '../engine/examples';
import { soundsIdentical } from '../engine/sameness';
import { identityOf, signatureOf } from '../engine/use';

// #590's bounds over the seed: every fragment with a signature cored up to it, its signature line unchanged, its own
// core; and every example that uses one, the cored fragments in their places, plays the same.
const O = { resolve: resolveSeed, library: LIBRARY };
const written = FAMILIES.find((f) => f.key === 'from')!.rewrite;
const ids = [...new Set(LIBRARY.map((f) => f.id).filter((id) => !id.includes('(')))].filter((id) => signatureOf(resolveSeed(id)!));
const cored = new Map(ids.map((id) => [id, coreFragment(resolveSeed(id)!, O)] as const));

// law L3
describe('every seed fragment cored up to its signature (#590)', () => {
  it.each(ids)('%s: its signature as written, and its own core', (id) => {
    const text = resolveSeed(id)!;
    const { source } = cored.get(id)!;
    expect(source.split('\n')[0]).toBe(text.split('\n')[0]!.trim());
    expect(coreFragment(source, O).source).toBe(source);
    // (#1173: no row of the table still written, decisions 134 and 135)
    expect(LEFT.filter((l) => stillWritten(l, source)).map((l) => l.key)).toEqual([]);
    // (#1174: its bytecode reads back as its core, decision 139)
    expect(decode(encode(source))).toBe(source);
  });
});

describe('every example, the cored fragments in their places, plays the same (#590)', () => {
  const resolve = (id: string) => cored.get(id)?.source ?? resolveSeed(id);
  const using = Object.entries(EXAMPLES).filter(([, p]) => [...p.source.matchAll(/\bfrom ([a-z_0-9]+)/g)].some((m) => cored.has(m[1]!)));
  it.each(using)('%s', (_, p) => {
    expect(soundsIdentical(written(p.source, O), written(p.source, { ...O, resolve }), undefined, O)).toBe(true);
  });
});

// law L23
// Coring commutes with composition (#632 rung 5, the start of a renormalization): a piece whose fragments are cored
// first, written in and cored, is the piece written in and cored, cell for cell: one core, up to its names and the
// order of its lines (decision 106's identity, L19). #590's test above says it plays the same; this, that it is the same.
describe('coring commutes with composition: the fragments cored first, the piece cored, one core (L23)', () => {
  const resolve = (id: string) => cored.get(id)?.source ?? resolveSeed(id);
  // (every third, as the symmetries' core row: coring is its cost, two cores an example, and the slow job's timings share
  // its runner; all 71 held when run in full, 2026-12-02)
  const using = Object.entries(EXAMPLES)
    .filter(([, p]) => [...p.source.matchAll(/\bfrom ([a-z_0-9]+)/g)].some((m) => cored.has(m[1]!)))
    .filter((_, i) => i % 3 === 0);
  const cells = (text: string) => identityOf(text, 'free').hash;
  it.each(using)('%s', (_, p) => {
    const whole = toCore(written(p.source, O), O).source;
    const parts = toCore(written(p.source, { ...O, resolve }), O).source;
    expect(cells(parts)).toBe(cells(whole));
  });
});

// law L29
describe('every seed instrument, standing alone, says its controls in its header as controlsOf does (decision 143)', () => {
  const instruments = ofFacet('instrument');
  it('has the 52 instruments or more', () => expect(instruments.length).toBeGreaterThanOrEqual(52));
  it.each(instruments.map((f) => [f.id, f.text] as const))('%s', (_, text) => {
    const core = coreFragment(text, { ...O, standalone: true }).source;
    const said = header(encode(core)).controls.map(({ address, value, lo, hi, unit, played }) => ({ address, value, lo, hi, unit, played }));
    expect(said).toEqual(controlsOf(compileSource(core), core).map((c) => ({ address: c.address, value: c.value, lo: c.lo, hi: c.hi, unit: c.unit, played: c.played })));
  });
});
