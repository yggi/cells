// Guides (decision 112, #1035): lines a frontend plays beside the score it is given, each on a MIDI card of its own,
// read back by its card. With none the score is unchanged; the tonic guide is one note a bar on the bar's first step,
// held the bar, its pitch class the key's tonic, in every key and every meter cells names (finite: all of them).
import { describe, expect, it } from 'vitest';
import { compileSource } from '../engine/compile';
import { planOf } from '../engine/host';
import { channelTable, midiNote, noteOf, router, routesOf } from '../engine/midi';
import { notesOf } from '../engine/notesof';
import type { Played } from '../engine/realize';
import { eventsBetween } from '../engine/realize';
import { windowAt } from '../engine/schedule';
import { SCALES } from '../theory/modes';
import { bandLine, resolveBand } from './band';
import { GUIDE_CHANNEL, HOLD_SECONDS, guideLines, guideOf, holdGuides, withGuides, type Guide } from './guides';
import { ofFacet, resolveSeed } from './library';

/** What a text plays over its first `seconds`, every note. */
const played = (text: string, seconds: number, resolve = resolveSeed): readonly Played[] => {
  const plan = planOf(text, undefined, { resolve });
  expect(plan.result.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  return windowAt(plan, 0, seconds - 1e-9).events;
};

const r = (x: number) => Math.round(x * 1e6) / 1e6;
/** A note as `at dur note`, on the guide it comes from. */
const show = (e: Played) => `${r(e.at)} ${r(e.dur)} ${noteOf(e.freq).note}`;

/** A band's score of five parts, as band.test.ts writes one: what a conductor sends. */
const BAND_SCORE = (() => {
  const lines = [
    '&bar meter("4/4") step=120bpm',
    '&key scale(dorian, D)',
    '&harm over=&key step=2n [0,2,4] [3,5,7] [4,6,8]@2',
    '&kick step=4n &bd &bd &bd &bd',
    '&drumlines [&kick]',
    '&bassline over=&harm step=4n 0 ~ 2 ~',
    '&padline over=&harm step=1m [0,1,2]@4',
    '&leadline over=&harm step=4n 4 3 2 0',
    '&clickline=count from click &bar',
    '&style style=&(map=style sync=.5 harm=.5 bite=.5 mood=.5)',
  ].join('\n');
  return `${lines}\n${bandLine(lines)}`;
})();

const TONIC: Guide = { name: 'tonic', id: 'tonic_guide', over: 'key' };
const CHORD: Guide = { name: 'chord', id: 'chord_guide', over: 'harm' };
const ROOT: Guide = { name: 'root', id: 'root_guide', over: 'harm' };
const PHRASE: Guide = { name: 'phrase', id: 'phrase_guide', over: 'key' };

describe('the facet guide (#1035)', () => {
  it('holds the five guides (#1053: the held notes’ arpeggiator), each a template over one cell of the score, at the centre of style space', () => {
    expect(ofFacet('guide').map((f) => f.id)).toEqual(['tonic_guide', 'chord_guide', 'root_guide', 'phrase_guide', 'held_arp']);
  });

  it('each compiles beside a band’s score with nothing said', () => {
    for (const g of [TONIC, CHORD, ROOT, PHRASE]) expect(compileSource(withGuides(BAND_SCORE, [g]), undefined, { resolve: resolveBand(BAND_SCORE) }).diagnostics, g.id).toEqual([]);
  });
});

describe('a frontend’s guides beside the score it is given (decision 112)', () => {
  it('with none, the score is the score: not a character moves', () => {
    expect(withGuides(BAND_SCORE, [])).toBe(BAND_SCORE);
  });

  it('adds notes and moves none of the score’s: every note it played before plays as it did, on its card and channel', () => {
    const resolve = resolveBand(BAND_SCORE);
    const key = (e: Played) => `${show(e)} ${e.voice} ${JSON.stringify(e.midi)}`;
    const before = played(BAND_SCORE, 8, resolve).map(key).sort();
    const guided = played(withGuides(BAND_SCORE, [TONIC, CHORD, ROOT, PHRASE]), 8, resolve);
    expect(
      guided
        .filter((e) => guideOf(e, [TONIC, CHORD, ROOT, PHRASE]) === null)
        .map(key)
        .sort(),
    ).toEqual(before);
    expect(guided.length).toBeGreaterThan(before.length);
  });

  it('never silences a score that writes no card of its own: its built-in card is written out beside the guides’ (decision 064)', () => {
    const bare = ['&bar meter("4/4") step=120bpm', '&key scale(major, D)', '&tune over=&key step=4n 0 2 4', '&v loop=C4', '&out [&tune * &v]', '&drone loop=A2'].join('\n');
    const key = (e: Played) => `${show(e)} ${e.voice} ${e.gains.join()} ${e.unheard ?? false}`;
    const alone = played(bare, 4).map(key).sort();
    expect(alone.length).toBeGreaterThan(2);
    const guided = withGuides(bare, [TONIC]);
    expect(guided.split('\n')).toContain('&guidesSound map=sample postgain=0.32 [&out, &drone]');
    expect(
      played(guided, 4)
        .filter((e) => !guideOf(e, [TONIC]))
        .map(key)
        .sort(),
    ).toEqual(alone);
    // (the same sound through the audio: the card's master is the built-in one's)
    expect(compileSource(guided, undefined, { resolve: resolveSeed }).diagnostics.filter((d) => d.severity !== 'info')).toEqual(
      compileSource(bare, undefined, { resolve: resolveSeed }).diagnostics.filter((d) => d.severity !== 'info'),
    );
  });

  it('writes no card beside a score that has one (a band’s), and names its own clear of the score’s words', () => {
    expect(
      withGuides(BAND_SCORE, [TONIC])
        .split('\n')
        .some((l) => l.includes('map=sample') && !BAND_SCORE.includes(l)),
    ).toBe(false);
    const bare = '&a loop=A4\n&guidesSound loop=A3\n&key scale(major, C)';
    expect(withGuides(bare, [TONIC]).split('\n')).toContain('&guidesSound2 map=sample postgain=0.32 [&a, &guidesSound]');
  });

  it('reads each note back by its guide, not its channel: two guides on one channel, and one on the click’s 16, told apart', () => {
    const guides = [TONIC, ROOT, { ...PHRASE, channel: 16 }];
    const events = played(withGuides(BAND_SCORE, guides), 8, resolveBand(BAND_SCORE));
    const by = (name: string) => events.filter((e) => guideOf(e, guides) === name);
    expect(by('tonic').map(show)).toEqual(['0 2 62', '2 2 62', '4 2 62', '6 2 62']);
    expect(by('root').map(show)).toEqual(['0 1 62', '1 1 67', '2 1 69', '3 1 69', '4 1 62', '5 1 67', '6 1 69', '7 1 69']);
    expect(by('phrase').map(show)).toEqual(['0 2 62']);
    expect([...new Set([...by('tonic'), ...by('root')].flatMap((e) => e.midi!.map((m) => m.channel)))]).toEqual([GUIDE_CHANNEL]);
    expect(by('phrase')[0]!.midi!.map((m) => m.channel)).toEqual([16]);
    // (the click goes out on 16 as well, and is the score's: no guide's)
    const clicks = events.filter((e) => e.midi?.some((m) => m.channel === 16) && guideOf(e, guides) === null);
    expect(clicks.length).toBe(16);
  });

  it('goes out on MIDI alone: on its own card, at its slot, and on no card of the band’s', () => {
    const guides = [{ ...TONIC, channel: 1, port: 2 }];
    const events = played(withGuides(BAND_SCORE, guides), 2, resolveBand(BAND_SCORE)).filter((e) => guideOf(e, guides));
    expect(events.map((e) => e.midi)).toEqual([[{ card: 'tonic', mix: null, channel: 1, port: 2, gain: 0.8 }]]);
  });

  it('plays at its level, .8 where it names none, as every part', () => {
    const gainOf = (level?: number) => {
      const guides = [{ ...TONIC, ...(level === undefined ? {} : { level }) }];
      return played(withGuides(BAND_SCORE, guides), 2, resolveBand(BAND_SCORE))
        .filter((e) => guideOf(e, guides))
        .map((e) => e.midi![0]!.gain);
    };
    expect(gainOf()).toEqual([0.8]);
    expect(gainOf(0.4)).toEqual([0.4]);
  });
});

describe('the chord guides read the harmony in force', () => {
  const SCORE = ['&bar meter("4/4") step=120bpm', '&key scale(major, D)', '&harm over=&key step=1m [0,2,4]@2 [6,8,10,12]'].join('\n');
  const notes = (g: Guide, seconds = 6) =>
    played(withGuides(SCORE, [g]), seconds)
      .filter((e) => guideOf(e, [g]))
      .map(show)
      .sort((a, b) => parseFloat(a) - parseFloat(b) || a.localeCompare(b));

  it('chord_guide: the chord’s root, third and fifth each step of the harmony, held the step', () => {
    // (D major: D F♯ A on each of its two bars, then C♯ E G, the triad on the seventh degree)
    expect(notes(CHORD)).toEqual(['0 2 62', '0 2 66', '0 2 69', '2 2 62', '2 2 66', '2 2 69', '4 2 73', '4 2 76', '4 2 79']);
  });

  it('root_guide: the chord’s root each step of the harmony, held the step', () => {
    expect(notes(ROOT)).toEqual(['0 2 62', '2 2 62', '4 2 73']);
  });

  it('phrase_guide: the tonic on the first bar of each phrase, held the bar, four bars where it is passed no length', () => {
    expect(notes(PHRASE, 16)).toEqual(['0 2 62', '8 2 62']);
    expect(notes({ ...PHRASE, args: { bars: 8 } }, 40)).toEqual(['0 2 62', '16 2 62', '32 2 62']);
    expect(notes({ ...PHRASE, args: { bars: 3 } }, 14)).toEqual(['0 2 62', '6 2 62', '12 2 62']);
    expect(notes({ ...PHRASE, args: { bars: 64 } }, 260)).toEqual(['0 2 62', '128 2 62', '256 2 62']);
    expect(notes({ ...PHRASE, args: { bars: 2 } }, 10)).toEqual(['0 2 62', '4 2 62', '8 2 62']);
  });
});

describe('a guide holds or strikes: Guide.hold (the owner on #1037, 2026-12-04)', () => {
  // (D major, five bars: I two bars written as one step held (@2), then IV twice, written twice, then I)
  const SCORE = ['&bar meter("4/4") step=120bpm', '&key scale(major, D)', '&harm over=&key step=1m [0,2,4]@2 [3,5,7] [3,5,7] [0,2,4]'].join('\n');
  const guided = (guides: readonly Guide[]) => {
    const plan = planOf(withGuides(SCORE, guides), undefined, { resolve: resolveSeed });
    expect(plan.result.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    return plan;
  };
  /** A guide's notes over `cuts`' windows, each window held as a frontend holds it, as `at dur note`. */
  const notes = (g: Guide, cuts: readonly number[] = [0, 10]) => {
    const plan = guided([g]);
    return cuts
      .slice(1)
      .flatMap((to, i) => holdGuides(plan, eventsBetween(plan, cuts[i]!, to), [g]))
      .filter((e) => guideOf(e, [g]))
      .map(show)
      .sort((a, b) => parseFloat(a) - parseFloat(b) || a.localeCompare(b));
  };

  it('strikes at each step where it names no hold: the root on every bar, the same chord again on the next', () => {
    expect(notes(ROOT)).toEqual(['0 2 62', '2 2 62', '4 2 67', '6 2 67', '8 2 62']);
    expect(notes({ ...ROOT, hold: false })).toEqual(notes(ROOT));
  });

  it('holds where it says so: a chord struck again on the next step is one note, held until the chord changes', () => {
    // (the harmony comes round after five bars, its I into its I: the last chord holds on through the first two bars again)
    expect(notes({ ...ROOT, hold: true })).toEqual(['0 4 62', '4 4 67', '8 6 62']);
    expect(notes({ ...CHORD, hold: true })).toEqual(['0 4 62', '0 4 66', '0 4 69', '4 4 67', '4 4 71', '4 4 74', '8 6 62', '8 6 66', '8 6 69']);
  });

  it('gives the same notes however the windows are cut: a held chord once, in the window it is struck in', () => {
    for (const g of [
      { ...ROOT, hold: true },
      { ...CHORD, hold: true },
    ])
      expect(notes(g, [0, 1, 3, 4, 5, 7, 7.5, 10])).toEqual(notes(g));
  });

  it('holds the tonic too, where asked: every bar one key, so one note, struck again each whole minute (why holding is not the default)', () => {
    expect(notes({ ...TONIC, hold: true })).toEqual(['0 60 62']);
    expect(notes({ ...TONIC, hold: true }, [0, 59, 61, 62, 130])).toEqual(['0 60 62', '60 60 62', '120 60 62']);
    expect(notes(TONIC)).toEqual(['0 2 62', '2 2 62', '4 2 62', '6 2 62', '8 2 62']);
    expect(HOLD_SECONDS).toBe(60);
  });

  it('leaves every other note as it was: the score’s, and a guide’s that strikes', () => {
    const plan = guided([{ ...ROOT, hold: true }, TONIC]);
    const all = eventsBetween(plan, 0, 10);
    const kept = holdGuides(plan, all, [{ ...ROOT, hold: true }, TONIC]);
    expect(kept.filter((e) => guideOf(e, [ROOT]) === null)).toEqual(all.filter((e) => guideOf(e, [ROOT]) === null));
    expect(holdGuides(plan, all, [ROOT, TONIC])).toEqual(all);
  });
});

describe('the tonic guide in every key and every meter (finite: 12 tonics × 15 scales × 13 meters)', () => {
  const TONICS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  // (every meter cells names, as band.test.ts counts them, each with its beats: at 120 bpm a beat is half a second)
  const METERS: Readonly<Record<string, number>> = {
    '2/4': 2,
    '3/4': 3,
    '4/4': 4,
    '5/4': 5,
    '6/8': 2,
    '9/8': 3,
    '12/8': 4,
    '3/8': 1,
    '2/2': 2,
    '3/2': 3,
    '5/8': 2,
    '7/8': 3,
    '10/8': 4,
  };
  const KEYS = TONICS.flatMap((tonic, pc) => Object.keys(SCALES).map((scale) => ({ tonic, pc, scale })));
  const BARS = 3;

  it.each(Object.entries(METERS))('%s: one note a bar on its first step, held the bar, the key’s tonic at 60–71', (meter, beats) => {
    // (one text a meter: every key a cell of its own, each read by a guide of its own, told apart by its card)
    const keys = KEYS.map((k, i) => `&k${i} scale(${k.scale}, ${k.tonic})`);
    const guides = KEYS.map((_, i): Guide => ({ name: `g${i}`, id: 'tonic_guide', over: `k${i}` }));
    const bar = beats * 0.5;
    const events = played(withGuides([`&bar meter("${meter}") step=120bpm`, ...keys].join('\n'), guides), BARS * bar);
    expect(events.every((e) => guideOf(e, guides) !== null)).toBe(true);
    KEYS.forEach((k, i) => {
      const mine = events.filter((e) => guideOf(e, guides) === `g${i}`);
      const what = `${k.scale} ${k.tonic} in ${meter}`;
      expect(
        mine.map((e) => [r(e.at), r(e.dur)]),
        what,
      ).toEqual(Array.from({ length: BARS }, (_, b) => [r(b * bar), r(bar)]));
      expect(new Set(mine.map((e) => noteOf(e.freq).note)), what).toEqual(new Set([60 + k.pc]));
    });
  });
});

describe('guideLines refuses a guide it can’t write', () => {
  it.each([
    [{ ...TONIC, name: 'two words' }, /a word/],
    [{ ...TONIC, over: '&key' }, /bare/],
    [{ ...TONIC, channel: 17 }, /1–16/],
    [{ ...TONIC, channel: 0 }, /1–16/],
    [{ ...TONIC, port: 0 }, /slot/],
    [{ ...TONIC, level: -1 }, /0 or more/],
    [{ ...TONIC, id: 'no_such_guide' }, /no fragment/],
    [{ ...TONIC, id: 'gm_kit' }, /no template/],
    [{ ...PHRASE, args: { beats: 4 } }, /takes no beats=/],
    [{ ...PHRASE, args: { bars: '4 ~' } }, /not a number or a word/],
  ] as const)('%o', (g, message) => {
    expect(() => guideLines([g])).toThrow(message);
  });

  it('two guides of one name', () => {
    expect(() => guideLines([TONIC, { ...CHORD, name: 'tonic' }])).toThrow(/two guides of one name/);
  });

  it('writes three lines a guide: its copy over the score’s cell, its voice at C4, its card', () => {
    expect(guideLines([{ ...PHRASE, args: { bars: 8 } }]).split('\n')[0]).toBe('&phraseLine=guide from phrase_guide(bars=8) &key');
    expect(guideLines([TONIC]).split('\n')).toEqual(['&tonicLine=guide from tonic_guide &key', '&tonicV loop=C4', '&tonic map=midi(15, 1) [&tonicLine * &tonicV * 0.8]']);
  });
});

describe('notesOf with the guides (#1158)', () => {
  it('says which guide each note is of and holds those that hold, as the chain a frontend ran does; the score’s notes are as without', () => {
    const guides: Guide[] = [
      { ...CHORD, hold: true },
      { ...ROOT, channel: 13 },
      { ...TONIC, channel: 14 },
    ];
    const text = withGuides(BAND_SCORE, guides);
    const plan = planOf(text, undefined, { resolve: resolveBand(BAND_SCORE) });
    const to = 16;
    const route = router(plan.result, channelTable(plan.result));
    const chain = holdGuides(plan, windowAt(plan, 0, to).events, guides).flatMap((e) =>
      routesOf(route(e)).flatMap((x) => {
        const note = midiNote(e, x);
        return note ? [{ ...note, guide: guideOf(e, guides) }] : [];
      }),
    );
    const got = notesOf(plan, { to, guides });
    expect(got.map(({ output: _o, voice: _v, reading: _r, env: _e, cents: _c, ...n }) => n)).toEqual(chain);
    for (const g of guides) expect(got.filter((n) => n.guide === g.name).length, g.name).toBeGreaterThan(0);
    // (a held chord is one note a key where the plain read has one a step)
    const plain = notesOf(plan, { to });
    expect(got.length).toBeLessThan(plain.length);
    expect(plain.every((n) => !('guide' in n))).toBe(true);
    const own = new Set(plan.tracks.filter((t) => t.output.midi?.some((m) => guides.some((g) => g.name === m.card))).map((t) => t.output.id));
    expect(got.filter((n) => n.guide === null).map(({ guide: _g, ...n }) => n)).toEqual(plain.filter((n) => !own.has(n.output!)));
  });
});
