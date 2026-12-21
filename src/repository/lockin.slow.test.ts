// Lock-in, the bound (decision 048, point 6, amended by #162 and #533): the walk of `lockin.ts` over draws 0–31, 256 runs
// of 1,250 sections (320,000), about 40 s. Over one draw of 8 the measure moved by whole points with the seeds (use moves
// added 3.2 points to the rhythms' share on draw 0 and 8.0 on draw 1), so the bound is stated over the pool and leaves
// room for the pool's own noise. What it holds is relative (#533): what learning takes of the share the baseline leaves
// outside the 3 most used. `lockin.test.ts` is the quick witness over draws 0–3.
// `LOCKIN_REPORT=1 npx vitest run --project slow --silent=false src/repository/lockin.slow.test.ts` prints the numbers.
import { describe, expect, it } from 'vitest';
import { added, FACETS, LOCK_IN_BOUND, lockIn, lockInDraws } from './lockin';

/**
 * How far a draw of 8 may spread from the pool (the standard deviation of the 32 draws' values, about 0.15 at #533): the
 * quick witness's bound is built on it. 21 % since decision 145 (the owner, 2026-12-21): the meter's was 19.64 % with
 * an area read as a box and 20.16 % with its edge blended in, every blend tried landing between 20.06 and 20.30.
 */
const DRAW_SPREAD = 0.21;

const LEARNINGS = { 'use moves': { move: true, together: false }, 'use moves and use together': { move: true, together: true } };
const { baselines, learned } = lockInDraws(0, 31, Object.values(LEARNINGS));
const cases = Object.keys(LEARNINGS).flatMap((name, k) => FACETS.map((facet) => [name, facet, lockIn(baselines, learned[k]!, facet), k] as const));
const points = (x: number) => +(100 * x).toFixed(2);

describe('lock-in, over 32 draws of 8 runs, 320,000 sections at entropy 0.3', () => {
  if (process.env['LOCKIN_REPORT'])
    console.table(
      cases.map(([name, facet, l, k]) => ({
        learning: name,
        facet,
        // (the measure before #533: what learning adds to the share, in points, for comparison)
        'points added': points(learned[k]!.reduce((sum, draw, d) => sum + added(baselines[d]!, draw, facet), 0) / learned[k]!.length),
        pooled: points(l.pooled),
        'standard error': points(l.standardError),
        'pooled + 2 SE': points(l.pooled + 2 * l.standardError),
        'draw spread': points(l.standardError * Math.sqrt(l.perDraw.length)),
        'least draw': points(Math.min(...l.perDraw)),
        'most draw': points(Math.max(...l.perDraw)),
        'draws 0–3': l.perDraw.slice(0, 4).map(points).join(' '),
      })),
    );

  it.each(cases)('%s take at most 40 % of the share outside the 3 most used, with twice the standard error: %s', (_, __, l) => {
    expect(l.perDraw).toHaveLength(32);
    expect(l.pooled + 2 * l.standardError).toBeLessThanOrEqual(LOCK_IN_BOUND);
  });

  it.each(cases)('%s spread by at most 21 % from one draw of 8 to the next: %s', (_, __, l) => {
    expect(l.standardError * Math.sqrt(l.perDraw.length)).toBeLessThanOrEqual(DRAW_SPREAD);
  });

  // (that it files at all is witnessed on a fixture with a known gap, in `lockin.test.ts`: the seed library may leave no miss in 32 draws, #706)
  it('finds again within 3 sections whatever it files, and keeps the layer under 6 KB', () => {
    const runs = learned.flat(2);
    for (const r of runs.filter((r) => r.firstFiled !== null)) expect(r.firstFoundAgain! - r.firstFiled!).toBeLessThanOrEqual(3);
    for (const r of runs) expect(JSON.stringify(r.layer).length).toBeLessThan(6144); // (6 KB since #542: nineteen styles, more neighbours used together; the largest run of 64 was 4,311 bytes)
  });
});
