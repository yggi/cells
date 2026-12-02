// The default band (decision 063 §1, #391): a score that ends in `* from band` played on the seed library's band, its
// five performers under `&band`, two voices reading the score's `&style`, a sound card and a MIDI card on Jambot's
// channels; and which instrument a performer plays at a style, the band's choice, read at resolution (`band.ts`).
// The bound over Jambot's twenty sections, MIDI out unchanged and the sound card rendered clean: `band.slow.test.ts`.
import { describe, expect, it } from 'vitest';
import { compileSource } from '../engine/compile';
import { planOf } from '../engine/host';
import { channelTable, midiNote, router, routesOf } from '../engine/midi';
import { windowAt } from '../engine/schedule';
import { bandAt, bandLine, CENTRE, INSTRUMENT_REACH, instrumentsAt, PERFORMER_VOICES, resolveBand, scoreStyle } from './band';
import { bodyOf } from '../engine/use';
import { resolveSeed } from './library';
import { AMBIENT, BOSSA_NOVA, DEEP_HOUSE, ELECTRO_SWING, FUNK, LO_FI, SPOOKY, SWING_JAZZ, SYNTH_POP, TECHNO } from './styles';
import { seedFragments } from './seed';

const INSTRUMENT_FRAGMENTS = seedFragments('instruments');
const BAND_FRAGMENTS = seedFragments('bands');

const band = BAND_FRAGMENTS.find((f) => f.id === 'band')!.text;
const lineOf = (text: string, voice: string) => text.split('\n').find((l) => l.startsWith(`&${voice} `));

/** A score of the five parts, one bar each, at a style: what a conductor sends, ending in `* from band`. */
const score = (
  style: string,
  parts: Readonly<Record<string, string>> = { drumlines: '&kick', bassline: '0 ~ 2 ~', padline: '[0,2,4]@4', stabline: '~ [0,2] ~ [0,2]', leadline: '4 3 2 0' },
  more: readonly string[] = [],
) => {
  const lines = [
    '&bar meter("4/4") step=120bpm',
    '&key scale(dorian, D)',
    '&harm over=&key step=1m [0,2,4]',
    '&kick step=4n &bd &bd &bd &bd',
    ...Object.entries(parts).map(([part, line]) => (part === 'drumlines' ? `&drumlines [${line}]` : `&${part} over=&harm step=4n ${line}`)),
    `&style label="a section" style=${style}`,
    ...more,
  ].join('\n');
  // (the band reads only what it declares: the score passes its parts and its style, `bandLine`, decision 075)
  return `${lines}\n${bandLine(lines)}`;
};

/** What a text sends over its first two seconds, and the voices it sounds them on: `channel note velocity at end voice`. */
function sent(text: string, resolve = resolveSeed): string[] {
  const plan = planOf(text, undefined, { resolve });
  const route = router(plan.result, channelTable(plan.result));
  const r = (x: number) => Math.round(x * 1e6) / 1e6;
  return windowAt(plan, 0, 2 - 1e-9)
    .events.flatMap((e) =>
      routesOf(route(e)).flatMap((x) => {
        const n = midiNote(e, x);
        return n ? [`${n.channel} ${n.note} ${n.velocity} ${r(n.at)} ${r(n.end)} ${e.voice}`] : [];
      }),
    )
    .sort();
}

describe('the default band (#391)', () => {
  it('is one fragment, `band`, of the facet band, at the centre of style space', () => {
    // (a band speaks to no mode: its point leaves mood out, decision 076 §2, #572)
    const { mood: _mood, ...centre } = CENTRE;
    expect(BAND_FRAGMENTS.map((f) => [f.id, f.association.map((wp) => [wp.facet, wp.point, wp.weight])])).toEqual([['band', [['band', centre, 1]]]]);
  });

  it('plays a score that ends in `* from band` with no diagnostic: its five performers, each by its role, under the head &band', () => {
    const r = compileSource(score('&(map=style sync=.5 harm=.5 bite=.5 mood=.5)'), undefined, { resolve: resolveSeed });
    expect(r.diagnostics).toEqual([]);
    expect(r.performers.map((p) => [p.name, p.role, p.part])).toEqual([
      ['drumsOut', 'drums', 'drumlines'],
      ['bassOut', 'bass', 'bassline'],
      ['padOut', 'pad', 'padline'],
      ['stabOut', 'stab', 'stabline'],
      ['leadOut', 'lead', 'leadline'],
    ]);
    expect(bodyOf(band).split('\n')[0]).toBe('&band &drums &bass &pad &stab &lead');
  });

  it('sends each performer on Jambot’s channel: 1 the lead, 2 the bass, 3 the pad and the stab, 10 the drums', () => {
    const channels = new Map<string, Set<number>>();
    for (const n of sent(score('&(map=style sync=.5 harm=.5 bite=.5 mood=.5)'))) {
      const [channel, , , , , voice] = n.split(' ');
      channels.set(voice!, (channels.get(voice!) ?? new Set()).add(Number(channel)));
    }
    expect(Object.fromEntries([...channels].map(([v, c]) => [v, [...c]]))).toEqual({ bd: [10], bassV: [2], padV: [3], keysV: [3], leadV: [1] });
  });

  it('takes the score’s levels where it writes them, and its own .8 where it doesn’t', () => {
    const velocities = (text: string) => [
      ...new Set(
        sent(text)
          .filter((n) => n.endsWith(' bassV'))
          .map((n) => Number(n.split(' ')[2])),
      ),
    ];
    const own = velocities(score('&(map=style sync=.5 harm=.5 bite=.5 mood=.5)'));
    const theirs = velocities(score('&(map=style sync=.5 harm=.5 bite=.5 mood=.5)', undefined, ['&bassLevel map=amp .4']));
    expect(own).toHaveLength(1);
    expect(theirs).toHaveLength(1);
    expect(theirs[0]).toBeLessThan(own[0]!);
  });

  it('plays a section plan of named kinds through its drives, bar by bar: the drums at Jambot’s 0.65 + 0.35 e (decisions 096, 097)', () => {
    const style = '&(map=style sync=.5 harm=.5 bite=.5 mood=.5)';
    const kinds = ['&song .55', '&groove [&song + 0]', '&breakdown [&song + -.45]', '&drop [&song + .3]', '&intensity step=1m &groove &breakdown &drop &groove'];
    const text = score(style, undefined, kinds);
    const plan = planOf(text, undefined, { resolve: resolveSeed });
    const route = router(plan.result, channelTable(plan.result));
    // (each bar's loudest kick: the drums' written 127 driven by the bar's intensity)
    const kicks = [0, 1, 2, 3].map((b) =>
      Math.max(...windowAt(plan, b * 2, 2 - 1e-9).events.flatMap((e) => (e.voice === 'bd' ? routesOf(route(e)).flatMap((x) => [midiNote(e, x)?.velocity ?? 0]) : []))),
    );
    expect(kicks).toEqual([0.55, 0.1, 0.85, 0.55].map((e) => Math.round(127 * (0.65 + 0.35 * e))));
  });

  it('drives the drums, the bass and the stab by the score’s &intensity, Jambot’s dynamics; a score that writes none plays as written (decision 096)', () => {
    const style = '&(map=style sync=.5 harm=.5 bite=.5 mood=.5)';
    /** Each voice's velocities, over the first two seconds. */
    const velocities = (more: readonly string[]) => {
      const by = new Map<string, Set<number>>();
      for (const n of sent(score(style, undefined, more))) {
        const [, , velocity, , , voice] = n.split(' ');
        by.set(voice!, (by.get(voice!) ?? new Set()).add(Number(velocity)));
      }
      return Object.fromEntries([...by].map(([v, s]) => [v, [...s].sort((a, b) => a - b)]));
    };
    const written = velocities([]);
    // (an intensity of 1 drives nothing: the band's own, so a score that passes one at 1 plays as one that passes none)
    expect(velocities(['&intensity 1'])).toEqual(written);
    expect(score(style, undefined, ['&intensity 1']).split('\n').at(-1)).toMatch(/intensity=&intensity\)$/);
    // (a breakdown at a song of .7: .25, the drums at .65 + .35 × .25, the bass at .75 + .25 × .25, the stab at 7/9 + 2/9 × .25)
    const quiet = velocities(['&song .7', '&intensity [&song + -.45]']);
    const scaled = (voice: string, drive: number) => written[voice]!.map((v) => Math.round(v * drive));
    for (const [voice, drive] of [
      ['bd', 0.65 + 0.35 * 0.25],
      ['bassV', 0.75 + 0.25 * 0.25],
      ['keysV', 0.7778 + 0.2222 * 0.25],
    ] as const)
      for (const [i, v] of quiet[voice]!.entries()) expect(Math.abs(v - scaled(voice, drive)[i]!), voice).toBeLessThanOrEqual(1);
    // (the pad and the lead are not driven: Jambot's pad reads the bite beside the energy, its lead not the energy at all)
    expect([quiet['padV'], quiet['leadV']]).toEqual([written['padV'], written['leadV']]);
  });

  it('rests a part the score doesn’t pass: its default a tacet, said nothing of (decision 063 §4, declared since #560)', () => {
    const four = { drumlines: '&kick', bassline: '0 ~ 2 ~', padline: '[0,2,4]@4', stabline: '~ [0,2] ~ [0,2]' };
    const rests = compileSource(score('&(map=style sync=.5 harm=.5 bite=.5 mood=.5)', four), undefined, { resolve: resolveSeed });
    expect(rests.diagnostics).toEqual([]);
    expect(sent(score('&(map=style sync=.5 harm=.5 bite=.5 mood=.5)', four)).filter((n) => n.endsWith(' leadV'))).toEqual([]);
    expect(sent(score('&(map=style sync=.5 harm=.5 bite=.5 mood=.5)', four))).toEqual(sent(score('&(map=style sync=.5 harm=.5 bite=.5 mood=.5)', four, ['&leadline step=1m ~'])));
  });

  it('passes each part a score defines, whether it writes the line or takes it from the library by a from line (#964)', () => {
    const text = ['&bar meter("4/4") step=120bpm', '&bassline from octave_bass', '&clickline=count from click &bar', '&leadline step=4n 0'].join('\n');
    expect(bandLine(text)).toBe('* from band(bassline=&bassline, leadline=&leadline, clickline=&clickline)');
  });

  it('plays a score that passes no style at the centre of style space: its &style a parameter, its default the centre (#560)', () => {
    const lines = score('&(map=style sync=.5 harm=.5 bite=.5 mood=.5)').split('\n');
    const text = [
      ...lines.filter((l) => !l.startsWith('&style ') && !l.startsWith('* from band')),
      '* from band(drumlines=&drumlines, bassline=&bassline, padline=&padline, stabline=&stabline, leadline=&leadline)',
    ].join('\n');
    const r = compileSource(text, undefined, { resolve: resolveSeed });
    expect(r.diagnostics).toEqual([]);
    expect(sent(text)).toEqual(sent(score('&(map=style sync=.5 harm=.5 bite=.5 mood=.5)')));
    expect(band.split('\n').filter((l) => l.startsWith('&style '))).toEqual(['&style map=style sync=.5 harm=.5 bite=.5 mood=.5']);
  });
});

describe('the style moves the sound (#391)', () => {
  /** The cutoff each note of a voice starts at, in the order played. */
  const cutoffs = (style: string, voice: string) => {
    const plan = planOf(score(style), undefined, { resolve: resolveSeed });
    return windowAt(plan, 0, 2 - 1e-9)
      .events.filter((e) => e.voice === voice)
      .sort((a, b) => a.at - b.at || a.freq - b.freq)
      .map((e) => {
        const lpf = e.params?.lpf;
        return { at: e.at, freq: e.freq, lpf: lpf?.kind === 'points' ? lpf.points[0]!.value : NaN };
      });
  };

  // (Jambot's timbreOf opens the lead with energy; since decision 076 it reads bite, #572)
  it('the lead’s cutoff at bite .2 is lower than at .8, on the same notes: 1840 Hz and 3160 Hz, as Jambot’s timbreOf at those energies', () => {
    const low = cutoffs('&(map=style .5 .5 .2 .5)', 'leadV');
    const high = cutoffs('&(map=style .5 .5 .8 .5)', 'leadV');
    expect(low).toHaveLength(4);
    expect(low.map(({ at, freq }) => [at, freq])).toEqual(high.map(({ at, freq }) => [at, freq]));
    for (const [i, n] of low.entries()) expect(n.lpf).toBeLessThan(high[i]!.lpf);
    expect(low.map((n) => Math.round(n.lpf))).toEqual([1840, 1840, 1840, 1840]);
    expect(high.map((n) => Math.round(n.lpf))).toEqual([3160, 3160, 3160, 3160]);
  });

  it('the bass’s cutoff opens with bite, from 450 Hz where it is paddy to 900 Hz where it is stabby; mood leaves it', () => {
    const at = (style: string) => [...new Set(cutoffs(style, 'bassV').map((n) => Math.round(n.lpf)))];
    expect([at('&(map=style .5 .5 0 .5)'), at('&(map=style sync=.5 harm=.5 bite=.5 mood=.5)'), at('&(map=style .5 .5 1 .5)'), at('&(map=style .5 .5 1 0)')]).toEqual([
      [450],
      [675],
      [900],
      [900],
    ]);
  });

  it('follows a section’s range, style=a..b: the lead brighter at the end of a section that gains bite', () => {
    const notes = cutoffs('&(map=style .5 .5 .2 .5)..&(map=style .5 .5 .8 .5)', 'leadV');
    expect(notes.length).toBe(4);
    expect(notes[0]!.lpf).toBeCloseTo(1840, 0);
    expect(notes.at(-1)!.lpf).toBeGreaterThan(notes[0]!.lpf);
  });

  it('moves no note MIDI out sends', () => {
    expect(sent(score('&(map=style 0 0 0 0)'))).toEqual(sent(score('&(map=style 1 1 1 1)')));
  });
});

describe('which instrument a performer plays at a style: the band’s choice, at resolution (#391)', () => {
  /** Jambot's presets where every performer plays its own (#540: Ambient, Funk and Swing jazz find instruments of their own since). */
  const EIGHT = { SYNTH_POP, TECHNO, DEEP_HOUSE, LO_FI, BOSSA_NOVA };
  /** The instruments cells wrote for two presets' points (#366), and those #540 placed where the centre found none: elsewhere each performer plays its own. */
  const FOUND = {
    ELECTRO_SWING: [ELECTRO_SWING, { bass: 'upright_bass', stab: 'brass_stab', lead: 'clarinet' }],
    SPOOKY: [SPOOKY, { bass: 'round_bass', pad: 'organ', stab: 'celesta', lead: 'theremin' }],
    AMBIENT: [AMBIENT, { bass: 'sine_bass' }],
    FUNK: [FUNK, { stab: 'brass_stab' }],
    SWING_JAZZ: [SWING_JAZZ, { bass: 'upright_bass', lead: 'muted_trumpet' }],
  } as const;

  it.each(Object.entries(EIGHT))('at %s, every performer plays its own instrument, as the band writes it', (_, point) => {
    expect(instrumentsAt(point)).toEqual({});
    expect(bandAt(point)).toBe(band);
  });

  it.each(Object.entries(FOUND))('at %s, the instruments found there, each in place of the band’s line for its voice or after them', (_, [point, ids]) => {
    const found = instrumentsAt(point);
    expect(Object.fromEntries(Object.entries(found).map(([part, f]) => [part, f.id]))).toEqual(ids);
    const text = bandAt(point);
    for (const [part, { voice, own }] of Object.entries(PERFORMER_VOICES)) {
      const line = lineOf(text, voice);
      const instrument = found[part as keyof typeof found];
      if (instrument) expect(line, part).toBe(instrument.line);
      else expect(line, part).toBe(lineOf(band, voice));
      // (one line a voice, holding its own instrument's register: MIDI out sends the same notes)
      expect(
        text.split('\n').filter((l) => l.startsWith(`&${voice} `)),
        part,
      ).toHaveLength(line ? 1 : 0);
      // (the band's own line takes its instrument, `&bassV from bass(style=&style)`: the register is the instrument's)
      const own_ = lineOf(bodyOf(INSTRUMENT_FRAGMENTS.find((f) => f.id === own)!.text), voice)!;
      if (instrument) expect(/loop=(\S+)/.exec(line!)![1], part).toBe(/loop=(\S+)/.exec(own_)![1]);
      else expect(line, part).toBe(`&${voice} from ${own}(style=&style)`);
    }
  });

  it('reads the score’s style: a style cell, an unnamed one, a range’s first end, a mix, its axes by name', () => {
    expect(scoreStyle('&funk map=style 1 .12 .85 .65\n&style style=&funk')).toEqual(FUNK);
    expect(scoreStyle('&style style=&(map=style .55 .75 .6 .5)')).toEqual(ELECTRO_SWING);
    expect(scoreStyle('&style style=&(map=style .2 .9 .3 .3)..&(map=style sync=.5 harm=.5 bite=.5 mood=.5)')).toEqual(SPOOKY);
    expect(scoreStyle('&a map=style 0 0 0 0\n&b map=style 1 1 1 1\n&style style=[&a * .25, &b * .75]')).toEqual({ sync: 0.75, harm: 0.75, bite: 0.75, mood: 0.75 });
    expect(scoreStyle('&style style=&(map=style sync=.2 harm=.9 bite=.3 mood=.3)')).toEqual(SPOOKY);
    expect(scoreStyle('&bar meter("4/4")')).toBeNull();
    // (a style taken by name is read through the score's expansion: the seed library's `styles`, `styles.test.ts`)
    expect(scoreStyle('&style style=&funk\n&funk from styles')).toEqual(FUNK);
  });

  it('answers `band` with the band at the score’s style, the centre where it names none, and every other id as the library does', () => {
    const spooky = score('&(map=style .2 .9 .3 .3)');
    expect(resolveBand(spooky)('band')).toBe(bandAt(SPOOKY));
    expect(resolveBand(score('&(map=style .3 .45 .55 .5)'))('band')).toBe(band);
    expect(resolveBand('&bar meter("4/4")')('band')).toBe(bandAt(CENTRE));
    expect(resolveBand(spooky)('gm_kit')).toBe(resolveSeed('gm_kit'));
    // (a client's own library answers every other id)
    expect(resolveBand(spooky, (id) => (id === 'gm_kit' ? '&bd s=sine loop=A1' : resolveSeed(id)))('gm_kit')).toBe('&bd s=sine loop=A1');
  });

  it('plays the found instruments’ sounds and sends the notes the band’s own send', () => {
    const spooky = score('&(map=style .2 .9 .3 .35)');
    const found = sent(spooky, resolveBand(spooky));
    const own = sent(spooky);
    expect(found.map((n) => n.split(' ').slice(0, 5).join(' '))).toEqual(own.map((n) => n.split(' ').slice(0, 5).join(' ')));
    const r = compileSource(spooky, undefined, { resolve: resolveBand(spooky) });
    expect(r.diagnostics).toEqual([]);
    expect(r.cells.get('leadV')!.params.s).toBe(/ s=(\w+)/.exec(INSTRUMENT_FRAGMENTS.find((f) => f.id === 'theremin')!.text)![1]);
  });
});

describe('an instrument reaches as far as a fragment is found (#540)', () => {
  const tb303 = seedFragments('instruments').filter((f) => f.id === 'tb303');

  it('is played within Jambot’s miss distance, and farther the performer plays its own', () => {
    expect(INSTRUMENT_REACH).toBe(0.3);
    expect(instrumentsAt({ sync: 0.45, harm: 0.05, bite: 0.85, mood: 0.35 }, tb303).bass?.id).toBe('tb303');
    // (at Spooky's point the 303, Acid's, is the only bass in the list, and far: before #540 it was played there)
    expect(instrumentsAt(SPOOKY, tb303)).toEqual({});
  });
});

describe('the click, a member of the band outside its table (decision 110, #964)', () => {
  const CENTRE_STYLE = '&(map=style sync=.5 harm=.5 bite=.5 mood=.5)';
  /** The click's notes a score sends: `note velocity at` on channel 16, in order. */
  const clicked = (text: string) =>
    sent(text)
      .filter((n) => n.startsWith('16 '))
      .map((n) => n.split(' ').slice(1, 4).map(Number))
      .sort((a, b) => a[2]! - b[2]!);

  it('rests where the score passes no click line, as every part does: nothing on channel 16, every other part as it was', () => {
    expect(clicked(score(CENTRE_STYLE))).toEqual([]);
    expect(band.split('\n').filter((l) => /^&click(line|Level) /.test(l))).toEqual(['&clickLevel map=amp .8', '&clickline step=1m ~']);
  });

  it('plays the count a score passes as its click line on channel 16, one a beat, the downbeat the strongest', () => {
    const text = score(CENTRE_STYLE, undefined, ['&clickline=count from click &bar']);
    expect(compileSource(text, undefined, { resolve: resolveSeed }).diagnostics).toEqual([]);
    expect(text.split('\n').at(-1)).toMatch(/clickline=&clickline/);
    const clicks = clicked(text);
    // (4/4 at 120 bpm: a beat each half second, the meter's accents .9 .3 .6 .3 at the band's level .8)
    expect(clicks.map((c) => c[2])).toEqual([0, 0.5, 1, 1.5]);
    expect(new Set(clicks.map((c) => c[0])).size).toBe(1);
    expect(Math.max(...clicks.map((c) => c[1]!))).toBe(clicks[0]![1]);
    // (and every other part sends what it sent without the click)
    expect(sent(text).filter((n) => !n.startsWith('16 '))).toEqual(sent(score(CENTRE_STYLE)));
  });

  it('takes the score’s click level where it writes one, and its own .8 where it doesn’t, as every level', () => {
    const at = (more: readonly string[]) => clicked(score(CENTRE_STYLE, undefined, ['&clickline=count from click &bar', ...more]))[0]![1]!;
    expect(at(['&clickLevel map=amp .4'])).toBeLessThan(at([]));
    expect(clicked(score(CENTRE_STYLE, undefined, ['&clickline=count from click &bar', '&clickLevel map=amp 0']))).toEqual([]);
  });

  it('plays every count as its click line, in every meter cells names: a click each beat on one note, the downbeat the strongest (finite: 4 counts × 13 meters)', () => {
    const METERS = ['2/4', '3/4', '4/4', '5/4', '6/8', '9/8', '12/8', '3/8', '2/2', '3/2', '5/8', '7/8', '10/8'];
    for (const count of ['click', 'stick_count', 'hat_count', 'clave_count'])
      for (const meter of METERS) {
        const text = score(CENTRE_STYLE, undefined, [`&clickline=count from ${count} &bar`]).replace('&bar meter("4/4") step=120bpm', `&bar meter("${meter}") step=120bpm`);
        const clicks = clicked(text);
        expect(clicks.length, `${count} ${meter}`).toBeGreaterThan(0);
        expect(new Set(clicks.map((c) => c[0])).size, `${count} ${meter}`).toBe(1);
        expect(clicks[0]![2], `${count} ${meter}`).toBe(0);
        expect(Math.max(...clicks.map((c) => c[1]!)), `${count} ${meter}`).toBe(clicks[0]![1]);
      }
  });

  it('plays through a form that rests every performer: it is placed by its own line, not by the band’s table', () => {
    const text = score(CENTRE_STYLE, undefined, ['&clickline=count from click &bar', '&form over=&band step=1m ~']);
    expect(compileSource(text, undefined, { resolve: resolveSeed }).diagnostics).toEqual([]);
    expect(bodyOf(band).split('\n')[0]).toBe('&band &drums &bass &pad &stab &lead');
    expect(clicked(text)).toHaveLength(4);
    // (it fires: the form rests every performer, so nothing but the click is sent)
    expect(sent(text).filter((n) => !n.startsWith('16 '))).toEqual([]);
    expect(sent(score(CENTRE_STYLE)).length).toBeGreaterThan(0);
  });
});
