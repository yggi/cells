import { describe, expect, it } from 'vitest';
import { apart, CEILING, STALE_DB, stale, TARGET_RMS, trimFor, withTrim, written } from './loudness';

describe('the loudness check (#1215)', () => {
  it('asks for the gain to the target average, or less where that takes the peak past the ceiling', () => {
    expect(trimFor(TARGET_RMS, -20)).toBe(1);
    expect(trimFor(TARGET_RMS - 6, -20)).toBe(2);
    expect(trimFor(TARGET_RMS + 3, -20)).toBe(0.708);
    // (a crushed big beat: its peak decides)
    expect(trimFor(TARGET_RMS - 6, CEILING)).toBe(1);
    expect(trimFor(-Infinity, -Infinity)).toBe(1);
  });

  it('rounds down where the ceiling decides, so the peak stays under it as written (#1204)', () => {
    // (Drums: the ceiling asks for 1.1349…, which rounds up to 1.135 past it; down, 1.13)
    const peak = CEILING - 20 * Math.log10(1.1349);
    expect(trimFor(TARGET_RMS - 6, peak)).toBe(1.13);
    expect(20 * Math.log10(trimFor(TARGET_RMS - 6, peak)) + peak).toBeLessThanOrEqual(CEILING);
    // (to three figures over every decade)
    expect(trimFor(TARGET_RMS - 40, CEILING - 20 * Math.log10(12.68))).toBe(12.6);
    expect(trimFor(TARGET_RMS - 6, CEILING - 20 * Math.log10(0.4129))).toBe(0.412);
  });

  it('is stale where the trim written takes the peak past the ceiling, however near the measured one (#1204)', () => {
    const peak = CEILING - 20 * Math.log10(1.13);
    expect(stale(1.13, { trim: 1.13, peak })).toBe(false);
    expect(stale(1.14, { trim: 1.13, peak })).toBe(true);
    expect(stale(1.1, { trim: 1.13, peak })).toBe(false);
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
