// A mix is a place (decision 149, #1290): sound composes. Every source of sound into everything that acts on or reads a
// sound, in one piece, held to the same chain played a stage at a time, each stage's sound the next one's live input.
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { createPlayer } from './player';
import { loopsOfSound } from './places';
import { resolveSeed } from '../repository/library';

const RATE = 48000;
const FRAMES = 1.5 * RATE;
type Sound = readonly [Float32Array, Float32Array];

/** A text played from its start, `input` handed in as its live input. */
function played(text: string, input?: Sound): Sound {
  const player = createPlayer({ sampleRate: RATE, compile: { resolve: resolveSeed } });
  const loaded = player.load(text);
  expect(
    loaded.diagnostics.map((d) => d.message),
    text,
  ).toEqual([]);
  if (input) player.input('mic', 0, input);
  const out: Sound = [new Float32Array(FRAMES), new Float32Array(FRAMES)];
  for (let at = 0; at < FRAMES; at += 512) {
    const { mix } = player.render(Math.min(512, FRAMES - at));
    for (const c of [0, 1] as const) out[c].set(mix[c], at);
  }
  return out;
}
const energy = (x: Sound) => x.reduce((sum, c) => c.reduce((s, v) => s + v * v, sum), 0);
/** How far one sound is from another, in dB under it. */
const residual = (x: Sound, from: Sound) => 10 * Math.log10(energy([0, 1].map((c) => x[c]!.map((v, i) => v - from[c]![i]!)) as unknown as Sound) / energy(from));

const TAPE = (name: string, of: string) => `&${name}_tape write=&${of} length=.7 erase=.7 tone=9000 hiss=0\n&${name} read=&${name}_tape at=.2`;
const TUNE = '&bar meter("4/4") step=120bpm\n&tune step=8n 0 4 7 ~\n&lead s=saw loop=C4 env=&(map=adsr .005 .1 .5 .1)\n&dry [&tune * &lead * .5]\n';
/** Each source of sound: its lines, and what it is written as in a mix. */
const SOURCES: Readonly<Record<string, readonly [lines: string, term: string]>> = {
  'a voice': ['', '&tune * &lead * .5'],
  'a voice through a filter': ['&v lpf=900 [&lead]', '&tune * &v'],
  'a voice through grit': ['&v distort=.5 [&lead]', '&tune * &v'],
  'a mix of a mix': ['&nested [&dry]', '&nested'],
  'a tape’s head': [TAPE('back', 'dry'), '&back'],
  'a resonator': ['&plate body=plate loop=C3 excite=&dry', '&plate * 4'],
};
/** (its volume such that a sound at 1 leaves the card as it is) */
const card = (x: string) => `&out map=sample postgain=.4 [${x}]`;
/** Each use of a sound, by what is written, and how near it is to the same stage alone (dB). */
const USES: Readonly<Record<string, readonly [text: (term: string) => string, near: number]>> = {
  'on the card': [(x) => card(x), -120],
  'filtered in a mix': [(x) => `&f lpf=300 lpq=3 [${x}]\n${card('&f')}`, -120],
  'distorted in a mix': [(x) => `&f distort=.8 [${x}]\n${card('&f')}`, -120],
  'compressed in a mix': [(x) => `&f compressor=-40 [${x}]\n${card('&f')}`, -120],
  'sent to the reverb': [(x) => `&f room=.6 [${x}]\n${card('&f')}`, -120],
  // (a level cells move is read by each note at points of its own, so its ramps are straight between other points)
  'at a level that moves': [(x) => `&lfo ramp loop=4 sin(12, .2..1)\n&f [${x}]\n${card('&f * &lfo')}`, -30],
  'onto a tape': [(x) => `&f [${x}]\n${TAPE('echo', 'f')}\n${card('&f, &echo * .5')}`, -120],
  'into a resonator': [(x) => `&f [${x}]\n&bell body=bell loop=C4 excite=&f\n${card('&bell * 4')}`, -120],
};

/** What a note reads stays the note's: a level cells move is on the note, so it goes into the grit rather than over what comes out of it (dB). */
const NOTES_OWN: Readonly<Record<string, number>> = { 'a voice through grit, at a level that moves': -15 };

describe('sound composes (decision 149)', () => {
  // law L32
  describe.each(Object.entries(SOURCES))('%s', (source, [lines, term]) => {
    const alone = played(`${TUNE}${lines}\n${card(term)}`);
    it.each(Object.entries(USES))('%s', (use, [text, near]) => {
      expect(energy(alone)).toBeGreaterThan(1);
      const once = played(`${TUNE}${lines}\n${text(term)}`);
      const staged = played(`&bar meter("4/4") step=120bpm\n&in s=input(mic)\n${text('&in')}`, alone);
      expect(energy(staged)).toBeGreaterThan(1e-3);
      expect(residual(once, staged)).toBeLessThan(NOTES_OWN[`${source}, ${use}`] ?? near);
    });
  });

  it('is measured: one stage left out is far from the chain', () => {
    const [f, dry] = [USES['filtered in a mix']![0], USES['on the card']![0]].map((text) => played(TUNE + text('&dry')));
    expect(residual(f!, dry!)).toBeGreaterThan(-30);
  });

  it('grit after grit, and a filter between them: each on what the one before gives', () => {
    const stages = [(x: string) => `&a distort=.6 [${x}]`, (x: string) => `&b lpf=700 [${x}]`, (x: string) => `&c crush=5 [${x}]`];
    const once = played(`${TUNE}${stages[0]!('&dry')}\n${stages[1]!('&a')}\n${stages[2]!('&b')}\n${card('&c')}`);
    let sound = played(TUNE + card('&dry'));
    for (const [i, stage] of stages.entries()) sound = played(`&in s=input(mic)\n${stage('&in')}\n${card(`&${'abc'[i]}`)}`, sound);
    expect(residual(once, sound)).toBeLessThan(-120);
  });

  it('a tape records a mix as it sounds: its level counted once', () => {
    const loud = played(`${TUNE}${TAPE('back', 'dry')}\n${card('&back')}`);
    const soft = played(`${TUNE.replace('* .5]', '* .25]')}${TAPE('back', 'dry')}\n${card('&back')}`);
    expect(10 * Math.log10(energy(loud) / energy(soft))).toBeCloseTo(6.02, 0);
  });
});

describe('a loop of sound goes through a tape', () => {
  const said = (text: string) =>
    compileSource(text)
      .diagnostics.filter((d) => d.severity === 'error')
      .map((d) => [d.span.line, d.message] as const);

  it('through one, it plays: a tape records its own head, filtered', () => {
    const text = `${TUNE}&loop [&dry, &dark]\n&dark lpf=900 [&back * .7]\n${TAPE('back', 'loop')}\n${card('&loop')}`;
    expect(said(text)).toEqual([]);
    const [around, once] = [played(text), played(text.replace('[&dry, &dark]', '[&dry]').replace(card('&loop'), card('&loop, &dark')))];
    expect(energy(around)).toBeGreaterThan(energy(once) * 1.01);
  });

  it('through none, it is an error at the line that closes it, which says the way round', () => {
    expect(said(`${TUNE}&plate body=plate loop=C3 excite=&bus\n&bus [&dry, &plate]\n${card('&bus')}`)).toEqual([
      [5, expect.stringMatching(/excite=&bus: &plate's sound comes back to it \(&plate into &bus into &plate\).*tape/)],
    ]);
    expect(said(`${TUNE}&bus compressor=-30 compressorkey=&all [&dry]\n&all [&bus]\n${card('&all')}`)).toEqual([[5, expect.stringMatching(/compressorkey=&all/)]]);
    expect(loopsOfSound(compileSource(TUNE + card('&dry')).cells)).toEqual([]);
  });
});
