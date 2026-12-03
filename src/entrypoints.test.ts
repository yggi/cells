import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import pkg from '../package.json' with { type: 'json' };

/**
 * Each entry point loads when it is the first of cells a program imports (#1001): in a fresh Node process, from `dist/`
 * (what a frontend installs, kept fresh by its own test). A constant read at load across an import cycle, as `HEARD.silent`
 * read `SILENT` while `realize.ts` was still loading, throws only when the cycle is entered at the wrong module, so one
 * process per entry point.
 */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ENTRIES = Object.entries(pkg.exports as Record<string, string | { default?: string }>)
  .filter(([key]) => !key.includes('*') && key !== './package.json')
  .map(([key, value]) => [key, typeof value === 'string' ? value : value.default!] as const);

describe('every entry point loads first, in a fresh process (#1001)', () => {
  it('names the seven entry points', () => {
    expect(ENTRIES.map(([key]) => key).sort()).toEqual(['.', './edit', './inspect', './library', './midi', './repository', './time']);
  });

  it.each(ENTRIES)('%s', (_, file) => {
    const url = new URL(file, `file://${ROOT}/`).href;
    expect(() => execFileSync(process.execPath, ['--input-type=module', '-e', `await import(${JSON.stringify(url)})`], { stdio: 'pipe' })).not.toThrow();
  });
});

describe("the names Cell studio's tools read are the modules' own (#1020)", () => {
  it('TIERS, SEED and fragmentsOf are on /library, and scoreBoundaries on /time is score', async () => {
    const library = await import('./library');
    const time = await import('./time');
    expect(library.TIERS).toBe((await import('./engine/ladder')).TIERS);
    const seed = await import('./repository/seed');
    expect(library.SEED).toBe(seed.SEED);
    expect(library.fragmentsOf).toBe(seed.fragmentsOf);
    expect(time.scoreBoundaries).toBe((await import('./engine/time/boundaries')).score);
  });
});
