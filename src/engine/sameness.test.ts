import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { compileSource as compileAlone } from './compile';
import { EXAMPLES } from './examples';
import { codeShifts } from './program';
import { eventsBetween, plan } from './realize';
import { HEARD, playsSameNotes, residual, sameNotes, samePiece, SAMENESS_SECONDS, soundResidual, soundsIdentical, stepsResidual, wholeWindow, WHOLE_PIECE_LIMIT } from './sameness';
import { ORDER } from './order';
import { resolveSeed } from '../repository/library';
/** As Cell studio compiles an example: its `use` lines read the seed library (#196); a text with none compiles as it would without. */
const compileSource: typeof compileAlone = (text, env, options) => compileAlone(text, env, { resolve: resolveSeed, ...options });

// A line that ends (laps=1) 80 s in, at 60 bpm: one note a second, the last after the first minute.
const ENDS = (last: string, gain = '.5') => `&bar meter("4/4") step=60bpm
&tune over=scale(major) step=4n laps=1 0!79 ${last}
&lead s=sine loop=C4
&out map=sample [&tune * &lead * ${gain}]`;
const window = (a: string, b: string) => wholeWindow(compileSource(a), compileSource(b));

describe('the equalities a tool promises, over their window (#180)', () => {
  it('S1, sounds identical, sees the whole piece where it ends: a note after the first minute counts', () => {
    expect(window(ENDS('4'), ENDS('4'))).toBeCloseTo(80, 6);
    expect(samePiece(ENDS('4'), ENDS('5'))).toBe(true);
    expect(soundsIdentical(ENDS('4'), ENDS('5'))).toBe(false);
    expect(soundsIdentical(ENDS('4'), ENDS('4'))).toBe(true);
    expect(soundsIdentical(ENDS('4'), ENDS('5'), SAMENESS_SECONDS)).toBe(true);
  });

  it('S1 hears what the host plays: a line switched off is silent, and an off dropped is heard (#434)', () => {
    const off = '&bar meter("4/4") step=120bpm\n&kit &v\n&a step=2 0 4\n&drums off over=&kit step=4n 0 1\n&v s=sine loop=C4\n&out map=sample [&a * &v, &drums]';
    const gone = '&bar meter("4/4") step=120bpm\n&a step=2 0 4\n&v s=sine loop=C4\n&out map=sample [&a * &v]';
    expect(soundsIdentical(off, gone)).toBe(true);
    expect(soundsIdentical(off, off.replace('&drums off ', '&drums '))).toBe(false);
  });

  it('S1 hears a voice’s pitch= in its bends, as a sum in the mix; a different one, or a per-note shape, still differs (#439)', () => {
    const vib = (v: string) => `&lead s=saw loop=C4 pitch=&(loop=5 ${v})\n&t step=2 0 2\n&out map=sample [&t * &lead]`;
    expect(soundsIdentical(vib('0 .1 -.1'), '&lead s=saw loop=C4\n&vib loop=5 0 .1 -.1\n&t step=2 0 2\n&out map=sample [(&t + &vib) * &lead]')).toBe(true);
    expect(soundsIdentical(vib('0 .1 -.1'), vib('0 .2 -.2'))).toBe(false);
    const kick = (p: string) => `&t step=4 0 0 0 0\n&bd s=sine loop=C2 ${p}\n&out map=sample [&t * &bd]`;
    expect(soundsIdentical(kick('pitch=0..30 * &(map=adsr 0 .04 0 0)'), kick('pitch=0..12 * &(map=adsr 0 .04 0 0)'))).toBe(false);
    expect(soundsIdentical(kick('pitch=0..30 * &(map=adsr 0 .04 0 0)'), kick(''))).toBe(false);
  });

  it('S2, plays the same notes, leaves gains free; S1 does not', () => {
    expect(playsSameNotes(ENDS('4'), ENDS('4', '.25'))).toBe(true);
    expect(soundsIdentical(ENDS('4'), ENDS('4', '.25'))).toBe(false);
    expect(playsSameNotes(ENDS('4'), ENDS('5', '.25'))).toBe(false);
  });

  it('a negative gain keeps its sign in the events: S1 tells gain=.5 from gain=-.5, S2 does not (#193)', () => {
    expect(ENDS('4', '-.5')).not.toBe(ENDS('4', '.5'));
    expect(soundsIdentical(ENDS('4', '.5'), ENDS('4', '-.5'))).toBe(false);
    expect(soundsIdentical(ENDS('4', '-.5'), ENDS('4', '-.5'))).toBe(true);
    expect(playsSameNotes(ENDS('4', '.5'), ENDS('4', '-.5'))).toBe(true);
    // (two inversions are an upright voice: a sign is a polarity, so -1 * -.5 is .5)
    expect(soundsIdentical(ENDS('4', '-1 * -.5'), ENDS('4', '.5'))).toBe(true);
    const voice = (gain: string) => `&bar step=1\n&t step=&bar 0 2\n&v s=saw gain=${gain}\n&out map=sample [&t * &v]`;
    expect(soundsIdentical(voice('-1'), voice('1'))).toBe(false);
    expect(playsSameNotes(voice('-1'), voice('1'))).toBe(true);
  });

  it('a voice and its inversion mixed at equal gains cancel: the events’ gains sum to 0, and nothing is heard (#193)', () => {
    const G = '&bar step=1\n&t step=&bar 0 2\n&v s=saw\n';
    const events = (text: string) => {
      const r = compileSource(text);
      return eventsBetween(plan(r, codeShifts(r)), 0, 2, true);
    };
    const upright = events(G + '&out map=sample [&t * &v * .5]');
    const inverted = events(G + '&out map=sample [&t * &v * -.5]');
    expect(upright.map((e) => e.gains[0] + inverted[upright.indexOf(e)]!.gains[0])).toEqual([0, 0]);
    expect(inverted.map((e) => e.gains)).toEqual([
      [-0.5, -0.5],
      [-0.5, -0.5],
    ]);
    expect(events(G + '&out map=sample [&t * &v * .5, &t * &v * -.5]')).toEqual([]);
  });

  it('a piece that goes on is compared over its first minute, a day-long one over twenty minutes', () => {
    const loops = ENDS('4').replace(' laps=1', '');
    expect(window(loops, loops)).toBe(SAMENESS_SECONDS);
    expect(window(ENDS('4'), loops)).toBeCloseTo(80, 6);
    expect(window(EXAMPLES.fiveto12!.source, EXAMPLES.fiveto12!.source)).toBe(WHOLE_PIECE_LIMIT);
  });

  it('BWV 847 by hand sounds identical to the text the generator wrote, all 189 s of it (#181)', () => {
    const generated = readFileSync('fixtures/bwv847-generated.cells', 'utf8');
    expect(window(EXAMPLES.bwv847!.source, generated)).toBeGreaterThan(180);
    expect(soundsIdentical(EXAMPLES.bwv847!.source, generated, undefined, { resolve: resolveSeed })).toBe(true);
  });

  it('S1 reads every number of an event as the snapshot does, to 9 significant digits: one time summed two ways is one time (#196)', () => {
    // (a scan of four beats and meter("4/4") place the same notes, their times summed in another order: 1e-15 s apart)
    const bar = (meter: string, vibrato = '.1') =>
      `&bar ${meter} step=92bpm\n&tune over=scale(major) step=8n 0 2 4 5 7 5 4 2\n&lead s=sine loop=C4 pitch=&(ramp loop=5 0 ${vibrato} 0 -${vibrato} 0)\n&out map=sample [&tune * &lead * .5]`;
    expect(soundsIdentical(bar('scan(1 1 1 1)'), bar('meter("4/4")'))).toBe(true);
    // (a bend that differs is still heard)
    expect(soundsIdentical(bar('scan(1 1 1 1)'), bar('meter("4/4")', '.11'))).toBe(false);
  });

  it('a text that does not compile is the same as nothing', () => {
    expect(soundsIdentical('&a over=&nowhere 0', '&a over=&nowhere 0')).toBe(false);
  });

  it('S1 and S2 read a voice by what it sounds like, not its name (#186) nor its place (#192, decision 057)', () => {
    const TWO = (first: string, second: string) => `&bar meter("4/4") step=120bpm
&t over=scale(major) step=8n 0 2 4 2
&u over=scale(major) step=4n 7 4
&a s=saw loop=C4
&b s=sine loop=C3
&out map=sample [&t * &${first}, &u * &${second}]`;
    const renamed = TWO('a', 'b').replaceAll('&a', '&lead').replaceAll('&b', '&bass');
    expect(soundsIdentical(TWO('a', 'b'), renamed)).toBe(true);
    expect(playsSameNotes(TWO('a', 'b'), renamed)).toBe(true);
    // (the lines swap voices: each note on the other voice)
    expect(soundsIdentical(TWO('a', 'b'), TWO('b', 'a'))).toBe(false);
    expect(playsSameNotes(TWO('a', 'b'), TWO('b', 'a'))).toBe(false);
    // (a cell that isn't a voice, added before the voices, changes nothing)
    expect(soundsIdentical(TWO('a', 'b'), TWO('a', 'b').replace('&a s=saw', '&m 0 2\n&a s=saw'))).toBe(true);
    // (the voices' definitions swapped with their names, so each voice's place moves: a renaming still)
    expect(soundsIdentical(TWO('a', 'b'), TWO('b', 'a').replace('&a s=saw loop=C4\n&b s=sine loop=C3', '&a s=sine loop=C3\n&b s=saw loop=C4'))).toBe(true);
  });

  it('two voices alike, merged into one, sound as the two did, the voices after them too (#192); unlike, they do not', () => {
    const THREE = (b: string, second: string) => `&bar step=2 0
&t step=&bar 0 4 7
&u step=&bar 2 5
&w step=&bar 9
&a s=saw loop=C3 lpf=900
&b ${b}
&c s=sine loop=C5
&out map=sample [&t * &a * .2, &u * &${second} * .2, &w * &c * .1]`;
    const alike = THREE('s=saw loop=C3 lpf=900', 'b');
    const merged = THREE('s=saw loop=C3 lpf=900', 'a').replace(/^&b .*\n/m, '');
    expect(soundsIdentical(alike, merged)).toBe(true);
    expect(playsSameNotes(alike, merged)).toBe(true);
    // (a voice it names read by its sound in its turn: an envelope alike, under two names)
    const enveloped = (env: string) =>
      alike.replace('&b s=saw loop=C3 lpf=900', `&b s=saw loop=C3 lpf=900 env=&${env}`).replace('&a s=saw loop=C3 lpf=900', '&a s=saw loop=C3 lpf=900 env=&e1');
    const envs = '\n&e1 map=adsr .01 .2 .5 .3\n&e2 map=adsr .01 .2 .5 .3';
    expect(soundsIdentical(enveloped('e2') + envs, enveloped('e1').replace('&u * &b', '&u * &a') + envs)).toBe(true);
    const unlike = THREE('s=saw loop=C3 lpf=1200', 'b');
    expect(soundsIdentical(unlike, unlike.replace('&u * &b', '&u * &a'))).toBe(false);
    expect(playsSameNotes(unlike, unlike.replace('&u * &b', '&u * &a'))).toBe(false);
    expect(playsSameNotes(THREE('s=sine loop=C3 lpf=900', 'b'), THREE('s=sine loop=C3 lpf=900', 'a'))).toBe(false);
    // (a voice's own sound, which no event carries: its waveform, a filter changed or dropped)
    for (const b of ['s=sine loop=C3 lpf=900', 's=saw loop=C3 lpf=300', 's=saw loop=C3']) expect(soundsIdentical(alike, THREE(b, 'b')), b).toBe(false);
  });

  it('on a MIDI card, what MIDI out sends counts: a kit member by its name sends its drum note (#192)', () => {
    // (two stand-ins alike, white noise, but a kit sends &bd as 36 and &hh as 42)
    const kit = (second: string) => `&bar meter("4/4") step=120bpm
&kit &bd &${second}
&t over=&kit step=8n 0 1 0 1
&drums map=midi(10) [&t]
&bd s=white
&hh s=white`;
    expect(soundsIdentical(kit('hh'), kit('bd'))).toBe(false);
    expect(playsSameNotes(kit('hh'), kit('bd'))).toBe(false);
    expect(soundsIdentical(kit('hh'), kit('hh'))).toBe(true);
  });

  it('on a MIDI card, where it goes counts: its channel and its output slot (#273)', () => {
    const line = (...cards: string[]) => ['&bar meter("4/4") step=120bpm', '&t step=4n 0 2 4 7', '&v s=sine loop=C4', ...cards].join('\n');
    const one = line('&o map=midi(1) [&t * &v]');
    for (const [what, other] of [
      ['another channel', line('&o map=midi(2) [&t * &v]')],
      ['another output slot', line('&o map=midi(1, 2) [&t * &v]')],
      ['heard on a sound card, sent nowhere', line('&o map=sample [&t * &v]')],
    ]) {
      expect(soundsIdentical(one, other!), what).toBe(false);
      expect(soundsIdentical(other!, other!), what).toBe(true);
    }
    // (slot 1 is the slot a card names by default; a voice on a MIDI card alone is heard there too, decision 064, and one
    // heard nowhere, `unheard`, has gains of 0, which S1 reads)
    expect(soundsIdentical(one, line('&o map=midi(1, 1) [&t * &v]'))).toBe(true);
  });
});

// Decision 070 (#483): S1 is what a listener can't tell apart, each dimension within a fraction of its smallest audible
// difference; the snapshot stays exact.
describe('S1 hears as a listener does (decision 070, #483)', () => {
  const line = (voice: string, step = '2', mix = '&t * &v') => `&t step=${step} 0 2 4\n${voice}\n&out map=sample [${mix}]`;
  const s1 = (a: string, b: string) => soundsIdentical(a, b, 8);
  const cents = (c: number) => (261.6255653005986 * 2 ** (c / 1200)).toString();
  const db = (d: number) => (0.5 * 10 ** (d / 20)).toString();

  it('the issue’s four rows sound identical: a pitch to 12 digits or 0.03 cents off, a gain 0.0002 dB off, a rate off by 1e-7', () => {
    expect(s1(line('&v s=sine loop=C4'), line('&v s=sine loop=261.625565301'))).toBe(true);
    expect(playsSameNotes(line('&v s=sine loop=C4'), line('&v s=sine loop=261.625565301'), 8)).toBe(true);
    expect(s1(line('&v s=sine loop=C4'), line('&v s=sine loop=261.63'))).toBe(true);
    expect(s1(line('&v s=sine loop=C4 gain=.5'), line('&v s=sine loop=C4 gain=.50001'))).toBe(true);
    expect(s1(line('&v s=sine loop=C4'), line('&v s=sine loop=C4', '2.0000001'))).toBe(true);
  });

  it('pitch: within half a cent is the same note, two cents (about a JND at best) is not', () => {
    expect(s1(line('&v s=sine loop=C4'), line(`&v s=sine loop=${cents(HEARD.cents * 0.9)}`))).toBe(true);
    expect(s1(line('&v s=sine loop=C4'), line(`&v s=sine loop=${cents(2)}`))).toBe(false);
    expect(playsSameNotes(line('&v s=sine loop=C4'), line(`&v s=sine loop=${cents(2)}`), 8)).toBe(false);
  });

  it('level: within 0.1 dB is the same, half a dB (about a JND at best) is not; a polarity is heard', () => {
    expect(s1(line('&v s=sine loop=C4 gain=.5'), line(`&v s=sine loop=C4 gain=${db(HEARD.db * 0.9)}`))).toBe(true);
    expect(s1(line('&v s=sine loop=C4 gain=.5'), line(`&v s=sine loop=C4 gain=${db(0.5)}`))).toBe(false);
    expect(s1(line('&v s=sine loop=C4 gain=.5'), line('&v s=sine loop=C4 gain=-.5'))).toBe(false);
  });

  it('time: onsets within a quarter of a millisecond are together, a millisecond and a half apart are not', () => {
    // (over 8 s, a rate 1 + r off moves the last onset about 8r seconds)
    expect(s1(line('&v s=sine loop=C4'), line('&v s=sine loop=C4', String(2 * (1 + 0.00002))))).toBe(true);
    expect(s1(line('&v s=sine loop=C4'), line('&v s=sine loop=C4', String(2 * (1 + 0.0002))))).toBe(false);
  });

  it('one note in both channels is the same as that note in each: the channels’ levels are what is heard', () => {
    const both = `&t step=2 0 4\n&v s=sine loop=C4\n&out map=sample [&t * &v * .25] [&t * &v * .25]`;
    const each = `&t step=2 0 4\n&v s=sine loop=C4\n&w s=sine loop=C4\n&out map=sample [&t * &v * .25] [&t * &w * .25]`;
    expect(s1(both, each)).toBe(true);
    expect(s1(both, each.replace('[&t * &w * .25]', '[&t * &w * .3]'))).toBe(false);
  });

  it('a noise is heard by its colour, filters and level, never by a pitch or its samples (the owner: white noise at one level is identical)', () => {
    const noise = (v: string) => line(v);
    expect(s1(noise('&v s=white'), noise('&v s=white loop=C5'))).toBe(true);
    expect(s1(noise('&v s=white'), line('&v s=white', '2', '(&t + 7) * &v'))).toBe(true);
    expect(s1(noise('&v s=white'), noise('&n s=white').replace('&t * &v', '&t * &n'))).toBe(true);
    expect(s1(noise('&v s=white'), noise('&v s=pink'))).toBe(false);
    expect(s1(noise('&v s=white lpf=2000'), noise('&v s=white lpf=4000'))).toBe(false);
    expect(s1(noise('&v s=white gain=.5'), noise(`&v s=white gain=${db(0.5)}`))).toBe(false);
  });
});

describe('S1 hears a parameter knobs alone hold as the number they hold it at (decision 123, #1129)', () => {
  const piece = (bass: string, more = '') => `&bar meter("4/4") step=120bpm laps=2
&line step=8n 0 3 7 12 0 ~ 5 7
${bass}${more}
&out map=sample [&line * &bass * .5]`;
  const env = 'env=&(map=adsr .005 .2 .7 .05)';

  it('a range times a knob is the number written: lpf=0..6000 * &k with &k .1 is lpf=600, its events a track of that one value', () => {
    const written = piece(`&bass s=square loop=A1 lpf=600 ${env}`);
    expect(soundsIdentical(written, piece(`&bass s=square loop=A1 lpf=0..6000 * &k ${env}`, '\n&k .1'))).toBe(true);
    expect(soundsIdentical(written, piece(`&bass s=square loop=A1 lpf=60..3000 * &k ${env}`, `\n&k ${540 / 2940}`))).toBe(true);
    // (a knob two knobs hold, multiplied)
    expect(soundsIdentical(written, piece(`&bass s=square loop=A1 lpf=0..6000 * &k * &j ${env}`, '\n&k .5\n&j .2'))).toBe(true);
  });

  it('a knob at another number is another sound; a range a clock moves is still a moving parameter', () => {
    const written = piece(`&bass s=square loop=A1 lpf=600 ${env}`);
    expect(soundsIdentical(written, piece(`&bass s=square loop=A1 lpf=60..3000 * &k ${env}`, '\n&k .18'))).toBe(false);
    expect(soundsIdentical(written, piece(`&bass s=square loop=A1 lpf=0..6000 * &k ${env}`, '\n&k step=1m .1 .1'))).toBe(false);
  });

  it('a knob beside a cell that moves its parameter is folded into its range: the same curve', () => {
    const kick = (pitch: string, more = '') =>
      `&bar meter("4/4") step=120bpm laps=1\n&b step=4n 0 0 0 0\n&bd s=sine loop=A1 ${pitch} env=&(map=adsr 0 .3 0 .05)${more}\n&out map=sample [&b * &bd]`;
    const written = kick('pitch=0..24 * &(map=adsr 0 .05 0 0)');
    expect(soundsIdentical(written, kick('pitch=0..40 * &punch * &(map=adsr 0 .05 0 0)', '\n&punch .6'))).toBe(true);
    expect(soundsIdentical(written, kick('pitch=0..40 * &punch * &(map=adsr 0 .05 0 0)', '\n&punch .7'))).toBe(false);
  });

  it('an envelope is its four values, however its slots are written, a slot a knob holds at its number', () => {
    const pad = (env: string, more = '') => piece(`&bass s=saw loop=C3 lpf=1600 env=${env}`, more);
    const written = pad('&(map=adsr .8 .5 .8 1.5)');
    expect(soundsIdentical(written, pad('&(map=adsr attack=.8 decay=.5 sustain=.8 release=1.5)'))).toBe(true);
    expect(soundsIdentical(written, pad('&(map=adsr attack=0..4 * &k decay=.5 sustain=.8 release=1.5)', '\n&k .2'))).toBe(true);
    expect(soundsIdentical(written, pad('&(map=adsr attack=0..4 * &k decay=.5 sustain=.8 release=1.5)', '\n&k .3'))).toBe(false);
  });

  it('a Q at 1 and a send at 0, written or held by a knob, are the voice without them: it renders bit for bit alike', () => {
    const written = piece(`&bass s=saw loop=C2 lpf=900 ${env}`);
    for (const more of ['lpq=1', 'hpq=1', 'room=0', 'delay=0', 'lpq=1..21 * &k', 'room=0..1 * &k'])
      expect(soundsIdentical(written, piece(`&bass s=saw loop=C2 lpf=900 ${more} ${env}`, more.includes('&k') ? '\n&k 0' : '')), more).toBe(true);
    // (an echo sent nothing takes its time and feedback with it; a time alone opens an echo, and is heard)
    expect(soundsIdentical(written, piece(`&bass s=saw loop=C2 lpf=900 delay=0 delaytime=.3 delayfeedback=.5 ${env}`))).toBe(true);
    expect(soundsIdentical(written, piece(`&bass s=saw loop=C2 lpf=900 delay=0..1 * &k delaytime=.3 ${env}`, '\n&k 0'))).toBe(true);
    expect(soundsIdentical(written, piece(`&bass s=saw loop=C2 lpf=900 delaytime=.3 ${env}`))).toBe(false);
    // (a high-pass at 0 Hz is still a filter: it is heard)
    expect(soundsIdentical(written, piece(`&bass s=saw loop=C2 lpf=900 hpf=0 ${env}`))).toBe(false);
    expect(soundsIdentical(written, piece(`&bass s=saw loop=C2 lpf=900 lpq=2 ${env}`))).toBe(false);
  });

  it('a copy of an instrument sounds as its voice written out, its knobs at their defaults or as its line gives them, its range= unheard', () => {
    const same = (a: string, b: string) => soundsIdentical(a, b, undefined, { resolve: resolveSeed });
    const literal = (s: string, cutoff: number, res: number) => piece(`&bass s=${s} loop=D2 lpf=${60 + 2940 * cutoff} lpq=${1 + 11 * res} ${env}`);
    expect(same(literal('saw', 0.4, 0.3), piece('&bass loop=D2 from ensemble_bass'))).toBe(true);
    expect(same(literal('saw', 0.1, 0), piece('&bass loop=D2 from ensemble_bass(cutoff=.1, res=0)'))).toBe(true);
    expect(same(literal('square', 0.1, 0), piece('&bass s=square loop=D2 from ensemble_bass(cutoff=.1, res=0)'))).toBe(true);
    expect(same(literal('saw', 0.4, 0.3), piece('&bass loop=D2 from ensemble_bass(cutoff=.5)'))).toBe(false);
  });
});

describe('S1 hears a sound tape’s read head, which plays no event, as the renderer wires it (#1242)', () => {
  const echo = (head = 'wander=.0005 wanderhz=.7', back = '&back * .5', names = ['tape', 'back']) =>
    `&in s=input(in)\n&dry [&in]\n&time step=150bpm 0\n&${names[0]} write=&dry length=&time erase=.5 tone=4500 drive=.3 hiss=.002\n&${names[1]} read=&${names[0]} at=&time ${head}\n&out map=sample [&in, ${back.replace('back', names[1]!)}]`;
  it('a tape echo is not its dry input alone', () => {
    expect(soundsIdentical(echo(), '&in s=input(in)\n&out map=sample [&in]')).toBe(false);
    expect(soundResidual(echo(), '&in s=input(in)\n&out map=sample [&in]', 2).missing.map((e) => e.voice)).toEqual(['back']);
  });
  it('hears the tape, the head, its level and what records onto it; not their names', () => {
    expect(soundsIdentical(echo(), echo())).toBe(true);
    expect(soundsIdentical(echo(), echo(undefined, undefined, ['t', 'h']))).toBe(true);
    expect(soundsIdentical(echo(), echo('wander=.005 wanderhz=.7'))).toBe(false);
    expect(soundsIdentical(echo(), echo(undefined, '&back * .25'))).toBe(false);
    expect(soundsIdentical(echo(), echo().replace('tone=4500', 'tone=3000'))).toBe(false);
    expect(soundsIdentical(echo(), echo().replace('&dry [&in]', '&dry [&in * .5]'))).toBe(false);
    expect(soundsIdentical(echo(), echo().replace('&in s=input(in)', '&in s=input(in2)'))).toBe(false);
  });
  it('a head that gives nothing is not heard, and S2, which hears notes, hears none', () => {
    const dry = '&in s=input(in)\n&dry [&in]\n&time step=150bpm 0\n&tape write=&dry length=&time\n&out map=sample [&in]';
    expect(soundsIdentical(echo(undefined, '&back * 0'), dry)).toBe(true);
    expect(playsSameNotes(echo(), '&in s=input(in)\n&out map=sample [&in]')).toBe(true);
  });
});

describe('the residual: the notes one text plays and the other does not (#967)', () => {
  const piece = (line: string, voice = 'v') => `&bar meter("4/4") step=120bpm\n&t step=4n ${line}\n&${voice} s=tri loop=C4\n&out map=sample [&t * &${voice} * .4]`;
  const R = { resolve: resolveSeed };
  it('is empty for a text and itself, and for a voice renamed (its voice read by its sound)', () => {
    expect(residual(piece('0 2 4 7'), piece('0 2 4 7'))).toEqual({ missing: [], extra: [] });
    expect(residual(piece('0 2 4 7'), piece('0 2 4 7', 'lead'))).toEqual({ missing: [], extra: [] });
  });
  it('a changed note is one missing and one extra, each with its voice, onset, length and pitch', () => {
    const r = residual(piece('0 2 4 7'), piece('0 2 5 7'), 2);
    expect(r.missing).toEqual([{ voice: 'v', at: 1, dur: 0.5, freq: expect.closeTo(261.6256 * 2 ** (4 / 12), 3) }]);
    expect(r.extra).toEqual([{ voice: 'v', at: 1, dur: 0.5, freq: expect.closeTo(261.6256 * 2 ** (5 / 12), 3) }]);
  });
  it('a note dropped is missing alone; a note added, extra alone; a level is no note', () => {
    expect(residual(piece('0 2 4 7'), piece('0 2 ~ 7'), 2)).toMatchObject({ missing: [{ at: 1 }], extra: [] });
    expect(residual(piece('0 2 ~ 7'), piece('0 2 4 7'), 2)).toMatchObject({ missing: [], extra: [{ at: 1 }] });
    expect(residual(piece('0 2 4 7'), piece('0 2 4 7').replace('* .4', '* .2'))).toEqual({ missing: [], extra: [] });
  });
  // law L22
  it('is empty exactly where S2 holds, over each example against itself and against the next in the library (first 20 s)', () => {
    const keys = ORDER.filter((k) => EXAMPLES[k]);
    let differ = 0;
    keys.forEach((k, i) => {
      const a = EXAMPLES[k]!.source;
      const b = EXAMPLES[keys[(i + 1) % keys.length]!]!.source;
      expect(residual(a, a, 20, R), k).toEqual({ missing: [], extra: [] });
      const r = residual(a, b, 20, R);
      const empty = r.missing.length === 0 && r.extra.length === 0;
      expect(empty, `${k} against the next`).toBe(playsSameNotes(a, b, 20, R));
      if (!empty) differ++;
    });
    // (so the agreement is not only of empties: neighbours in the library play other notes)
    expect(differ).toBeGreaterThan(keys.length / 2);
  });
  it('says so where a text does not compile', () => {
    expect(() => residual(piece('0 2 4 7'), '&v lpf=')).toThrow(/both texts must compile/);
  });
});

describe('S1’s residual: the events one text plays and the other does not, as S1 hears them (#985)', () => {
  const piece = (line: string, voice = 'v') => `&bar meter("4/4") step=120bpm\n&t step=4n ${line}\n&${voice} s=tri loop=C4\n&out map=sample [&t * &${voice} * .4]`;
  const R = { resolve: resolveSeed };
  const none = { missing: [], extra: [] };
  it('is empty for a text and itself, and for a voice renamed', () => {
    expect(soundResidual(piece('0 2 4 7'), piece('0 2 4 7'))).toEqual(none);
    expect(soundResidual(piece('0 2 4 7'), piece('0 2 4 7', 'lead'))).toEqual(none);
  });
  it('a level S2 lets pass is a missing and an extra here, each with its gains', () => {
    const r = soundResidual(piece('0 2 4 7'), piece('0 2 4 7').replace('* .4', '* .2'), 2);
    expect(r.missing.length).toBe(4);
    expect(r.extra.length).toBe(4);
    expect(r.missing[0]!.gains[0]).toBeCloseTo(2 * r.extra[0]!.gains[0], 6);
    expect(residual(piece('0 2 4 7'), piece('0 2 4 7').replace('* .4', '* .2'), 2)).toEqual(none);
  });
  it('a level within a listener’s threshold is no difference', () => {
    expect(soundResidual(piece('0 2 4 7'), piece('0 2 4 7').replace('* .4', '* .4001'), 2)).toEqual(none);
  });
  // law L25
  it('is empty exactly where S1 holds, over each example against itself and against the next in the library (first 20 s)', () => {
    const keys = ORDER.filter((k) => EXAMPLES[k]);
    let differ = 0;
    keys.forEach((k, i) => {
      const a = EXAMPLES[k]!.source;
      const b = EXAMPLES[keys[(i + 1) % keys.length]!]!.source;
      expect(soundResidual(a, a, 20, R), k).toEqual(none);
      const r = soundResidual(a, b, 20, R);
      const empty = r.missing.length === 0 && r.extra.length === 0;
      expect(empty, `${k} against the next`).toBe(soundsIdentical(a, b, 20, R));
      if (!empty) differ++;
    });
    expect(differ).toBeGreaterThan(keys.length / 2);
  });
  it('says so where a text does not compile', () => {
    expect(() => soundResidual(piece('0 2 4 7'), '&v lpf=')).toThrow(/both texts must compile/);
  });
});

describe('S3’s residual: the steps one text writes in a named cell and the other does not (#985)', () => {
  const piece = (line: string) => `&bar meter("4/4") step=120bpm\n&t step=4n ${line}\n&v s=tri loop=C4\n&out map=sample [&t * &v * .4]`;
  const R = { resolve: resolveSeed };
  const none = { missing: [], extra: [] };
  it('is empty for a cell written alike, however its voice sounds', () => {
    expect(stepsResidual(piece('0 2 4 7'), piece('0 2 4 7').replace('s=tri', 's=saw'), ['t'])).toEqual(none);
  });
  it('a changed step is one missing and one extra, each with its cell', () => {
    expect(stepsResidual(piece('0 2 4 7'), piece('0 2 5 7'), ['t'])).toEqual({
      missing: [{ cell: 't', step: expect.stringMatching(/:4:/) }],
      extra: [{ cell: 't', step: expect.stringMatching(/:5:/) }],
    });
  });
  it('a cell one text doesn’t define has no steps there', () => {
    expect(stepsResidual(piece('0 2'), piece('0 2').replace(/&t\b/g, '&u'), ['t']).missing.length).toBe(2);
  });
  // law L26
  it('is empty exactly where S3 holds, over each example against itself and, on the cells both define, the next in the library', () => {
    const keys = ORDER.filter((k) => EXAMPLES[k]);
    const own = new Map(keys.map((k) => [k, [...compileSource(EXAMPLES[k]!.source).cells.keys()].filter((n) => !n.startsWith('λ'))] as const));
    let differ = 0;
    keys.forEach((k, i) => {
      const next = keys[(i + 1) % keys.length]!;
      const [a, b] = [EXAMPLES[k]!.source, EXAMPLES[next]!.source];
      expect(stepsResidual(a, a, own.get(k)!, R), k).toEqual(none);
      const shared = own.get(k)!.filter((n) => own.get(next)!.includes(n));
      const r = stepsResidual(a, b, shared, R);
      const empty = r.missing.length === 0 && r.extra.length === 0;
      expect(empty, `${k} against ${next}, on ${shared.join(' ')}`).toBe(sameNotes(a, b, shared, R));
      if (!empty) differ++;
    });
    // (the agreement is not only of empties: neighbours write other steps in cells of one name)
    expect(differ).toBeGreaterThan(keys.length / 4);
  });
  it('says so where a text does not compile', () => {
    expect(() => stepsResidual(piece('0 2 4 7'), '&v lpf=', ['t'])).toThrow(/both texts must compile/);
  });
});
