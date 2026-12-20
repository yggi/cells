import { describe, expect, it, vi } from 'vitest';
import type * as Compile from './compile';

vi.mock('./compile', async (original) => {
  const real = await original<typeof Compile>();
  return { ...real, compileSource: vi.fn(real.compileSource) };
});

describe('styleAt keeps the pieces it read last (yggi/jambot#617)', () => {
  it('reads two cells of one text in turn, section after section, compiling each once', async () => {
    // (the quick tests share their modules, isolate: false: styleat.ts may already be loaded with the real compile, so
    // it is loaded again here, under the mock)
    vi.resetModules();
    const compile = await import('./compile');
    const { styleAt } = await import('./styleat');
    const text = [
      '&bar meter("4/4") step=120bpm',
      '&w seed=3 step=1m brown(64, .05, 0..1)',
      '&mine map=style sync=0..1 * &w harm=.5 bite=.5 mood=.5',
      '&energy map=style sync=.3 harm=0 bite=0 mood=0',
    ].join('\n');
    const compiled = vi.mocked(compile.compileSource);
    compiled.mockClear();
    for (let k = 0; k < 8; k++) {
      expect(styleAt(text, 2 * k + 0.5, { cell: 'mine' })).not.toBeNull();
      expect(styleAt(text, 2 * k + 0.5, { cell: 'energy' })![0]).toBeCloseTo(0.3, 6);
    }
    expect(compiled).toHaveBeenCalledTimes(2);
  });
});
