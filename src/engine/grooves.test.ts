import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { eventsBetween, plan } from './realize';
import { codeShifts } from './program';
import { shorten } from './shorten';
import { planOf } from './host';
import { windowAt } from './schedule';
import { channelTable, midiNote, router, routesOf } from './midi';
import { resolveSeed } from '../repository/library';

const voices =
  '&bar scan(1 1 1 1) step=120bpm\n&bd note=36 s=sine loop=A1 env=&(map=adsr 0 .3 0 .05)\n&hh note=42 s=white hpf=8000 env=&(map=adsr 0 .04 0 .02)\n&sd note=38 s=white hpf=1500 env=&(map=adsr 0 .1 0 .04)\n';
const plays = (src: string) => {
  const r = compileSource(src);
  expect(r.diagnostics).toEqual([]);
  return eventsBetween(plan(r, codeShifts(r)), 0, 8)
    .map((e) => `${e.voice} ${e.at.toFixed(4)} ${e.dur.toFixed(4)} ${e.freq.toFixed(2)} ${e.gains}`)
    .sort();
};

describe('a stepped braid of voices plays them (#10 F4)', () => {
  it('plays what the same pattern read by number through a kit plays: chords, ratchets, rests, chance', () => {
    const groove = plays(voices + '&groove step=8n &bd &hh [&bd,&sd] &hh*2 ~ &hh &sd? &hh!2\n&out map=sample [&groove * .6]');
    const kit = plays(voices + '&kit &bd &hh &sd\n&groove over=&kit step=8n 0 1 [0,2] 1*2 ~ 1 2? 1!2\n&out map=sample [&groove * .6]');
    expect(groove).toEqual(kit);
    expect(groove.some((e) => e.startsWith('sd '))).toBe(true);
  });
  it('is a signal: mixed as it is, with volumes acting on it', () => {
    const r = compileSource(voices + '&acc map=amp step=8n 1 .5\n&groove step=8n &bd &hh\n&out map=sample [&groove * &acc * .5]');
    expect(r.diagnostics).toEqual([]);
    expect(r.outputs).toHaveLength(1);
    expect(r.outputs[0].levels.map((l) => l.cell)).toEqual(['acc']);
  });
  it('an unstepped braid of voices is still a kit, and a stepped braid of anything else is still a melody', () => {
    expect(compileSource(voices + '&kit &bd &hh\n&d over=&kit step=4n 0 1\n&out map=sample [&d]').diagnostics).toEqual([]);
    const melody = compileSource(voices + '&m 0 4\n&t step=4n &m 7\n&out map=sample [&t * &bd]');
    expect(melody.diagnostics).toEqual([]);
    expect(melody.cells.get('t')!.over).toBeNull();
  });
  it('drum motifs: an unstepped braid of voices a groove splices, reversed or not, nested, shared by two grooves', () => {
    const grooves = plays(voices + '&fill &sd &sd*2 ~ &hh\n&bar2 &bd ~ &fill\n&a step=16n &bar2 &fill[::-1]\n&b step=8n [&bd,&hh] &fill\n&out map=sample [&a * .6, &b * .3]');
    const kit = plays(
      voices + '&kit &sd &hh &bd\n&fill 0 0*2 ~ 1\n&bar2 2 ~ &fill\n&a over=&kit step=16n &bar2 &fill[::-1]\n&b over=&kit step=8n [2,1] &fill\n&out map=sample [&a * .6, &b * .3]',
    );
    expect(grooves).toEqual(kit);
  });
  it('a line of hits a groove splices, stepped itself, plays its hits as written out, whole or sliced (#318, decision 097)', () => {
    const hat = '&hat step=16n ~ ~ &hh:0:.2 ~ &hh ~ ~ ~ &hh ~ ~ ~ &hh ~ ~ ~\n';
    const out = (cell: string) => `&out map=sample [&${cell}]`;
    const written = '~ ~ &hh:0:.2 ~ &hh ~ ~ ~ &hh ~ ~ ~ &hh ~ ~ ~';
    // (the plain splice, the two slices around a rest, and a hit of its own before a slice)
    expect(plays(voices + hat + '&ref step=16n &hat\n' + out('ref'))).toEqual(plays(voices + `&ref step=16n ${written}\n` + out('ref')));
    expect(plays(voices + hat + '&ref step=16n &hat[:4] ~ &hat[5:]\n' + out('ref'))).toEqual(
      plays(voices + '&ref step=16n ~ ~ &hh:0:.2 ~ ~ ~ ~ ~ &hh ~ ~ ~ &hh ~ ~ ~\n' + out('ref')),
    );
    expect(plays(voices + hat + '&ref step=16n &hh &hat[1:]\n' + out('ref'))).toEqual(
      plays(voices + '&ref step=16n &hh ~ &hh:0:.2 ~ &hh ~ ~ ~ &hh ~ ~ ~ &hh ~ ~ ~\n' + out('ref')),
    );
    // (and the line it splices plays as it did, beside it)
    expect(plays(voices + hat + '&ref step=16n &hat\n' + '&out map=sample [&ref, &hat]').length).toBe(2 * plays(voices + hat + out('hat')).length);
  });
  it('a cell of rests alone, spliced first, is rests: the hits after it play as written, never picks of a kit (#342)', () => {
    const spliced = plays(voices + '&rest ~@16\n&fill step=16n &rest ~@13 &sd:0:.2 &sd:0:.3 &sd:0:.4\n&out map=sample [&fill]');
    expect(spliced).toEqual(plays(voices + '&fill step=16n ~@29 &sd:0:.2 &sd:0:.3 &sd:0:.4\n&out map=sample [&fill]'));
    expect(spliced.every((e) => e.startsWith('sd '))).toBe(true);
    // (and through the drummer's gate, on its MIDI card: three snares at their levels, where it played the kit's 36, 37 and 38)
    const notes = (fill: string) => {
      const text = [
        '&bar meter("4/4") step=120bpm',
        '&key scale(aeolian, A)',
        ...fill.split('\n'),
        '&drumlines [&fill]',
        '* from drums_performer &drumlines',
        '&out map=midi ~!9 &drumsOut',
      ].join('\n');
      const p = planOf(text, undefined, { resolve: resolveSeed });
      const route = router(p.result, channelTable(p.result));
      return windowAt(p, 0, 3.99).events.flatMap((e) => routesOf(route(e)).flatMap((m) => (midiNote(e, m) ? [`${midiNote(e, m)!.note}/${midiNote(e, m)!.velocity}`] : [])));
    };
    expect(notes('&rest ~@16\n&fill step=16n &rest ~@13 &sd:0:.2 &sd:0:.3 &sd:0:.4')).toEqual(['38/57', '38/70', '38/80']);
    expect(notes('&rest ~@16\n&fill step=16n &rest ~@13 &sd:0:.2 &sd:0:.3 &sd:0:.4')).toEqual(notes('&fill step=16n ~@29 &sd:0:.2 &sd:0:.3 &sd:0:.4'));
    // (a stepped line of rests alone is no groove: a line of nothing, as before)
    expect(compileSource(voices + '&quiet step=16n ~ ~ ~ ~\n&out map=sample [&quiet * &bd]').cells.get('quiet')!.over).toBeNull();
  });
  it('a braid of voices read with over= stays a kit, read by number', () => {
    const r = compileSource(voices + '&kit &bd &hh\n&d over=&kit step=4n 1 0\n&g step=4n &hh &bd\n&out map=sample [&d, &g]');
    expect(r.diagnostics).toEqual([]);
    expect(r.cells.get('kit')!.implicit).toBe(false);
    expect(r.cells.get('d')!.over).toBe('kit');
  });
  it('Shorten leaves its steps alone (they are names, not numbers)', () => {
    const src = voices + '&groove step=16n &bd ~ &hh ~ &sd ~ &hh ~ &bd ~ &hh ~ &sd ~ &hh ~ &bd &bd\n&out map=sample [&groove]';
    expect(shorten(src)).toEqual([]);
  });
});

describe('pan= on a voice: where it sits in stereo (#10 F3)', () => {
  const tune = '&t step=2 0 4 7\n';
  const gains = (src: string) => {
    const r = compileSource(src);
    expect(r.diagnostics).toEqual([]);
    return eventsBetween(plan(r, codeShifts(r)), 0, 1.4).map((e) => `${e.voice} ${e.gains.map((g) => g.toFixed(4))}`);
  };
  it('.5 is the centre, as without it; 0 is left, 1 right; between, the far side fades', () => {
    const at = (pan: string) => gains(tune + `&v s=sine loop=C4 ${pan}\n&out map=sample [&t * &v * .5]`)[0];
    expect(at('pan=.5')).toBe(at(''));
    expect(at('pan=0')).toBe('v 0.5000,0.0000');
    expect(at('pan=1')).toBe('v 0.0000,0.5000');
    expect(at('pan=.25')).toBe('v 0.5000,0.2500');
  });
  it('one chord with panned voices plays what two chords with different gains play', () => {
    const two = gains(tune + '&a s=sine loop=C4\n&b s=tri loop=C3\n&out map=sample [&t * &a * .2, &t * &b * .4] [&t * &a * .1, &t * &b * .1]');
    const one = gains(tune + '&a s=sine loop=C4 pan=.25\n&b s=tri loop=C3 pan=.125\n&out map=sample [&t * &a * .2, &t * &b * .4]');
    expect(one).toEqual(two);
  });
  it('a kit’s members each sit where their pan= says', () => {
    const g = gains(voices.replace('hpf=8000', 'hpf=8000 pan=1') + '&groove step=8n &bd &hh\n&out map=sample [&groove * .6]');
    expect(g.slice(0, 2)).toEqual(['bd 0.6000,0.6000', 'hh 0.0000,0.6000']);
  });
  // #696, decision 085 §5: pan= moves, read at each note's start and held for it, into its gains as a fixed one is
  it('a moving pan= places each note where its cells stand when it starts', () => {
    const g = gains(tune + '&space ramp edge step=2 0 .25 .75\n&v s=sine loop=C4 pan=&space\n&out map=sample [&t * &v * .5]');
    expect(g).toEqual(['v 0.5000,0.0000', 'v 0.5000,0.2500', 'v 0.2500,0.5000']);
  });
  it('a moving pan= that stands still plays what the number plays', () => {
    const still = gains(tune + '&space ramp .25\n&v s=sine loop=C4 pan=&space\n&out map=sample [&t * &v * .5]');
    expect(still).toEqual(gains(tune + '&v s=sine loop=C4 pan=.25\n&out map=sample [&t * &v * .5]'));
  });
  it('a range times cells, a wave laid in 0..1 (decision 067 §5, #884): 0..1 * sin(4, 0..1) sweeps from the centre to the right and back', () => {
    const g = gains('&t step=2 0 4 7 9\n&lfo ramp edge step=2 sin(4, 0..1)\n&v s=sine loop=C4 pan=0..1 * &lfo\n&out map=sample [&t * &v * .5]');
    expect(g).toEqual(['v 0.5000,0.5000', 'v 0.0000,0.5000', 'v 0.5000,0.5000']);
  });
  it('a moving pan= is in the gains, not a parameter a frontend has to play', () => {
    const r = compileSource(tune + '&space ramp edge step=2 0 1\n&v s=sine loop=C4 lpf=200..2000 * &space pan=&space\n&out map=sample [&t * &v * .5]');
    const e = eventsBetween(plan(r, codeShifts(r)), 0, 1.4);
    expect(e.map((x) => Object.keys(x.params ?? {}))).toEqual([['lpf'], ['lpf'], ['lpf']]);
  });
  // #739: pan= on a line, as legato= is a line's: the place of the notes it plays, a balance after its voice's
  it('a line’s pan= places the notes it plays, fixed or moving, and makes it no voice', () => {
    expect(gains(tune + '&space ramp edge step=2 0 .25 .75\n&t2 step=2 pan=&space 0 4 7\n&v s=sine loop=C4\n&out map=sample [&t2 * &v * .5]')).toEqual([
      'v 0.5000,0.0000',
      'v 0.5000,0.2500',
      'v 0.2500,0.5000',
    ]);
    // (a fixed one: the same as the voice's, where the voice has none)
    expect(gains('&t step=2 pan=.25 0 4 7\n&v s=sine loop=C4\n&out map=sample [&t * &v * .5]')).toEqual(gains(tune + '&v s=sine loop=C4 pan=.25\n&out map=sample [&t * &v * .5]'));
  });
  it('a line’s place and its voice’s are two balances in series', () => {
    const at = (line: string, voice: string) => gains(`&t step=2 ${line} 0 4 7\n&v s=sine loop=C4 ${voice}\n&out map=sample [&t * &v * .5]`)[0];
    expect(at('pan=0', 'pan=.5')).toBe('v 0.5000,0.0000');
    expect(at('pan=.5', 'pan=.25')).toBe('v 0.5000,0.2500');
    expect(at('pan=.25', 'pan=.25')).toBe('v 0.5000,0.1250');
  });
  it('a cell that plays no notes says its pan= does nothing there', () => {
    const r = compileSource('&s pan=.2 scan(2 2 1)\n&t over=&s step=2 0 1 2\n&v s=sine loop=C4\n&out map=sample [&t * &v * .5]');
    expect(r.diagnostics.map((d) => d.message)).toEqual([expect.stringMatching(/pan= acts on a voice, a meter .* on &s it does nothing/)]);
  });
  it('a voice alone reads it once, where it starts; a resonator that rings without notes says it is not read', () => {
    expect(gains('&space ramp edge step=2 0 1\n&v s=sine loop=C4 pan=&space\n&out map=sample [&v * .5]')).toEqual(['v 0.5000,0.0000']);
    const r = compileSource('&space ramp edge step=2 0 1\n&strings body=wire loop=C2 pan=&space\n&out map=sample [&strings * .3]');
    expect(r.diagnostics.map((d) => d.message)).toEqual([expect.stringMatching(/&strings's pan= moves, but it is read at each note's start/)]);
  });
});

describe('a kit read only selects: the rest of the product acts on the member it picks (decision 029)', () => {
  const notes = (src: string, to = 4) => {
    const r = compileSource(src);
    expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    return eventsBetween(plan(r, codeShifts(r)), 0, to - 1e-6).map((e) => `${e.voice} ${e.at.toFixed(2)} ${e.freq.toFixed(2)}`);
  };
  const band = '&bar scan(1 1 1 1) step=120bpm\n&lead s=saw loop=C4\n&organ s=square loop=C3\n&band &lead &organ\n';
  it('orchestration: a melody played on the voice a kit pattern picks (#29), the finer term starting notes', () => {
    const src = band + '&orch over=&band step=1m 0 1\n&theme step=4n 0 2 4 5\n&out map=sample [&theme * &orch * .5]';
    expect(notes(src)).toEqual([
      'lead 0.00 261.63',
      'lead 0.50 293.66',
      'lead 1.00 329.63',
      'lead 1.50 349.23',
      'organ 2.00 130.81',
      'organ 2.50 146.83',
      'organ 3.00 164.81',
      'organ 3.50 174.61',
    ]);
    // the factors commute
    expect(notes(src.replace('[&theme * &orch * .5]', '[.5 * &orch * &theme]'))).toEqual(notes(src));
    // (the live view lighting the member the kit read picks now is the graph's: Cell studio's layout/live.ts)
  });
  it('a pitch held under a drum pattern transposes the member it picks; a number in the sum too', () => {
    const src = voices + '&kit &bd &hh\n&drums over=&kit step=4n 0 0 0 0\n&key step=1m 0 7\n&out map=sample [&drums * &key]';
    const bd = (f: number) => (55 * Math.pow(2, f / 12)).toFixed(2);
    expect(notes(src).map((n) => n.split(' ')[2])).toEqual([0, 0, 0, 0, 7, 7, 7, 7].map(bd));
    expect(notes(src.replace('[&drums * &key]', '[(&key + 12) * &drums]')).map((n) => n.split(' ')[2])).toEqual([12, 12, 12, 12, 19, 19, 19, 19].map(bd));
  });
  it('varispeed on a clock bends a kit member as it bends the voice played alone', () => {
    const tape = '&bar scan(1 1 1 1) step=78bpm motor=1.4 mass=1 friction=.3 varispeed=1\n&bd note=36 s=sine loop=A1\n&hh note=42 s=white\n';
    const groove = notes(tape + '&g step=4n &bd &bd &hh &bd\n&out map=sample [&g * .5]', 6).filter((n) => n.startsWith('bd'));
    const alone = notes(tape + '&k step=4n 0 0 ~ 0\n&out map=sample [&k * &bd * .5]', 6);
    expect(groove).toEqual(alone);
    expect(groove[0]).not.toBe('bd 0.00 55.00'); // (spinning up from rest: below its pitch)
  });
  it('plain drums: nothing changes, each member at its own pitch', () => {
    const src = voices + '&kit &bd &hh\n&drums over=&kit step=4n 0 1 0 1\n&out map=sample [&drums * .6]';
    expect(notes(src, 2)).toEqual(['bd 0.00 55.00', 'hh 0.50 261.63', 'bd 1.00 55.00', 'hh 1.50 261.63']);
  });
});
