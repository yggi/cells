import { describe, expect, it } from 'vitest';
import { apart, CEILING, STALE_DB, TARGET_RMS, trimFor, withTrim, written } from './loudness';

describe('the loudness check (#1215)', () => {
  it('asks for the gain to the target average, or less where that takes the peak past the ceiling', () => {
    expect(trimFor(TARGET_RMS, -20)).toBe(1);
    expect(trimFor(TARGET_RMS - 6, -20)).toBe(2);
    expect(trimFor(TARGET_RMS + 3, -20)).toBe(0.708);
    // (a crushed big beat: its peak decides)
    expect(trimFor(TARGET_RMS - 6, CEILING)).toBe(1);
    expect(trimFor(-Infinity, -Infinity)).toBe(1);
  });

  it('writes a gain to three figures, as the files write numbers', () => {
    expect(written(0.41234)).toBe('0.412');
    expect(written(12.64)).toBe('12.6');
    expect(written(1.6)).toBe('1.6');
  });

  it('is stale past half a decibel, and not before', () => {
    expect(apart(1, 10 ** (STALE_DB / 20) * 1.001)).toBeGreaterThan(STALE_DB);
    expect(apart(1, 10 ** (STALE_DB / 20) * 0.999)).toBeLessThan(STALE_DB);
  });

  it('sets trim: in the frontmatter, before the lockfile, every other line as it was; 1 leaves it out', () => {
    const file = '---\ntitle: "A"\ntags: [tutorial]\nuses:\n  - id: gm_kit\n---\n\n```cells\n&a loop=A4\n```\n';
    const set = withTrim(file, 0.5);
    expect(set).toBe('---\ntitle: "A"\ntags: [tutorial]\ntrim: 0.5\nuses:\n  - id: gm_kit\n---\n\n```cells\n&a loop=A4\n```\n');
    expect(withTrim(set, 2)).toBe(set.replace('trim: 0.5', 'trim: 2'));
    expect(withTrim(set, 1)).toBe(file);
    expect(() => withTrim('&a loop=A4', 2)).toThrow(/frontmatter/);
  });
});
