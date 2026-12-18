import { describe, expect, it } from 'vitest';
import { toCore } from '.';
import { decode, encode } from './bytecode';
import { normalise } from '../normalise';
import { EXAMPLES } from '../examples';
import { soundsIdentical } from '../sameness';
import { compileSource } from '../compile';
import { LIBRARY, resolveSeed } from '../../repository/library';

// The core over every example (decision 069, #482's bounds): S1 against the source, its own core, and the core of its
// normal form (the examples are normal, `normalise.test.ts`, so that is the core of the text Normalise writes).
const O = { resolve: resolveSeed, library: LIBRARY };

// The bytecode's size over the examples, each a fraction of its core text's bytes (decision 137, #1174's bound).
const sizes: number[] = [];

// law L2, L3, L5
describe('the core of every example (decision 069)', () => {
  it.each(Object.entries(EXAMPLES))('%s: plays the same, is wholly core, is its own core, and is its normal form’s core', (_, p) => {
    const c = toCore(p.source, O);
    // (#1174: its bytecode reads back as its core, decision 137)
    const bytes = encode(c.source);
    expect(decode(bytes)).toBe(c.source);
    sizes.push(bytes.length / new TextEncoder().encode(c.source).length);
    expect(soundsIdentical(p.source, c.source, undefined, O)).toBe(true);
    // (#1173: wholly core, no row of the table still written, decisions 134 and 135)
    expect(c.left).toEqual([]);
    expect(toCore(c.source, O).source).toBe(c.source);
    expect(toCore(normalise(p.source, O).source, O).source).toBe(c.source);
  });
  // (0.58 on 2026-12-18)
  it('is as bytecode at most 60% of its core text in the median (#1174)', () => {
    const sorted = [...sizes].sort((a, b) => a - b);
    expect(sorted.length).toBe(Object.keys(EXAMPLES).length);
    expect(sorted[Math.floor(sorted.length / 2)]).toBeLessThanOrEqual(0.6);
  });
});

// Decision 077 §2: every example with a performer, cored up to its roles, plays the same and keeps them, is its own core
// up to them, and cored further to nothing is the core of its source (narrowing).
describe('the core of every example up to its roles (decision 077)', () => {
  const performers = (text: string) => (compileSource(text, undefined, O).performers ?? []).map((p) => p.name);
  const banded = Object.entries(EXAMPLES).filter(([, p]) => /map=role|from \w*performer/.test(p.source));
  it.each(banded)('%s', (_, p) => {
    const roles = toCore(p.source, { ...O, interface: 'roles' }).source;
    expect(soundsIdentical(p.source, roles, undefined, O)).toBe(true);
    expect(performers(roles).length).toBeGreaterThan(0);
    expect(toCore(roles, { ...O, interface: 'roles' }).source).toBe(roles);
    expect(toCore(roles, O).source).toBe(toCore(p.source, O).source);
  });
});
