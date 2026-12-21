// A takeover of the keys held for a host that plans its own windows (#1273): what it strikes, keeps and lets go, against
// what the live player does over the same two loads.
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { codeShifts } from './program';
import { plan, type Plan } from './realize';
import { createPlayer, DEFAULT_WINDOW } from './player';
import { withHeldNotes } from './heldnotes';
import { lastingAt, takeover } from './takeover';

const RATE = 48000;
const key = (freq: number) => Math.round(69 + 12 * Math.log2(freq / 440));
/** Chords (processors.md) over C ionian: a seventh on the key held, led from the chord before. */
const CHORDS = '&bar meter("4/4") step=120bpm\n&key scale(ionian, C)\n&chord over=&key on=&in step=&in lead [0,2,4,6]\n&lead loop=C4\n&keys map=midi [&chord * &inLevel * &lead]';
const planOf = (keys: number[], text = CHORDS): Plan => {
  const r = compileSource(
    withHeldNotes(
      text,
      keys,
      keys.map(() => 100),
      { into: 'in' },
    ),
  );
  expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  return plan(r, codeShifts(r), r.off);
};
const keys = (ns: readonly { freq: number }[]) => ns.map((n) => key(n.freq)).sort((a, b) => a - b);

/** The live player: `from` held, then `to` loaded at 0.5 s; the keys struck from where it took over, and that second. */
const live = (from: number[], to: number[], text = CHORDS) => {
  const player = createPlayer({ probe: true });
  player.load(
    withHeldNotes(
      text,
      from,
      from.map(() => 100),
      { into: 'in' },
    ),
    0,
  );
  let loaded = 0;
  for (let at = 0; at < RATE; at += DEFAULT_WINDOW) {
    if (!loaded && at + DEFAULT_WINDOW > 0.5 * RATE)
      loaded = player.load(
        withHeldNotes(
          text,
          to,
          to.map(() => 100),
          { into: 'in' },
        ),
        0.5,
      ).at!;
    player.render(DEFAULT_WINDOW);
  }
  const os = player.onsets();
  return { before: keys(os.filter((o) => o.frame / RATE < loaded - 1e-9)), after: keys(os.filter((o) => o.frame / RATE >= loaded - 1e-9)), loaded };
};

describe('takeover (#1273)', () => {
  it('finds the lasting notes under way, struck where asked, and none at the start or with no keys held', () => {
    expect(keys(lastingAt(planOf([57]), 0.5))).toEqual([57, 60, 64, 67]);
    expect(lastingAt(planOf([57]), 0.5).every((n) => n.at === 0.5)).toBe(true);
    expect(lastingAt(planOf([57]), 0)).toEqual([]);
    expect(lastingAt(planOf([]), 0.5)).toEqual([]);
  });

  it('over Chords with the keys going from A3 to D3: the strikes the live player makes, the tones tied kept, the rest let go', () => {
    const { before, after, loaded } = live([57], [50]);
    const t = takeover(planOf([57]), planOf([50]), loaded);
    // (Am7, then Dm7 led from it: its A and C tied, E down to D, G down to F)
    expect(before).toEqual([57, 60, 64, 67]);
    expect(after).toEqual([62, 65]);
    expect(keys(t.strike)).toEqual(after);
    expect([keys(t.keep), keys(t.release)]).toEqual([
      [57, 60],
      [64, 67],
    ]);
    expect(t.strike.every((n) => Math.abs(n.at - loaded) < 1e-9)).toBe(true);
    expect([...keys(t.keep), ...keys(t.release)].sort((a, b) => a - b)).toEqual(before);
    // (what is struck sounds with what is kept: Dm7, led)
    expect([...keys(t.keep), ...keys(t.strike)].sort((a, b) => a - b)).toEqual([...keys(lastingAt(t.plan, loaded + 0.25))]);
    expect(t.plan.led).toBeDefined();
  });

  it('with tie=0 strikes the whole chord and lets every tone before it go, as the live player does', () => {
    const text = CHORDS.replace('step=&in', 'step=&in tie=0');
    const { after, loaded } = live([57], [50], text);
    const t = takeover(planOf([57], text), planOf([50], text), loaded);
    expect(keys(t.strike)).toEqual(after);
    expect(t.keep).toEqual([]);
    expect(keys(t.release)).toEqual([57, 60, 64, 67]);
  });

  it('from a piece with nothing lasting: the new one struck whole, unled', () => {
    const silent = planOf([]);
    const t = takeover(silent, planOf([50]), 0.5);
    expect(keys(t.strike)).toEqual(keys(lastingAt(planOf([50]), 0.5)));
    expect(t.plan.led).toBeUndefined();
    expect([t.keep, t.release]).toEqual([[], []]);
  });
});
