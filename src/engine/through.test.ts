// Processors on a voice (decisions 148 and 149, #1286, #1214): the processors of docs/language/processors.md on one voice of a
// piece, alone and in chains; their controls, addressed and kept; what the rest of the piece plays, as it was.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { controlsOf } from './addresses';
import { pieceAudio } from './audioexport';
import { deleteCell, renameCell, setAttr, splitThrough } from './edit';
import { pieceTime } from './duration';
import { textLockfile } from './piecefile';
import { codeShifts, type CompileResult } from './program';
import { eventsBetween, plan } from './realize';
import { references, throughLines } from './references';
import { withHeld } from './held';
import { expand } from './use';
import { normalise } from './normalise';
import { toCore } from './core';
import { resolveSeed } from '../repository/library';

/** The page's processors, each by its section's name as an id: with its signature, and (`bare_…`) without, as a frontend's own page may be. */
const PAGES = new Map<string, string>();
for (const part of readFileSync('docs/language/processors.md', 'utf8').split(/^## /m).slice(1)) {
  const id = part.split('\n')[0]!.trim().toLowerCase().replace(' ', '_');
  const block = [...part.matchAll(/```cells\n([\s\S]*?)```/g)].map((m) => m[1]!).find((c) => /map=midi/.test(c));
  // (written out: a page kept under a library fragment's id, `arpeggiator`, would take itself)
  const code = block && expand(block, resolveSeed);
  if (!code || !/^&keys from/m.test(code)) continue;
  PAGES.set(id, code);
  PAGES.set(`bare_${id}`, code.replace(/^&keys from.*\n/m, ''));
}
const SIX = ['arpeggiator', 'chords', 'euclid', 'lanes', 'scale_lock', 'sequencer', 'transpose'];
const O = { resolve: (id: string, hash?: string) => PAGES.get(id) ?? resolveSeed(id, hash) };

/** A piece of a tune, a bass and a hat; `lead` is what follows on the tune's voice's line. */
const piece = (lead = '', bar = 'step=120bpm swing=8n:.6') =>
  [
    `&bar meter("4/4") ${bar}`,
    '&tune step=4n [0,4,7] ~ 5 [2,5]@2 -1 0 ~',
    '&under step=2n 0 -5',
    '&hat step=8n 0 ~',
    `&voice s=saw loop=C4 lpf=1200${lead}`,
    '&bass s=tri loop=C2',
    '&tick s=white hpf=7000 env=&(map=adsr 0 .03 0 0)',
    '&out map=sample [&tune * &voice * .5, &under * &bass, &hat * &tick * .2]',
  ].join('\n');
const compiled = (text: string): CompileResult => {
  const r = compileSource(text, undefined, O);
  expect(
    r.diagnostics.map((d) => d.message),
    text,
  ).toEqual([]);
  return r;
};
const said = (text: string) => compileSource(text, undefined, O).diagnostics.map((d) => `${d.span.line} ${d.severity}: ${d.message}`);

interface Heard {
  readonly at: number;
  readonly key: number;
  readonly dur: number;
  readonly level: number;
}
/** What a voice plays over `seconds`: its notes, in semitones from C4, each with its level on the card. */
function heard(r: CompileResult, voice: string, seconds = 8): Heard[] {
  const by = new Map(r.outputs.map((o) => [o.id, o]));
  return eventsBetween(plan(r, codeShifts(r), r.off), 0, seconds, true)
    .flatMap((e) => {
      const o = by.get(e.output!)!;
      if (e.voice !== voice && !o.through.includes(voice)) return [];
      return [
        {
          at: +e.at.toFixed(3),
          key: +(12 * Math.log2(e.freq / 440) + 9).toFixed(2),
          dur: +e.dur.toFixed(2),
          level: +((e.levels[0]?.level ?? 1) * Math.max(...o.gains)).toFixed(3),
        },
      ];
    })
    .sort((a, b) => a.at - b.at || a.key - b.key);
}
const others = (r: CompileResult) => ['bass', 'tick'].map((v) => heard(r, v));

describe('a processor on one voice of a piece (decision 148)', () => {
  it('has the seven of the page', () => expect([...PAGES.keys()].filter((k) => !k.startsWith('bare_') && k !== 'tape_echo').sort()).toEqual(SIX));

  it.each(SIX.flatMap((p) => [p, `bare_${p}`]))('%s: the voice plays it, no other voice moves', (id) => {
    const before = compiled(piece());
    const r = compiled(piece(` through ${id}`));
    expect(others(r)).toEqual(others(before));
    expect(heard(r, 'voice').length).toBeGreaterThan(4);
    // (the scale lock over C minor and the others all change what is played; the transpose at 0 doesn't)
    const same = JSON.stringify(heard(r, 'voice')) === JSON.stringify(heard(before, 'voice'));
    expect(same).toBe(id.endsWith('transpose'));
  });

  it('a piece with none plays as it did: no output of it is touched', () => {
    const r = compiled(piece());
    expect(r.outputs.every((o) => !('endsWith' in o))).toBe(true);
    expect(r.outputs.map((o) => o.id)).toEqual(compiled(piece('  # through chords, in a comment')).outputs.map((o) => o.id));
  });

  it('the notes it is given are the piece’s: a transpose of 5 is every note five up, its start, length and level its own', () => {
    const before = heard(compiled(piece()), 'voice');
    expect(before.some((n) => n.at % 0.5 !== 0) || before.length > 8).toBe(true);
    expect(heard(compiled(piece(' through transpose(shift=5)')), 'voice')).toEqual(before.map((n) => ({ ...n, key: +(n.key + 5).toFixed(2) })));
  });

  it('arpeggiates the chord in force, one note at a time, in the key and the octave of the voice', () => {
    const notes = heard(compiled(piece(' through arpeggiator(arp_order=0, arp_octaves=1)', 'step=120bpm')), 'voice', 0.5);
    expect(notes.map((n) => [n.at, n.key])).toEqual([
      [0, 0],
      [0.125, 4],
      [0.25, 7],
      [0.375, 0],
    ]);
  });

  it('three in order: each plays over what the one before it plays, so their order is heard', () => {
    const chain = compiled(piece(' through transpose(shift=5) through chords through arpeggiator'));
    expect(others(chain)).toEqual(others(compiled(piece())));
    const up = compiled(piece(' through chords through arpeggiator through transpose(shift=5)'));
    expect(heard(chain, 'voice').length).toBeGreaterThan(20);
    expect(heard(up, 'voice')).not.toEqual(heard(chain, 'voice'));
    // (the last transposes what the two before it play)
    expect(heard(up, 'voice')).toEqual(heard(compiled(piece(' through chords through arpeggiator')), 'voice').map((n) => ({ ...n, key: +(n.key + 5).toFixed(2) })));
  });

  it('on a voice taken from the library, after its arguments and its own words', () => {
    const line = (through: string) => piece().replace(/^&voice .*$/m, `&voice loop=C4 from synthlead(cutoff=.4)${through}`);
    const before = compiled(line(''));
    const r = compiled(line(' through transpose(shift=5)'));
    expect(heard(r, 'voice')).toEqual(heard(before, 'voice').map((n) => ({ ...n, key: +(n.key + 5).toFixed(2) })));
    expect(others(r)).toEqual(others(before));
  });

  it('on an instrument of several voices: each plays the notes at its own level and its own distance', () => {
    const two = (through: string) => piece().replace(/^&voice .*$/m, `&voice [&one * .5, &two * .25]${through}\n&one s=saw loop=C4\n&two s=sine loop=C5`);
    const before = compiled(two(''));
    const r = compiled(two(' through transpose(shift=5)'));
    const plays = (x: CompileResult) => heard(x, 'voice').map((n) => ({ ...n, level: +n.level.toFixed(2) }));
    expect(new Set(r.outputs.map((o) => o.voice))).toEqual(new Set(before.outputs.map((o) => o.voice)));
    expect(plays(r)).toEqual(plays(before).map((n) => ({ ...n, key: +(n.key + 5).toFixed(2) })));
  });

  it('on several voices at once, each its own', () => {
    const text = piece(' through transpose(shift=5)').replace('&bass s=tri loop=C2', '&bass s=tri loop=C2 through transpose(shift=-2)');
    const before = compiled(piece());
    const r = compiled(text);
    for (const [v, k] of [
      ['voice', 5],
      ['bass', -2],
    ] as const)
      expect(heard(r, v)).toEqual(heard(before, v).map((n) => ({ ...n, key: +(n.key + k).toFixed(2) })));
  });

  it('a piece that ends, ends where it did', () => {
    const ends = (through: string) =>
      piece(through).replace('&tune step=4n', '&tune laps=2 step=4n').replace('&under step=2n', '&under laps=4 step=2n').replace('&hat step=8n', '&hat laps=8 step=8n');
    const [before, after] = [pieceTime(compiled(ends(''))).ends, pieceTime(compiled(ends(' through transpose'))).ends];
    expect(before).not.toBeNull();
    expect(after).toBeCloseTo(before!, 2);
  });

  it('a voice switched off is passed by', () => {
    const off = piece(' off through chords');
    expect(heard(compiled(off), 'voice')).toEqual(heard(compiled(piece(' off')), 'voice'));
  });
});

describe('its controls are the piece’s (decision 148)', () => {
  const CHAIN = ' through chords through arpeggiator';
  // (moved to an end of its range a control may leave nothing to hear, which the compile warns of)
  const at = (text: string, address: string) => {
    const r = compileSource(text, undefined, O);
    expect(r.ok || said(text)).toBe(true);
    return controlsOf(r, text).find((c) => c.address === address)!;
  };

  it('each under the voice’s name and the processor’s, two of one kind apart', () => {
    const text = piece(CHAIN);
    const mine = controlsOf(compiled(text), text).map((c) => c.address);
    expect(mine).toEqual([
      'voice_chords_key/param:even',
      'voice_chords_key/tonic',
      'voice_chords_chord_shape/braid',
      'voice_chords_chord_each/param:value',
      'voice_arpeggiator_arp_clock/param:by',
      'voice_arpeggiator_arp_gate/param:value',
      'voice_arpeggiator_arp_order/param:value',
      'voice_arpeggiator_arp_octaves/param:value',
      'voice_arpeggiator_arp_gaps/param:value',
    ]);
    const twice = piece(' through transpose through transpose');
    expect(new Set(controlsOf(compiled(twice), twice).map((c) => c.address)).size).toBe(2);
  });

  it.each([...SIX, 'chords through arpeggiator', 'transpose(shift=free(0, -12..12)) through chords through arpeggiator'])(
    '%s: every one moved and kept, on the voice’s line, at its address',
    (chain) => {
      const text = piece(` through ${chain}`);
      const r = compiled(text);
      const controls = controlsOf(r, text);
      expect(controls.length).toBeGreaterThan(0);
      for (const c of controls) {
        const { spec } = c;
        const moved = spec.braid !== undefined ? '1 .5' : spec.value === spec.lo ? spec.hi : spec.lo;
        if (typeof moved === 'object') continue;
        const kept = withHeld(text, r, new Map([[c.index, moved]]));
        // (one line written, the voice's)
        expect(kept.split('\n').filter((l, i) => l !== text.split('\n')[i]).length, kept).toBe(1);
        expect(kept).toMatch(/^&voice .* through /m);
        const again = at(kept, c.address);
        expect(spec.braid !== undefined ? again.spec.braid : again.spec.value, `${c.address}: ${kept.split('\n')[4]}`).toBe(moved);
      }
    },
  );

  it('a value set at one cell’s attribute, on a through and on a from line alike', () => {
    expect(at(piece(' through arpeggiator(arp.legato=free(.3, .1..1))'), 'voice_arpeggiator_arp/param:legato').spec).toMatchObject({ value: 0.3 });
    const copy = (args: string) => `&bar meter("4/4") step=120bpm\n&v s=saw loop=C4\n&line from arpeggiator(bar=&bar, lead=&v${args})`;
    const [short, plain] = [copy(', arp.legato=.25'), copy('')].map((t) => heard(compileSource(t, undefined, O), 'v'));
    expect(plain!.length).toBeGreaterThan(8);
    expect(short).toEqual(plain!.map((n) => ({ ...n, dur: n.dur / 2 })).map((n) => ({ ...n, dur: +n.dur.toFixed(2) })));
    expect(said(copy(', nope.legato=.5')).join()).toMatch(/nope/);
  });
});

describe('what it says, at the clause', () => {
  const at =
    piece()
      .split('\n')
      .findIndex((l) => l.startsWith('&voice')) + 1;
  it.each<[string, string, RegExp]>([
    ['an id the library lacks', piece(' through nothere'), /No fragment "nothere"/],
    ['a fragment that is no processor', piece(' through gm_kit'), /"gm_kit" is no processor/],
    ['a value for what the voice gives', piece(' through chords(in=[0,4,7])'), /in= is what the voice gives it/],
    ['a voice nothing plays', piece(' through chords').replace('&tune * &voice * .5, ', ''), /&voice plays no notes/],
    [
      'a piece with no meter',
      piece(' through chords')
        .replace(/&bar .*\n/, '')
        .replace(/step=\dn/g, 'step=2'),
      /this piece has none/,
    ],
  ])('%s', (_, text, message) => {
    const line = text.split('\n').findIndex((l) => l.startsWith('&voice')) + 1;
    const got = said(text).filter((m) => message.test(m));
    expect(got.length, said(text).join('; ')).toBeGreaterThan(0);
    expect(got[0]).toMatch(new RegExp(`^${line} error`));
  });
  it('a kit’s drum, a mix with notes of its own, and a line of several cells', () => {
    const kit = '&bar meter("4/4") step=120bpm\n&bd s=sine loop=A1 through chords\n&sd s=white\n&beat step=4n &bd &sd\n&out map=sample [&beat]';
    expect(said(kit).join()).toMatch(/kit's drum/);
    const mix = `${piece()}\n`.replace('&tune * &voice * .5', '&band').replace('&out ', '&band [&tune * &voice] through chords\n&out ');
    expect(said(mix).join()).toMatch(/a mix with notes of its own.*put &voice through/);
    expect(said('&bar meter("4/4") step=120bpm\n&bd, &sd from gm_kit through chords\n&beat step=4n &bd &sd\n&out map=sample [&beat]').join()).toMatch(/several cells/);
  });
  it('a fragment’s own line has none', () => {
    PAGES.set('inner', '&v from ()\n&v s=saw loop=C4 through chords');
    expect(said(piece().replace(/^&voice .*$/m, '&voice from inner')).join()).toMatch(/through/);
    PAGES.delete('inner');
  });
  it('and nothing else is said of the line', () => expect(said(piece(' through nothere'))).toEqual([expect.stringMatching(new RegExp(`^${at} `))]));
});

describe('the rest of the language keeps it', () => {
  const TEXT = piece(' through chords(key=scale(dorian, D)) through arpeggiator  # the lead');
  // (every voice's notes, by when and what: a normal form and a core rename cells)
  const all = (text: string) => {
    const r = compiled(text);
    return [...new Set(r.outputs.map((o) => o.voice))].flatMap((v) => heard(r, v)).sort((a, b) => a.at - b.at || a.key - b.key);
  };
  const same = (text: string) => expect(all(text)).toEqual(all(TEXT));

  it('listed, with its span and arguments', () => {
    const [line] = throughLines(TEXT);
    expect(line!.voices).toEqual(['voice']);
    expect(line!.through.map((p) => p.id)).toEqual(['chords', 'arpeggiator']);
    expect(line!.through[0]!.args).toEqual([{ name: 'key', value: 'scale(dorian, D)' }]);
    expect(references('&lead loop=A4 from synthlead(cutoff=.4) through chords through arpeggiator')[0]).toMatchObject({
      id: 'synthlead',
      through: [{ id: 'chords' }, { id: 'arpeggiator' }],
    });
  });
  it('its processors are the piece’s ids, locked with it', () => {
    expect(
      textLockfile(TEXT, O.resolve)
        .map((l) => l.id)
        .sort(),
    ).toEqual(['arpeggiator', 'chords']);
  });
  it('expanded, normalised and cored, it plays the same; the core says it is left', () => {
    same(expand(TEXT, O.resolve));
    same(normalise(TEXT, O).source);
    const core = toCore(TEXT, O);
    same(core.source);
    expect(core.left.map((l) => l.key)).toContain('processors');
    expect(toCore(piece(), O).left.map((l) => l.key)).not.toContain('processors');
  });
  it('an edit of the voice leaves the clause, and a rename moves it', () => {
    same(setAttr(TEXT, 'voice', 'lpf', '900'));
    expect(setAttr(TEXT, 'voice', 'lpf', '900')).toMatch(/lpf=900 through chords\(key=scale\(dorian, D\)\) through arpeggiator +# the lead/);
    expect(renameCell(TEXT, 'voice', 'v')).toMatch(/^&v .* through chords\(/m);
    expect(throughLines(deleteCell(TEXT, 'voice'))).toEqual([]);
  });
  it('the clause is told from the line: a quoted text or a cell named so is none', () => {
    expect(splitThrough('&v s=saw through chords(a=&b)').map((x) => x.trim())).toEqual(['&v s=saw', 'through chords(a=&b)']);
    expect(throughLines('&v s=saw label="through chords"\n&through s=saw\n# &x through chords')).toEqual([]);
    expect(references('&a from "one id"(k=1) label="x"')[0]).toMatchObject({ id: 'one id' });
  });
});

describe('through processors of sound (decision 149, #1214)', () => {
  const SOUND: Readonly<Record<string, string>> = {
    grit: '&whatever s=input(mic)\n&f distort=.5 [&whatever]\n&out map=sample [&f]',
    dark: '&out from (&mic)\n&mic s=input(mic)\n&out lpf=free(400, 100..4000) lpq=4 [&mic]',
    echo: '&in s=input(in)\n&dry [&in]\n&tape write=&dry length=.5 erase=.5 tone=4500 hiss=0\n&back read=&tape at=.3\n&out map=sample [&in, &back * free(.5, 0..1)]',
  };
  /** The same as templates taken on a mix by hand: what a `through` stands for. */
  const TAKEN: Readonly<Record<string, string>> = {
    grit_: '&f from (&in)\n&in s=input(mic)\n&f distort=.5 [&in]',
    dark_: SOUND.dark!,
    echo_: SOUND.echo!.replace('&in s', '&out from (&in)\n&in s').replace(' map=sample', ''),
  };
  const S = { resolve: (id: string, hash?: string) => SOUND[id] ?? TAKEN[id] ?? O.resolve(id, hash) };
  const sounding = (text: string) => {
    const r = compileSource(text, undefined, S);
    expect(
      r.diagnostics.map((d) => d.message),
      text,
    ).toEqual([]);
    return pieceAudio(r, codeShifts(r), { seconds: 1.5, tail: 0 }).mix;
  };
  const residual = (x: readonly Float32Array[], y: readonly Float32Array[]) => {
    let [far, all] = [0, 0];
    for (const c of [0, 1]) for (let i = 0; i < y[c]!.length; i++) ((far += (x[c]![i]! - y[c]![i]!) ** 2), (all += y[c]![i]! ** 2));
    return 10 * Math.log10(far / all);
  };
  const text = (lead: string, played: string, rest: string) =>
    `&bar meter("4/4") step=120bpm\n&tune step=8n 0 4 7 ~\n&low step=2n 0 -5\n&bass s=tri loop=C2\n&lead s=saw loop=C4 pan=.4 env=&(map=adsr .005 .1 .5 .1)${lead}\n${rest.replaceAll('LEAD', played)}`;
  /** Where the voice is heard. */
  const PLACES: Readonly<Record<string, string>> = {
    'on the card': '&out map=sample [LEAD * .5, &low * &bass * .3]',
    'on both channels, each at its level': '&out map=sample [LEAD * .5] [LEAD * .2]',
    'in a mix with grit of its own': '&m distort=.4 [LEAD * .5, &low * &bass * .3]\n&out map=sample [&m]',
    'in a mix filtered, panned and sent': '&m room=.4 lpf=900 pan=.3 [LEAD * .5]\n&out map=sample [&m]',
    'in a mix a tape records': '&m [LEAD * .5]\n&t write=&m length=.7 erase=.6 hiss=0\n&h read=&t at=.2\n&out map=sample [&m, &h * .5]',
  };
  it.each(Object.entries(PLACES))('%s: what the voice plays, through each in order, is heard where the voice was', (_, rest) => {
    for (const chain of [['grit'], ['echo'], ['echo', 'grit'], ['dark', 'grit', 'echo']]) {
      const lead = chain.map((id) => ` through ${id}`).join('');
      const byHand = chain.map((id, i) => `&stage${i} from ${id}_(in=&${i ? `stage${i - 1}` : 'dry'})`.replace('dark_(in', 'dark_(mic'));
      const taken = text('', `&stage${chain.length - 1}`, `&dry [&tune * &lead]\n${byHand.join('\n')}\n${rest}`);
      expect(residual(sounding(text(lead, '&tune * &lead', rest)), sounding(taken)), chain.join()).toBeLessThan(-120);
    }
  });

  it('after processors of notes; one of notes after one of sound is an error', () => {
    const rest = PLACES['on the card']!;
    const both = sounding(text(' through transpose through grit', '&tune * &lead', rest));
    const taken = `&stage from grit_(in=&dry)\n&dry [&tune * &lead]\n${rest.replace('LEAD', '&stage')}`;
    expect(residual(both, sounding(text(' through transpose', '&tune * &lead', taken)))).toBeLessThan(-120);
    const wrong = compileSource(text(' through grit through transpose', '&tune * &lead', rest), undefined, S);
    expect(wrong.diagnostics.map((d) => d.message)).toEqual([expect.stringMatching(/"transpose" is a processor of notes, and "grit" before it gives sound/)]);
  });

  it('its sliders are the piece’s, under the voice’s name and the processor’s, set and kept on the line', () => {
    const piece = text(' through dark through echo', '&tune * &lead', PLACES['on the card']!);
    const r = compileSource(piece, undefined, S);
    const controls = controlsOf(r, piece);
    expect(controls.map((c) => c.address)).toEqual(expect.arrayContaining([expect.stringMatching(/^lead_dark\//), expect.stringMatching(/^lead_echo\//)]));
    const cutoff = controls.find((c) => c.address.startsWith('lead_dark/'))!;
    const kept = withHeld(piece, r, new Map([[cutoff.index, 900]]));
    expect(kept.split('\n')[4]).toMatch(/through dark\(out.lpf=free\(900, 100..4000\)\) through echo$/);
    expect(residual(sounding(kept), sounding(piece))).toBeGreaterThan(-40);
  });

  it('on a voice that drones, and where the piece has no meter', () => {
    const drone = '&lead s=saw loop=C3 through grit\n&out map=sample [&lead * .5]';
    expect(residual(sounding(drone), sounding('&lead s=saw loop=C3\n&dry [&lead]\n&stage from grit_(in=&dry)\n&out map=sample [&stage * .5]'))).toBeLessThan(-120);
  });
});

describe('through the library’s small processors (decision 150)', () => {
  const lib = (lead: string, tune = '[0,4,7]@4 [5,9]@2 ~ 2') =>
    ['&bar meter("4/4") step=120bpm', `&tune step=4n ${tune}`, `&voice s=saw loop=C4 ${lead}`, '&out map=sample [&tune * &voice * .5]'].join('\n');
  const plays = (text: string, seconds = 4) => {
    const r = compileSource(text, undefined, { resolve: resolveSeed });
    expect(
      r.diagnostics.map((d) => d.message),
      text,
    ).toEqual([]);
    return heard(r, 'voice', seconds);
  };
  const keys = (notes: readonly Heard[]) => notes.map((n) => `${n.at}:${n.key}/${n.dur}`);

  it('takes each by its id, what comes through its main argument', () => {
    expect(keys(plays(lib('through chord_root')))).toEqual(['0:0/2', '2:5/1', '3.5:2/0.5']);
    expect(keys(plays(lib('through voicing(turn=1)')))).toEqual(['0:4/2', '0:7/2', '0:12/2', '2:9/1', '2:17/1', '3.5:14/0.5']);
    expect(keys(plays(lib('through transposer(shift=5)')))).toEqual(['0:5/2', '0:9/2', '0:12/2', '2:10/1', '2:14/1', '3.5:7/0.5']);
    expect(keys(plays(lib('through scale_lock(key=scale(minor, C))')))).toEqual(['0:0/2', '0:3/2', '0:7/2', '2:5/1', '2:8/1', '3.5:2/0.5']);
    expect(keys(plays(lib('through arpeggiator(clock=step=4n, order=1, octaves=1, gate=1)')))).toEqual([
      '0:7/0.5',
      '0.5:4/0.5',
      '1:0/0.5',
      '1.5:7/0.5',
      '2:9/0.5',
      '2.5:5/0.5',
      '3.5:2/0.5',
    ]);
  });

  it('strikes a chord held over many steps once', () => {
    expect(keys(plays(lib('through harmonizer', '0@4 5@4')))).toEqual(['0:0/2', '0:4/2', '0:7/2', '2:5/2', '2:9/2', '2:12/2']);
  });

  it('leads a chord to the next: over C then F, the nearest tones', () => {
    expect(keys(plays(lib('through voice_leading', '[0,4,7]@4 [5,9,12]@4')))).toEqual(['0:0/2', '0:4/2', '0:7/2', '2:0/2', '2:5/2', '2:9/2']);
  });

  it('a module of sound is a processor too, after those of notes: the notes as they were, through its filter', () => {
    const dry = plays(lib('through harmonizer'));
    expect(plays(lib('through harmonizer through lowpass(cutoff=.2) through tape_echo')).filter((n) => n.level > 0).length).toBeGreaterThanOrEqual(dry.length);
    const r = compileSource(lib('through harmonizer through lowpass(cutoff=.2)'), undefined, { resolve: resolveSeed });
    expect(heard(r, 'voice', 4)).toEqual(dry);
    expect(r.outputs.some((o) => o.voice === 'voice' && o.through.includes('voice_lowpass'))).toBe(true);
    const wrong = compileSource(lib('through lowpass through harmonizer'), undefined, { resolve: resolveSeed });
    expect(wrong.diagnostics.map((d) => d.message)).toEqual([expect.stringMatching(/"harmonizer" is a processor of notes, and "lowpass" before it gives sound/)]);
  });

  it('one made of others plays what they play written out', () => {
    const made = plays(lib('through euclid_sequencer(pulses=7, rotation=0, gate=1)'));
    const out = plays(
      [
        '&bar meter("4/4") step=120bpm',
        '&tune step=4n [0,4,7]@4 [5,9]@2 ~ 2',
        '&root hold=1 from chord_root &tune',
        '&hits step=16n legato=1 euclid(7, 16)',
        '&accent from first_accent &hits',
        '&voice s=saw loop=C4',
        '&out map=sample [(&root + &hits) * &accent * &voice * .5]',
      ].join('\n'),
    );
    expect(made.length).toBeGreaterThan(5);
    expect(keys(made)).toEqual(keys(out));
    expect(plays(lib('through step_sequencer')).length).toBeGreaterThan(2);
  });

  it('adds no card to the piece’s: what a host gives an output each', () => {
    const r = compileSource(lib('through harmonizer through arpeggiator through lowpass'), undefined, { resolve: resolveSeed });
    expect([...r.cells.values()].filter((c) => c.sink).map((c) => c.name)).toEqual(['out']);
  });

  it('a template that gives levels is no processor', () => {
    const r = compileSource(lib('through first_accent'), undefined, { resolve: resolveSeed });
    expect(r.diagnostics.map((d) => d.message)).toEqual([expect.stringMatching(/"first_accent" is no processor: it gives levels, not notes/)]);
  });

  it('a voice that reads the tune’s time goes through one', () => {
    expect(plays(lib('lpf=300..900 * &sweep through transposer(shift=5)') + '\n&sweep ramp loop=cycle(&tune) 0 1').length).toBe(6);
  });
});
