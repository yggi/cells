/**
 * `metric_accent` (#799, #1248): a bar's levels from its meter's grades (#906), written in cells since #1248 (a sum of
 * the meter's grades, its density a comparison, #1258, its sync a shift, #1257). Held to the built-in it was, its
 * formula kept here as the oracle: 120 seeded cases over every meter it weighs (the bound, named here: a compile each).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { meterGrades, metricWeights } from './accent';
import { compileSource } from './compile';
import { eventsBetween, plan } from './realize';
import { expand } from './use';
import { answered } from '../repository/answered';
import { resolveSeed } from '../repository/library';

interface Args {
  readonly density: number;
  readonly sync: number;
  readonly peak: number;
  readonly floor: number;
}
const DEFAULTS: Args = { density: 1, sync: 0, peak: 0.8, floor: 0.2 };

/** The built-in's formula (#799, removed in #1248): each step leaned toward the next, kept at 1 − density, floor to peak. */
function oracle(meter: string, a: Args): number[] {
  const w = metricWeights(meter)!;
  const leaned = w.map((x, i) => (1 - a.sync) * x + a.sync * w[(i + 1) % w.length]!);
  return leaned.map((x) => (x >= 1 - a.density - 1e-9 ? a.floor + (a.peak - a.floor) * x : 0));
}

/** What the fragment plays: a bar of sixteenths at its levels, `meter` a signature. */
function played(meter: string, a: Partial<Args> = {}): number[] {
  const n = metricWeights(meter)!.length;
  const args = Object.entries(a).map(([k, v]) => `${k}=${v}`);
  const text = [
    `&bar meter("${meter}") step=120bpm`,
    `&grades meter("${meter}", 16n) step=16n`,
    `&a from metric_accent(${[...args, 'meter=&grades'].join(', ')})`,
    '&v s=sine loop=C5',
    `&h step=16n &v!${n}`,
    '&out map=sample [&h * &a]',
  ].join('\n');
  const events = (t: string) => {
    const r = compileSource(t, undefined, { resolve: resolveSeed });
    expect(
      r.diagnostics.filter((d) => d.severity === 'error'),
      t,
    ).toEqual([]);
    return eventsBetween(
      plan(r, () => 0),
      0,
      64,
    ) as unknown as { at: number; levels: { level: number }[] }[];
  };
  // (the bar's end: the step after its last, as the same steps played at full level place it)
  const bar = events(text.replace('[&h * &a]', '[&h]'))[n]!.at;
  return events(text)
    .filter((e) => e.at < bar - 1e-9)
    .map((e) => e.levels[0]!.level);
}

/** The family's meter contract, version 2 (yggi/music-commons `contracts/meter`): its groupings' grades, a sixteenth a step. */
const CONTRACT = JSON.parse(readFileSync(new URL('../../fixtures/contracts/meter.json', import.meta.url), 'utf8')) as {
  readonly names: Readonly<Record<string, readonly number[]>>;
  readonly vectors: readonly { readonly groups: readonly number[]; readonly grades: string }[];
};

/** The levels a step plays at: a step not kept plays nothing, so it has no event. */
const heard = (levels: number[]) => levels.filter((x) => x > 0);

describe('metric_accent (#799, #906)', () => {
  it('weighs 4/4 in sixteenths as it always did: one, three, two and four, the eighths, the sixteenths', () => {
    expect(metricWeights('4/4')).toEqual([1, 0.2, 0.4, 0.2, 0.6, 0.2, 0.4, 0.2, 0.8, 0.2, 0.4, 0.2, 0.6, 0.2, 0.4, 0.2]);
  });

  it('weighs a bar by its meter, not its count of steps: 3/4 stresses its beats, 6/8 its dotted quarters', () => {
    const w34 = metricWeights('3/4')!;
    // (3/4's two beats after one, steps 4 and 8, weigh more than step 6, where 6/8 puts its second beat)
    expect(w34[4]).toBeGreaterThan(w34[6]!);
    expect(w34[8]).toBeGreaterThan(w34[6]!);
    const w68 = metricWeights('6/8')!;
    expect(w68[6]).toBeGreaterThan(w68[4]!);
    expect(w68[3]).toBe(0.2);
    // (7/8 as 3+2+2: its groups on the sixth and tenth sixteenths)
    expect(meterGrades('7/8')).toBe('*,.,.,+,.,+,.,');
  });

  it('has the contract’s grades for every grouping of two groups or more and every name, and none refuses', () => {
    let n = 0;
    for (const v of CONTRACT.vectors) {
      if (v.groups.length < 2) continue;
      expect(meterGrades(v.groups.join('+')), v.groups.join('+')).toBe(v.grades);
      n++;
    }
    for (const [name, groups] of Object.entries(CONTRACT.names)) {
      const v = CONTRACT.vectors.find((x) => x.groups.join('+') === groups.join('+'))!;
      expect(meterGrades(name), name).not.toBeNull();
      expect(metricWeights(name)!.length, name).toBe(v.grades.length * (meterGrades(name)!.length / v.grades.length));
    }
    expect(n).toBeGreaterThan(100);
  });

  it('answers its fragment’s defaults as its page says, through a from line', () => {
    expect(played('4/4').map((x) => +x.toFixed(6))).toEqual([0.8, 0.32, 0.44, 0.32, 0.56, 0.32, 0.44, 0.32, 0.68, 0.32, 0.44, 0.32, 0.56, 0.32, 0.44, 0.32]);
  });

  it('takes the piece’s own meter line: 7/8 weighed as 3+2+2', () => {
    expect(played('7/8')).toEqual(heard(oracle('7/8', DEFAULTS)).map((x) => expect.closeTo(x, 9)));
  });

  it('density keeps the strongest steps; sync lends a step the weight of the one after it', () => {
    expect(played('4/4', { density: 0 })).toEqual([expect.closeTo(0.8, 9)]);
    // (the sixteenth before each beat, an anticipation, plays where the other sixteenths don't)
    const leaned = oracle('4/4', { ...DEFAULTS, density: 0.75, sync: 0.2 });
    expect(leaned.map((x) => x !== 0)).toEqual([true, false, true, true, true, false, true, true, true, false, true, true, true, false, true, true]);
    expect(played('4/4', { density: 0.75, sync: 0.2 })).toEqual(heard(leaned).map((x) => expect.closeTo(x, 9)));
  });

  it('plays what the built-in played, for any arguments over every meter it weighs (120 cases)', () => {
    let seed = 799;
    const next = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
    const meters = ['2/4', '3/4', '4/4', '5/4', '6/8', '7/8', '9/8', '10/8', '12/8', '2/2', '6/4'];
    for (let k = 0; k < 120; k++) {
      const meter = meters[Math.floor(next() * meters.length)]!;
      const [density, sync, peak, floor] = [next(), next(), next(), next()].map((x) => +x.toFixed(2));
      const a = { density: density!, sync: sync!, peak: peak!, floor: floor! };
      expect(played(meter, a), JSON.stringify({ meter, ...a })).toEqual(heard(oracle(meter, a)).map((x) => expect.closeTo(x, 9)));
    }
  });

  it('is answered where a groove takes it as the line of levels it plays, as the built-in wrote it, to six decimals (answered, #799)', () => {
    expect(answered('&euclidLevel from metric_accent(floor=.23, peak=.3)\n&x s=sine')).toBe(
      `&euclidLevel map=amp step=16n ${oracle('4/4', { ...DEFAULTS, floor: 0.23, peak: 0.3 })
        .map((x) => String(+x.toFixed(6)))
        .join(' ')}\n&x s=sine`,
    );
    expect(answered('&a from metric_accent(density=.75, sync=.2)')).toBe(
      `&a map=amp step=16n ${oracle('4/4', { ...DEFAULTS, density: 0.75, sync: 0.2 })
        .map((x) => String(+x.toFixed(6)))
        .join(' ')}`,
    );
    // (a copy that reads a cell of the piece's is written out as its lines)
    const lines = answered('&grades meter("7/8", 16n) step=16n\n&a from metric_accent(meter=&grades)').split('\n');
    expect(lines).toContain('&a_peak .8');
    expect(lines.some((l) => / from /.test(l))).toBe(false);
    expect(expand('&a from metric_accent', resolveSeed)).toContain('&a_meter meter("4/4", 16n) step=16n');
  });
});
