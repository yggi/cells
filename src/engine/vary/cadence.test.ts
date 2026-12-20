// A progression's cadence read from the progression (#948, decision 140): the lap's last bar, each bar where a tonic
// reached straight from its dominant ends, and, where the lap ends on its dominant reached straight from its tonic, the
// tonic's last bar before it (the turnaround). Every seed's cadence in C major and minor, the same through `anchorsOf` and
// `fixedStepsOf`; the shapes the rule reads, each on a progression written for it.
import { describe, expect, it } from 'vitest';
import { seedFragments } from '../../repository/seed';
import { anchorsOf, fixedStepsOf } from '.';

const BENCH = (mode: string, meter = '4/4') => `&bar meter("${meter}") step=120bpm\n&key scale(${mode}, C)`;

/** Each seed's cadence steps, in both modes; the four-bar seeds' as before (the last bar), the others named. */
const CADENCES: Record<string, readonly number[]> = {
  tonic_vamp: [7], // (was 3 and 7: bar 4 of a held tonic is no cadence)
  vamp_to_the_seventh: [7], // (was 3 and 7)
  vamp_to_the_fourth: [7], // (was 3 and 7)
  vamp_to_the_sixth: [7], // (was 3 and 7)
  vamp_to_the_fifth: [3, 7], // (the turnaround: I's last bar, then V)
  dark_cadence: [3],
  haunted_progression: [7], // (was 3 and 7: V–vi at bar 4 is not read)
  axis_progression: [3],
  fifths_sequence: [7], // (was 3 and 7: bar 4's iii is no cadence)
  twelve_bar: [10, 11], // (was 3, 7 and 11: the turnaround, I then V)
  korobeiniki_changes: [3, 7], // (V–I at bars 3 and 4, 7 and 8)
  montuno: [3],
  ninth_vamp: [3],
  ninth_loop: [3],
  turnaround: [2, 3], // (two bars: the last, ii and V)
  ii_v_i: [3], // (I reached from V at bar 3, held through bar 4)
  minor_swing: [5, 7], // (was 3 and 7: the turnaround, i at bar 6, then V7)
  authentic_cadence: [3],
  four_chord_pop: [3],
  pachelbel_canon: [7], // (was 3 and 7)
  bebop_ii_v_i: [3],
  quick_change: [10, 11], // (as twelve_bar's)
};

describe("a progression's cadence, read from it (#948)", () => {
  it('names every seed', () => {
    expect(
      seedFragments('harmony')
        .map((f) => f.id)
        .sort(),
    ).toEqual(Object.keys(CADENCES).sort());
  });

  for (const mode of ['major', 'minor'])
    it.each(seedFragments('harmony').map((f) => [f.id, f.text] as const))(`%s in C ${mode}: its cadence, the same as anchor and as fixed steps`, (id, text) => {
      const anchors = anchorsOf(text, BENCH(mode)).filter((a) => a.reason === 'cadence');
      expect(anchors.map((a) => a.step)).toEqual(CADENCES[id]);
      expect(fixedStepsOf(text, { workbench: BENCH(mode) })).toEqual({ '&harm': CADENCES[id] });
    });

  const cadence = (harm: string, meter?: string) => fixedStepsOf(`&harm over=&key ${harm}`, { workbench: BENCH('major', meter) })['&harm'];

  it('the lap’s last bar, where nothing else cadences: whatever it holds', () => {
    expect(cadence('step=1m%4 [0,2,4] [3,5,7] [5,7,9] [3,5,7]')).toEqual([3]);
    expect(cadence('step=1m%2 [0,2,4] [3,5,7]')).toEqual([1]);
    expect(cadence('step=1m%16 [0,2,4]!8 [5,7,9]!8')).toEqual([15]);
  });

  it('an authentic cadence: a tonic straight after its dominant, through the last bar it is held', () => {
    expect(cadence('step=1m%8 [1,3,5] [4,6,8] [0,2,4] [5,7,9] [3,5,7] [1,3,5] [4,6,8] [5,7,9]')).toEqual([2, 7]);
    expect(cadence('step=1m%8 [3,5,7] [4,6,8] [0,2,4]!3 [3,5,7] [5,7,9] [4,6,8]')).toEqual([4, 7]);
    // (a tonic after a subdominant, or a dominant on another root, is none)
    expect(cadence('step=1m%8 [3,5,7] [0,2,4] [1,3,5] [0,2,4] [5,7,9] [3,5,7] [1,3,5] [5,7,9]')).toEqual([7]);
    // (the lap's first bar, reached from its last across the loop, is the lap's last bar's cadence, not one of its own)
    expect(cadence('step=1m%4 [0,2,4] [5,7,9] [3,5,7] [4,6,8]')).toEqual([3]);
  });

  it('a step’s halves: the tonic its first half reaches, from the dominant the one before ends on', () => {
    expect(cadence('step=1m%4 [[1,3,5] [4,6,8]] [0,2,4] [3,5,7] [5,7,9]')).toEqual([1, 3]);
    expect(cadence('step=1m%4 [4,6,8] [[0,2,4] [3,5,7]] [3,5,7] [5,7,9]')).toEqual([1, 3]);
  });

  it('the turnaround: a lap that ends on its dominant straight from its tonic keeps the tonic’s last bar', () => {
    expect(cadence('step=1m%8 [3,5,7]!2 [0,2,4]!4 [4,6,8]!2')).toEqual([5, 7]);
    expect(cadence('step=1m%4 [0,2,4] [3,5,7] [1,3,5] [4,6,8]')).toEqual([3]);
  });

  it('steps shorter than a bar: every step that sounds in a cadence bar', () => {
    expect(cadence('step=2n%4m [0,2,4] [5,7,9] [1,3,5] [4,6,8] [0,2,4]!2 [3,5,7] [4,6,8]')).toEqual([4, 5, 6, 7]);
    expect(cadence('step=1m%6 [0,2,4] [3,5,7] [4,6,8] [0,2,4] [3,5,7] [0,2,4]', '3/4')).toEqual([3, 5]);
  });

  it('reads the dominant by pitch, so a key that moves its fifth moves its cadence', () => {
    // (in a whole-tone table, degree 4 is no fifth above degree 0: no dominant, so the lap's last bar alone)
    const text = '&harm over=&key step=1m%4 [1,3,5] [4,6,8] [0,2,4] [3,5,7]';
    expect(fixedStepsOf(text, { workbench: BENCH('major') })['&harm']).toEqual([2, 3]);
    expect(fixedStepsOf(text, { workbench: '&bar meter("4/4") step=120bpm\n&key scale(wholetone, C)' })['&harm']).toEqual([3]);
  });
});
