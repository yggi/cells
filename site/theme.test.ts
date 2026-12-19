import { describe, expect, it } from 'vitest';
import { themeOf } from './theme';

describe('the theme', () => {
  it("is the system's until the reader chooses one, and the reader's after", () => {
    expect(themeOf(null, false)).toBe('light');
    expect(themeOf(null, true)).toBe('dark');
    expect(themeOf('light', true)).toBe('light');
    expect(themeOf('dark', false)).toBe('dark');
    expect(themeOf('sepia', true)).toBe('dark');
  });
});
