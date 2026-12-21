/**
 * `progression`, the harmony facet's default generator (#1217, decision 144): Jambot's themes lifted draw for draw. Over
 * every mode and every kind of section, at 8 harmonies, 2 entropies and 2 seeds (672 cases, `fixtures/jambot-themes.txt`,
 * written by yggi/jambot's `buildTheme` @ 7ad2f5d), it writes the lap Jambot's band laid; each lap compiles clean and
 * reads back as a progression Vary varies; under harmony .33 it writes the vamp seeds' own lines.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PROGRESSION } from './themes';
import { compileSource } from './compile';
import { expand } from './use';
import { resolveSeed } from '../repository/library';
import { SEED_FILES } from '../repository/seed.generated';

const DEFAULTS = { mode: 'aeolian', kind: 'a', harmony: '.5', entropy: '0', seed: '0', section: '0', avoid: '-1' };
const answer = (args: Partial<typeof DEFAULTS>) => PROGRESSION.fill('harm', 0, { ...DEFAULTS, ...args }, 64);

/** Each case: Jambot's arguments, and the lap its theme laid, as a progression's braid. */
const CASES = readFileSync(new URL('../../fixtures/jambot-themes.txt', import.meta.url), 'utf8')
  .trim()
  .split('\n')
  .map((line) => {
    const [head, lap] = line.split(' | ') as [string, string];
    const [mode, kind, harmony, entropy, seed, section, avoid] = head.split(' ') as [string, string, string, string, string, string, string];
    return { args: { mode, kind, harmony, entropy, seed, section, avoid }, lap };
  });

describe('progression, the default harmony (#1217)', () => {
  it('writes the lap Jambot’s theme laid, over every mode and kind (672 cases)', () => {
    expect(CASES).toHaveLength(672);
    expect(new Set(CASES.map((c) => c.args.mode)).size).toBe(7);
    expect(new Set(CASES.map((c) => c.args.kind))).toEqual(new Set(['a', 'b', 'build']));
    for (const { args, lap } of CASES) expect(answer(args), JSON.stringify(args)).toBe(lap);
    // (the cases reach every branch: a wide vamp, a vamp, a walk, a secondary dominant, a ii–V)
    expect(CASES.some((c) => c.lap.includes('#'))).toBe(true);
    expect(CASES.some((c) => c.lap.includes('[[1,3,5] [4,6,8]]'))).toBe(true);
  });

  it('takes its defaults through a from line, &key its main argument', () => {
    expect(expand('&key scale(aeolian, A)\n&harm from progression &key', resolveSeed)).toBe(`&key scale(aeolian, A)\n&harm over=&key step=1m%8 ${answer({}) as string}`);
    expect(expand('&key scale(dorian, D)\n&harm from progression(mode=dorian, harmony=.9, seed=3) &key', resolveSeed)).toBe(
      `&key scale(dorian, D)\n&harm over=&key step=1m%8 ${answer({ mode: 'dorian', harmony: '.9', seed: '3' }) as string}`,
    );
  });

  it('under harmony .33 writes a vamp seed’s own line: the vamps were lifted from the same table', () => {
    const vampLines = new Set(
      Object.entries(SEED_FILES)
        .filter(([path]) => path.startsWith('harmony/') && path.includes('vamp'))
        .flatMap(([, file]) =>
          file
            .split('\n')
            .filter((l) => l.startsWith('&harm over=&key step=1m%8 '))
            .map((l) => l.slice('&harm over=&key step=1m%8 '.length)),
        ),
    );
    expect(vampLines.size).toBeGreaterThanOrEqual(5);
    const written = new Set<string>();
    for (const mode of ['aeolian', 'dorian', 'ionian', 'mixolydian'])
      for (let seed = 0; seed < 40; seed++) written.add(answer({ mode, harmony: '.1', seed: String(seed) }) as string);
    for (const line of vampLines) expect(written, line).toContain(line);
  });

  it('every lap compiles clean under its mode, and its contrast moves off the vamp it avoids', () => {
    for (const { args, lap } of CASES) {
      const r = compileSource(`&key scale(${args.mode}, C)\n&bar meter("4/4") step=120bpm\n&harm over=&key step=1m%8 ${lap}\n&v s=sine loop=C4\n&out map=sample [&v * &harm]`);
      expect(
        r.diagnostics.filter((d) => d.severity === 'error').map((d) => d.message),
        JSON.stringify(args),
      ).toEqual([]);
    }
    // (aeolian's four vamps: a contrast told to avoid the one its A theme drew moves to the next, told any other keeps it)
    for (let seed = 0; seed < 20; seed++) {
      const a = answer({ harmony: '.1', seed: String(seed) });
      const moved = [0, 1, 2, 3].filter((avoid) => answer({ kind: 'b', harmony: '.1', seed: String(seed), avoid: String(avoid) }) !== a);
      expect(moved, String(seed)).toHaveLength(1);
    }
  });

  it('refuses what it can’t answer: a mode or kind it doesn’t know, a number out of range, past its fuel', () => {
    expect(answer({ mode: 'blues' })).toEqual({ refused: 'mode=blues is none of aeolian, dorian, ionian, mixolydian, phrygian, lydian, locrian' });
    expect(answer({ kind: 'c' })).toEqual({ refused: 'kind=c is none of a, b, build, nor 0 to 2' });
    expect(answer({ kind: '3' })).toEqual({ refused: 'kind=3 is none of a, b, build, nor 0 to 2' });
    expect(answer({ kind: '1', harmony: '.9' })).toBe(answer({ kind: 'b', harmony: '.9' }));
    expect(answer({ harmony: '1.5' })).toEqual({ refused: 'harmony=1.5 is out of 0 to 1' });
    expect(answer({ seed: '2.5' })).toEqual({ refused: 'seed=2.5 is no whole number from 0' });
    expect(answer({ avoid: '-2' })).toEqual({ refused: 'avoid=-2 is no whole number from -1' });
    expect(PROGRESSION.fill('harm', 0, { ...DEFAULTS, harmony: '.9' }, 3)).toEqual({ refused: expect.stringMatching(/draws need more than its fuel, 3$/) });
    expect(PROGRESSION.fill('chords', 0, DEFAULTS)).toEqual({ refused: 'it has no fill chords' });
  });
});
