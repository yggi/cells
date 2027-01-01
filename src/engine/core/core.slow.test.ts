import { describe, expect, it } from 'vitest';
import { toCore } from '.';
import { decode, encode, header, profileNeeds } from './bytecode';
import { controlsOf } from '../addresses';
import { normalise } from '../normalise';
import { EXAMPLES } from '../examples';
import { soundsIdentical } from '../sameness';
import { compileSource } from '../compile';
import { LIBRARY, resolveSeed } from '../../repository/library';

// The core over every example (decision 069, #482's bounds): S1 against the source, its own core, and the core of its
// normal form (the examples are normal, `normalise.test.ts`, so that is the core of the text Normalise writes).
const O = { resolve: resolveSeed, library: LIBRARY };

/** The rows a core still writes, by example: a `through` and the taps in its arguments, worked out from the library (decision 148). */
const LEFT: Readonly<Record<string, readonly string[]>> = { pipes: ['taps', 'processors'] };

// The bytecode's size over the examples, each a fraction of its core text's bytes (decision 139, #1174's bound).
const sizes: number[] = [];
const cores: string[] = [];
/** What `controlsOf` says of a core's controls, as its header must (law L29). */
const controlsExpected = (core: string) =>
  controlsOf(compileSource(core), core).map((c) => ({ address: c.address, value: c.value, lo: c.lo, hi: c.hi, unit: c.unit, played: c.played }));

// law L2, L3, L5, L28, L29
describe('the core of every example (decision 069)', () => {
  it.each(Object.entries(EXAMPLES))('%s: plays the same, is wholly core, is its own core, and is its normal form’s core', (key, p) => {
    const c = toCore(p.source, O);
    // (#1174: its bytecode reads back as its core, decision 139)
    const bytes = encode(c.source);
    expect(decode(bytes)).toBe(c.source);
    // (decision 143: its header says every control as controlsOf does)
    expect(header(bytes).controls.map(({ address, value, lo, hi, unit, played }) => ({ address, value, lo, hi, unit, played }))).toEqual(controlsExpected(c.source));
    cores.push(c.source);
    sizes.push(bytes.length / new TextEncoder().encode(c.source).length);
    expect(soundsIdentical(p.source, c.source, undefined, O)).toBe(true);
    // (#1173: wholly core, no row of the table still written, decisions 134 and 135)
    expect(c.left.map((l) => l.key)).toEqual(LEFT[key] ?? []);
    expect(toCore(c.source, O).source).toBe(c.source);
    expect(toCore(normalise(p.source, O).source, O).source).toBe(c.source);
  });
  // (decision 143, #1239: every word has one profile, so two cores written together need the higher of theirs)
  it('profiles each core written beside the next as the higher of the two', () => {
    cores.forEach((a, i) => {
      const b = cores[(i + 1) % cores.length]!;
      expect(profileNeeds(`${a}\n${b}`).profile).toBe(Math.max(profileNeeds(a).profile, profileNeeds(b).profile));
    });
  });
  // (0.61 on 2027-01-01; each piece spells its own words, decision 157)
  it('is as bytecode at most 65% of its core text in the median (#1174, decision 157)', () => {
    const sorted = [...sizes].sort((a, b) => a - b);
    expect(sorted.length).toBe(Object.keys(EXAMPLES).length);
    expect(sorted[Math.floor(sorted.length / 2)]).toBeLessThanOrEqual(0.65);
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
